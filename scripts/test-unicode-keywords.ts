import {strict as assert} from "node:assert";
import {existsSync, readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import data from "../src/tools/unicode/data/unicode.json";
import {hasUnicodeDetails, type UnicodeDetailsPack} from "../src/tools/unicode/unicodeDetails";
import {keywordBucket, type KeywordIndex, type KeywordSource} from "../src/tools/unicode/unicodeKeywords";
import {createUnicodeSearch, hanShapeScope, type HanShapes, type UnicodeData, type UnicodeScope} from "../src/tools/unicode/unicodeSearch";

const search = createUnicodeSearch(data as UnicodeData);
const directory = new URL("../src/tools/unicode/data/", import.meta.url);
const indexes = new Map<string, KeywordIndex>();
const locales = ["en", "es", "fr", "ru", "zh", "ar"];
const emojiPoints = new Set(data.emoji.flatMap(([first, last]) => Array.from({length: last - first + 1}, (_, i) => first + i)));

function load(id: string, required = true): KeywordIndex | undefined {
    if (!indexes.has(id)) {
        const compressed = /^(han|reference|romanization)-/.test(id);
        const path = new URL("keywords-" + id + (compressed ? ".json.gz" : ".json"), directory);
        if (!required && !existsSync(path)) return undefined;
        const bytes = readFileSync(path);
        const text = (compressed ? gunzipSync(bytes) : bytes).toString("utf8");
        indexes.set(id, JSON.parse(text) as KeywordIndex);
    }
    return indexes.get(id);
}

function sourcesFor(query: string, locale = "en") {
    const sources: KeywordSource[] = [];
    const bucket = keywordBucket(query);
    for (const id of ["kana", "emoji-" + locale, ...(locale === "en" ? [] : ["emoji-en"]),
        ...(bucket ? ["han-" + bucket, "reference-" + bucket, "romanization-" + bucket] : [])]) {
        const index = load(id, !/^(han|reference|romanization)-/.test(id));
        if (index) sources.push({id, index, fallback: id === "emoji-en" && locale !== "en"});
    }
    return sources;
}

function expectTop(query: string, expected: string, scope: UnicodeScope = "all", locale = "en", limit = 8) {
    const result = search.search(query, 0, limit, scope, sourcesFor(query, locale));
    const point = expected.codePointAt(0);
    const match = result.characters.find(item => item.codePoint === point);
    assert(match, 'Expected ' + expected + ' for "' + query + '"; got ' +
        result.characters.map(({codePoint}) => String.fromCodePoint(codePoint)).join(" "));
    assert.equal(new Set(result.characters.map(item => item.codePoint)).size, result.characters.length, query + " duplicates");
    return match;
}

for (const locale of locales) {
    const entries = load("emoji-" + locale)!.rows;
    assert.deepEqual(new Set(entries.map(([point]) => point)), emojiPoints, "CLDR Basic Emoji coverage in " + locale);
    const messages = JSON.parse(readFileSync(new URL(`../src/locales/${locale}.json`, import.meta.url), "utf8")).unicode;
    assert(messages.placeholder.includes("han4") && messages.placeholder.includes("love"), "Search examples in " + locale);
    const labels = [messages.hanGlyphRegion, ...Object.values(messages.hanRegions), messages.previewUnavailable,
        messages.retryPreview, messages.searching, messages.copyCodePoint, messages.details, messages.fontCredits.regionalHan,
        messages.dataVersion, messages.addedInVersion,
        messages.sources, messages.allRadicals, messages.anyStrokeCount,
        ...Object.values(messages.detailFields), ...Object.values(messages.searchSources),
        ...Object.values(messages.fontCredits)];
    assert(labels.every(label => typeof label === "string" && !/[?\uFFFD]/u.test(label)), "UTF-8 labels in " + locale);
}
assert.equal(expectTop("laugh", "😂", "emoji").match?.kind, "emoji");
assert.equal(search.catalog.version, data.version);
assert.equal(expectTop("U+0041", "A").age, "1.1");
assert.equal(expectTop("U+1F600", "😀").age, "6.1");
assert.equal(expectTop("U+18E00", "\u{18e00}").age, "18.0");
assert.equal(expectTop("birthday", "🥳", "emoji", "fr").match?.kind, "emoji");
expectTop("anniversaire", "🎂", "emoji", "fr");
expectTop("生日", "🎂", "emoji", "zh");
expectTop("عيد ميلاد", "🎂", "emoji", "ar");
expectTop("10", "🔟", "emoji");
expectTop("shi", "し", "script:Hiragana", "en", 1);
expectTop("si", "シ", "script:Katakana", "en", 1);
expectTop("small tsu", "っ", "script:Hiragana", "en", 1);
expectTop("hiragana shi", "し", "all", "en", 1);
expectTop("a", "あ", "script:Hiragana", "en", 1);
expectTop("shi", "し", "all", "en", 2);

for (const query of ["water", "shuǐ", "shui3", "みず", "mizu", "seoi2"]) {
    const match = expectTop(query, "水", "script:Han");
    assert.equal(match.match?.kind, query === "water" ? "definition" : "reading", query);
}
expectTop("water", "水");
assert.equal(expectTop("han4", "悍").match?.kind, "reading");
expectTop("love", "❤");
expectTop("mountain", "山", "script:Han");
expectTop("right arrow", "→", "all", "en", 1);
expectTop("U+6C34", "水", "all", "en", 1);
expectTop("CJK UNIFIED IDEOGRAPH-6C34", "水", "all", "en", 1);
assert.equal(expectTop("❤️", "❤", "all", "en", 1).emojiStyle, true);
expectTop("か\u3099", "が", "script:Hiragana", "en", 1);
assert.equal(search.search("A", 0, 8, "all", sourcesFor("A")).count, 1);
assert(!search.isKeywordSearch("U+6C34", "all"));
assert(!search.isKeywordSearch("\u6c34", "all"));
assert(search.isKeywordSearch("&Lt;", "all"));
assert.equal(expectTop("octothorpe", "#", "all", "en", 1).match?.origin, "namesList");
assert.equal(expectTop("&le;", "\u2264", "all", "en", 1).match?.origin, "entities");
expectTop("&Lt;", "\u226a", "all", "en", 1);
expectTop("&LT;", "<", "all", "en", 1);
assert.equal(search.search("&NotEqualTilde;", 0, 8, "all", sourcesFor("&NotEqualTilde;")).count, 0);
assert.equal(expectTop("A001", "\u{13000}", "script:Egyptian_Hieroglyphs", "en", 1).match?.origin, "unikemet");
assert.equal(expectTop("woman seated both knees up with covered legs and arms", "\u{13050}", "script:Egyptian_Hieroglyphs", "en", 8).match?.kind, "signDescription");
assert.equal(expectTop("lAk795", "\u{12000}", "script:Cuneiform", "en", 1).match?.origin, "oracc");
assert.equal(expectTop("shch", "\u0449", "script:Cyrillic").match?.origin, "transliteration");
assert.equal(expectTop("ka", "\u0915", "script:Devanagari").match?.origin, "transliteration");
for (const query of ["\uc218", "swu", "thuy"]) expectTop(query, "\u6c34", "script:Han", "en", 30);

const query = "water";
const sources = sourcesFor(query);
const first = search.search(query, 0, 8, "all", sources);
const second = search.search(query, 8, 8, "all", sources);
assert.equal(first.count, second.count);
assert(first.characters.every(({codePoint}) => !second.characters.some(item => item.codePoint === codePoint)));
assert(!search.search("water", 0, 40, "emoji", sources).characters.some(item => item.codePoint === 0x6c34));

const readDetails = (pack: string): UnicodeDetailsPack =>
    JSON.parse(gunzipSync(readFileSync(new URL(`details-${pack}.json.gz`, directory))).toString("utf8")) as UnicodeDetailsPack;
const water = readDetails(`han-${Math.floor(0x6c34 / 2048).toString(16)}`)[0x6c34];
assert(water.definition?.[0].startsWith("water"));
assert(water.mandarin?.some(reading => reading.normalize("NFD").startsWith("shui")));
assert(water.japanese?.includes("\u307f\u305a"));
assert.deepEqual(readDetails("kana")[0x3057].kana, ["shi", "si"]);
assert(readDetails("emoji-fr")[0x1f382].emojiName?.[0].includes("anniversaire"));
assert.deepEqual(water.korean, ["\uc218"]);
assert.deepEqual(water.koreanLatin, ["su"]);
assert.deepEqual(water.koreanYale, ["swu"]);
assert.deepEqual(water.vietnamese, ["thu\u1ef7"]);
assert.deepEqual(water.totalStrokes, ["4"]);
assert(readDetails("reference-0")[0x23].related?.includes("U+266F"));
assert(readDetails("reference-0")[0x0449].transliterationSystem?.includes("Russian-Latin/BGN"));
assert(readDetails("reference-26")[0x13000].signCatalog?.includes("A1"));
assert(hasUnicodeDetails(expectTop("U+0023", "#")));
assert(hasUnicodeDetails(expectTop("U+6C34", "\u6c34")));

const hanShapes = JSON.parse(gunzipSync(readFileSync(new URL("details-han-browse.json.gz", directory))).toString("utf8")) as HanShapes;
search.setHanShapes(hanShapes);
const shapeScope = hanShapeScope(85, 4);
assert.equal(shapeScope, "han:85:4");
const located = search.locate(0x6c34, shapeScope);
assert(located?.scope === shapeScope);
assert.equal(search.browse(shapeScope, located.index, 1).characters[0]?.codePoint, 0x6c34);
expectTop("su", "\u6c34", shapeScope, "en", 1);
expectTop("U+6C34", "\u6c34", shapeScope, "en", 1);
assert.equal(search.search("U+51B0", 0, 8, shapeScope).count, 0);
assert.equal(search.locate(0x51b0, shapeScope)?.scope, "script:Han");
assert(search.browse(hanShapeScope(0, 4), 0, 0).count > search.browse(shapeScope, 0, 0).count);

console.log("Unicode keyword checks passed for exact lookup, chart aliases, entities, historical signs, transliterations, Han filters, and six emoji locales.");
