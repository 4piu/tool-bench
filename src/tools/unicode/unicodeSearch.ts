import {entityQuery, keywordHits, normalizeKeyword, type KeywordSource, type UnicodeKeywordMatch} from "./unicodeKeywords";
import type {UnicodeDetails} from "./unicodeDetails";

type Range = [first: number, last: number];
type NamedRange = [first: number, last: number, name: string, generalCategory: string];
type BrowseRange = [...NamedRange, offset: number];
type SearchRange = NamedRange | BrowseRange;
type SearchMatch = {range: SearchRange; rank: number; match?: UnicodeKeywordMatch};

export const unicodeCategories = ["S", "L", "emoji", "N", "P", "M", "Z", "C"] as const;
export type UnicodeCategory = typeof unicodeCategories[number];
export type UnicodeBrowseScope = UnicodeCategory | `script:${string}` | `type:${string}` | `block:${string}`
    | `emoji-group:${number}` | `emoji-subgroup:${number}` | HanShapeScope;
export type HanShapeScope = `han:${number}:${number}`;
export type HanShapes = [point: number, radicals: number[], strokes: number[]][];
export type UnicodeScope = UnicodeBrowseScope | "all";
export type UnicodeCatalog = {
    version: string;
    counts: Partial<Record<UnicodeBrowseScope, number>>;
    scripts: string[];
    scriptCodes: Record<string, string>;
    symbolBlocks: string[];
    emojiGroups: string[];
    emojiSubgroups: [group: number, name: string][];
};

export const isHanShapeScope = (scope: UnicodeScope): scope is HanShapeScope => scope.startsWith("han:");
export const hanShapeScope = (radical: number, strokes: number): UnicodeBrowseScope =>
    radical || strokes ? `han:${radical}:${strokes}` : "script:Han";
export const hanShapeValues = (scope: UnicodeBrowseScope) =>
    isHanShapeScope(scope) ? scope.slice(4).split(":").map(Number) as [number, number] : [0, 0] as const;

export function browseCategory(scope: UnicodeBrowseScope): UnicodeCategory {
    if (scope.startsWith("script:") || isHanShapeScope(scope)) return "L";
    if (scope.startsWith("type:")) return scope[5] as UnicodeCategory;
    if (scope.startsWith("block:")) return "S";
    if (scope.startsWith("emoji-")) return "emoji";
    return scope as UnicodeCategory;
}

export type UnicodeData = {
    version: string;
    names: NamedRange[];
    aliases: [codePoint: number, names: string[]][];
    blocks: [first: number, last: number, name: string][];
    ages: [first: number, last: number, version: string][];
    invisible: Range[];
    marks: Range[];
    scripts: [first: number, last: number, name: string][];
    scriptCodes: Record<string, string>;
    emoji: Range[];
    emojiVariation: number[];
    emojiGroups: string[];
    emojiSubgroups: [group: number, name: string][];
    emojiClassification: [first: number, last: number, group: number, subgroup: number][];
};

export type UnicodeCharacter = {
    codePoint: number;
    name: string;
    block: string;
    presentation: "glyph" | "invisible" | "combining";
    generalCategory?: string;
    age?: string;
    script?: string;
    emoji?: "default" | "variation";
    emojiStyle?: boolean;
    emojiGroup?: number;
    emojiSubgroup?: number;
    match?: UnicodeKeywordMatch;
    hasAliases?: boolean;
};

export type UnicodeLocation = {character: UnicodeCharacter; scope: UnicodeBrowseScope; index: number};
export type UnicodeRequest =
    | {kind: "search"; query: string; offset: number; limit: number; scope: UnicodeScope; locale?: string}
    | {kind: "browse"; scope: UnicodeBrowseScope; offset: number; limit: number}
    | {kind: "locate"; codePoint: number; preferredScope: UnicodeScope}
    | {kind: "details"; codePoint: number; locale: string}
    | {kind: "counts"};
