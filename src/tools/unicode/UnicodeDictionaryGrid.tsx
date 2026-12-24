import React from "react";
import {Box, useTheme} from "@mui/material";
import {useTranslation} from "react-i18next";
import {UnicodeGlyph} from "./UnicodeGlyph";
import {browseCategory, codePointLabel, type UnicodeBrowseScope, type UnicodeCharacter, type UnicodeRequest, type UnicodeResponse} from "./unicodeSearch";

export type SendUnicodeRequest = (request: UnicodeRequest, receive: (response: UnicodeResponse) => void) => (() => void) | undefined;

type Props = {
    scope: UnicodeBrowseScope;
    total: number;
    selectedIndex: number | undefined;
    selectFirst: boolean;
    reveal: {scope: UnicodeBrowseScope; index: number} | undefined;
    gridRef: React.RefObject<HTMLDivElement | null>;
    send: SendUnicodeRequest;
    onSelect: (character: UnicodeCharacter, index: number) => void;
};

type LoadedWindow = {scope: UnicodeBrowseScope; columns: number; offset: number; characters: UnicodeCharacter[]};

const cellWidth = 62;
const rowHeight = 62;
const overscan = 3;

type RowProps = {
    row: number;
    columns: number;
    gridId: string;
    characters: UnicodeCharacter[];
    selectedIndex: number | undefined;
    emoji: boolean;
    onSelect: Props["onSelect"];
};

