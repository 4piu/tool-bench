import coverage from "./data/details-coverage.json";
import {findRange, type UnicodeCharacter} from "./unicodeSearch";

export const unicodeDetailFields = [
    "definition", "mandarin", "cantonese", "japanese", "japaneseOn", "japaneseKun",
    "kana", "emojiName", "emojiKeywords", "aliases", "keywords"
] as const;

export type UnicodeDetails = Partial<Record<typeof unicodeDetailFields[number], string[]>>;
export type UnicodeDetailsPack = Record<number, UnicodeDetails>;

const ranges = coverage as [first: number, last: number][];

export const hasUnicodeDetails = (character: UnicodeCharacter) =>
    Boolean(character.hasAliases || character.emoji || findRange(ranges, character.codePoint));
