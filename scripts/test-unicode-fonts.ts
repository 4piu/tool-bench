import {strict as assert} from "node:assert";
import {existsSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {gunzipSync} from "node:zlib";
import {create} from "fontkit";
import data from "../src/tools/unicode/data/unicode.json";
import hanRegionalData from "../src/tools/unicode/fonts/han-regional/coverage.json";
import {fontCredits} from "../src/tools/unicode/fonts/fontCredits";
import {
    hanRadicalFamily, hanRegionalFamily, hanSansFallbackFamily, hanSansJapaneseFamily, pixelFallbackFamily, textFontFamilies
} from "../src/tools/unicode/fonts/fontStacks";
import {emojiPackName, type PreviewCoverage} from "../src/tools/unicode/previewCoverage";
import {codePointLabel, findRange, type UnicodeData} from "../src/tools/unicode/unicodeSearch";

type Range = [first: number, last: number];
type Coverage = {outline: number; fallback: number; missing: number};
const unicode = data as UnicodeData;
const stylesheet = fileURLToPath(new URL("../src/tools/unicode/fonts/index.css", import.meta.url));
const coveragePath = fileURLToPath(new URL("../src/tools/unicode/data/preview-coverage.json", import.meta.url));
const emojiDirectory = fileURLToPath(new URL("../src/tools/unicode/emoji/", import.meta.url));
const families = new Map<string, Map<number, number>>();
const faceFamilies: string[] = [];
const seenStylesheets = new Set<string>();
const fittedWidths: PreviewCoverage["fittedWidths"] = {};
const tileFitsByFace = new Map<number, Set<number>>();
const fittedTiles: PreviewCoverage["fittedTiles"] = [];

function parseRanges(value: string): Range[] {
    return value.split(",").map(range => {
        const match = /^U\+([\da-f?]{1,6})(?:-([\da-f]{1,6}))?$/i.exec(range.trim());
        if (!match) throw new Error(`Invalid CSS unicode-range ${range}`);
        const first = Number.parseInt(match[1].replace(/\?/g, "0"), 16);
        const last = Number.parseInt(match[2] ?? match[1].replace(/\?/g, "f"), 16);
        return [first, last];
    });
}

function readStylesheet(path: string) {
    if (seenStylesheets.has(path)) return;
    seenStylesheets.add(path);
    const css = readFileSync(path, "utf8");
    for (const include of css.matchAll(/@import\s+["']([^"']+)["']\s*;/g)) {
        readStylesheet(createRequire(path).resolve(include[1]));
    }
    for (const face of css.matchAll(/@font-face\s*\{([^}]+)\}/g)) {
        const rule = face[1];
        const family = /font-family:\s*["']([^"']+)["']/.exec(rule)?.[1];
        const url = /url\(\s*["']?([^"'\s)]+\.woff2)["']?\s*\)/.exec(rule)?.[1];
        const range = /unicode-range:\s*([^;]+)/.exec(rule)?.[1];
        assert(family && url, `Expected a named WOFF2 face in ${path}`);
        const font = create(readFileSync(resolve(dirname(path), url)));
        const ranges = range ? parseRanges(range) : [[0, 0x10ffff]];
        let codePoints = families.get(family);
        if (!codePoints) families.set(family, codePoints = new Map());
        const faceId = faceFamilies.push(family) - 1;
        const tileFits = new Set<number>();
        const fitWidth = family === "Noto Sans Cuneiform" || family === "ToolBench Archaic Cuneiform";
        const midpoint = (font.ascent + font.descent) / 2;
        const verticalLimit = 0.64 * font.unitsPerEm;
        for (const codePoint of font.characterSet) {
            if (font.hasGlyphForCodePoint(codePoint) && ranges.some(([first, last]) => codePoint >= first && codePoint <= last)) {
                codePoints.set(codePoint, faceId);
                const glyph = font.glyphForCodePoint(codePoint);
                if (family === "ToolBench Outline znamenny" && codePoint === 0x1cf00) {
                    assert(glyph.type === "COLR" && glyph.layers.length, "Keep the Mezenets cinnabar mark color layers");
                }
                if (glyph.type === "COLR") {
                    tileFits.add(codePoint);
                    continue;
                }
                const {minX, maxX, minY, maxY} = glyph.bbox;
                if (maxY - midpoint > verticalLimit || midpoint - minY > verticalLimit ||
                    maxX - minX > 1.8 * font.unitsPerEm) tileFits.add(codePoint);
                if (fitWidth) {
                    const width = Math.max(glyph.advanceWidth, maxX - minX) / font.unitsPerEm;
                    if (Number.isFinite(width) && width > 0) fittedWidths[codePoint] = Math.ceil(width * 100) / 100;
                }
            }
        }
        if (tileFits.size) tileFitsByFace.set(faceId, tileFits);
    }
}

