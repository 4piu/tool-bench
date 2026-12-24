import React from "react";
import CheckIcon from "@mui/icons-material/Check";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutlined";
import SearchIcon from "@mui/icons-material/Search";
import {
    Box, Button, ButtonGroup, ClickAwayListener, FormControlLabel, IconButton, InputAdornment, Paper, Popper,
    Radio, RadioGroup, Stack, Tab, Tabs, TextField, Tooltip, Typography
} from "@mui/material";
import {useTranslation} from "react-i18next";
import UnicodeSearchWorker from "../../workers/unicodeSearch.worker?worker";
import {copyText} from "../shared/browser";
import {useLocalStorageState} from "../shared/hooks";
import {ToolSurface} from "../shared/ToolScaffold";
import {UnicodeBrowseFilters} from "./UnicodeBrowseFilters";
import {UnicodeCharacterDetails} from "./UnicodeCharacterDetails";
import {UnicodeDictionaryGrid, type SendUnicodeRequest} from "./UnicodeDictionaryGrid";
import {UnicodeFontCredits} from "./UnicodeFontCredits";
import {UnicodeGlyph} from "./UnicodeGlyph";
import {UnicodeHanStyle} from "./UnicodeHanStyle";
import {findHanRegionalRange, hanRegions, type HanRegion} from "./hanRegional";
import {hasUnicodeDetails} from "./unicodeDetails";
import {UnicodeName, useUnicodeNames} from "./UnicodeName";
import {
    browseCategory, characterText, codePointLabel, isHanShapeScope, unicodeCategories,
    type UnicodeBrowseScope, type UnicodeCatalog, type UnicodeCategory, type UnicodeCharacter,
    type UnicodeResponse, type UnicodeScope, type UnicodeSearchResult
} from "./unicodeSearch";

const suggestions: UnicodeCharacter[] = [
    {codePoint: 0x2192, name: "RIGHTWARDS ARROW", block: "Arrows", presentation: "glyph", generalCategory: "Sm"},
    {codePoint: 0x2713, name: "CHECK MARK", block: "Dingbats", presentation: "glyph", generalCategory: "So"},
    {codePoint: 0x00b0, name: "DEGREE SIGN", block: "Latin-1 Supplement", presentation: "glyph", generalCategory: "So"},
    {codePoint: 0x00b1, name: "PLUS-MINUS SIGN", block: "Latin-1 Supplement", presentation: "glyph", generalCategory: "Sm"},
    {codePoint: 0x2014, name: "EM DASH", block: "General Punctuation", presentation: "glyph", generalCategory: "Pd"},
    {codePoint: 0x2026, name: "HORIZONTAL ELLIPSIS", block: "General Punctuation", presentation: "glyph", generalCategory: "Po"},
    {codePoint: 0x00d7, name: "MULTIPLICATION SIGN", block: "Latin-1 Supplement", presentation: "glyph", generalCategory: "Sm"},
    {codePoint: 0x20ac, name: "EURO SIGN", block: "Currency Symbols", presentation: "glyph", generalCategory: "Sc"}
];
const emojiSuggestions: UnicodeCharacter[] = [
    {codePoint: 0x1f600, name: "GRINNING FACE", block: "Emoticons", presentation: "glyph", generalCategory: "So", emoji: "default"},
    {codePoint: 0x2764, name: "HEAVY BLACK HEART", block: "Dingbats", presentation: "glyph", generalCategory: "So", emoji: "variation"},
    {codePoint: 0x1f680, name: "ROCKET", block: "Transport and Map Symbols", presentation: "glyph", generalCategory: "So", emoji: "default"}
];

const resultRowHeight = 48;
const dropdownChromeHeight = 92;
const maximumListHeight = resultRowHeight * 16;
const searchDelay = 65;
const isEmojiScope = (scope: UnicodeScope) => scope !== "all" && browseCategory(scope) === "emoji";

function matchesScope(character: UnicodeCharacter, scope: UnicodeScope) {
    if (scope === "all") return true;
    if (scope === "emoji") return Boolean(character.emoji);
    if (scope.startsWith("emoji-group:")) return character.emojiGroup === Number(scope.slice(12));
    if (scope.startsWith("emoji-subgroup:")) return character.emojiSubgroup === Number(scope.slice(15));
    if (scope.startsWith("script:")) return character.script === scope.slice(7);
    if (scope.startsWith("type:")) return character.generalCategory === scope.slice(5);
    if (scope.startsWith("block:")) return character.generalCategory?.[0] === "S" && character.block === scope.slice(6);
    return character.generalCategory?.[0] === scope;
}

