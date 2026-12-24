import {mkdir} from "node:fs/promises";

const version = "18.0.0";
const source = new URL(`https://www.unicode.org/Public/${version}/ucd/`);
const output = new URL("../src/tools/unicode/data/", import.meta.url);
const licensePath = new URL("../public/licenses/unicode.txt", import.meta.url);

async function download(path: string) {
    const url = new URL(path, source);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
    return response.text();
}

function records(text: string) {
    return text.split(/\r?\n/).flatMap(line => {
        const record = line.split("#", 1)[0].trim();
        return record ? [record.split(";").map(field => field.trim())] : [];
    });
}

function range(field: string): [number, number] {
    const [first, last = first] = field.split("..");
    return [Number.parseInt(first, 16), Number.parseInt(last, 16)];
}

type NamedRange = [first: number, last: number, name: string];
type Range = [first: number, last: number];

function mergeRanges(ranges: Range[]) {
    const merged: Range[] = [];
    for (const current of ranges.sort(([left], [right]) => left - right)) {
        const previous = merged.at(-1);
        if (previous && current[0] <= previous[1] + 1) previous[1] = Math.max(previous[1], current[1]);
        else merged.push(current);
    }
    return merged;
}

const [namesText, aliasesText, blocksText, agesText, categoriesText, propertiesText, scriptsText, propertyAliases, emojiText, emojiTest, license] = await Promise.all([
    download("extracted/DerivedName.txt"),
    download("NameAliases.txt"),
    download("Blocks.txt"),
    download("DerivedAge.txt"),
    download("extracted/DerivedGeneralCategory.txt"),
    download("DerivedCoreProperties.txt"),
    download("Scripts.txt"),
    download("PropertyValueAliases.txt"),
    download("../emoji/emoji-sequences.txt"),
    download("../emoji/emoji-test.txt"),
    download("https://www.unicode.org/license.txt")
]);

const names: NamedRange[] = records(namesText).map(([points, name]) => [...range(points), name]);
const aliases = new Map<number, string[]>();
const controlNames = new Map<number, string>();
for (const [point, name, kind] of records(aliasesText)) {
    const code = Number.parseInt(point, 16);
    if (!aliases.has(code)) aliases.set(code, []);
    aliases.get(code)!.push(name);
    if (kind === "control" && !controlNames.has(code)) controlNames.set(code, name);
}
for (const [code, name] of controlNames) names.push([code, code, name]);
names.sort(([left], [right]) => left - right);
if (!names.length || names.some(([first], index) => index > 0 && first <= names[index - 1][1])) {
    throw new Error("Derived names contain overlapping ranges or no data");
}

const blocks = records(blocksText).map(([points, name]) => [...range(points), name]);
const ages: [first: number, last: number, version: string][] = records(agesText).map(([points, age]) => [...range(points), age]);
ages.sort(([left], [right]) => left - right);
if (ages.some(([first, last, age], index) => !/^\d+\.\d+$/.test(age) || last < first ||
    (index > 0 && first <= ages[index - 1][1]))) {
    throw new Error("Derived Age contains invalid or overlapping ranges");
}
let ageIndex = 0;
for (const [first, last] of names) {
    for (let point = first; point <= last;) {
        while (ages[ageIndex]?.[1] < point) ageIndex++;
        const age = ages[ageIndex];
        if (!age || age[0] > point) throw new Error(`Missing Unicode age for U+${point.toString(16)}`);
        point = age[1] + 1;
    }
}
const categories = records(categoriesText);
const categoryRanges: NamedRange[] = categories.map(([points, category]) => [...range(points), category]);
categoryRanges.sort(([left], [right]) => left - right);
const categorizedNames: [number, number, string, string][] = [];
let categoryIndex = 0;
for (const [first, last, name] of names) {
    let start = first;
    while (start <= last) {
        while (categoryRanges[categoryIndex]?.[1] < start) categoryIndex++;
        const categoryRange = categoryRanges[categoryIndex];
        if (!categoryRange || categoryRange[0] > start) throw new Error(`Missing category for U+${start.toString(16)}`);
        const end = Math.min(last, categoryRange[1]);
        categorizedNames.push([start, end, name, categoryRange[2]]);
        start = end + 1;
    }
}
const invisibleCategories = new Set(["Cc", "Cf", "Zl", "Zp", "Zs"]);
const invisible = mergeRanges([
    ...categories.filter(([, category]) => invisibleCategories.has(category)).map(([points]) => range(points)),
    ...records(propertiesText).filter(([, property]) => property === "Default_Ignorable_Code_Point").map(([points]) => range(points))
]);
const marks = mergeRanges(categories.filter(([, category]) => category.startsWith("M")).map(([points]) => range(points)));
const scripts: NamedRange[] = records(scriptsText).map(([points, script]) => [...range(points), script]);
scripts.sort(([left], [right]) => left - right);
const scriptCodes = Object.fromEntries(records(propertyAliases)
    .filter(([property]) => property === "sc")
    .map(([, code, name]) => [name, code]));
const emojiRanges: Range[] = [];
const emojiVariation: number[] = [];
for (const [field, kind] of records(emojiText)) {
    if (kind !== "Basic_Emoji") continue;
    const [points, selector] = field.split(/\s+/);
    emojiRanges.push(range(points));
    if (selector === "FE0F") emojiVariation.push(Number.parseInt(points, 16));
}
if (!scripts.length || !emojiRanges.length) throw new Error("Missing script or Basic_Emoji data");
const emoji = mergeRanges(emojiRanges);
const emojiGroups: string[] = [];
const emojiSubgroups: [group: number, name: string][] = [];
const emojiMembership = new Map<number, [group: number, subgroup: number]>();
for (const line of emojiTest.split(/\r?\n/)) {
    if (line.startsWith("# group: ")) {
        emojiGroups.push(line.slice("# group: ".length).trim());
    } else if (line.startsWith("# subgroup: ")) {
        emojiSubgroups.push([emojiGroups.length - 1, line.slice("# subgroup: ".length).trim()]);
    } else {
        const entry = /^([\dA-F]{4,6})(?: FE0F)?\s*;\s*(?:fully-qualified|component)\s*#/.exec(line);
        if (!entry) continue;
        const point = Number.parseInt(entry[1], 16);
        if (emoji.some(([first, last]) => point >= first && point <= last)) {
            emojiMembership.set(point, [emojiGroups.length - 1, emojiSubgroups.length - 1]);
        }
    }
}
if (!emojiMembership.size) throw new Error("Missing Basic Emoji group assignments");
const emojiClassification = [...emojiMembership].sort(([left], [right]) => left - right)
    .map(([point, [group, subgroup]]) => [point, point, group, subgroup]);
const data = {
    version, names: categorizedNames, aliases: [...aliases], blocks, ages, invisible, marks, scripts, scriptCodes, emoji, emojiVariation,
    emojiGroups, emojiSubgroups, emojiClassification
};

await Promise.all([mkdir(output, {recursive: true}), mkdir(new URL(".", licensePath), {recursive: true})]);
await Promise.all([
    Bun.write(new URL("unicode.json", output), JSON.stringify(data) + "\n"),
    Bun.write(licensePath, license)
]);
console.log(`Generated Unicode ${version} data for ${names.reduce((count, [first, last]) => count + last - first + 1, 0)} code points.`);
