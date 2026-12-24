import React from "react";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import {Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography} from "@mui/material";
import {useTranslation} from "react-i18next";
import {hanRegions, type HanRegion} from "./hanRegional";
import {UnicodeGlyph} from "./UnicodeGlyph";
import type {UnicodeCharacter} from "./unicodeSearch";

export const UnicodeHanStyle = ({character, region, onChange}: {
    character: UnicodeCharacter; region: HanRegion; onChange: (region: HanRegion) => void;
}) => {
    const {t} = useTranslation();
    const [open, setOpen] = React.useState(false);
    const titleId = React.useId();
    const label = t("unicode.hanStyle");
    const regionTiles = (onSelect: (option: HanRegion) => void) => (
        <Box role="group" aria-label={t("unicode.hanGlyphRegion")} sx={{
            display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 144px), 1fr))", gap: 0.75
        }}>
            {hanRegions.map(option => (
                <Button key={option} variant="outlined" size="small" aria-pressed={option === region}
                        onClick={() => onSelect(option)}
                        sx={{
                            display: "grid", gridTemplateColumns: "1.75rem minmax(0, 1fr)", alignItems: "center",
                            gap: 0.75, minWidth: 0, minHeight: 36, px: 0.75, py: 0.5, textAlign: "start",
                            color: "text.primary", borderColor: "divider", textTransform: "none",
                            "&[aria-pressed='true']": {borderColor: "primary.main", bgcolor: "action.selected"}
                        }}>
                    <UnicodeGlyph character={character} hanRegion={option}/>
                    <Typography component="span" variant="caption" sx={{overflowWrap: "anywhere", lineHeight: 1.2}}>
                        {t(`unicode.hanRegions.${option}`)}
                    </Typography>
                </Button>
            ))}
        </Box>
    );
    return (
        <Box sx={theme => ({
            "& > .unicode-han-inline": {display: "none"},
            [theme.breakpoints.up("sm")]: {
                "@container glyph-card (min-width: 340px)": {
                    "&& > .unicode-han-inline": {display: "block"},
                    "&& > .unicode-han-dialog-trigger": {display: "none"}
                }
            }
        })}>
            <Box className="unicode-han-inline">{regionTiles(onChange)}</Box>
            <Button variant="outlined" size="small" aria-haspopup="dialog" onClick={() => setOpen(true)}
                    className="unicode-han-dialog-trigger" fullWidth
                    sx={{minHeight: 36, justifyContent: "space-between", gap: 0.75, textTransform: "none",
                        color: "text.primary", borderColor: "divider"}}>
                <Box component="span" sx={{display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 0.75, textAlign: "start"}}>
                    {label}
                    <Typography component="span" variant="caption" color="text.secondary">
                        {t(`unicode.hanRegions.${region}`)}
                    </Typography>
                </Box>
                <ExpandMoreIcon fontSize="small"/>
            </Button>
            <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby={titleId} fullWidth maxWidth="sm" scroll="paper">
                <DialogTitle id={titleId}>{label}</DialogTitle>
                <DialogContent dividers>
                    {regionTiles(option => { onChange(option); setOpen(false); })}
                </DialogContent>
                <DialogActions><Button onClick={() => setOpen(false)}>{t("unicode.dialogClose")}</Button></DialogActions>
            </Dialog>
        </Box>
    );
};