const popperModifiers = [
    {name: "offset", options: {offset: [0, 4]}},
    {name: "flip", enabled: false},
    {
        name: "matchWidth", enabled: true, phase: "beforeWrite" as const, requires: ["computeStyles"],
        fn: ({state}) => { state.styles.popper.width = `${state.rects.reference.width}px`; }
    }
];

function useDropdownLayout(open: boolean, anchorRef: React.RefObject<HTMLDivElement | null>) {
    const [layout, setLayout] = React.useState({above: false, height: resultRowHeight});

    React.useLayoutEffect(() => {
        if (!open) return;
        const viewport = window.visualViewport;
        const measure = () => {
            const anchor = anchorRef.current?.getBoundingClientRect();
            if (!anchor) return;
            const viewportTop = viewport?.offsetTop ?? 0;
            const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
            const below = viewportBottom - anchor.bottom;
            // Leave room for the site's sticky toolbar when opening above the field.
            const above = anchor.top - viewportTop - 72;
            const opensAbove = below < dropdownChromeHeight + resultRowHeight * 5 && above > below;
            const available = (opensAbove ? above : below) - dropdownChromeHeight;
            const height = Math.floor(Math.max(resultRowHeight, Math.min(maximumListHeight, available)));
            setLayout(current => current.above === opensAbove && current.height === height ? current : {above: opensAbove, height});
        };
        measure();
        window.addEventListener("resize", measure);
        window.addEventListener("scroll", measure, {passive: true});
        viewport?.addEventListener("resize", measure);
        viewport?.addEventListener("scroll", measure);
        return () => {
            window.removeEventListener("resize", measure);
            window.removeEventListener("scroll", measure);
            viewport?.removeEventListener("resize", measure);
            viewport?.removeEventListener("scroll", measure);
        };
    }, [anchorRef, open]);

    return {...layout, limit: Math.floor(layout.height / resultRowHeight)};
}

type SearchReply = {query: string; scope: UnicodeScope; locale: string; offset: number; limit: number; pending?: boolean; result?: UnicodeSearchResult};
type CopySource = "preview" | "result" | "codePoint";
type CopyFeedback = {codePoint: number; source: CopySource; state: "copied" | "error"};
type Selection = {character: UnicodeCharacter; index?: number};

