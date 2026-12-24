import React from "react";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import {Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Link, Tooltip, Typography} from "@mui/material";
import {useTranslation} from "react-i18next";
import {fontCredits, type FontCredit} from "./fonts/fontCredits";
import {hanRegionalFamily} from "./fonts/fontStacks";
import {hanRegions} from "./hanRegional";

const noticeUrl = (notice: string) => `${import.meta.env.BASE_URL}licenses/${notice}`;

const LicenseNotices = ({notices}: {notices: readonly string[]}) => {
    const {t} = useTranslation();
    const [texts, setTexts] = React.useState<string[] | null>();

    React.useEffect(() => {
        const controller = new AbortController();
        void Promise.all(notices.map(async notice => {
            const response = await fetch(noticeUrl(notice), {signal: controller.signal});
            if (!response.ok) throw new Error("License notice unavailable");
            return response.text();
        })).then(setTexts).catch(() => {
            if (!controller.signal.aborted) setTexts(null);
        });
        return () => controller.abort();
    }, [notices]);

    if (texts === undefined) {
        return <Typography role="status" variant="body2" sx={{pb: 1.5}}>{t("unicode.fontCredits.loading")}</Typography>;
    }
    if (texts === null) {
        return (
            <Box sx={{pb: 1.5}}>
                <Typography role="status" variant="body2">{t("unicode.fontCredits.loadFailed")}</Typography>
                {notices.map(notice => (
                    <Link key={notice} href={noticeUrl(notice)} target="_blank" rel="noopener" dir="ltr" sx={{display: "block"}}>
                        {notice}
                    </Link>
                ))}
            </Box>
        );
    }
    return (
        <Box sx={{pb: 1.5}}>
            {texts.map((text, index) => (
                <Typography key={notices[index]} component="pre" variant="body2" dir="ltr" sx={{
                    m: 0, p: 1.5, borderRadius: 1, bgcolor: "action.hover",
                    overflowWrap: "anywhere", whiteSpace: "pre-wrap", textAlign: "start",
                    "& + &": {mt: 1}
                }}>
                    {text}
                </Typography>
            ))}
        </Box>
    );
};

const CreditItem = ({item}: {item: FontCredit}) => {
    const {t, i18n} = useTranslation();
    const [expanded, setExpanded] = React.useState(false);
    const regional = item.families.includes(hanRegionalFamily);
    return (
        <Box component="details" onToggle={event => setExpanded(event.currentTarget.open)} sx={{
            "& + &": {borderTop: 1, borderColor: "divider"},
            "&[open] .unicode-credit-arrow": {transform: "rotate(180deg)"}
        }}>
            <Box component="summary" sx={{
                display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, py: 1.25,
                listStyle: "none", cursor: "pointer", "&::-webkit-details-marker": {display: "none"}
            }}>
                <Box component="span" sx={{display: "grid", minWidth: 0}}>
                    <Typography component="span" dir="ltr" variant="subtitle2">{item.name}</Typography>
                    {regional && (
                        <Typography component="span" variant="body2" color="text.secondary">
                            {t("unicode.fontCredits.regionalHan", {
                                regions: new Intl.ListFormat(i18n.resolvedLanguage).format(hanRegions.map(region => t(`unicode.hanRegions.${region}`)))
                            })}
                        </Typography>
                    )}
                    <Typography component="span" dir="ltr" variant="body2" color="text.secondary">{item.credit}</Typography>
                    <Typography component="span" dir="ltr" variant="caption">{item.license}</Typography>
                </Box>
                <ExpandMoreIcon className="unicode-credit-arrow" fontSize="small" aria-hidden="true"/>
            </Box>
            {expanded && <LicenseNotices notices={item.notices}/>}
        </Box>
    );
};

export const UnicodeFontCredits = () => {
    const {t} = useTranslation();
    const titleId = React.useId();
    const [open, setOpen] = React.useState(false);
    const title = t("unicode.fontCredits.title");
    return (
        <>
            <Tooltip title={title}>
                <IconButton aria-label={title} aria-haspopup="dialog" onClick={() => setOpen(true)} sx={{flexShrink: 0}}>
                    <InfoOutlinedIcon/>
                </IconButton>
            </Tooltip>
            <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby={titleId} fullWidth maxWidth="sm" scroll="paper">
                <DialogTitle id={titleId}>{title}</DialogTitle>
                <DialogContent dividers>
                    {fontCredits.map(item => <CreditItem key={item.name} item={item}/>)}
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setOpen(false)}>{t("unicode.fontCredits.close")}</Button>
                </DialogActions>
            </Dialog>
        </>
    );
};
