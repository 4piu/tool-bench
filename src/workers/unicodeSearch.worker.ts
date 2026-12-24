import dataUrl from "../tools/unicode/data/unicode.json?url";
import {hanKeywordBucket, type KeywordIndex, type KeywordSource} from "../tools/unicode/unicodeKeywords";
import type {UnicodeDetailsPack} from "../tools/unicode/unicodeDetails";
import {browseCategory, createUnicodeSearch, type UnicodeData, type UnicodeRequest, type UnicodeResponse, type UnicodeScope} from "../tools/unicode/unicodeSearch";

let searchPromise: Promise<ReturnType<typeof createUnicodeSearch>> | undefined;
let latestSearch = 0;
const keywordUrls = import.meta.glob<string>("../tools/unicode/data/keywords-*.json{,.gz}", {
    eager: true, import: "default", query: "?url&no-inline"
});
const detailUrls = import.meta.glob<string>("../tools/unicode/data/details-*.json.gz", {
    eager: true, import: "default", query: "?url&no-inline"
});
const detailPacks = new Map<string, Promise<UnicodeDetailsPack>>();
const keywordIndexes = new Map<string, KeywordIndex>();
const keywordLoads = new Map<string, Promise<KeywordIndex | undefined>>();
const failedKeywords = new Map<string, number>();

function readIndex(id: string) {
    const index = keywordIndexes.get(id);
    if (index && id.startsWith("han-")) {
        keywordIndexes.delete(id);
        keywordIndexes.set(id, index);
    }
    return index;
}

async function fetchData<T>(url: string, compressed: boolean): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
        const response = await fetch(url, {signal: controller.signal});
        if (!response.ok) throw new Error("Unicode metadata unavailable");
        if (!compressed) return await response.json() as T;
        const data = new Uint8Array(await response.arrayBuffer());
        const {gunzipSync, strFromU8} = await import("fflate");
        const payload = data[0] === 0x1f && data[1] === 0x8b ? gunzipSync(data) : data;
        return JSON.parse(strFromU8(payload)) as T;
    } finally {
        clearTimeout(timer);
    }
}

function loadIndex(id: string, url: string) {
    const pending = keywordLoads.get(id);
    if (pending) return pending;
    const request = fetchData<KeywordIndex>(url, id.startsWith("han-")).then(index => {
        keywordIndexes.set(id, index);
        failedKeywords.delete(id);
        const hanIndexes = [...keywordIndexes.keys()].filter(key => key.startsWith("han-"));
        if (hanIndexes.length > 3) keywordIndexes.delete(hanIndexes[0]);
        return index;
    }).catch(() => {
        failedKeywords.set(id, Date.now());
        return undefined;
    }).finally(() => keywordLoads.delete(id));
    keywordLoads.set(id, request);
    return request;
}

const annotationLanguage = (locale: string) =>
    /^(ar|es|fr|ru|zh)(?:-|$)/i.exec(locale)?.[1].toLowerCase() ?? "en";

async function detailsFor(id: string, codePoint: number) {
    const url = detailUrls[`../tools/unicode/data/details-${id}.json.gz`];
    if (!url) return undefined;
    const request = detailPacks.get(id) ?? fetchData<UnicodeDetailsPack>(url, true).catch(error => {
        if (detailPacks.get(id) === request) detailPacks.delete(id);
        throw error;
    });
    // Keep recently viewed packs without retaining every region of the Han dictionary.
    detailPacks.delete(id);
    detailPacks.set(id, request);
    if (detailPacks.size > 3) detailPacks.delete(detailPacks.keys().next().value!);
    return (await request)[codePoint];
}

function keywordIds(query: string, scope: UnicodeScope, locale = "en") {
    const ids: {id: string; fallback?: boolean}[] = [];
    const category = scope === "all" ? undefined : browseCategory(scope);
    if (scope === "all" || scope === "L" || scope === "script:Hiragana" || scope === "script:Katakana") ids.push({id: "kana"});
    if (!scope.startsWith("script:") && category !== "C" && category !== "Z" && category !== "M") {
        const language = annotationLanguage(locale);
        if (language !== "en") ids.push({id: `emoji-${language}`});
        ids.push({id: "emoji-en", fallback: language !== "en"});
    }
    if (scope === "all" || scope === "L" || scope === "script:Han") {
        const bucket = hanKeywordBucket(query);
        if (bucket) ids.push({id: `han-${bucket}`});
    }
    return ids;
}

const loadSearch = () => searchPromise ??= fetch(dataUrl)
    .then(response => {
        if (!response.ok) throw new Error(`Unicode data returned HTTP ${response.status}`);
        return response.json() as Promise<UnicodeData>;
    })
    .then(createUnicodeSearch)
    .catch(error => {
        searchPromise = undefined;
        throw error;
    });

void loadSearch().catch(() => {});

self.addEventListener("message", async ({data}: MessageEvent<UnicodeRequest & {id: number}>) => {
    const {id, kind} = data;
    if (kind === "search") latestSearch = id;
    let response: UnicodeResponse;
    try {
        const index = await loadSearch();
        switch (kind) {
            case "search": {
                const {query, offset, limit, scope, locale} = data;
                if (latestSearch !== id) return;
                const sources: KeywordSource[] = [];
                const pending: Promise<KeywordSource | undefined>[] = [];
                if (index.isKeywordSearch(query, scope)) {
                    for (const key of keywordIds(query, scope, locale)) {
                        const ready = readIndex(key.id);
                        const extension = key.id.startsWith("han-") ? ".json.gz" : ".json";
                        const url = keywordUrls[`../tools/unicode/data/keywords-${key.id}${extension}`];
                        if (ready) sources.push({...key, index: ready});
                        else if (url && Date.now() - (failedKeywords.get(key.id) ?? 0) > 5000) {
                            pending.push(loadIndex(key.id, url).then(index => index && {...key, index}));
                        }
                    }
                }
                if (pending.length) {
                    const partial: UnicodeResponse = {id, kind, pending: true, result: index.search(query, offset, limit, scope, sources)};
                    self.postMessage(partial);
                    for (const source of await Promise.all(pending)) {
                        if (source) sources.push(source);
                    }
                    if (latestSearch !== id) return;
                }
                response = {id, kind, result: index.search(query, offset, limit, scope, sources)};
                break;
            }
            case "browse":
                response = {id, kind, result: index.browse(data.scope, data.offset, data.limit)};
                break;
            case "locate":
                response = {id, kind, location: index.locate(data.codePoint, data.preferredScope)};
                break;
            case "details": {
                const {codePoint, locale} = data;
                const character = index.locate(codePoint, "all")?.character;
                const fields = index.aliasDetails(codePoint);
                if (character?.emoji) {
                    const language = annotationLanguage(locale);
                    const localized = await detailsFor(`emoji-${language}`, codePoint);
                    Object.assign(fields, localized ?? (language !== "en" ? await detailsFor("emoji-en", codePoint) : undefined));
                } else if (character?.script === "Hiragana" || character?.script === "Katakana") {
                    Object.assign(fields, await detailsFor("kana", codePoint));
                } else if (character) {
                    Object.assign(fields, await detailsFor(`han-${Math.floor(codePoint / 2048).toString(16)}`, codePoint));
                }
                response = {id, kind, fields};
                break;
            }
            case "counts":
                response = {id, kind, catalog: index.catalog};
                break;
        }
    } catch {
        response = {id, kind: "error"};
    }
    self.postMessage(response);
});
