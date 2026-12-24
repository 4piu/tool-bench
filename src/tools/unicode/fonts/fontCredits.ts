import {hanRadicalFamily, hanRegionalFamily, hanSansFallbackFamily, hanSansJapaneseFamily, pixelFallbackFamily} from "./fontStacks";
import outlineFontCredits from "./outline/credits.json";

export type FontCredit = {
    name: string;
    families: readonly string[];
    credit: string;
    license: string;
    notices: readonly string[];
};

const ofl = "SIL Open Font License 1.1";
const cc0 = "CC0 1.0 Universal";
const noto = "The Noto Project Authors";

export const fontCredits: readonly FontCredit[] = [
    {name: "Noto Sans", families: ["Noto Sans"], credit: noto, license: ofl, notices: ["noto-sans.txt"]},
    {name: "Noto Sans Symbols and Noto Sans Symbols 2", families: ["Noto Sans Symbols", "Noto Sans Symbols 2"],
        credit: noto, license: ofl, notices: ["noto-symbols.txt"]},
    {name: "Noto Serif Hentaigana", families: ["Noto Serif Hentaigana"], credit: noto, license: ofl, notices: ["noto-hentaigana.txt"]},
    {name: "Noto Sans JP", families: ["Noto Sans JP"], credit: "Google and Adobe", license: ofl, notices: ["noto-sans-jp.txt"]},
    {name: "Noto Sans CJK JP", families: [hanSansJapaneseFamily, hanRegionalFamily, hanRadicalFamily], credit: "Adobe and the Noto Project Authors",
        license: ofl, notices: ["noto-sans-cjk-han.txt", "noto-sans-cjk-regional.txt"]},
    {name: "Plangothic", families: [hanSansFallbackFamily], credit: "The Plangothic Project and upstream contributors",
        license: ofl, notices: ["plangothic.txt"]},
    {name: "Noto Serif Tangut", families: ["Noto Serif Tangut"], credit: noto, license: ofl, notices: ["noto-serif-tangut.txt"]},
    {name: "GlyphWiki Tangut outlines", families: ["ToolBench Tangut GlyphWiki"], credit: "GlyphWiki contributors",
        license: "GlyphWiki data license", notices: ["glyphwiki-tangut.txt"]},
    {name: "UniHieroglyphica", families: ["ToolBench Egyptian Hieroglyphs"], credit: "Regents of the University of California",
        license: ofl, notices: ["unihieroglyphica.txt"]},
    {name: "Noto Sans Cuneiform", families: ["Noto Sans Cuneiform"], credit: noto, license: ofl, notices: ["cuneiform.txt"]},
    {name: "PCSL", families: ["ToolBench Archaic Cuneiform"], credit: "Robin Leroy and Steve Tinney",
        license: cc0, notices: ["archaic-cuneiform.txt"]},
    {name: "Noto Sans Anatolian Hieroglyphs", families: ["Noto Sans Anatolian Hieroglyphs"], credit: noto,
        license: ofl, notices: ["anatolian.txt"]},
    {name: "Noto Sans Bamum", families: ["Noto Sans Bamum"], credit: noto, license: ofl, notices: ["bamum.txt"]},
    {name: "Sealie", families: ["Sealie"], credit: "Panorama Gothic contributors", license: ofl, notices: ["sealie.txt"]},
    ...outlineFontCredits,
    {name: "GNU Unifont and Unifont Upper", families: [pixelFallbackFamily], credit: "GNU Unifont contributors",
        license: ofl, notices: ["unifont.txt"]},
    {name: "Noto Emoji artwork", families: [], credit: "Google, Inc.", license: "Apache License 2.0", notices: ["noto-emoji-artwork.txt"]}
];