function buildTextCoverage() {
    const ranges: PreviewCoverage["text"] = [];
    const orderedFamilies = textFontFamilies.map(family => {
        const faces = families.get(family);
        assert(faces?.size, `No declared glyphs for bundled font ${family}`);
        return faces;
    });
    for (const [first, last] of unicode.names) {
        for (let codePoint = first; codePoint <= last; codePoint++) {
            if (findRange(unicode.invisible, codePoint)) continue;
            const combining = Boolean(findRange(unicode.marks, codePoint));
            // The preview's dotted circle and mark must both belong to the chosen family.
            const family = orderedFamilies.find(faces => faces.has(codePoint) && (!combining || faces.has(0x25cc)));
            if (!family) continue;
            const face = family.get(codePoint)!;
            if (tileFitsByFace.get(face)?.has(codePoint)) {
                const previousTile = fittedTiles.at(-1);
                if (previousTile && previousTile[1] + 1 === codePoint) previousTile[1] = codePoint;
                else fittedTiles.push([codePoint, codePoint]);
            }
            const previous = ranges.at(-1);
            if (previous && previous[1] + 1 === codePoint && previous[2] === face) previous[1] = codePoint;
            else ranges.push([codePoint, codePoint, face]);
        }
    }
    return ranges;
}

function buildEmojiCoverage() {
    const points = new Set<number>();
    for (const filename of readdirSync(emojiDirectory).filter(name => /^glyphs-[0-9a-f]+\.json\.gz$/.test(name))) {
        const thumbnail = filename.replace(/^glyphs-/, "thumbnails-").replace(/\.json\.gz$/, ".webp");
        const sheet = readFileSync(resolve(emojiDirectory, thumbnail));
        assert.equal(sheet.toString("ascii", 8, 12), "WEBP", `Invalid emoji thumbnail sheet ${thumbnail}`);
        const pack = JSON.parse(gunzipSync(readFileSync(resolve(emojiDirectory, filename))).toString("utf8")) as Record<string, string>;
        for (const [key, artwork] of Object.entries(pack)) {
            const codePoint = Number(key);
            assert.equal(emojiPackName(codePoint), filename);
            assert(findRange(unicode.emoji, codePoint) && artwork.includes("<svg"), `Invalid color artwork for ${key}`);
            points.add(codePoint);
        }
    }
    const ranges: Range[] = [];
    for (const codePoint of [...points].sort((left, right) => left - right)) {
        const previous = ranges.at(-1);
        if (previous && previous[1] + 1 === codePoint) previous[1] = codePoint;
        else ranges.push([codePoint, codePoint]);
    }
    return ranges;
}

function firstBundledFont(coverage: PreviewCoverage, codePoint: number) {
    const range = findRange(coverage.text, codePoint);
    return range ? coverage.faceFamilies[range[2]] : undefined;
}

