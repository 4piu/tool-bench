export type KeywordKind = "emoji" | "reading" | "definition";
export type UnicodeKeywordMatch = {text: string; kind: KeywordKind};

export type KeywordIndex = {
    rows: [point: number, label: string, kind: KeywordKind, priority: number][];
    terms: [term: string, rows: number[]][];
};

export type KeywordSource = {id: string; index: KeywordIndex; fallback?: boolean};
export type KeywordHit = {point: number; rank: number; match: UnicodeKeywordMatch};

export function normalizeKeyword(value: string) {
    return value.normalize("NFKC").toLowerCase()
        .replace(/\p{Script=Latin}\p{M}*/gu, letter => letter.normalize("NFD").replace(/\p{M}/gu, ""))
        .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim();
}

export function hanKeywordBucket(query: string) {
    const longest = normalizeKeyword(query).split(" ").reduce((left, right) => right.length > left.length ? right : left, "");
    const initial = longest[0];
    if (!initial) return undefined;
    if (/^[a-z]$/.test(initial)) {
        const next = longest[1];
        const group = next && /^[a-z]$/.test(next) ? Math.floor((next.charCodeAt(0) - 97) / 7) : 4;
        return initial + "-" + group;
    }
    const point = initial.charCodeAt(0);
    return 0x3040 <= point && point <= 0x30ff ? "kana-" + Math.floor(point / 16).toString(16) : "other";
}

function lowerBound(terms: KeywordIndex["terms"], key: string) {
    let low = 0;
    let high = terms.length;
    while (low < high) {
        const middle = (low + high) >>> 1;
        if (terms[middle][0] < key) low = middle + 1;
        else high = middle;
    }
    return low;
}

function postings(terms: KeywordIndex["terms"], key: string, prefix: boolean) {
    const result = new Set<number>();
    for (let index = lowerBound(terms, key); index < terms.length; index++) {
        const [term, rows] = terms[index];
        if (term !== key && (!prefix || !term.startsWith(key))) break;
        for (const row of rows) result.add(row);
    }
    return result;
}

export function keywordHits(query: string, sources: readonly KeywordSource[]) {
    const hits = new Map<number, KeywordHit>();
    // Completed words match as typed. The last word can still be a prefix.
    const words = query.split(" ");
    for (const {id, index: {rows, terms}, fallback} of sources) {
        const relevant = words.map((word, i) => postings(terms, word, i === words.length - 1 && word.length >= 2))
            .sort((left, right) => left.size - right.size);
        if (!relevant[0].size) continue;
        const exact = postings(terms, query, false);
        for (const row of relevant[0]) {
            if (!relevant.every(entries => entries.has(row))) continue;
            const [point, text, kind, priority] = rows[row];
            const label = normalizeKeyword(text);
            let rank = 8;
            if (id === "kana" && exact.has(row)) rank = label === query ? 1 : 1.25;
            else if (kind === "emoji") rank = label === query ? 1 : label.startsWith(query + " ") ? 2 : exact.has(row) ? 3 : 7.5;
            else if (kind === "reading" && exact.has(row)) rank = 2 + priority * 0.25;
            else if (kind === "definition" && normalizeKeyword(text.split(/[;,]/, 1)[0]) === query) rank = 2 + priority * 0.25;
            else if (kind === "definition" && exact.has(row)) rank = 5.5 + priority * 0.25;
            if (fallback) rank += 0.125;
            if ((hits.get(point)?.rank ?? Infinity) > rank) hits.set(point, {point, rank, match: {kind, text}});
        }
    }
    return hits;
}
