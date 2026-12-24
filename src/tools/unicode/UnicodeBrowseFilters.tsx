import React from "react";
import {Box, ListSubheader, MenuItem, Stack, TextField} from "@mui/material";
import {useTranslation} from "react-i18next";
import hanBrowseOptions from "./data/han-browse-options.json";
import {hanRadicalFamily} from "./fonts/fontStacks";
import {UnicodeName, useUnicodeNames} from "./UnicodeName";
import {browseCategory, hanShapeScope, hanShapeValues, isHanShapeScope, type UnicodeBrowseScope, type UnicodeCatalog} from "./unicodeSearch";
import "./fonts/han-radicals/index.css";

const commonScripts = ["Latin", "Greek", "Cyrillic", "Arabic", "Hebrew", "Devanagari", "Han", "Hangul", "Hiragana", "Katakana"];

const menuProps = {slotProps: {paper: {sx: {maxHeight: 360}}}};
const selectProps = {select: {MenuProps: menuProps}, inputLabel: {shrink: true}};
const filterWidth = {width: {xs: "100%", sm: "16rem"}};
const hanOptions = hanBrowseOptions as Record<string, number[]>;
const radicals = Object.keys(hanOptions).map(Number).filter(Boolean);

export const UnicodeBrowseFilters = ({scope, catalog, onChange}: {
    scope: UnicodeBrowseScope;
    catalog: UnicodeCatalog;
    onChange: (scope: UnicodeBrowseScope) => void;
}) => {
    const {t} = useTranslation();
    const names = useUnicodeNames(catalog.scriptCodes);
    const id = React.useId();
    const category = browseCategory(scope);
    if (category === "L") {
        const [radical, strokes] = hanShapeValues(scope);
        const isHan = scope === "script:Han" || isHanShapeScope(scope);
        const scripts = catalog.scripts.map(script => ({script, name: names.script(script)}));
        const ordered = [
            ...commonScripts.flatMap(script => scripts.filter(option => option.script === script)),
            ...scripts.filter(option => !commonScripts.includes(option.script))
                .sort((left, right) => left.name.primary.localeCompare(right.name.primary, names.locale))
        ];
        return (
            <Stack direction={{xs: "column", sm: "row"}} useFlexGap sx={{gap: 1, mb: 1.5, flexWrap: "wrap"}}>
                <TextField
                    id={id} select size="small" label={t("unicode.writingSystem")} value={isHan ? "script:Han" : scope}
                    onChange={event => onChange(event.target.value as UnicodeBrowseScope)} slotProps={selectProps} sx={filterWidth}
                >
                    <MenuItem value="L">{t("unicode.allWritingSystems")}</MenuItem>
                    {ordered.map(({script, name}) => (
                        <MenuItem key={script} value={`script:${script}`}><UnicodeName name={name}/></MenuItem>
                    ))}
                </TextField>
                {isHan && <>
                    <TextField id={`${id}-radical`} select size="small" label={t("unicode.detailFields.hanRadical")}
                               value={radical} slotProps={selectProps} sx={filterWidth} onChange={event => {
                        const next = Number(event.target.value);
                        onChange(hanShapeScope(next, hanOptions[next].includes(strokes) ? strokes : 0));
                    }}>
                        <MenuItem value={0}>{t("unicode.allRadicals")}</MenuItem>
                        {radicals.map(number => <MenuItem value={number} key={number}>
                            <bdi><Box component="span" sx={{fontFamily: JSON.stringify(hanRadicalFamily), fontSynthesis: "none"}}>
                                {String.fromCodePoint(0x2f00 + number - 1).normalize("NFKC")}
                            </Box> · {number}</bdi>
                        </MenuItem>)}
                    </TextField>
                    <TextField id={`${id}-strokes`} select size="small" label={t("unicode.detailFields.totalStrokes")}
                               value={strokes} onChange={event => onChange(hanShapeScope(radical, Number(event.target.value)))}
                               slotProps={selectProps} sx={filterWidth}>
                        <MenuItem value={0}>{t("unicode.anyStrokeCount")}</MenuItem>
                        {hanOptions[radical].map(number => <MenuItem value={number} key={number}>{number}</MenuItem>)}
                    </TextField>
                </>}
            </Stack>
        );
    }

    if (category === "emoji") {
        const subgroup = scope.startsWith("emoji-subgroup:") ? Number(scope.slice(15)) : undefined;
        const group = subgroup === undefined
            ? scope.startsWith("emoji-group:") ? Number(scope.slice(12)) : undefined
            : catalog.emojiSubgroups[subgroup]?.[0];
        const subgroups = catalog.emojiSubgroups.flatMap(([parent, name], index) =>
            parent === group && catalog.counts[`emoji-subgroup:${index}`] ? [{index, name}] : []);
        return (
            <Stack direction={{xs: "column", sm: "row"}} sx={{gap: 1, mb: 1.5}}>
                <TextField
                    id={id} select size="small" label={t("unicode.emojiGroup")}
                    value={group === undefined ? "emoji" : `emoji-group:${group}`}
                    onChange={event => onChange(event.target.value as UnicodeBrowseScope)} slotProps={selectProps} sx={filterWidth}
                >
                    <MenuItem value="emoji">{t("unicode.allEmojiGroups")}</MenuItem>
                    {catalog.emojiGroups.map((name, index) => catalog.counts[`emoji-group:${index}`] ? (
                        <MenuItem key={name} value={`emoji-group:${index}`}><UnicodeName name={names.emojiGroup(name)}/></MenuItem>
                    ) : null)}
                </TextField>
                {group !== undefined && subgroups.length > 1 && (
                    <TextField
                        id={`${id}-subgroup`} select size="small" label={t("unicode.emojiSubgroup")}
                        value={scope} onChange={event => onChange(event.target.value as UnicodeBrowseScope)}
                        slotProps={selectProps} sx={filterWidth}
                    >
                        <MenuItem value={`emoji-group:${group}`}>{t("unicode.allEmojiSubgroups")}</MenuItem>
                        {subgroups.map(({index, name}) => (
                            <MenuItem key={index} value={`emoji-subgroup:${index}`}><UnicodeName name={names.emojiSubgroup(name)}/></MenuItem>
                        ))}
                    </TextField>
                )}
            </Stack>
        );
    }

    const subtypes = Object.keys(catalog.counts).filter(code => code.startsWith(`type:${category}`)).sort();
    const blocks = category === "S" ? catalog.symbolBlocks.map(block => ({block, name: names.block(block)}))
        .sort((left, right) => left.name.primary.localeCompare(right.name.primary, names.locale)) : [];
    return (
        <TextField
            id={id} select size="small" label={t("unicode.browseFilter")} value={scope}
            onChange={event => onChange(event.target.value as UnicodeBrowseScope)}
            slotProps={selectProps} sx={{...filterWidth, mb: 1.5}}
        >
            <MenuItem value={category}>{t("unicode.allTypes")}</MenuItem>
            {category === "S" && <ListSubheader>{t("unicode.subtypes")}</ListSubheader>}
            {subtypes.map(type => (
                <MenuItem key={type} value={type}><UnicodeName name={names.category(`types.${type.slice(5)}`)}/></MenuItem>
            ))}
            {category === "S" && <ListSubheader>{t("unicode.blocks")}</ListSubheader>}
            {blocks.map(({block, name}) => (
                <MenuItem key={block} value={`block:${block}`}><UnicodeName name={name}/></MenuItem>
            ))}
        </TextField>
    );
};