function summarize(coverageMap: PreviewCoverage) {
    const missingBlocks = new Map<string, {count: number; examples: number[]}>();
    const coverage: Coverage = {outline: 0, fallback: 0, missing: 0};
    for (const [first, last] of unicode.names) {
        for (let codePoint = first; codePoint <= last; codePoint++) {
            // These entries deliberately show a label instead of a glyph in ToolBench.
            if (findRange(unicode.invisible, codePoint)) continue;
            const family = firstBundledFont(coverageMap, codePoint);
            if (family === pixelFallbackFamily) coverage.fallback++;
            else if (family) coverage.outline++;
            else {
                coverage.missing++;
                const block = findRange(unicode.blocks, codePoint)?.[2] ?? "No block";
                let missing = missingBlocks.get(block);
                if (!missing) missingBlocks.set(block, missing = {count: 0, examples: []});
                missing.count++;
                if (missing.examples.length < 3) missing.examples.push(codePoint);
            }
        }
    }
    return {coverage, missingBlocks};
}

function assertCoverage(coverage: PreviewCoverage) {
    for (let codePoint = 0x1b002; codePoint <= 0x1b00f; codePoint++) {
        assert.equal(firstBundledFont(coverage, codePoint), "Noto Serif Hentaigana", codePointLabel(codePoint));
    }
    assert.equal(firstBundledFont(coverage, 0x3042), "Noto Sans JP", "Hiragana should use an outline font");
    for (const point of [0x4e00, 0x95f5, 0x3400]) {
        assert.equal(firstBundledFont(coverage, point), hanSansJapaneseFamily, codePointLabel(point));
    }
    for (const point of [0x20838, 0x2a700, 0x2b81e, 0x2b820, 0x2ceb0, 0x30200, 0x31350, 0x323b0]) {
        assert.equal(firstBundledFont(coverage, point), hanSansFallbackFamily, codePointLabel(point));
    }
    for (const point of [0x17000, 0x18800, 0x18d00]) {
        assert.equal(firstBundledFont(coverage, point), "Noto Serif Tangut", codePointLabel(point));
    }
    for (const [family, points] of [
        ["ToolBench Egyptian Hieroglyphs", [0x13000, 0x13460, 0x143fa]],
        ["Noto Sans Cuneiform", [0x12000, 0x12400, 0x12480]],
        ["Noto Sans Anatolian Hieroglyphs", [0x14400]],
        ["Noto Sans Bamum", [0x16800]],
        ["Sealie", [0x3d000, 0x3d4d0, 0x3fc3f]],
        ["ToolBench Tangut GlyphWiki", [0x187f8, 0x18d09, 0x18d80, 0x18df2]],
        ["ToolBench Archaic Cuneiform", [0x12550, 0x12686]],
        ["ToolBench Outline yi", [0xa000, 0xa490]],
        ["ToolBench Outline math", [0x1d400, 0x1d7d8]],
        ["ToolBench Outline arabic", [0x0628, 0x0651]],
        ["ToolBench Outline canadian-aboriginal", [0x1400]],
        ["ToolBench Outline khitan", [0x18b00]],
        ["ToolBench Outline legacy-computing", [0x1cd00]],
        ["ToolBench Outline cherokee", [0x13a0]],
        ["ToolBench Outline old-italic", [0x10300]],
        ["ToolBench Outline runic", [0x16a0]],
        ["ToolBench Outline jurchen", [0x18e00, 0x19191]],
        ["ToolBench Outline mongolian", [0x1800, 0x1830]],
        ["ToolBench Outline znamenny", [0x1cf00, 0x1cf50]],
        ["ToolBench Outline tulu-tigalari", [0x113b4, 0x113c2]],
        ["ToolBench Outline gurung-khema", [0x16100]],
        ["ToolBench Outline ol-onal", [0x1e5d0]],
        ["ToolBench Outline indic-siyaq", [0x1ec71]],
        ["ToolBench Outline ottoman-siyaq", [0x1ed01]],
        ["ToolBench Outline phags-pa", [0xa840]],
        ["ToolBench Outline kirat-rai", [0x16d40]],
        ["ToolBench Outline beria-erfe", [0x16ea0]],
        ["ToolBench Outline andika", [0x1c89]],
        ["ToolBench Outline catrinity", [0x0558, 0x1ac1]],
        ["ToolBench Outline quivira", [0x0816]]
    ] as const) {
        for (const point of points) assert.equal(firstBundledFont(coverage, point), family, codePointLabel(point));
    }
    for (const point of [0x1b69, 0x1b6a]) {
        assert(findRange(coverage.fittedTiles, point), `Fit the ink of ${codePointLabel(point)} into the index slot`);
    }
    assert(firstBundledFont(coverage, 0x0301), "Preserve combining acute accent preview");
    for (let point = 0xac00; point <= 0xd7a3; point++) {
        assert.equal(firstBundledFont(coverage, point), "ToolBench Outline hangul", codePointLabel(point));
    }
    for (let point = 0x20000; point <= 0x2a6df; point++) {
        const family = firstBundledFont(coverage, point);
        assert(family && family !== pixelFallbackFamily, `Missing Extension B outline for ${codePointLabel(point)}`);
    }
    assert(findRange(coverage.emoji, 0x1f600) && findRange(coverage.emoji, 0x2764), "Preserve color emoji artwork");
}

