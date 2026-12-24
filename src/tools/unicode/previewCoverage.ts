export type PreviewCoverage = {
    faceFamilies: string[];
    text: [first: number, last: number, face: number][];
    emoji: [first: number, last: number][];
    fittedWidths: Record<number, number>;
    fittedTiles: [first: number, last: number][];
};

export const emojiSheetColumns = 8;
export const emojiPackName = (codePoint: number) => `glyphs-${Math.floor(codePoint / emojiSheetColumns ** 2).toString(16)}.json.gz`;
