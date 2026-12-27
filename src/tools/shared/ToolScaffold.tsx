import React from "react";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DoneIcon from "@mui/icons-material/Done";
import DownloadIcon from "@mui/icons-material/Download";
import RefreshIcon from "@mui/icons-material/Refresh";
import {Box, Button, Container, IconButton, Paper, Stack, Tooltip, Typography, type ContainerProps} from "@mui/material";
import {useTranslation} from "react-i18next";

export const ToolSurface = ({children, maxWidth = "md"}: { children: React.ReactNode; maxWidth?: ContainerProps["maxWidth"] }) => (
    <Container maxWidth={maxWidth} sx={{px: {xs: 1.5, sm: 3}, py: {xs: 1.25, sm: 3}}}>
        <Paper variant="outlined" sx={{p: {xs: 1.5, sm: 2.5}, borderRadius: 2}}>
            {children}
        </Paper>
    </Container>
);

export const ActionRow = ({onRefresh, onCopy, onDownload}: {
    onRefresh: () => void;
    onCopy: () => void;
    onDownload: () => void;
}) => {
    const {t} = useTranslation();

    return (
        <Stack direction="row" spacing={1} useFlexGap sx={{flexWrap: "wrap", "& > button": {flex: {xs: "1 1 auto", sm: "0 0 auto"}}}}>
            <Button variant="contained" sx={{width: {xs: "100%", sm: "auto"}}} startIcon={<RefreshIcon/>} onClick={onRefresh}>{t("toolScaffold.generate")}</Button>
            <CopyButton onCopy={onCopy}/>
            <DownloadButton onDownload={onDownload}/>
        </Stack>
    );
};

export const CopyButton = ({onCopy, disabled = false, label}: {
    onCopy: () => void | Promise<void>;
    disabled?: boolean;
    label?: string;
}) => {
    const {t} = useTranslation();
    const [copied, setCopied] = React.useState(false);

    const handleCopy = async () => {
        await onCopy();
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
    };

    return (
        <Button variant="outlined" startIcon={copied ? <DoneIcon/> : <ContentCopyIcon/>} onClick={handleCopy} disabled={disabled}>
            <Box component="span" sx={{display: "grid"}}>
                <Box component="span" sx={{gridArea: "1 / 1", visibility: copied ? "hidden" : "visible"}}>{label ?? t("toolScaffold.copy")}</Box>
                <Box component="span" role="status" sx={{gridArea: "1 / 1", visibility: copied ? "visible" : "hidden"}}>{t("toolScaffold.copied")}</Box>
            </Box>
        </Button>
    );
};

export const DownloadButton = ({onDownload, disabled = false, label}: {
    onDownload: () => void;
    disabled?: boolean;
    label?: string;
}) => {
    const {t} = useTranslation();

    return (
        <Button variant="outlined" startIcon={<DownloadIcon/>} onClick={onDownload} disabled={disabled}>
            {label ?? t("toolScaffold.download")}
        </Button>
    );
};

export const FieldLabelRow = ({label, children}: { label: string; children: React.ReactNode }) => (
    <Stack direction="row" spacing={0.5} useFlexGap sx={{alignItems: "center", flexWrap: "wrap", justifyContent: "space-between", mb: 0.5}}>
        <Typography variant="subtitle2" color="textSecondary">{label}</Typography>
        <Stack direction="row" spacing={0.25}>{children}</Stack>
    </Stack>
);

export const CopyIconButton = ({onCopy, disabled = false, title}: {
    onCopy: () => void | Promise<void>;
    disabled?: boolean;
    title?: string;
}) => {
    const {t} = useTranslation();
    const [copied, setCopied] = React.useState(false);

    const handleCopy = async () => {
        await onCopy();
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
    };

    return (
        <Tooltip title={copied ? t("toolScaffold.copied") : title ?? t("toolScaffold.copy")}>
            <span>
                <IconButton aria-label={title ?? t("toolScaffold.copy")} onClick={handleCopy} disabled={disabled}>
                    {copied ? <DoneIcon fontSize="small"/> : <ContentCopyIcon fontSize="small"/>}
                </IconButton>
            </span>
        </Tooltip>
    );
};

export const DownloadIconButton = ({onDownload, disabled = false, title}: {
    onDownload: () => void;
    disabled?: boolean;
    title?: string;
}) => {
    const {t} = useTranslation();

    return (
        <Tooltip title={title ?? t("toolScaffold.download")}>
            <span>
                <IconButton aria-label={title ?? t("toolScaffold.download")} onClick={onDownload} disabled={disabled}>
                    <DownloadIcon fontSize="small"/>
                </IconButton>
            </span>
        </Tooltip>
    );
};
