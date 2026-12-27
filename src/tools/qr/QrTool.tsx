import React from "react";
import DownloadIcon from "@mui/icons-material/Download";
import UploadIcon from "@mui/icons-material/Upload";
import QrCode from "qrcode";
import {Alert, Box, Button, FormControl, Grid, InputLabel, MenuItem, Select, Slider, Stack, TextField, Typography} from "@mui/material";
import type {SelectChangeEvent} from "@mui/material/Select";
import {useTranslation} from "react-i18next";
import {useLocalStorageState} from "../shared/hooks";
import {ToolSurface} from "../shared/ToolScaffold";

type QrFormat = "image/png" | "image/jpeg" | "image/webp" | "svg";
type ErrorCorrectionLevel = "L" | "M" | "Q" | "H";
type QrPreset = "free" | "url" | "wifi" | "email" | "sms" | "vcard";

const svgToDataUrl = (svg: string) => `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;

const fileToDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file"));
    reader.readAsDataURL(file);
});

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Failed to load image"));
    image.src = src;
});

const embedLogoInRaster = async (baseDataUrl: string, logoDataUrl: string, sizeRatio: number, mimeType: string, quality: number) => {
    const [qrImage, logoImage] = await Promise.all([loadImage(baseDataUrl), loadImage(logoDataUrl)]);
    const canvas = document.createElement("canvas");
    canvas.width = qrImage.naturalWidth;
    canvas.height = qrImage.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    context.drawImage(qrImage, 0, 0);
    const logoSize = Math.round(canvas.width * sizeRatio);
    const x = (canvas.width - logoSize) / 2;
    const y = (canvas.height - logoSize) / 2;
    const pad = Math.round(logoSize * 0.12);
    context.fillStyle = "#ffffff";
    context.fillRect(x - pad, y - pad, logoSize + pad * 2, logoSize + pad * 2);
    context.drawImage(logoImage, x, y, logoSize, logoSize);
    return canvas.toDataURL(mimeType, quality);
};

const embedLogoInSvg = (svg: string, logoDataUrl: string, sizeRatio: number) => {
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    const svgEl = doc.documentElement;
    const width = Number(svgEl.getAttribute("width")) || 100;
    const height = Number(svgEl.getAttribute("height")) || 100;
    const logoSize = width * sizeRatio;
    const x = (width - logoSize) / 2;
    const y = (height - logoSize) / 2;
    const pad = logoSize * 0.12;
    const ns = "http://www.w3.org/2000/svg";
    const rect = doc.createElementNS(ns, "rect");
    rect.setAttribute("x", String(x - pad));
    rect.setAttribute("y", String(y - pad));
    rect.setAttribute("width", String(logoSize + pad * 2));
    rect.setAttribute("height", String(logoSize + pad * 2));
    rect.setAttribute("fill", "#ffffff");
    const image = doc.createElementNS(ns, "image");
    image.setAttribute("x", String(x));
    image.setAttribute("y", String(y));
    image.setAttribute("width", String(logoSize));
    image.setAttribute("height", String(logoSize));
    image.setAttribute("href", logoDataUrl);
    svgEl.appendChild(rect);
    svgEl.appendChild(image);
    return new XMLSerializer().serializeToString(svgEl);
};

const QrTool = () => {
    const {t} = useTranslation();
    const [text, setText] = useLocalStorageState("qr.text", "");
    const [format, setFormat] = useLocalStorageState<QrFormat>("qr.format", "image/png");
    const [errorCorrectionLevel, setErrorCorrectionLevel] = useLocalStorageState<ErrorCorrectionLevel>("qr.ec", "M");
    const [dark, setDark] = useLocalStorageState("qr.dark", "#000000");
    const [light, setLight] = useLocalStorageState("qr.light", "#ffffff");
    const [margin, setMargin] = useLocalStorageState("qr.margin", 2);
    const [scale, setScale] = useLocalStorageState("qr.scale", 6);
    const [quality, setQuality] = useLocalStorageState("qr.quality", 0.9);
    const [preset, setPreset] = useLocalStorageState<QrPreset>("qr.preset", "free");
    const [presetFields, setPresetFields] = useLocalStorageState("qr.presetFields", {
        url: "",
        ssid: "",
        password: "",
        encryption: "WPA",
        email: "",
        subject: "",
        body: "",
        phone: "",
        firstName: "",
        lastName: "",
        organization: "",
        website: ""
    });
    const [logoDataUrl, setLogoDataUrl] = React.useState<string | null>(null);
    const [logoSizeRatio, setLogoSizeRatio] = useLocalStorageState("qr.logoSizeRatio", 0.22);
    const [logoError, setLogoError] = React.useState("");
    const [preview, setPreview] = React.useState<{text: string; format: QrFormat; url: string}>();
    const dataUrl = preview?.text === text && preview.format === format ? preview.url : "";
    const extension = format === "svg" ? "svg" : format.split("/")[1];
    const requiredPresetFields = {
        free: [], url: [presetFields.url], wifi: [presetFields.ssid], email: [presetFields.email], sms: [presetFields.phone],
        vcard: [presetFields.firstName, presetFields.lastName, presetFields.organization, presetFields.email, presetFields.phone, presetFields.website]
    };
    const canApplyPreset = requiredPresetFields[preset].some(value => value.trim());

    const handleLogoFile = async (file: File | undefined) => {
        if (!file) return;
        try {
            setLogoDataUrl(await fileToDataUrl(file));
            setLogoError("");
        } catch {
            setLogoError(t("qr.logoReadFailed"));
        }
    };

    const updatePresetField = (key: keyof typeof presetFields, value: string) => {
        setPresetFields(fields => ({...fields, [key]: value}));
    };

    const presetField = (key: keyof typeof presetFields, placeholder?: string) => (
        <TextField label={t(`qr.field.${key}`)} value={presetFields[key]} placeholder={placeholder}
                   onChange={event => updatePresetField(key, event.target.value)} fullWidth
                   slotProps={placeholder ? {inputLabel: {shrink: true}} : undefined}/>
    );

    const applyPreset = () => {
        if (preset === "url") setText(presetFields.url);
        if (preset === "wifi") setText(`WIFI:T:${presetFields.encryption};S:${presetFields.ssid};P:${presetFields.password};;`);
        if (preset === "email") setText(`mailto:${presetFields.email}?subject=${encodeURIComponent(presetFields.subject)}&body=${encodeURIComponent(presetFields.body)}`);
        if (preset === "sms") setText(`SMSTO:${presetFields.phone}:${presetFields.body}`);
        if (preset === "vcard") {
            setText([
                "BEGIN:VCARD",
                "VERSION:3.0",
                `N:${presetFields.lastName};${presetFields.firstName};;;`,
                `FN:${presetFields.firstName} ${presetFields.lastName}`,
                `ORG:${presetFields.organization}`,
                `TEL:${presetFields.phone}`,
                `EMAIL:${presetFields.email}`,
                `URL:${presetFields.website}`,
                "END:VCARD"
            ].join("\n"));
        }
    };

    React.useEffect(() => {
        if (!text) {
            setPreview(undefined);
            setLogoError("");
            return;
        }
        let cancelled = false;
        const options = {
            errorCorrectionLevel,
            margin,
            scale,
            quality,
            color: {dark, light}
        };

        const build = async () => {
            try {
                if (format === "svg") {
                    const svg = await QrCode.toString(text, {...options, type: "svg"});
                    const finalSvg = logoDataUrl ? embedLogoInSvg(svg, logoDataUrl, logoSizeRatio) : svg;
                    if (!cancelled) setPreview({text, format, url: svgToDataUrl(finalSvg)});
                } else {
                    const base = await QrCode.toDataURL(text, {...options, type: format});
                    const finalDataUrl = logoDataUrl ? await embedLogoInRaster(base, logoDataUrl, logoSizeRatio, format, quality) : base;
                    if (!cancelled) setPreview({text, format, url: finalDataUrl});
                }
                if (!cancelled) setLogoError("");
            } catch (err) {
                if (!cancelled) setLogoError(err instanceof Error ? err.message : t("qr.renderFailed"));
            }
        };

        build();
        return () => {
            cancelled = true;
        };
    }, [dark, errorCorrectionLevel, format, light, logoDataUrl, logoSizeRatio, margin, quality, scale, text, t]);

    return (
        <ToolSurface>
            <Stack spacing={{xs: 1.5, sm: 3}}>
                <FormControl>
                    <InputLabel id="qr-presetBuilder-label">{t("qr.presetBuilder")}</InputLabel>
                    <Select labelId="qr-presetBuilder-label" value={preset} label={t("qr.presetBuilder")} onChange={(event: SelectChangeEvent) => setPreset(event.target.value as QrPreset)}>
                        <MenuItem value="free">{t("qr.presetOption.free")}</MenuItem>
                        <MenuItem value="url">{t("qr.presetOption.url")}</MenuItem>
                        <MenuItem value="wifi">{t("qr.presetOption.wifi")}</MenuItem>
                        <MenuItem value="email">{t("qr.presetOption.email")}</MenuItem>
                        <MenuItem value="sms">{t("qr.presetOption.sms")}</MenuItem>
                        <MenuItem value="vcard">{t("qr.presetOption.vcard")}</MenuItem>
                    </Select>
                </FormControl>
                {preset !== "free" && (
                    <Grid container spacing={2}>
                        {preset === "url" && <Grid size={{xs: 12}}>{presetField("url", "https://example.com/")}</Grid>}
                        {preset === "wifi" && (
                            <>
                                <Grid size={{xs: 12, sm: 4}}>{presetField("ssid", t("qr.ssidHint"))}</Grid>
                                <Grid size={{xs: 12, sm: 4}}>{presetField("password")}</Grid>
                                <Grid size={{xs: 12, sm: 4}}>{presetField("encryption")}</Grid>
                            </>
                        )}
                        {(preset === "email" || preset === "vcard") && <Grid size={{xs: 12, sm: 6}}>{presetField("email", "hello@example.com")}</Grid>}
                        {preset === "email" && <Grid size={{xs: 12, sm: 6}}>{presetField("subject")}</Grid>}
                        {(preset === "email" || preset === "sms") && <Grid size={{xs: 12}}>{presetField("body")}</Grid>}
                        {(preset === "sms" || preset === "vcard") && <Grid size={{xs: 12, sm: 6}}>{presetField("phone", "+15555550123")}</Grid>}
                        {preset === "vcard" && (
                            <>
                                <Grid size={{xs: 12, sm: 6}}>{presetField("firstName", t("qr.firstNameHint"))}</Grid>
                                <Grid size={{xs: 12, sm: 6}}>{presetField("lastName", t("qr.lastNameHint"))}</Grid>
                                <Grid size={{xs: 12, sm: 6}}>{presetField("organization", t("qr.organizationHint"))}</Grid>
                                <Grid size={{xs: 12, sm: 6}}>{presetField("website", "https://example.com/")}</Grid>
                            </>
                        )}
                        <Grid size={{xs: 12}}>
                            <Button variant="contained" onClick={applyPreset} disabled={!canApplyPreset}>{t("qr.applyPreset")}</Button>
                        </Grid>
                    </Grid>
                )}
                <TextField label={t("qr.text")} value={text} onChange={event => setText(event.target.value)} multiline minRows={4}
                           placeholder="https://example.com/" slotProps={{inputLabel: {shrink: true}}}/>
                <Grid container spacing={2}>
                    <Grid size={{xs: 12, sm: 6}}>
                        <FormControl fullWidth>
                            <InputLabel id="qr-format-label">{t("qr.format")}</InputLabel>
                            <Select labelId="qr-format-label" value={format} label={t("qr.format")} onChange={(event: SelectChangeEvent) => setFormat(event.target.value as QrFormat)}>
                                <MenuItem value="svg">SVG</MenuItem>
                                <MenuItem value="image/png">PNG</MenuItem>
                                <MenuItem value="image/jpeg">JPG</MenuItem>
                                <MenuItem value="image/webp">WEBP</MenuItem>
                            </Select>
                        </FormControl>
                    </Grid>
                    <Grid size={{xs: 12, sm: 6}}>
                        <FormControl fullWidth>
                            <InputLabel id="qr-errorCorrection-label">{t("qr.errorCorrection")}</InputLabel>
                            <Select labelId="qr-errorCorrection-label" value={errorCorrectionLevel} label={t("qr.errorCorrection")} onChange={(event: SelectChangeEvent) => setErrorCorrectionLevel(event.target.value as ErrorCorrectionLevel)}>
                                <MenuItem value="L">L (~7%)</MenuItem>
                                <MenuItem value="M">M (~15%)</MenuItem>
                                <MenuItem value="Q">Q (~25%)</MenuItem>
                                <MenuItem value="H">H (~30%)</MenuItem>
                            </Select>
                        </FormControl>
                    </Grid>
                    <Grid size={{xs: 12, sm: 6}}>
                        <TextField label={t("qr.foreground")} type="color" value={dark} onChange={event => setDark(event.target.value)} fullWidth/>
                    </Grid>
                    <Grid size={{xs: 12, sm: 6}}>
                        <TextField label={t("qr.background")} type="color" value={light} onChange={event => setLight(event.target.value)} fullWidth/>
                    </Grid>
                </Grid>
                <Stack spacing={1.5}>
                    <Typography variant="subtitle2">{t("qr.logo")}</Typography>
                    <Stack direction={{xs: "column", sm: "row"}} spacing={1} sx={{alignItems: {sm: "center"}}}>
                        <Button component="label" variant="outlined" startIcon={<UploadIcon/>}>
                            {logoDataUrl ? t("qr.replaceLogo") : t("qr.uploadLogo")}
                            <input hidden type="file" accept="image/*" onChange={event => handleLogoFile(event.target.files?.[0])}/>
                        </Button>
                        {logoDataUrl && (
                            <>
                                <Box component="img" src={logoDataUrl} alt={t("qr.logoPreviewAlt")} sx={{width: 40, height: 40, objectFit: "contain", borderRadius: 1, border: 1, borderColor: "divider"}}/>
                                <Button variant="outlined" color="inherit" onClick={() => setLogoDataUrl(null)}>{t("qr.removeLogo")}</Button>
                            </>
                        )}
                    </Stack>
                    {logoDataUrl && (
                        <Box>
                            <Typography id="qr-logoSize-label" gutterBottom>{t("qr.logoSize", {percent: Math.round(logoSizeRatio * 100)})}</Typography>
                            <Slider aria-labelledby="qr-logoSize-label" value={logoSizeRatio} min={0.1} max={0.35} step={0.01} onChange={(_, value) => setLogoSizeRatio(value as number)}/>
                        </Box>
                    )}
                    {logoDataUrl && errorCorrectionLevel !== "H" && (
                        <Alert severity="info">{t("qr.useHighErrorCorrection")}</Alert>
                    )}
                    {logoError && <Alert severity="error">{logoError}</Alert>}
                </Stack>
                <Box>
                    <Typography id="qr-margin-label" gutterBottom>{t("qr.margin", {margin})}</Typography>
                    <Slider aria-labelledby="qr-margin-label" value={margin} min={0} max={10} step={1} onChange={(_, value) => setMargin(value as number)}/>
                </Box>
                <Box>
                    <Typography id="qr-scale-label" gutterBottom>{t("qr.scale", {scale})}</Typography>
                    <Slider aria-labelledby="qr-scale-label" value={scale} min={2} max={16} step={1} onChange={(_, value) => setScale(value as number)}/>
                </Box>
                {(format === "image/jpeg" || format === "image/webp") && (
                    <Box>
                        <Typography id="qr-quality-label" gutterBottom>{t("qr.quality", {quality})}</Typography>
                        <Slider aria-labelledby="qr-quality-label" value={quality} min={0.1} max={1} step={0.05} onChange={(_, value) => setQuality(value as number)}/>
                    </Box>
                )}
                {dataUrl && (
                    <Box sx={{textAlign: "center"}}>
                        <Box component="img" src={dataUrl} alt={t("qr.qrCodeAlt")} sx={{width: "100%", maxWidth: 360, borderRadius: 2}}/>
                    </Box>
                )}
                <Button
                    variant="contained"
                    startIcon={<DownloadIcon/>}
                    href={dataUrl || undefined}
                    download={`qr-code.${extension}`}
                    disabled={!dataUrl}
                >
                    {t("qr.download", {extension: extension.toUpperCase()})}
                </Button>
            </Stack>
        </ToolSurface>
    );
};

export default QrTool;