const DictionaryRow = React.memo(function DictionaryRow({row, columns, gridId, characters, selectedIndex, emoji, onSelect}: RowProps) {
    return (
        <div className="unicode-dictionary-row" role="row" aria-rowindex={row + 1}
             style={{top: row * rowHeight, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`}}>
            {characters.map((character, column) => {
                const index = row * columns + column;
                const code = codePointLabel(character.codePoint);
                return (
                    <div key={character.codePoint} id={`${gridId}-${index}`} className="unicode-dictionary-cell"
                         role="gridcell" aria-colindex={column + 1} aria-label={`${character.name}, ${code}`}
                         aria-selected={index === selectedIndex}
                         onMouseDown={event => event.preventDefault()}
                         onClick={() => onSelect(character, index)}>
                        <UnicodeGlyph character={character} emojiStyle={emoji} tile/>
                        <code dir="ltr">{code}</code>
                    </div>
                );
            })}
        </div>
    );
}, (previous, next) =>
    previous.row === next.row && previous.columns === next.columns && previous.gridId === next.gridId &&
    previous.selectedIndex === next.selectedIndex && previous.emoji === next.emoji && previous.onSelect === next.onSelect &&
    previous.characters.length === next.characters.length &&
    previous.characters.every((character, index) => character.codePoint === next.characters[index].codePoint)
);

export const UnicodeDictionaryGrid = React.memo(function UnicodeDictionaryGrid({
    scope, total, selectedIndex, selectFirst, reveal, gridRef, send, onSelect
}: Props) {
    const {t} = useTranslation();
    const {direction} = useTheme();
    const gridId = React.useId();
    const [viewport, setViewport] = React.useState({columns: 1, height: rowHeight});
    const [topRow, setTopRow] = React.useState(0);
    const [loaded, setLoaded] = React.useState<LoadedWindow>();
    const [pendingIndex, setPendingIndex] = React.useState<number>();
    const {columns, height} = viewport;
    const totalRows = Math.ceil(total / columns);
    const firstRow = Math.min(Math.max(0, Math.floor(topRow / overscan) * overscan - overscan), Math.max(0, totalRows - 1));
    const offset = firstRow * columns;
    const limit = Math.min(total - offset, (Math.ceil(height / rowHeight) + overscan * 3 + 1) * columns);
    const current = loaded?.scope === scope && loaded.columns === columns ? loaded : undefined;
    const loadedRow = current ? current.offset / columns : 0;
    const cellId = (index: number) => `${gridId}-${index}`;

    React.useLayoutEffect(() => {
        const grid = gridRef.current;
        if (!grid) return;
        const measure = () => {
            const next = {columns: Math.max(1, Math.floor(grid.clientWidth / cellWidth)), height: grid.clientHeight};
            setViewport(old => old.columns === next.columns && old.height === next.height ? old : next);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(grid);
        return () => observer.disconnect();
    }, [gridRef]);

    React.useLayoutEffect(() => {
        const grid = gridRef.current;
        if (!grid || !total || !reveal || reveal.scope !== scope) return;
        const row = Math.floor(reveal.index / columns);
        grid.scrollTop = Math.max(0, row * rowHeight - Math.floor(height / rowHeight / 2) * rowHeight);
        setTopRow(Math.floor(grid.scrollTop / rowHeight));
        setPendingIndex(undefined);
    }, [columns, gridRef, height, reveal, scope, total]);

    React.useEffect(() => {
        if (limit <= 0) return;
        return send({kind: "browse", scope, offset, limit}, response => {
            if (response.kind === "browse") setLoaded({scope, columns, offset, characters: response.result.characters});
        });
    }, [columns, limit, offset, scope, send]);

    React.useEffect(() => {
        const index = pendingIndex ?? (selectFirst ? 0 : undefined);
        if (index === undefined || !current) return;
        const character = current.characters[index - current.offset];
        if (character) {
            onSelect(character, index);
            setPendingIndex(undefined);
        }
    }, [current, onSelect, pendingIndex, selectFirst]);

    const moveSelection = (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (!total) return;
        const index = pendingIndex ?? selectedIndex ?? Math.min(topRow * columns, total - 1);
        const horizontalStep = direction === "rtl" ? -1 : 1;
        const pageStep = Math.max(1, Math.floor(height / rowHeight)) * columns;
        const destinations: Record<string, number> = {
            ArrowLeft: index - horizontalStep, ArrowRight: index + horizontalStep,
            ArrowUp: index - columns, ArrowDown: index + columns,
            PageUp: index - pageStep, PageDown: index + pageStep,
            Home: event.ctrlKey ? 0 : index - index % columns,
            End: event.ctrlKey ? total - 1 : index - index % columns + columns - 1
        };
        const destination = destinations[event.key];
        if (destination === undefined) return;
        event.preventDefault();
        const next = Math.min(total - 1, Math.max(0, destination));
        setPendingIndex(next);
        const grid = event.currentTarget;
        const rowTop = Math.floor(next / columns) * rowHeight;
        if (rowTop < grid.scrollTop) grid.scrollTop = rowTop;
        else if (rowTop + rowHeight > grid.scrollTop + height) grid.scrollTop = rowTop + rowHeight - height;
        setTopRow(Math.floor(grid.scrollTop / rowHeight));
    };

    const selectCell = React.useCallback((character: UnicodeCharacter, index: number) => {
        setPendingIndex(undefined);
        onSelect(character, index);
        gridRef.current?.focus({preventScroll: true});
    }, [gridRef, onSelect]);

    const rows = React.useMemo(() => current ? Array.from({length: Math.ceil(current.characters.length / columns)}, (_, row) =>
        current.characters.slice(row * columns, (row + 1) * columns)) : [], [current, columns]);
    const activeId = current && selectedIndex !== undefined && current.characters[selectedIndex - current.offset]
        ? cellId(selectedIndex) : undefined;
    const viewportEnd = Math.min(total, (topRow + Math.ceil(height / rowHeight) + 1) * columns);
    const loading = total > 0 && (!current || current.offset > topRow * columns ||
        current.offset + current.characters.length < viewportEnd);

    return (
        <Box
            ref={gridRef}
            role="grid"
            tabIndex={0}
            aria-label={t("unicode.characterGrid")}
            aria-rowcount={totalRows}
            aria-colcount={columns}
            aria-activedescendant={activeId}
            aria-busy={loading}
            onKeyDown={moveSelection}
            onScroll={event => setTopRow(Math.floor(event.currentTarget.scrollTop / rowHeight))}
            sx={{
                height: {xs: "clamp(160px, 28dvh, 250px)", sm: "clamp(250px, 48dvh, 480px)"},
                minWidth: 0, overflowY: "auto", scrollbarGutter: "stable",
                overscrollBehavior: "contain", overflowAnchor: "none", bgcolor: "action.hover",
                border: 1, borderColor: "divider", borderRadius: 2,
                "&:focus-visible": {outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2},
                "& .unicode-dictionary-row": {
                    position: "absolute", insetInline: 0, height: rowHeight, display: "grid"
                },
                "& .unicode-dictionary-cell": {
                    display: "grid", alignContent: "center", justifyItems: "center", gap: 0.25, m: 0.25,
                    borderRadius: 1, border: 1, borderColor: "divider", bgcolor: "background.paper", cursor: "pointer",
                    "&:hover": {bgcolor: "action.hover"},
                    "&[aria-selected='true']": {borderColor: "primary.main"},
                    "& > code": {fontSize: "0.66rem", color: "text.secondary"}
                }
            }}
        >
            <Box role="presentation" sx={{height: totalRows * rowHeight, position: "relative"}}>
                {rows.map((characters, index) => {
                    const row = loadedRow + index;
                    return <DictionaryRow key={`${scope}:${row}`} row={row} columns={columns} gridId={gridId}
                                          characters={characters} emoji={browseCategory(scope) === "emoji"} onSelect={selectCell}
                                          selectedIndex={selectedIndex !== undefined && Math.floor(selectedIndex / columns) === row
                                              ? selectedIndex : undefined}/>;
                })}
            </Box>
        </Box>
    );
});
