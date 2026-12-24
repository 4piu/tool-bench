import React from "react";
import {Box, Button} from "@mui/material";
import {useTranslation} from "react-i18next";
import coverageData from "./data/preview-coverage.json";
import {
    emojiArtwork, emojiArtworkKey, emojiThumbnail, glyphFontReady, loadEmojiArtwork,
    loadEmojiThumbnail, loadGlyphFont, subscribeGlyphAsset
} from "./glyphAssets";
import {hanRegionalFamily} from "./fonts/fontStacks";
import {findHanRegionalRange, type HanRegion} from "./hanRegional";
import {findRange, type UnicodeCharacter} from "./unicodeSearch";
import {emojiSheetColumns, type PreviewCoverage} from "./previewCoverage";
import "./fonts/index.css";

const coverage: PreviewCoverage = {
    ...coverageData,
    text: coverageData.text as PreviewCoverage["text"],
    emoji: coverageData.emoji as PreviewCoverage["emoji"],
    fittedTiles: coverageData.fittedTiles as PreviewCoverage["fittedTiles"]
};

let measurementContext: CanvasRenderingContext2D | null | undefined;
const verticalFamilies = new Set(["ToolBench Outline mongolian", "ToolBench Outline phags-pa"]);

type Props = {
    character: UnicodeCharacter;
    large?: boolean;
    centerInk?: boolean;
    tile?: boolean;
    emojiStyle?: boolean;
    hanRegion?: HanRegion;
};

