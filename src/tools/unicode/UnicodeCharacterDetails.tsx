import React from "react";
import {Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography} from "@mui/material";
import {useTranslation} from "react-i18next";
import type {SendUnicodeRequest} from "./UnicodeDictionaryGrid";
import {unicodeDetailFields, type UnicodeDetails} from "./unicodeDetails";

export const UnicodeCharacterDetails = ({codePoint, locale, send}: {
    codePoint: number; locale: string; send: SendUnicodeRequest;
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
                    {!current ? <Typography role="status" variant="body2" color="text.secondary">{t("unicode.detailsLoading")}</Typography>
                        : !fields ? (
                            <Box>
                                <Typography role="status" variant="body2" color="text.secondary">{t("unicode.detailsUnavailable")}</Typography>
                                <Button size="small" onClick={retry}>{t("unicode.retryDetails")}</Button>
                            </Box>
                        ) : entries.length ? (
                            <Box component="dl" sx={{m: 0, display: "grid", gap: 1.5}}>
                                {entries.map(key => (
                                    <Box key={key} sx={{minWidth: 0}}>
                                        <Typography component="dt" variant="caption" color="text.secondary">
                                            {t(`unicode.detailFields.${key}`)}
                                        </Typography>
                                        <Typography component="dd" variant="body2" dir="auto" sx={{m: 0, overflowWrap: "anywhere"}}>
                                            {fields[key]?.join(" · ")}
                                        </Typography>
                                    </Box>
                                ))}
                            </Box>
                        ) : <Typography variant="body2" color="text.secondary">{t("unicode.detailsEmpty")}</Typography>}
                </DialogContent>
                <DialogActions><Button onClick={() => setOpen(false)}>{t("unicode.dialogClose")}</Button></DialogActions>
            </Dialog>
        </>
    );
};