const UnicodeTool = () => {
    const {t, i18n} = useTranslation();
    const locale = i18n.resolvedLanguage ?? i18n.language ?? "en";
    const listId = React.useId();
    const dictionaryId = React.useId();
    const anchorRef = React.useRef<HTMLDivElement>(null);
    const listRef = React.useRef<HTMLDivElement>(null);
    const gridRef = React.useRef<HTMLDivElement>(null);
    const inputRef = React.useRef<HTMLInputElement>(null);
    const copyRef = React.useRef<HTMLButtonElement>(null);
    const [worker, setWorker] = React.useState<Worker>();
    const requestId = React.useRef(0);
    const searchVersion = React.useRef(0);
    const lastRequestedQuery = React.useRef("");
    const copyTimer = React.useRef<number | undefined>(undefined);
    const [workerFailed, setWorkerFailed] = React.useState(false);
    const [query, setQuery] = React.useState("");
    const [composing, setComposing] = React.useState(false);
    const [searchCurrent, setSearchCurrent] = React.useState(false);
    const [open, setOpen] = React.useState(false);
    const [offset, setOffset] = React.useState(0);
    const [active, setActive] = React.useState(0);
    const [reply, setReply] = React.useState<SearchReply>();
    const [browseScope, setBrowseScope] = React.useState<UnicodeBrowseScope>("S");
    const [catalog, setCatalog] = React.useState<UnicodeCatalog>();
    const [shapeTotal, setShapeTotal] = React.useState<{scope: UnicodeBrowseScope; count?: number}>();
    const names = useUnicodeNames(catalog?.scriptCodes);
    const [selection, setSelection] = React.useState<Selection | undefined>({character: suggestions[0]});
    const [reveal, setReveal] = React.useState<{scope: UnicodeBrowseScope; index: number}>();
    const [jump, setJump] = React.useState<{
        codePoint: number; focus: boolean; preferredScope: UnicodeScope; emojiStyle?: boolean
    } | undefined>({
        codePoint: suggestions[0].codePoint, focus: false, preferredScope: "all"
    });
    const [recent, setRecent] = useLocalStorageState<UnicodeCharacter[]>("unicode.recent", []);
    const [hanRegion, setHanRegion] = useLocalStorageState<HanRegion>("unicode.hanRegion", "ja");
    const [initialMatches, setInitialMatches] = React.useState(suggestions);
    const [feedback, setFeedback] = React.useState<CopyFeedback>();
    const selected = selection?.character;
    const regional = selected && findHanRegionalRange(selected.codePoint);
    const hasDetails = selected && hasUnicodeDetails(selected);
    const selectedHanRegion = hanRegions.includes(hanRegion) ? hanRegion : "ja";
    const category = browseCategory(browseScope);
    const shapeCount = shapeTotal?.scope === browseScope ? shapeTotal : undefined;
    const browseTotal = isHanShapeScope(browseScope) ? shapeCount?.count ?? 0 : catalog?.counts[browseScope] ?? 0;
    const scope: UnicodeScope = searchCurrent ? browseScope : "all";
    const layout = useDropdownLayout(open, anchorRef);
    const {limit} = layout;
    const requestedOffset = Math.floor(offset / limit) * limit;
    const showSuggestions = query.length === 0;
    // Keep the visible list and its scroll position until the new results arrive.
    const searchResult = reply?.result;
    const matchingQuery = reply?.query === query && reply.scope === scope && reply.locale === locale;
    const failed = !showSuggestions && (workerFailed || (matchingQuery && !searchResult));
    const updating = !showSuggestions && !failed &&
        (!matchingQuery || reply.offset !== requestedOffset || reply.limit !== limit || Boolean(reply.pending));
    const displayingSuggestions = showSuggestions || (updating && !searchResult);
    const displayedQuery = displayingSuggestions ? "" : `${reply?.locale}:${reply?.scope}:${reply?.query}`;
    const matchingSuggestions = initialMatches.filter(character => matchesScope(character, scope));
    const fallbackEmoji = scope === "emoji" && !matchingSuggestions.length;
    const scopedSuggestions = fallbackEmoji ? emojiSuggestions : matchingSuggestions;
    const first = displayingSuggestions ? requestedOffset : reply?.offset ?? 0;
    const characters = displayingSuggestions
        ? scopedSuggestions.slice(first, first + limit)
        : searchResult?.characters ?? [];
    const count = displayingSuggestions ? scopedSuggestions.length : searchResult?.count ?? 0;
    const canGoBack = first > 0;
    const canGoForward = first + characters.length < count;

    React.useEffect(() => {
        let worker: Worker;
        try {
            worker = new UnicodeSearchWorker();
        } catch {
            setWorkerFailed(true);
            return;
        }
        setWorker(worker);
        worker.onerror = () => setWorkerFailed(true);
        return () => {
            worker.terminate();
        };
    }, []);

    const send: SendUnicodeRequest = React.useCallback((request, receive) => {
        if (!worker) return;
        const id = ++requestId.current;
        const handleMessage = ({data}: MessageEvent<UnicodeResponse>) => {
            if (data.id !== id) return;
            if (data.kind !== "search" || !data.pending) worker.removeEventListener("message", handleMessage);
            receive(data);
        };
        worker.addEventListener("message", handleMessage);
        worker.postMessage({...request, id});
        return () => worker.removeEventListener("message", handleMessage);
    }, [worker]);

    React.useEffect(() => send({kind: "counts"}, response => {
        if (response.kind === "counts") setCatalog(response.catalog);
        else if (response.kind === "error") setWorkerFailed(true);
    }), [send]);

    React.useEffect(() => {
        if (!isHanShapeScope(browseScope)) return;
        return send({kind: "browse", scope: browseScope, offset: 0, limit: 0}, response => {
            setShapeTotal({scope: browseScope, count: response.kind === "browse" ? response.result.count : undefined});
        });
    }, [browseScope, send]);

    React.useEffect(() => {
        if (!jump) return;
        return send({kind: "locate", codePoint: jump.codePoint, preferredScope: jump.preferredScope}, response => {
            if (response.kind !== "locate" || !response.location) return;
            const {character, scope, index} = response.location;
            setBrowseScope(scope);
            setSelection({character: {...character, emojiStyle: jump.emojiStyle}, index});
            setReveal({scope, index});
            if (jump.focus) gridRef.current?.focus({preventScroll: true});
        });
    }, [jump, send]);

    React.useEffect(() => {
        if (!worker || !open || showSuggestions || composing) return;
        const version = ++searchVersion.current;
        let cancel: (() => void) | undefined;
        const request = () => {
            lastRequestedQuery.current = query;
            cancel = send({kind: "search", query, scope, locale, offset: requestedOffset, limit}, response => {
                if (version !== searchVersion.current) return;
                const result = response.kind === "search" ? response.result : undefined;
                const pending = response.kind === "search" && response.pending;
                setReply(previous => pending && previous?.result ? previous : {query, scope, locale, offset: requestedOffset, limit, result, pending});
                if (!pending) setActive(0);
            });
        };
        let timer: number | undefined;
        if (lastRequestedQuery.current === query) request();
        else timer = window.setTimeout(request, searchDelay);
        return () => {
            window.clearTimeout(timer);
            cancel?.();
        };
    }, [composing, limit, locale, open, query, requestedOffset, scope, send, showSuggestions, worker]);

    React.useLayoutEffect(() => {
        if (listRef.current) listRef.current.scrollTop = 0;
    }, [displayedQuery, first]);

    React.useEffect(() => () => window.clearTimeout(copyTimer.current), []);

    const choose = (character: UnicodeCharacter, fromSearch = false) => {
        const preferredScope = fromSearch && scope !== "all" ? scope
            : character.emojiStyle ? "emoji" : browseScope;
        setJump({codePoint: character.codePoint, focus: true, preferredScope, emojiStyle: character.emojiStyle});
        setFeedback(undefined);
        if (fromSearch) {
            setOpen(false);
            setQuery("");
            setReply(undefined);
            setOffset(0);
            setActive(0);
        }
    };

    const selectCategory = (next: UnicodeBrowseScope) => {
        if (next === browseScope) return;
        setJump(undefined);
        setSelection(undefined);
        setBrowseScope(next);
        setShapeTotal(undefined);
        setReveal({scope: next, index: 0});
        setFeedback(undefined);
        if (searchCurrent) {
            searchVersion.current++;
            setReply(undefined);
            setOffset(0);
            setActive(0);
        }
    };

    const selectGridCharacter = React.useCallback((character: UnicodeCharacter, index: number) => {
        setJump(undefined);
        setReveal(undefined);
        setSelection({character, index});
        setFeedback(undefined);
    }, []);

    const startSearch = () => {
        setOpen(true);
        if (open) return;
        setInitialMatches(recent.length ? recent : suggestions);
        setOffset(0);
        setActive(0);
    };

    const changePage = (step: number) => {
        if (updating || failed || (step < 0 ? !canGoBack : !canGoForward)) return;
        setOffset(first + step * limit);
        if (showSuggestions) setActive(0);
    };

    const handleSearchKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.nativeEvent.isComposing) return;
        switch (event.key) {
            case "ArrowDown":
            case "ArrowUp":
                event.preventDefault();
                if (!open) startSearch();
                else if (characters.length) {
                    const step = event.key === "ArrowDown" ? 1 : -1;
                    const next = (active + step + characters.length) % characters.length;
                    setActive(next);
                    document.getElementById(optionId(characters[next]))?.scrollIntoView({block: "nearest"});
                }
                break;
            case "Enter":
                if (open && !updating && characters[active]) {
                    event.preventDefault();
                    choose(characters[active], true);
                }
                break;
        }
    };

    const clearHistory = () => {
        setRecent([]);
        setInitialMatches(suggestions);
        copyRef.current?.focus();
    };

    const copyCharacter = async (character: UnicodeCharacter, source: CopySource) => {
        let state: CopyFeedback["state"];
        try {
            const emojiStyle = Boolean(character.emoji) &&
                (character.emojiStyle === true || (source === "result" ? isEmojiScope(scope) : category === "emoji"));
            await copyText(source === "codePoint" ? codePointLabel(character.codePoint) : characterText(character, emojiStyle));
            setRecent(current => [{...character, match: undefined, emojiStyle},
                ...current.filter(item => item.codePoint !== character.codePoint)].slice(0, 8));
            state = "copied";
        } catch {
            state = "error";
        }
        window.clearTimeout(copyTimer.current);
        setFeedback({codePoint: character.codePoint, source, state});
        copyTimer.current = window.setTimeout(() => setFeedback(undefined), 1800);
    };

    const feedbackLabel = feedback?.state === "copied" ? t("toolScaffold.copied") : feedback?.state === "error" ? t("unicode.copyFailed") : "";
    const optionId = (character: UnicodeCharacter) => `${listId}-${character.codePoint}`;
    const copyState = (character: UnicodeCharacter, source: CopySource) =>
        feedback?.source === source && feedback.codePoint === character.codePoint ? feedback.state : undefined;
    const copyIcon = (state?: CopyFeedback["state"], compact = false) => {
        const Icon = state === "copied" ? CheckIcon : state === "error" ? ErrorOutlineIcon : ContentCopyIcon;
        return <Icon fontSize={compact ? "small" : undefined}/>;
    };
    const copyControl = (character: UnicodeCharacter, source: "preview" | "result", index?: number) => {
        const label = t("unicode.copyCharacter", {name: character.name});
        const state = copyState(character, source);
        return (
            <IconButton
                ref={source === "preview" ? copyRef : undefined}
                color="primary"
                aria-label={label}
                tabIndex={index === undefined || index === active ? 0 : -1}
                onFocus={index === undefined ? undefined : () => setActive(index)}
                onClick={() => void copyCharacter(character, source)}
                sx={{alignSelf: "start", width: 44, height: 44}}
            >
                {copyIcon(state)}
            </IconButton>
        );
    };

    const copyCodeControl = (character: UnicodeCharacter) => {
        const code = codePointLabel(character.codePoint);
        const label = t("unicode.copyCodePoint", {code});
        const state = copyState(character, "codePoint");
        return (
            <Button size="small" dir="ltr" aria-label={label} onClick={() => void copyCharacter(character, "codePoint")}
                    sx={{minWidth: 0, minHeight: {xs: 40, sm: 34}, px: 0, gap: 0.75, textTransform: "none",
                        "&:hover code, &:focus-visible code": {textDecoration: "underline"}}}>
                <Typography variant="body2" component="code" color="textSecondary">{code}</Typography>
                {copyIcon(state, true)}
            </Button>
        );
    };

    return (
        <ToolSurface maxWidth="lg">
            <Stack spacing={{xs: 1.5, sm: 2}}>
                <ClickAwayListener onClickAway={() => setOpen(false)}>
                    <Box
                        ref={anchorRef}
                        sx={{position: "relative"}}
                        onBlur={event => {
                            if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
                        }}
                        onKeyDown={event => {
                            if (event.key !== "Escape" || !open || event.nativeEvent.isComposing) return;
                            event.stopPropagation();
                            inputRef.current?.focus();
                            setOpen(false);
                        }}
                    >
                        <Box sx={{
                            display: "grid", gridTemplateColumns: {xs: "minmax(0, 1fr) auto", sm: "minmax(0, 1fr) auto auto"},
                            gridTemplateAreas: {xs: '"search credits" "scope scope"', sm: '"search scope credits"'},
                            alignItems: "center", gap: 1
                        }}>
                            <TextField
                                fullWidth
                                sx={{gridArea: "search"}}
                                inputRef={inputRef}
                                label={t("unicode.searchLabel")}
                                placeholder={t("unicode.placeholder")}
                                value={query}
                                onFocus={startSearch}
                                onClick={startSearch}
                                onChange={event => {
                                    startSearch();
                                    searchVersion.current++;
                                    const nextQuery = event.target.value;
                                    setQuery(nextQuery);
                                    setOffset(0);
                                    if (!nextQuery) {
                                        setReply(undefined);
                                        setActive(0);
                                    }
                                }}
                                slotProps={{
                                    inputLabel: {shrink: true},
                                    input: {startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small"/></InputAdornment>},
                                    htmlInput: {
                                        role: "combobox",
                                        "aria-autocomplete": "list",
                                        "aria-haspopup": "grid",
                                        "aria-expanded": open,
                                        "aria-controls": open ? listId : undefined,
                                        "aria-activedescendant": open && characters[active] ? optionId(characters[active]) : undefined,
                                        autoComplete: "off",
                                        spellCheck: false,
                                        onCompositionStart: () => {
                                            searchVersion.current++;
                                            setComposing(true);
                                        },
                                        onCompositionEnd: () => setComposing(false),
                                        onKeyDown: handleSearchKey
                                    }
                                }}
                            />
                            <RadioGroup
                                aria-label={t("unicode.searchScope")}
                                value={searchCurrent ? "current" : "all"}
                                onChange={(_, mode) => {
                                    searchVersion.current++;
                                    setSearchCurrent(mode === "current");
                                    setReply(undefined);
                                    setOffset(0);
                                    setActive(0);
                                    if (query) startSearch();
                                }}
                                sx={{
                                    gridArea: "scope", flexDirection: {xs: "row", sm: "column"}, columnGap: 1,
                                    "& .MuiFormControlLabel-root": {m: 0, minHeight: {xs: 40, sm: 30}},
                                    "& .MuiFormControlLabel-label": {fontSize: "0.875rem"},
                                    "& .MuiRadio-root": {p: {xs: 1, sm: 0.5}, marginInlineEnd: 0.5}
                                }}
                            >
                                <FormControlLabel value="all" control={<Radio size="small"/>} label={t("unicode.allCharacters")}/>
                                <FormControlLabel value="current" control={<Radio size="small"/>} label={t("unicode.currentFilter")}/>
                            </RadioGroup>
                            <Box sx={{gridArea: "credits"}}><UnicodeFontCredits version={catalog?.version}/></Box>
                        </Box>
                        <Popper
                            open={open}
                            anchorEl={anchorRef.current}
                            placement={layout.above ? "top" : "bottom"}
                            modifiers={popperModifiers}
                            disablePortal
                            role="presentation"
                            sx={{zIndex: 2}}
                        >
                            <Paper elevation={6} sx={{
                                bgcolor: "background.default",
                                border: 1, borderColor: "divider", overflow: "hidden"
                            }}>
                                <Stack direction="row" sx={{justifyContent: "space-between", gap: 1, px: 1.5, py: 0.75}}>
                                    <Typography variant="caption" color="textSecondary">
                                        {displayingSuggestions ? t(initialMatches === suggestions || fallbackEmoji
                                            ? "unicode.suggestions" : "unicode.recent") : t("unicode.results")}
                                    </Typography>
                                    <Typography variant="caption" color="textSecondary" role="status">
                                        {failed ? t("unicode.searchFailed")
                                            : count ? t("unicode.resultRange", {first: first + 1, last: first + characters.length, count})
                                                : updating ? t("unicode.searching")
                                                : t("unicode.noMatches")}
                                    </Typography>
                                </Stack>
                                <Box ref={listRef} role="grid" aria-label={t("unicode.results")} id={listId} aria-rowcount={count}
                                     aria-busy={updating} sx={{
                                         maxHeight: layout.height,
                                         height: count > limit ? limit * resultRowHeight : undefined,
                                         overflowY: "auto", scrollbarGutter: "stable"
                                     }}>
                                    {characters.map((character, index) => (
                                        <Box
                                            key={character.codePoint}
                                            role="row"
                                            aria-rowindex={first + index + 1}
                                            aria-selected={index === active}
                                            sx={{
                                                display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto",
                                                alignItems: "center", minHeight: resultRowHeight, pr: 0.5,
                                                borderTop: 1, borderColor: "divider"
                                            }}
                                        >
                                            <Box
                                                role="gridcell"
                                                id={optionId(character)}
                                                onMouseDown={event => event.preventDefault()}
                                                onClick={() => choose(character, true)}
                                                sx={{
                                                    alignSelf: "stretch", display: "grid", alignItems: "center",
                                                    gridTemplateColumns: "2.25rem minmax(0, 1fr) auto",
                                                    gap: {xs: 0.5, sm: 1}, px: 1, py: 0.25, m: 0.25,
                                                    borderRadius: 1, cursor: "pointer",
                                                    bgcolor: index === active ? "action.selected" : undefined,
                                                    "&:hover": {bgcolor: index === active ? "action.selected" : "action.hover"}
                                                }}
                                            >
                                                <UnicodeGlyph character={character} tile emojiStyle={isEmojiScope(scope) || character.emojiStyle}/>
                                                <Box sx={{minWidth: 0, textAlign: "start"}}>
                                                    <Typography variant="body2" dir="auto" noWrap title={character.match?.text || character.name}>
                                                        {character.match?.text || character.name}
                                                    </Typography>
                                                    {character.match && <Typography variant="caption" component="div" color="textSecondary" dir="auto" noWrap
                                                        title={`${t(`unicode.searchSources.${character.match.origin}`)} · ${character.name}`}>
                                                        {t(`unicode.searchSources.${character.match.origin}`)} · <bdi>{character.name}</bdi>
                                                    </Typography>}
                                                </Box>
                                                <Typography component="code" variant="caption" color="textSecondary" dir="ltr">
                                                    {codePointLabel(character.codePoint)}
                                                </Typography>
                                            </Box>
                                            <Box role="gridcell">{copyControl(character, "result", index)}</Box>
                                        </Box>
                                    ))}
                                </Box>
                                {count > limit && (
                                    <Stack direction="row" sx={{justifyContent: "center", px: 1, py: 0.5, borderTop: 1, borderColor: "divider"}}>
                                        <ButtonGroup variant="outlined" sx={{
                                            "& .MuiButton-root": {minHeight: 44, px: 2},
                                            "& .MuiButton-root[aria-disabled='true']": {color: "text.disabled"}
                                        }}>
                                            <Button aria-disabled={!canGoBack} onClick={() => changePage(-1)}>{t("unicode.previous")}</Button>
                                            <Button aria-disabled={!canGoForward} onClick={() => changePage(1)}>{t("unicode.next")}</Button>
                                        </ButtonGroup>
                                    </Stack>
                                )}
                            </Paper>
                        </Popper>
                    </Box>
                </ClickAwayListener>

                <Box sx={{minWidth: 0}}>
                    <Tabs
                        value={category}
                        onChange={(_, next: UnicodeCategory) => selectCategory(next)}
                        variant="scrollable"
                        scrollButtons="auto"
                        aria-label={t("unicode.browseCategories")}
                        sx={{
                            mb: 1.5,
                            "& .MuiTabs-list": {gap: 0.75, flexWrap: {xs: "wrap", md: "nowrap"}},
                            "& .MuiTabs-scrollButtons": {display: {xs: "none", md: "inline-flex"}},
                            "& .MuiTabs-indicator": {display: "none"},
                            "& .MuiTab-root": {
                                minWidth: "auto", maxWidth: "100%", minHeight: 44, px: 1.5, borderRadius: 5,
                                textTransform: "none", border: 1, borderColor: "divider"
                            },
                            "& .MuiTab-root.Mui-selected": {borderColor: "primary.main", bgcolor: "action.selected"}
                        }}
                    >
                        {unicodeCategories.map(group => {
                            const name = names.category(`categories.${group}`);
                            return <Tab key={group} id={`${dictionaryId}-${group}`} value={group}
                                        aria-controls={dictionaryId} aria-label={name.primary} label={<UnicodeName name={name} centered/>}/>;
                        })}
                    </Tabs>
                    {catalog && <UnicodeBrowseFilters scope={browseScope} catalog={catalog} onChange={selectCategory}/>}
                    <Box id={dictionaryId} role="tabpanel" aria-labelledby={`${dictionaryId}-${category}`}
                         sx={{
                             display: "grid", gap: 1.5, gridTemplateColumns: {
                                 xs: "minmax(0, 1fr)", sm: "minmax(0, 1fr) minmax(240px, 0.55fr)",
                                 lg: "minmax(0, 1fr) minmax(320px, 0.55fr)"
                             }
                         }}>
                        <Box sx={{minWidth: 0}}>
                            {workerFailed || (shapeCount && shapeCount.count === undefined)
                                ? <Typography role="alert" color="error">{t("unicode.searchFailed")}</Typography> : (
                                <UnicodeDictionaryGrid
                                    scope={browseScope}
                                    total={browseTotal}
                                    selectedIndex={selection?.index}
                                    selectFirst={!selection}
                                    reveal={reveal}
                                    gridRef={gridRef}
                                    send={send}
                                    onSelect={selectGridCharacter}
                                />
                            )}
                        </Box>
                        {selected && (
                            <Paper component="section" variant="outlined" aria-label={t("unicode.selected")}
                                   sx={{display: "grid", alignSelf: "start", minWidth: 0, p: 1.5, gap: 1.5,
                                       containerType: "inline-size", containerName: "glyph-card"}}>
                                <Box sx={{position: "relative", display: "grid", placeItems: "center", minHeight: 108,
                                    bgcolor: "action.hover", borderRadius: 1, px: 5}}>
                                    <UnicodeGlyph character={selected} large emojiStyle={category === "emoji" || selected.emojiStyle}
                                                  hanRegion={regional ? selectedHanRegion : undefined}/>
                                    <Box sx={{position: "absolute", insetInlineEnd: 0, top: 0}}>
                                        {copyControl(selected, "preview")}
                                    </Box>
                                </Box>
                                {regional && <UnicodeHanStyle key={`style-${selected.codePoint}`} character={selected}
                                                              region={selectedHanRegion} onChange={setHanRegion}/>}
                                <Box sx={{minWidth: 0}}>
                                    <Typography variant="subtitle1" component="h2" dir="ltr"
                                                sx={{lineHeight: 1.3, overflowWrap: "anywhere", fontWeight: 600}}>
                                        {selected.name}
                                    </Typography>
                                    <Box sx={{display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between",
                                        columnGap: 1, rowGap: 0.5, mt: 0.5}}>
                                        {copyCodeControl(selected)}
                                        {hasDetails && <UnicodeCharacterDetails key={`details-${selected.codePoint}`} codePoint={selected.codePoint}
                                            locale={locale} send={send} onRelated={codePoint => {
                                                setFeedback(undefined);
                                                setJump({codePoint, preferredScope: browseScope, focus: true});
                                            }}/>}
                                    </Box>
                                </Box>
                                <Box component="dl" sx={{
                                    m: 0, display: "grid", gap: 1, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 112px), 1fr))",
                                    "& > div": {minWidth: 0, overflowWrap: "anywhere"}
                                }}>
                                    <Box>
                                        <Typography variant="caption" component="dt" color="textSecondary">{t("unicode.category")}</Typography>
                                        <Typography variant="body2" component="dd" sx={{m: 0}}>
                                            <UnicodeName name={names.category(selected.generalCategory
                                                ? `types.${selected.generalCategory}` : `categories.${category}`)}/>
                                        </Typography>
                                    </Box>
                                    {selected.block && (
                                        <Box>
                                            <Typography variant="caption" component="dt" color="textSecondary">{t("unicode.block")}</Typography>
                                            <Typography variant="body2" component="dd" sx={{m: 0}}><UnicodeName name={names.block(selected.block)}/></Typography>
                                        </Box>
                                    )}
                                    {selected.script && (
                                        <Box>
                                            <Typography variant="caption" component="dt" color="textSecondary">{t("unicode.writingSystem")}</Typography>
                                            <Typography variant="body2" component="dd" sx={{m: 0}}><UnicodeName name={names.script(selected.script)}/></Typography>
                                        </Box>
                                    )}
                                    {selected.age && (
                                        <Box>
                                            <Typography variant="caption" component="dt" color="textSecondary">{t("unicode.addedInVersion")}</Typography>
                                            <Typography variant="body2" component="dd" sx={{m: 0}}><bdi>{selected.age}</bdi></Typography>
                                        </Box>
                                    )}
                                </Box>
                            </Paper>
                        )}
                    </Box>
                </Box>
                <Box role="status" className="sr-only">{feedbackLabel}</Box>

                {recent.length > 0 && (
                    <Box component="section" aria-label={t("unicode.recent")}>
                        <Stack direction="row" sx={{alignItems: "center", gap: 0.5, mb: 0.75}}>
                            <Typography variant="subtitle2" component="h2">{t("unicode.recent")}</Typography>
                            <Tooltip title={t("unicode.clearHistory")}>
                                <IconButton size="small" aria-label={t("unicode.clearHistory")} onClick={clearHistory}>
                                    <DeleteOutlinedIcon fontSize="small"/>
                                </IconButton>
                            </Tooltip>
                        </Stack>
                        <Stack direction="row" sx={{flexWrap: "wrap", gap: 0.75}}>
                            {recent.map(character => (
                                <Tooltip key={character.codePoint} title={character.name}>
                                    <IconButton
                                        aria-label={t("unicode.selectCharacter", {name: character.name})}
                                        aria-current={selected?.codePoint === character.codePoint || undefined}
                                        onClick={() => choose(character)}
                                        sx={{
                                            width: 44, height: 44, border: 1, borderRadius: 1, borderColor: "divider",
                                            bgcolor: character.codePoint === selected?.codePoint ? "action.selected" : undefined
                                        }}
                                    >
                                        <UnicodeGlyph character={character} tile centerInk emojiStyle={character.emojiStyle}/>
                                    </IconButton>
                                </Tooltip>
                            ))}
                        </Stack>
                    </Box>
                )}
            </Stack>
        </ToolSurface>
    );
};

export default UnicodeTool;
