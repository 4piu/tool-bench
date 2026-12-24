import coverage from "./data/details-coverage.json";
import {findRange, type UnicodeCharacter} from "./unicodeSearch";
import type {KeywordOrigin} from "./unicodeKeywords";

export const unicodeDetailFields = [
    "definition", "mandarin", "cantonese", "japanese", "japaneseOn", "japaneseKun",
    "korean", "koreanLatin", "koreanYale", "vietnamese", "hanRadical", "totalStrokes",
    "kana", "romanization", "transliterationSystem", "emojiName", "emojiKeywords",
    "aliases", "chartAliases", "entities", "keywords", "signDescription", "signFunction", "signReading", "signCatalog",
    "oraccName", "oraccReading", "oraccCatalog", "related"
] as const;

export type UnicodeDetailField = typeof unicodeDetailFields[number];
export type UnicodeDetails = Partial<Record<UnicodeDetailField, string[]>>;
export type UnicodeDetailsPack = Record<number, UnicodeDetails>;

export const detailOrigins: Partial<Record<UnicodeDetailField, KeywordOrigin>> = {
    definition: "unihan", mandarin: "unihan", cantonese: "unihan", japanese: "unihan", japaneseOn: "unihan",
    japaneseKun: "unihan", korean: "unihan", koreanLatin: "transliteration", koreanYale: "unihan",
    vietnamese: "unihan", hanRadical: "unihan", totalStrokes: "unihan",
    romanization: "transliteration", transliterationSystem: "transliteration", emojiName: "cldrEmoji", emojiKeywords: "cldrEmoji",
    aliases: "unicode", chartAliases: "namesList", related: "namesList", entities: "entities",
    signDescription: "unikemet", signFunction: "unikemet", signReading: "unikemet", signCatalog: "unikemet",
    oraccName: "oracc", oraccReading: "oracc", oraccCatalog: "oracc"
};

export const detailSourceLinks: Partial<Record<KeywordOrigin, string>> = {
    unihan: "https://www.unicode.org/reports/tr38/",
    transliteration: "https://cldr.unicode.org/index/cldr-spec/transliteration-guidelines",
    cldrEmoji: "https://www.unicode.org/cldr/charts/latest/annotations/index.html",
    unicode: "https://www.unicode.org/reports/tr44/#Name_Alias",
    namesList: "https://www.unicode.org/Public/18.0.0/ucd/NamesList.html",
    entities: "https://www.w3.org/TR/xml-entity-names/",
    unikemet: "https://www.unicode.org/reports/tr57/",
    oracc: "https://oracc.museum.upenn.edu/osl/signlist/"
};

const ranges = coverage as [first: number, last: number][];

export const hasUnicodeDetails = (character: UnicodeCharacter) =>
    Boolean(character.hasAliases || character.emoji || findRange(ranges, character.codePoint));
