import {strict as assert} from "node:assert";
import {existsSync, readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import data from "../src/tools/unicode/data/unicode.json";
import {hasUnicodeDetails, type UnicodeDetailsPack} from "../src/tools/unicode/unicodeDetails";
import {hanKeywordBucket, type KeywordIndex, type KeywordSource} from "../src/tools/unicode/unicodeKeywords";
import {createUnicodeSearch, type UnicodeData, type UnicodeScope} from "../src/tools/unicode/unicodeSearch";

const search = createUnicodeSearch(data as UnicodeData);
const directory = new URL("../src/tools/unicode/data/", import.meta.url);
const indexes = new Map<string, KeywordIndex>();
const locales = ["en", "es", "fr", "ru", "zh", "ar"];
const emojiPoints = new Set(data.emoji.flatMap(([first, last]) => Array.from({length: last - first + 1}, (_, i) => first + i)));

function load(id: string, required = true): KeywordIndex | undefined {
    if (!indexes.has(id)) {
        const compressed = id.startsWith("han-");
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
    const bucket = hanKeywordBucket(query);
    for (const id of ["kana", "emoji-" + locale, ...(locale === "en" ? [] : ["emoji-en"]), ...(bucket ? ["han-" + bucket] : [])]) {
        const index = load(id, !id.startsWith("han-"));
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
        ...Object.values(messages.detailFields),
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
assert(hasUnicodeDetails(expectTop("U+6C34", "\u6c34")));

console.log("Unicode keyword checks passed for glyph lookup, kana, Han, and all six emoji locales.");
