/// <reference lib="es2021.intl" />
import {useMemo} from "react";
import {Box} from "@mui/material";
import {useTranslation} from "react-i18next";

type LocalizedName = {primary: string; original: string};

export function useUnicodeNames(scriptCodes?: Record<string, string>) {
    const {t, i18n} = useTranslation();
    const locale = i18n.resolvedLanguage || i18n.language || "en";
    const scriptDisplay = useMemo(() => {
        try {
            return new Intl.DisplayNames([locale], {type: "script", fallback: "none"});
        } catch {
            return undefined;
        }
    }, [locale]);

    const named = (key: string, original: string): LocalizedName => ({
        primary: t(key, {defaultValue: original}),
        original
    });
    const category = (key: string): LocalizedName => {
        const path = `unicode.${key}`;
        return {primary: t(path), original: t(path, {lng: "en"})};
    };

    const script = (value: string): LocalizedName => {
        const original = value.replace(/_/g, " ");
        const code = scriptCodes?.[value];
        return {primary: (code && scriptDisplay?.of(code)) || t(`unicode.scriptNames.${value}`, {defaultValue: original}), original};
    };

    return {
        locale,
        category,
        block: (block: string) => {
            const key = `unicode.blockNames.${block}`;
            return i18n.exists(key) ? named(key, block) : script(block.replace(/ /g, "_"));
        },
        emojiGroup: (name: string) => named(`unicode.emojiGroupNames.${name}`, name),
        emojiSubgroup: (name: string) => {
            const key = `unicode.emojiSubgroupNames.${name}`;
            const original = t(key, {lng: "en", defaultValue: name.replace(/-/g, " ")});
            return named(key, original);
        },
        script
    };
}

export const UnicodeName = ({name, centered = false}: {name: LocalizedName; centered?: boolean}) => (
    <Box component="span" sx={{
        display: "inline-flex", flexDirection: "column", alignItems: centered ? "center" : "flex-start",
        minWidth: 0, maxWidth: "100%", lineHeight: 1.25
    }}>
        <Box component="span" dir="auto" sx={{maxWidth: "100%", whiteSpace: "normal", overflowWrap: "anywhere"}}>
            {name.primary}
        </Box>
        {name.original !== name.primary && (
            <Box component="span" lang="en" dir="ltr" aria-hidden="true" sx={{
                maxWidth: "100%", fontSize: "0.76em", color: "text.secondary",
                whiteSpace: "normal", overflowWrap: "anywhere"
            }}>
                {name.original}
            </Box>
        )}
    </Box>
);
