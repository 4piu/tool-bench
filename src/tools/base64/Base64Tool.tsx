import React from "react";
import FileOpenIcon from "@mui/icons-material/FileOpen";
import {FormControlLabel, Grid, IconButton, Stack, Switch, TextField, Tooltip, useMediaQuery, useTheme} from "@mui/material";
import {useTranslation} from "react-i18next";
import {base64ToBytes, bytesToBase64, copyText, downloadText} from "../shared/browser";
import {DocumentTabsBar, useDocumentTabs} from "../shared/DocumentTabs";
import {CopyIconButton, DownloadIconButton, FieldLabelRow, ToolSurface} from "../shared/ToolScaffold";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const toUrlSafe = (value: string) => value.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
const fromUrlSafe = (value: string) => {
    const standard = value.replace(/-/g, "+").replace(/_/g, "/");
    return standard.padEnd(Math.ceil(standard.length / 4) * 4, "=");
};
const formatBase64 = (raw: string, urlSafe: boolean) => urlSafe ? toUrlSafe(raw) : raw;

type Base64Document = {
    plainText: string;
    base64: string;
    urlSafe: boolean;
    error: string;
};

const createDocument = (): Base64Document => ({plainText: "", base64: "", urlSafe: false, error: ""});

const Base64Tool = () => {
    const wide = useMediaQuery(useTheme().breakpoints.up("md"));
    const {t} = useTranslation();
    const {documents, activeId, activeDocument, setActiveId, addDocument, closeDocument, closeAll, renameDocument, updateDocument} =
        useDocumentTabs<Base64Document>("base64", createDocument);
    const {plainText, base64, urlSafe, error} = activeDocument;

    const encode = (value: string) => {
        const raw = bytesToBase64(encoder.encode(value));
        updateDocument(activeId, {plainText: value, base64: formatBase64(raw, urlSafe), error: ""});
    };

    const decode = (value: string) => {
        try {
            const nextPlainText = decoder.decode(base64ToBytes(urlSafe ? fromUrlSafe(value) : value));
            updateDocument(activeId, {base64: value, plainText: nextPlainText, error: ""});
        } catch {
            updateDocument(activeId, {base64: value, error: t("base64.malformed")});
        }
    };

    const toggleUrlSafe = (nextUrlSafe: boolean) => {
        const raw = bytesToBase64(encoder.encode(plainText));
        updateDocument(activeId, {urlSafe: nextUrlSafe, base64: formatBase64(raw, nextUrlSafe)});
    };

    const encodeFile = async (file: File) => {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const raw = bytesToBase64(bytes);
        updateDocument(activeId, {
            base64: formatBase64(raw, urlSafe),
            plainText: t("base64.fileSummary", {name: file.name, bytes: bytes.byteLength}),
            error: ""
        });
    };

    return (
        <ToolSurface maxWidth="xl">
            <Stack spacing={{xs: 1.5, sm: 2}}>
                <DocumentTabsBar
                    documents={documents}
                    hasContent={!!(plainText || base64)}
                    activeId={activeId}
                    onSelect={setActiveId}
                    onAdd={addDocument}
                    onClose={closeDocument}
                    onCloseAll={closeAll}
                    onRename={renameDocument}
                />
                <FormControlLabel
                    control={<Switch checked={urlSafe} onChange={event => toggleUrlSafe(event.target.checked)}/>}
                    label={t("base64.urlSafe")}
                />
            </Stack>
            <Grid container spacing={2} sx={{mt: 1}}>
                <Grid size={{xs: 12, md: 6}}>
                    <FieldLabelRow label={t("base64.plainText")}>
                        <Tooltip title={t("base64.openFile")}>
                            <IconButton aria-label={t("base64.openFile")} component="label">
                                <FileOpenIcon fontSize="small"/>
                                <input hidden type="file" onChange={event => event.target.files?.[0] && encodeFile(event.target.files[0])}/>
                            </IconButton>
                        </Tooltip>
                        <CopyIconButton onCopy={() => copyText(plainText)} disabled={!plainText}/>
                        <DownloadIconButton title={t("base64.downloadPlainText")} onDownload={() => downloadText("decoded.txt", plainText)} disabled={!plainText}/>
                    </FieldLabelRow>
                    <TextField value={plainText} onChange={event => encode(event.target.value)} multiline minRows={wide ? 20 : 5} maxRows={wide ? 32 : 16} fullWidth
                               placeholder={t("base64.plainHint")} slotProps={{htmlInput: {"aria-label": t("base64.plainText")}}}/>
                </Grid>
                <Grid size={{xs: 12, md: 6}}>
                    <FieldLabelRow label={t("base64.base64")}>
                        <CopyIconButton onCopy={() => copyText(base64)} disabled={!base64}/>
                        <DownloadIconButton title={t("base64.downloadBase64Text")} onDownload={() => downloadText("encoded.txt", base64)} disabled={!base64}/>
                    </FieldLabelRow>
                    <TextField value={base64} onChange={event => decode(event.target.value)} multiline minRows={wide ? 20 : 5} maxRows={wide ? 32 : 16} fullWidth
                               placeholder="SGVsbG8=" error={Boolean(error)} helperText={error}
                               slotProps={{htmlInput: {"aria-label": t("base64.base64")}}}/>
                </Grid>
            </Grid>
        </ToolSurface>
    );
};

export default Base64Tool;
