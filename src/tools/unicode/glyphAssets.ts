import {emojiPackName} from "./previewCoverage";

type CacheEntry<T> = {promise: Promise<T>; value?: T};
type ArtworkPack = Record<string, string>;

const fontLoads = new Map<string, CacheEntry<boolean>>();
const artworkLoads = new Map<string, CacheEntry<ArtworkPack | null>>();
const thumbnailLoads = new Map<string, CacheEntry<string | null>>();
const artworkUrls = import.meta.glob<string>("./emoji/glyphs-*.json.gz", {
    eager: true, import: "default", query: "?url&no-inline"
});
const thumbnailUrls = import.meta.glob<string>("./emoji/thumbnails-*.webp", {
    eager: true, import: "default", query: "?url&no-inline"
});
const listeners = new Map<string, Set<() => void>>();

export function subscribeGlyphAsset(key: string, listener: () => void) {
    const observers = listeners.get(key) ?? new Set();
    observers.add(listener);
    listeners.set(key, observers);
    return () => {
        observers.delete(listener);
        if (!observers.size) listeners.delete(key);
    };
}

function loadOnce<T>(cache: Map<string, CacheEntry<T>>, key: string, fallback: T, load: () => Promise<T>, retry = false) {
    const pending = cache.get(key);
    if (pending && (!retry || pending.value !== fallback)) return pending.promise;
    const entry: CacheEntry<T> = {promise: new Promise<T>(resolve => {
        let timedOut = false;
        const timeout = window.setTimeout(() => {
            timedOut = true;
            resolve(fallback);
        }, 8000);
        void load().catch(() => fallback).then(value => {
            window.clearTimeout(timeout);
            if (timedOut && value !== fallback && cache.get(key) === entry) {
                entry.value = value;
                listeners.get(key)?.forEach(listener => listener());
            }
            resolve(value);
        });
    }).then(value => {
        entry.value = value;
        listeners.get(key)?.forEach(listener => listener());
        return value;
    })};
    cache.set(key, entry);
    if (retry) listeners.get(key)?.forEach(listener => listener());
    return entry.promise;
}

const unquote = (value: string) => value.trim().replace(/^["']|["']$/g, "");
const normalizedRange = (value: string) => (value || "U+0-10FFFF").replace(/\s/g, "").toLowerCase();

function retryUrl(value: string, base = document.baseURI) {
    const url = new URL(value, base);
    if (url.protocol === "https:" || url.protocol === "http:") url.searchParams.set("retry", String(Date.now()));
    return url.href;
}

function* fontRules(sheet: CSSStyleSheet): Generator<CSSFontFaceRule> {
    try {
        for (const rule of sheet.cssRules) {
            if (rule instanceof CSSImportRule && rule.styleSheet) yield* fontRules(rule.styleSheet);
            if (rule instanceof CSSFontFaceRule) yield rule;
        }
    } catch {
        // Stylesheets from another origin can be unreadable.
    }
}

async function retryFailedFaces(family: string, text: string) {
    const points = Array.from(text, character => character.codePointAt(0)!);
    const failed = new Map([...document.fonts].filter(face =>
        (face.status === "error" || face.status === "loading") && unquote(face.family) === family &&
        normalizedRange(face.unicodeRange).split(",").some(range => {
            const [first, last] = range.slice(2).split("-");
            const low = Number.parseInt(first.replace(/\?/g, "0"), 16);
            const high = Number.parseInt(last ?? first.replace(/\?/g, "f"), 16);
            return points.some(point => low <= point && point <= high);
        })).map(face => [normalizedRange(face.unicodeRange), face]));
    if (!failed.size) return false;

    const replacements: FontFace[] = [];
    for (const sheet of document.styleSheets) {
        for (const rule of fontRules(sheet)) {
            if (unquote(rule.style.getPropertyValue("font-family")) !== family) continue;
            const range = normalizedRange(rule.style.getPropertyValue("unicode-range"));
            const face = failed.get(range);
            if (!face) continue;
            failed.delete(range);
            const base = rule.parentStyleSheet?.href || document.baseURI;
            const src = rule.style.getPropertyValue("src").replace(/url\((["']?)(.*?)\1\)/g,
                (_, _quote: string, url: string) => `url(${JSON.stringify(retryUrl(url, base))})`);
            replacements.push(new FontFace(family, src, {unicodeRange: face.unicodeRange, weight: face.weight, style: face.style}));
        }
    }
    if (!replacements.length || failed.size) return false;
    for (const face of await Promise.all(replacements.map(font => font.load()))) document.fonts.add(face);
    return true;
}

export const glyphFontReady = (key: string) => fontLoads.get(key)?.value;

export function loadGlyphFont(key: string, family: string, glyph: string, retry = false) {
    return loadOnce(fontLoads, key, false, async () => {
        if (retry && await retryFailedFaces(family, glyph)) return true;
        const faces = await document.fonts.load(`400 16px ${JSON.stringify(family)}`, glyph);
        return faces.some(face => face.status === "loaded");
    }, retry);
}

export const emojiArtworkKey = (codePoint: number, large: boolean) => {
    const pack = emojiPackName(codePoint);
    return large ? pack : pack.replace("glyphs-", "thumbnails-").replace(".json.gz", ".webp");
};

export function emojiThumbnail(codePoint: number) {
    return thumbnailLoads.get(emojiArtworkKey(codePoint, false))?.value;
}

export function loadEmojiThumbnail(codePoint: number, retry = false) {
    const packName = emojiArtworkKey(codePoint, false);
    return loadOnce(thumbnailLoads, packName, null, async () => {
        const url = thumbnailUrls[`./emoji/${packName}`];
        if (!url) return null;
        const image = new Image();
        image.src = retry ? retryUrl(url) : url;
        await image.decode();
        return image.src;
    }, retry);
}

export function emojiArtwork(codePoint: number) {
    const pack = artworkLoads.get(emojiPackName(codePoint))?.value;
    return pack === undefined ? undefined : pack?.[codePoint] ?? null;
}

export function loadEmojiArtwork(codePoint: number, retry = false) {
    const packName = emojiPackName(codePoint);
    return loadOnce(artworkLoads, packName, null, async () => {
        const url = artworkUrls[`./emoji/${packName}`];
        if (!url) return null;
        const [response, {gunzipSync, strFromU8}] = await Promise.all([fetch(retry ? retryUrl(url) : url), import("fflate")]);
        if (!response.ok) return null;
        const source = new Uint8Array(await response.arrayBuffer());
        // Some static servers deliver the pack with Content-Encoding and fetch unpacks it.
        const payload = source[0] === 0x1f && source[1] === 0x8b ? gunzipSync(source) : source;
        return JSON.parse(strFromU8(payload)) as ArtworkPack;
    }, retry);
}
