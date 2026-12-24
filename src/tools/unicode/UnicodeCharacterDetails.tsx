import React from "react";
import {Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Link, Stack, Typography} from "@mui/material";
import {useTranslation} from "react-i18next";
import type {SendUnicodeRequest} from "./UnicodeDictionaryGrid";
import {detailOrigins, detailSourceLinks, unicodeDetailFields, type UnicodeDetails} from "./unicodeDetails";

export const UnicodeCharacterDetails = ({codePoint, locale, send, onRelated}: {
    codePoint: number; locale: string; send: SendUnicodeRequest; onRelated: (codePoint: number) => void;
}) => {
    const {t} = useTranslation();
    const [open, setOpen] = React.useState(false);
    const titleId = React.useId();
    const [attempt, retry] = React.useReducer((count: number) => count + 1, 0);
    const [response, setResponse] = React.useState<{locale: string; attempt: number; fields?: UnicodeDetails}>();
    const current = response?.locale === locale && response.attempt === attempt ? response : undefined;

    React.useEffect(() => {
        if (!open || current) return;
        return send({kind: "details", codePoint, locale}, result => {
            setResponse({locale, attempt, fields: result.kind === "details" ? result.fields : undefined});
        });
    }, [attempt, codePoint, current, open, locale, send]);

    const fields = current?.fields;
    const entries = fields ? unicodeDetailFields.filter(key => fields[key]?.length) : [];
    const sources = [...new Set(entries.flatMap(key => detailOrigins[key] ?? []))];
    const title = t("unicode.details");

    return (
        <>
            <Button variant="outlined" size="small" aria-haspopup="dialog" onClick={() => setOpen(true)}
                    sx={{minHeight: 36, px: 1.25, textTransform: "none", color: "text.primary",
                        borderColor: "divider", bgcolor: "action.selected", "&:hover": {borderColor: "text.secondary"}}}>
                {title}
            </Button>
            <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby={titleId} fullWidth maxWidth="sm" scroll="paper">
                <DialogTitle id={titleId}>{title}</DialogTitle>
                <DialogContent dividers>
                    {!current ? <Typography role="status" variant="body2" color="textSecondary">{t("unicode.detailsLoading")}</Typography>
                        : !fields ? (
                            <Box>
                                <Typography role="status" variant="body2" color="textSecondary">{t("unicode.detailsUnavailable")}</Typography>
                                <Button size="small" onClick={retry}>{t("unicode.retryDetails")}</Button>
                            </Box>
                        ) : entries.length ? (
                            <Box component="dl" sx={{m: 0, display: "grid", gap: 1.5}}>
                                {entries.map(key => (
                                    <Box key={key} sx={{minWidth: 0}}>
                                        <Typography component="dt" variant="caption" color="textSecondary">
                                            {t(`unicode.detailFields.${key}`)}
                                        </Typography>
                                        {key === "related" ? (
                                            <Stack component="dd" direction="row" useFlexGap sx={{m: 0, gap: 0.5, flexWrap: "wrap"}}>
                                                {fields[key]?.map(code => (
                                                    <Button key={code} size="small" dir="ltr" onClick={() => {
                                                        setOpen(false);
                                                        onRelated(Number.parseInt(code.slice(2), 16));
                                                    }}>{code}</Button>
                                                ))}
                                            </Stack>
                                        ) : <Typography component="dd" variant="body2" dir="auto" sx={{m: 0, overflowWrap: "anywhere"}}>
                                            {fields[key]?.join(" · ")}
                                        </Typography>}
                                    </Box>
                                ))}
                                {sources.length > 0 && <Box>
                                    <Typography component="dt" variant="caption" color="textSecondary">{t("unicode.sources")}</Typography>
                                    <Stack component="dd" direction="row" useFlexGap sx={{m: 0, gap: 1.5, flexWrap: "wrap"}}>
                                        {sources.map(source => detailSourceLinks[source] ? (
                                            <Link key={source} href={detailSourceLinks[source]} target="_blank" rel="noreferrer" variant="body2">
                                                {t(`unicode.searchSources.${source}`)}
                                            </Link>
                                        ) : <Typography key={source} variant="body2">{t(`unicode.searchSources.${source}`)}</Typography>)}
                                    </Stack>
                                </Box>}
                            </Box>
                        ) : <Typography variant="body2" color="textSecondary">{t("unicode.detailsEmpty")}</Typography>}
                </DialogContent>
                <DialogActions><Button onClick={() => setOpen(false)}>{t("unicode.dialogClose")}</Button></DialogActions>
            </Dialog>
        </>
    );
};