function assertRegionalVariants() {
    const ranges = hanRegionalData as [first: number, last: number, chunk: number][];
    const directory = new URL("../src/tools/unicode/fonts/han-regional/", import.meta.url);
    assert(!findRange(ranges, 0x95f5), "Hide regional choices when Noto uses the same shape in all regions");
    for (const [point, expected] of [[0x8fd4, 5], [0x9aa8, 3]]) {
        const range = findRange(ranges, point);
        assert(range, `Missing regional choices for ${codePointLabel(point)}`);
        const name = `han-regional-${range[2].toString(16)}.woff2`;
        const font = create(readFileSync(new URL(name, directory)));
        const forms = ["ZHS ", "ZHT ", "ZHH ", "JAN ", "KOR "].map(language => {
            const {glyphs} = font.layout(String.fromCodePoint(point), ["locl"], "hani", language);
            assert(glyphs.length === 1 && glyphs[0].id !== 0, `Missing ${language} form of ${codePointLabel(point)}`);
            return glyphs[0].id;
        });
        assert.equal(new Set(forms).size, expected, `Localized forms lost for ${codePointLabel(point)}`);
    }
}

function assertNoRegressions(previous: PreviewCoverage, next: PreviewCoverage) {
    for (const [first, last, face] of previous.text) {
        for (let point = first; point <= last; point++) {
            if (!findRange(unicode.names, point) || findRange(unicode.invisible, point)) continue;
            const family = firstBundledFont(next, point);
            assert(family, `Bundled glyph removed for ${codePointLabel(point)}`);
            assert(previous.faceFamilies[face] === pixelFallbackFamily || family !== pixelFallbackFamily,
                `Outline glyph dropped to pixel fallback for ${codePointLabel(point)}`);
        }
    }
    for (const [first, last] of previous.emoji) {
        for (let point = first; point <= last; point++) {
            if (!findRange(unicode.emoji, point)) continue;
            assert(findRange(next.emoji, point), `Color artwork removed for ${codePointLabel(point)}`);
        }
    }
}

