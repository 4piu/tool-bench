import outlineFontCredits from "./outline/credits.json";

export const pixelFallbackFamily = "ToolBench Unicode Fallback";
export const hanRegionalFamily = "ToolBench Han Regional";
export const hanRadicalFamily = "ToolBench Han Radicals";
export const hanSansJapaneseFamily = "ToolBench Han Sans JP";
export const hanSansFallbackFamily = "ToolBench Han Sans";

export const textFontFamilies = [
    "Noto Sans Symbols 2", "Noto Sans Symbols", "Noto Sans", "Noto Serif Hentaigana",
    hanSansJapaneseFamily, hanSansFallbackFamily, "Noto Sans JP", "Noto Serif Tangut", "ToolBench Egyptian Hieroglyphs",
    "Noto Sans Cuneiform", "Noto Sans Anatolian Hieroglyphs", "Noto Sans Bamum", "Sealie",
    "ToolBench Tangut GlyphWiki", "ToolBench Archaic Cuneiform",
    ...outlineFontCredits.flatMap(({families}) => families), pixelFallbackFamily
];