export const UnicodeGlyph = React.memo(function UnicodeGlyph({character, large = false, centerInk = large, tile = false, emojiStyle = false, hanRegion}: Props) {
    const {t} = useTranslation();
    const {codePoint, presentation} = character;
    const invisible = presentation === "invisible";
    const emoji = !invisible && (emojiStyle || character.emoji === "default");
    const hasArtwork = emoji && Boolean(findRange(coverage.emoji, codePoint));
    const range = !emoji && !invisible ? findRange(coverage.text, codePoint) : undefined;
    const regionalRange = range && hanRegion ? findHanRegionalRange(codePoint) : undefined;
    const family = regionalRange ? hanRegionalFamily : range ? coverage.faceFamilies[range[2]] : undefined;
    const width = family && coverage.fittedWidths[codePoint];
    const combining = presentation === "combining";
    const vertical = family !== undefined && verticalFamilies.has(family);
    const fitTile = tile && (combining || Boolean(findRange(coverage.fittedTiles, codePoint)));
    const alignInk = (centerInk || fitTile) && !vertical;
    const glyph = (combining ? "\u25cc" : "") + String.fromCodePoint(codePoint);
    const fontKey = regionalRange ? `han-${regionalRange[2]}` : range ? `${range[2]}-${combining ? "mark" : "glyph"}` : undefined;
    const assetKey = hasArtwork ? emojiArtworkKey(codePoint, large) : fontKey;
    const subscribe = React.useCallback((listener: () => void) => assetKey ? subscribeGlyphAsset(assetKey, listener) : () => {},
        [assetKey]);
    const readAsset = React.useCallback(() => {
        if (hasArtwork) return large ? emojiArtwork(codePoint) : emojiThumbnail(codePoint);
        return fontKey ? glyphFontReady(fontKey) : false;
    }, [codePoint, fontKey, hasArtwork, large]);
    const asset = React.useSyncExternalStore(subscribe, readAsset);
    const fontReady = asset === true;
    const artwork = typeof asset === "string" ? asset : undefined;
    const artworkSrc = React.useMemo(() => large && artwork ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(artwork)}` : undefined,
        [artwork, large]);
    const glyphLine = React.useRef<HTMLSpanElement>(null);
    const baseline = React.useRef<HTMLSpanElement>(null);
    const tileFrame = React.useRef<HTMLSpanElement>(null);
    const [adjustment, setAdjustment] = React.useState<{
        text: string; family: string; region?: HanRegion; x: number; y: number; scale: number;
    }>();
    const requestAsset = React.useCallback((retry = false) => {
        if (hasArtwork) {
            void (large ? loadEmojiArtwork(codePoint, retry) : loadEmojiThumbnail(codePoint, retry));
        } else if (fontKey && family) {
            void loadGlyphFont(fontKey, family, glyph, retry);
        }
    }, [codePoint, family, fontKey, glyph, hasArtwork, large]);

    React.useEffect(() => {
        requestAsset();
    }, [requestAsset]);

    React.useLayoutEffect(() => {
        if (!alignInk || !fontReady || !family || !glyphLine.current || !baseline.current) return;
        measurementContext ??= document.createElement("canvas").getContext("2d");
        if (!measurementContext) return;
        measurementContext.direction = "ltr";
        if ("lang" in measurementContext) measurementContext.lang = hanRegion ?? "en";
        const {fontSize} = getComputedStyle(glyphLine.current);
        measurementContext.font = `400 ${fontSize} ${JSON.stringify(family)}`;
        const metrics = measurementContext.measureText(glyph);
        const line = glyphLine.current.getBoundingClientRect();
        const lineCenter = line.top + line.height / 2;
        const inkCenter = baseline.current.getBoundingClientRect().top
            + (metrics.actualBoundingBoxDescent - metrics.actualBoundingBoxAscent) / 2;
        const frame = fitTile ? tileFrame.current?.getBoundingClientRect() : undefined;
        const inkWidth = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight;
        const inkHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
        const scale = frame ? Math.min(1, (Math.min(frame.width, 48) - 4) / Math.max(inkWidth, 1),
            (frame.height - 4) / Math.max(inkHeight, 1)) : 1;
        const em = Number.parseFloat(fontSize);
        const x = frame ? (metrics.width - metrics.actualBoundingBoxRight + metrics.actualBoundingBoxLeft) * scale / (2 * em) : 0;
        const y = ((frame ? frame.top + frame.height / 2 : lineCenter) - lineCenter + (lineCenter - inkCenter) * scale) / em;
        if (Number.isFinite(x) && Number.isFinite(y) && scale > 0) {
            setAdjustment({text: glyph, family, region: hanRegion, x, y, scale});
        }
    }, [alignInk, family, fitTile, fontReady, glyph, hanRegion]);

    const measured = adjustment?.text === glyph && adjustment.family === family && adjustment.region === hanRegion
        ? adjustment : undefined;
    const loading = asset === undefined;
    const unavailable = !invisible && (emoji ? !artwork : !fontReady) && !loading;
    const slot = codePoint % emojiSheetColumns ** 2;
    const tileStep = 100 / (emojiSheetColumns - 1);
    return (
        <Box aria-hidden={large ? undefined : true} dir="ltr" component="span" ref={tile ? tileFrame : undefined} sx={{
            position: "relative", display: "grid", placeItems: "center", minWidth: 0, minHeight: "1.15em",
            inlineSize: width || tile ? "100%" : undefined, containerType: width ? "inline-size" : undefined,
            blockSize: tile ? "1.6em" : undefined, overflow: tile ? "hidden" : undefined,
            alignSelf: large ? "stretch" : undefined, justifySelf: large ? "stretch" : undefined,
            fontSize: large ? {xs: "2.75rem", sm: "4rem"} : "1.4rem", lineHeight: 1.15,
            textAlign: "center", overflowWrap: "anywhere"
        }}>
            {invisible && large && <Box component="span" sx={{fontSize: "0.7rem"}}>{t("unicode.invisible")}</Box>}
            {loading && <Box aria-hidden="true" component="span" sx={{
                width: "0.75em", height: "0.75em", borderRadius: 0.5, bgcolor: "action.selected"
            }}/>}
            {unavailable && (
                large ? (
                    <Box component="span" sx={{display: "grid", justifyItems: "center", gap: 0.25, fontSize: "0.875rem", color: "text.secondary"}}>
                        <span role="status" dir="auto">{t("unicode.previewUnavailable")}</span>
                        {assetKey && <Button size="small" onClick={() => requestAsset(true)}>{t("unicode.retryPreview")}</Button>}
                    </Box>
                ) : <Box component="span" sx={{color: "text.disabled", fontSize: "0.75rem"}}>—</Box>
            )}
            {artworkSrc && <Box component="img" src={artworkSrc} alt="" sx={{width: "1em", height: "1em"}}/>}
            {!large && artwork && (
                <Box component="span" sx={{
                    width: "1em", height: "1em", backgroundSize: `${emojiSheetColumns * 100}% ${emojiSheetColumns * 100}%`,
                    backgroundRepeat: "no-repeat"
                }} style={{backgroundImage: `url(${JSON.stringify(artwork)})`,
                    backgroundPosition: `${(slot % emojiSheetColumns) * tileStep}% ${Math.floor(slot / emojiSheetColumns) * tileStep}%`
                }}/>
            )}
            {fontReady && family && (
                <Box component="span" aria-hidden="true" ref={glyphLine} lang={regionalRange ? hanRegion : undefined}
                     sx={{fontFamily: JSON.stringify(family), fontWeight: 400, fontSynthesis: "none", whiteSpace: "nowrap",
                         writingMode: vertical ? "vertical-lr" : undefined, fontSize: vertical && tile ? "0.85em" : undefined}}
                     style={width ? {fontSize: `min(1em, ${100 / (width + 0.125)}cqi)`} : undefined}>
                    {alignInk ? (
                        <>
                            <Box component="span" sx={{display: "inline-block"}} style={measured ? {
                                transform: `translate(${measured.x}em, ${measured.y}em) scale(${measured.scale})`
                            } : undefined}>
                                {glyph}
                            </Box>
                            <Box component="span" ref={baseline} sx={{display: "inline-block", width: 0, height: 0, verticalAlign: "baseline"}}/>
                        </>
                    ) : glyph}
                </Box>
            )}
        </Box>
    );
}, (previous, next) =>
    previous.character.codePoint === next.character.codePoint &&
    previous.character.presentation === next.character.presentation && previous.character.emoji === next.character.emoji &&
    previous.large === next.large && previous.centerInk === next.centerInk && previous.tile === next.tile && previous.emojiStyle === next.emojiStyle &&
    previous.hanRegion === next.hanRegion
);