export type UnicodeSearchResult = {characters: UnicodeCharacter[]; count: number};
export type UnicodeResponse = {id: number} & (
    | {kind: "search"; result: UnicodeSearchResult; pending?: boolean}
    | {kind: "browse"; result: UnicodeSearchResult}
    | {kind: "locate"; location: UnicodeLocation | undefined}
    | {kind: "details"; fields: UnicodeDetails}
    | {kind: "counts"; catalog: UnicodeCatalog}
    | {kind: "error"}
);

export const codePointLabel = (codePoint: number) =>
    `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;

export const characterText = (character: UnicodeCharacter, emojiStyle: boolean) =>
    String.fromCodePoint(character.codePoint) + (emojiStyle && character.emoji === "variation" ? "\ufe0f" : "");

const keywords: Record<number, string[]> = {
    0x00a0: ["nonbreaking space", "no break space"],
    0x00a9: ["copyright"],
    0x00b0: ["degree", "temperature"],
    0x00d7: ["times", "multiply"],
    0x00f7: ["divide", "division"],
    0x0301: ["combining acute"],
    0x2009: ["thin space"],
    0x2013: ["en dash", "short dash"],
    0x2014: ["em dash", "long dash"],
    0x2022: ["bullet point"],
    0x2026: ["three dots"],
    0x20ac: ["euro", "currency"],
    0x2122: ["trademark"],
    0x2190: ["left arrow"],
    0x2191: ["up arrow"],
    0x2192: ["right arrow"],
    0x2193: ["down arrow"],
    0x2194: ["horizontal arrow"],
    0x2195: ["vertical arrow"],
    0x2212: ["minus"],
    0x221e: ["infinity"],
    0x2260: ["not equal"],
    0x2611: ["checkbox", "box with a check mark"],
    0x2665: ["heart"],
    0x2713: ["check mark", "tick", "checkmark"],
    0x2714: ["check mark", "checkmark", "heavy tick", "bold tick"],
    0x2764: ["heart", "red heart", "love"],
    0x1f600: ["smile", "happy face"],
    0x1f642: ["smile"]
};

const normalize = normalizeKeyword;

export function findRange<T extends [number, number, ...unknown[]]>(ranges: T[], codePoint: number) {
    let low = 0;
    let high = ranges.length - 1;
    while (low <= high) {
        const middle = low + Math.floor((high - low) / 2);
        const row = ranges[middle];
        if (codePoint < row[0]) high = middle - 1;
        else if (codePoint > row[1]) low = middle + 1;
        else return row;
    }
    return undefined;
}

function exactCodePoint(raw: string) {
    // Try the untrimmed glyph so spaces and other invisible characters remain searchable.
    const characters = Array.from(raw);
    if (characters.length === 1) return characters[0].codePointAt(0);
    const trimmed = raw.trim();
    const hex = /^(?:u\+|0x)([\da-f]{1,6})$/i.exec(trimmed);
    if (hex) return Number.parseInt(hex[1], 16);
    const trimmedCharacters = Array.from(trimmed);
    if (trimmedCharacters.length === 2 && trimmedCharacters[1] === "\ufe0f") {
        return trimmedCharacters[0].codePointAt(0);
    }
    const composed = Array.from(trimmed.normalize("NFC"));
    return composed.length === 1 ? composed[0].codePointAt(0) : undefined;
}

function intersectRanges<T extends [number, number, ...unknown[]]>(
    names: NamedRange[], overlays: T[], add: (range: NamedRange, overlay: T) => void
) {
    let name = 0;
    let overlay = 0;
    while (name < names.length && overlay < overlays.length) {
        const range = names[name];
        const other = overlays[overlay];
        const first = Math.max(range[0], other[0]);
        const last = Math.min(range[1], other[1]);
        if (first <= last) add([first, last, range[2], range[3]], other);
        if (range[1] <= other[1]) name++;
        if (other[1] <= range[1]) overlay++;
    }
}

export function createUnicodeSearch(data: UnicodeData) {
    let hanShapes: HanShapes | undefined;
    let shapeIndex: {scope: HanShapeScope; ranges: BrowseRange[]; count: number} | undefined;
    const aliases = new Map(data.aliases);
    const emojiVariation = new Set(data.emojiVariation);
    const scopes = new Map<UnicodeBrowseScope, BrowseRange[]>();
    const counts: UnicodeCatalog["counts"] = {};
    function addRange(scope: UnicodeBrowseScope, range: NamedRange) {
        let ranges = scopes.get(scope);
        if (!ranges) scopes.set(scope, ranges = []);
        const offset = counts[scope] ?? 0;
        ranges.push([...range, offset]);
        counts[scope] = offset + range[1] - range[0] + 1;
    }

    for (const range of data.names) {
        const generalCategory = range[3];
        addRange(generalCategory[0] as UnicodeCategory, range);
        if (generalCategory[0] !== "L") addRange(`type:${generalCategory}`, range);
    }

    const namedRanges = (group: UnicodeCategory): NamedRange[] =>
        (scopes.get(group) ?? []).map(([first, last, name, category]) => [first, last, name, category]);
    const scripts = new Set<string>();
    intersectRanges(namedRanges("L"), data.scripts, (range, [, , script]) => {
        scripts.add(script);
        addRange(`script:${script}`, range);
    });
    const symbolBlocks = new Set<string>();
    intersectRanges(namedRanges("S"), data.blocks, (range, [, , block]) => {
        symbolBlocks.add(block);
        addRange(`block:${block}`, range);
    });
    intersectRanges(data.names, data.emoji, range => addRange("emoji", range));
    intersectRanges(data.names, data.emojiClassification, (range, [, , group, subgroup]) => {
        addRange(`emoji-group:${group}`, range);
        addRange(`emoji-subgroup:${subgroup}`, range);
    });

    const catalog: UnicodeCatalog = {
        version: data.version,
        counts,
        scripts: [...scripts],
        scriptCodes: data.scriptCodes,
        symbolBlocks: [...symbolBlocks],
        emojiGroups: data.emojiGroups,
        emojiSubgroups: data.emojiSubgroups
    };

    const makeSearchIndex = (ranges: SearchRange[]) => ranges.map(range => {
        const [first, , name] = range;
        const normalizedName = normalize(name);
        const alternateNames = [...(aliases.get(first) ?? []), ...(keywords[first] ?? [])]
            .map(text => ({text, key: normalize(text)}));
        return {range, normalizedName, alternateNames, searchable: [normalizedName, ...alternateNames.map(alias => alias.key)].join(" ")};
    });
    const scopedSearchIndexes = new Map<UnicodeScope, ReturnType<typeof makeSearchIndex>>();
    let lastQuery = "";
    let lastScope: UnicodeScope = "all";
    let lastMatches: SearchMatch[] = [];
    let lastCount = 0;
    let lastSources = "";

    function browseIndex(scope: UnicodeBrowseScope) {
        if (!isHanShapeScope(scope)) return {ranges: scopes.get(scope) ?? [], count: counts[scope] ?? 0};
        if (shapeIndex?.scope === scope) return shapeIndex;
        if (shapeIndex) scopedSearchIndexes.delete(shapeIndex.scope);
        const [radical, strokes] = hanShapeValues(scope);
        const ranges: BrowseRange[] = [];
        const hanRanges = scopes.get("script:Han") ?? [];
        let count = 0;
        for (const [point, candidates, totals] of hanShapes ?? []) {
            if (radical && !candidates.includes(radical) || strokes && !totals.includes(strokes)) continue;
            const range = findRange(hanRanges, point);
            if (!range) continue;
            const previous = ranges[ranges.length - 1];
            if (previous?.[1] === point - 1 && previous[2] === range[2] && previous[3] === range[3]) previous[1] = point;
            else ranges.push([point, point, range[2], range[3], count]);
            count++;
        }
        return shapeIndex = {scope, ranges, count};
    }

    function setHanShapes(data: HanShapes) {
        hanShapes = data;
        if (shapeIndex) scopedSearchIndexes.delete(shapeIndex.scope);
        shapeIndex = undefined;
        lastQuery = "";
    }

    function describe(codePoint: number, range: NamedRange | BrowseRange): UnicodeCharacter {
        const hex = codePointLabel(codePoint).slice(2);
        const emojiClassification = findRange(data.emojiClassification, codePoint);
        return {
            codePoint,
            name: range[2].replace("*", hex),
            hasAliases: aliases.has(codePoint) || Boolean(keywords[codePoint]),
            generalCategory: range[3],
            age: findRange(data.ages, codePoint)?.[2],
            script: range[3][0] === "L" ? findRange(data.scripts, codePoint)?.[2] : undefined,
            emoji: emojiVariation.has(codePoint) ? "variation" : findRange(data.emoji, codePoint) ? "default" : undefined,
            emojiGroup: emojiClassification?.[2],
            emojiSubgroup: emojiClassification?.[3],
            block: findRange(data.blocks, codePoint)?.[2] ?? "",
            presentation: findRange(data.invisible, codePoint) ? "invisible"
                : findRange(data.marks, codePoint) ? "combining" : "glyph"
        };
    }

    function matchKeyword(query: string, scope: UnicodeScope, sources: readonly KeywordSource[], sourceKey: string, entity?: string) {
        const ranges: SearchRange[] = scope === "all" ? data.names : browseIndex(scope).ranges;
        const supplemental = keywordHits(query, sources, entity);
        let index = scopedSearchIndexes.get(scope);
        if (!entity && !index) {
            index = makeSearchIndex(ranges);
            scopedSearchIndexes.set(scope, index);
        }
        const words = query.split(" ");
        const ranked: SearchMatch[] = [];
        const canonical: SearchRange[] = [];
        let count = 0;
        for (const {range, normalizedName, alternateNames, searchable} of entity ? [] : index ?? []) {
            if (!words.every(word => searchable.includes(word))) continue;
            const exactAlias = alternateNames.find(name => name.key === query);
            const prefixAlias = alternateNames.find(name => name.key.startsWith(query + " "));
            const rank = normalizedName === query ? 0
                : exactAlias ? 1
                : normalizedName.startsWith(query + " ") ? 4
                : prefixAlias ? 5
                : searchable.includes(query) ? 7 : 8.5;
            const extra = range[0] === range[1] ? supplemental.get(range[0]) : undefined;
            const alias = rank === 1 ? exactAlias : rank === 5 ? prefixAlias : undefined;
            ranked.push(extra && extra.rank <= rank ? {range, rank: extra.rank, match: extra.match}
                : {range, rank, match: alias && {text: alias.text, origin: "unicode", kind: "alias"}});
            canonical.push(range);
            count += range[1] - range[0] + 1;
        }
        for (const {point, rank, match} of supplemental.values()) {
            if (findRange(canonical, point)) continue;
            const range = findRange(ranges, point);
            if (!range) continue;
            ranked.push({range: [point, point, range[2], range[3]], rank, match});
            count++;
        }
        lastQuery = query;
        lastScope = scope;
        lastSources = sourceKey;
        lastCount = count;
        lastMatches = ranked.sort((left, right) => left.rank - right.rank || left.range[0] - right.range[0]);
    }

    function exactMatch(raw: string, query: string, scope: UnicodeScope) {
        let exact = exactCodePoint(raw);
        // Some names are stored as ranges with a code-point suffix, such as CJK UNIFIED IDEOGRAPH-4E00.
        if (exact === undefined) {
            const suffix = / ([\da-f]{4,6})$/.exec(query);
            if (suffix) {
                const candidate = Number.parseInt(suffix[1], 16);
                const range = findRange(data.names, candidate);
                if (range?.[2].includes("*") && normalize(describe(candidate, range).name) === query) exact = candidate;
            }
        }
        if (exact !== undefined) {
            const range = scope === "all" ? findRange(data.names, exact) : findRange(browseIndex(scope).ranges, exact);
            // An out-of-scope letter can be a reading in the chosen writing system.
            if (!range && (scope.startsWith("script:") || isHanShapeScope(scope)) &&
                /^\p{L}$/u.test(raw.trim())) return undefined;
            return {point: exact, range};
        }
    }

    function search(raw: string, offset: number, limit: number, scope: UnicodeScope, sources: readonly KeywordSource[] = []): UnicodeSearchResult {
        const query = normalize(raw);
        const exact = exactMatch(raw, query, scope);
        if (exact) {
            if (!exact.range) return {characters: [], count: 0};
            const character = describe(exact.point, exact.range);
            if (character.emoji === "variation" && raw.trim().endsWith("\ufe0f")) character.emojiStyle = true;
            return {characters: offset === 0 ? [character] : [], count: 1};
        }

        if (!query) return {characters: [], count: 0};
        const entity = entityQuery(raw);
        const sourceKey = [entity, ...sources.map(source => `${source.id}:${source.fallback ? 1 : 0}`)].join(",");
        if (query !== lastQuery || scope !== lastScope || sourceKey !== lastSources) matchKeyword(query, scope, sources, sourceKey, entity);

        const characters: UnicodeCharacter[] = [];
        for (const {range, match} of lastMatches) {
            const [first, last] = range;
            const length = last - first + 1;
            if (offset >= length) {
                offset -= length;
                continue;
            }
            for (let code = first + offset; code <= last && characters.length < limit; code++) {
                const character = describe(code, range);
                characters.push(match ? {...character, match, emojiStyle: match.kind === "emoji" || undefined} : character);
            }
            if (characters.length === limit) break;
            offset = 0;
        }
        return {characters, count: lastCount};
    }

    function browse(scope: UnicodeBrowseScope, offset: number, limit: number): UnicodeSearchResult {
        const {ranges, count} = browseIndex(scope);
        const characters: UnicodeCharacter[] = [];
        if (offset >= count) return {characters, count};
        let firstRange = 0;
        let lastRange = ranges.length - 1;
        while (firstRange < lastRange) {
            const middle = Math.ceil((firstRange + lastRange) / 2);
            if (ranges[middle][4] <= offset) firstRange = middle;
            else lastRange = middle - 1;
        }
        for (let index = firstRange; index < ranges.length && characters.length < limit; index++) {
            const range = ranges[index];
            const [first, last, , , start] = range;
            for (let code = first + Math.max(0, offset - start); code <= last && characters.length < limit; code++) {
                characters.push(describe(code, range));
            }
        }
        return {characters, count};
    }

    function locate(codePoint: number, preferredScope: UnicodeScope): UnicodeLocation | undefined {
        const range = findRange(data.names, codePoint);
        if (!range) return undefined;
        const category = range[3][0] as UnicodeCategory;
        const character = describe(codePoint, range);
        let scope: UnicodeBrowseScope = category;
        if (preferredScope !== "all") {
            if (findRange(browseIndex(preferredScope).ranges, codePoint)) scope = preferredScope;
            else if (browseCategory(preferredScope) === "emoji" && character.emoji) scope = "emoji";
            else if ((preferredScope.startsWith("script:") || isHanShapeScope(preferredScope)) && character.script) scope = `script:${character.script}`;
        }
        const browseRange = findRange(browseIndex(scope).ranges, codePoint)!;
        return {character, scope, index: browseRange[4] + codePoint - browseRange[0]};
    }

    const isKeywordSearch = (raw: string, scope: UnicodeScope) => {
        const query = normalize(raw);
        return Boolean(query) && !exactMatch(raw, query, scope);
    };
    const aliasDetails = (point: number): UnicodeDetails => ({aliases: aliases.get(point), keywords: keywords[point]});

    return {search, browse, locate, catalog, isKeywordSearch, aliasDetails, setHanShapes};
}