function describeQuery(coverage: PreviewCoverage, input: string) {
    const hex = /^(?:u\+|0x)([0-9a-f]{1,6})$/i.exec(input);
    const characters = Array.from(input);
    const single = characters.length === 1 || (characters.length === 2 && characters[1] === "\ufe0f");
    const codePoint = hex ? Number.parseInt(hex[1], 16) : single ? characters[0].codePointAt(0) : undefined;
    if (codePoint === undefined || codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) {
        throw new Error(`Expected a character or code point like U+1B002, got ${input}`);
    }
    const name = findRange(unicode.names, codePoint)?.[2].replace("*", codePointLabel(codePoint).slice(2)) ?? "";
    const family = firstBundledFont(coverage, codePoint);
    const emoji = findRange(coverage.emoji, codePoint);
    const annotation = (font: string | undefined) => font === pixelFallbackFamily ? "pixel-style fallback" : font ?? "no bundled glyph";
    if (findRange(unicode.invisible, codePoint)) {
        console.log(`${codePointLabel(codePoint)} ${name} · shown as an invisible-character label`);
        return true;
    }
    const preview = emoji ? `Noto Color Emoji artwork · Text font: ${annotation(family)}` : annotation(family);
    console.log(`${codePointLabel(codePoint)} ${name} · ${preview}`);
    return Boolean(family || emoji);
}

readStylesheet(stylesheet);
const coverage: PreviewCoverage = {faceFamilies, text: buildTextCoverage(), emoji: buildEmojiCoverage(), fittedWidths, fittedTiles};
assertCoverage(coverage);
assertRegionalVariants();
const radicalFont = create(readFileSync(new URL("../src/tools/unicode/fonts/han-radicals/radicals-4e00.woff2", import.meta.url)));
for (let point = 0x2f00; point < 0x2fd6; point++) {
    const radical = String.fromCodePoint(point).normalize("NFKC").codePointAt(0)!;
    assert(radicalFont.hasGlyphForCodePoint(radical), `Missing Kangxi radical ${codePointLabel(point)}`);
}
assert.deepEqual(fontCredits.flatMap(item => item.families).sort(), [...textFontFamilies, hanRegionalFamily, hanRadicalFamily].sort(),
    "Every bundled font must have a credit");
for (const item of fontCredits) {
    for (const notice of item.notices) {
        const url = new URL(`../public/licenses/${notice}`, import.meta.url);
        assert(readFileSync(url, "utf8").trim(), `Missing license notice for ${item.name}`);
    }
}
const args = process.argv.slice(2).filter(value => value !== "--");
const baseline = args.find(value => value.startsWith("--baseline="))?.slice("--baseline=".length);
if (baseline) assertNoRegressions(JSON.parse(readFileSync(baseline, "utf8")) as PreviewCoverage, coverage);
const serialized = JSON.stringify(coverage) + "\n";
if (args.includes("--update")) {
    if (existsSync(coveragePath)) {
        const previous = JSON.parse(readFileSync(coveragePath, "utf8")) as PreviewCoverage;
        assertNoRegressions(previous, coverage);
    }
    writeFileSync(coveragePath, serialized);
} else {
    const existing = readFileSync(coveragePath, "utf8").trimEnd();
    assert(existing === serialized.trimEnd(), "The preview manifest is stale. Run bun run update:unicode-fonts.");
}
console.log(`Unicode ${unicode.version} preview checks passed. Counts use bundled font files and artwork.`);
const text = summarize(coverage);
const emojiTotal = unicode.emoji.reduce((count, [first, last]) => count + last - first + 1, 0);
const emojiCovered = coverage.emoji.reduce((count, [first, last]) => count + last - first + 1, 0);
console.table({"Text glyphs": text.coverage, "Basic Emoji previews": {artwork: emojiCovered, missing: emojiTotal - emojiCovered}});
if (text.missingBlocks.size) {
    console.log("Largest gaps in bundled text coverage");
    for (const [block, {count, examples}] of [...text.missingBlocks.entries()].sort(([, a], [, b]) => b.count - a.count).slice(0, 5)) {
        console.log(`  ${block} — ${count.toLocaleString()} (${examples.map(codePointLabel).join(", ")})`);
    }
}
const queries = args.filter(value => !value.startsWith("--"));
const supported = queries.map(query => describeQuery(coverage, query)).every(Boolean);
if (!supported || (args.includes("--strict") && (text.coverage.missing || emojiCovered < emojiTotal))) process.exitCode = 1;
