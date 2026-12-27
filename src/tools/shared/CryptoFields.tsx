import type {SuiteKey} from "../../lib/crypto/pqc";
import {useId, useRef, useState, type ReactNode} from "react";
import {useKeyStatus} from "./PendingKeys";
import {useTranslation} from "react-i18next";
import FolderOpen from "@mui/icons-material/FolderOpen";
import DescriptionOutlined from "@mui/icons-material/DescriptionOutlined";
import Close from "@mui/icons-material/Close";
import Visibility from "@mui/icons-material/VisibilityOutlined";
import VisibilityOff from "@mui/icons-material/VisibilityOffOutlined";
import ExpandMore from "@mui/icons-material/ExpandMore";
import {
    useMediaQuery,
    Accordion,
    AccordionSummary,
    AccordionDetails,
    IconButton,
    Tooltip,
    Alert,
    Box,
    Button,
    LinearProgress,
    ListSubheader,
    MenuItem,
    Stack,
    Tab,
    Tabs,
    TextField,
    Typography,
} from "@mui/material";
import {ToolSurface, CopyIconButton, DownloadIconButton} from "./ToolScaffold";
import {bytesToBase64, base64ToBytes, copyText, downloadBlob, downloadText} from "./browser";
import {zipSync} from "fflate";
import {utf} from "../../lib/crypto/keys";

export const useLabel = () => {
    const {t} = useTranslation();
    return (id: string) => t("security." + id, {defaultValue: id});
};
export const Row = ({children}: {children: ReactNode}) => (
    <Stack direction="row" sx={{columnGap: {xs: 1, sm: 1.5}, rowGap: 1.5, flexWrap: "wrap", alignItems: "center"}}>
        {children}
    </Stack>
);
export function Workspace({
    tabs,
    tab,
    onTab,
    children,
}: {
    tabs: string[];
    tab: string;
    onTab: (s: string) => void;
    children: ReactNode;
}) {
    const l = useLabel();
    const narrow = useMediaQuery("(max-width:599px)");
    return (
        <ToolSurface>
            <Stack
                spacing={{xs: 1.5, sm: 2.5}}
                sx={{
                    overflowWrap: "anywhere",
                    "& .MuiButton-root": {minHeight: 40},
                    "& .MuiIconButton-root": {minWidth: 40, minHeight: 40},
                }}
            >
                <Tabs
                    value={tab}
                    onChange={(_, s) => onTab(s)}
                    variant={tabs.length > 3 ? "scrollable" : narrow ? "fullWidth" : "standard"}
                    allowScrollButtonsMobile
                    sx={{
                        borderBottom: 1,
                        borderColor: "divider",
                        "& .MuiTab-root": {
                            px: {xs: tabs.length > 3 ? 1.25 : 0.5, sm: 2},
                            minWidth: "min-content",
                            overflowWrap: "normal",
                            lineHeight: 1.35,
                        },
                    }}
                >
                    {tabs.map((s) => (
                        <Tab key={s} value={s} label={l(s)} />
                    ))}
                </Tabs>
                {crypto.subtle ? children : <Alert severity="error">{l("unsupported")}</Alert>}
            </Stack>
        </ToolSurface>
    );
}

type FieldProps = {label: string; value: string; set: (s: string) => void};
export function Select({label, value, set, options, groups}: FieldProps & {options: string[]; groups?: Record<string, string>}) {
    const l = useLabel();
    return (
        <TextField
            select
            size="small"
            label={l(label)}
            value={value}
            onChange={(e) => set(e.target.value)}
            sx={{flex: "1 1 180px", minWidth: 0}}
        >
            {options.flatMap((s) => [
                groups?.[s] && <ListSubheader key={"group-" + s} disableSticky>{l(groups[s])}</ListSubheader>,
                <MenuItem key={s} value={s}>
                    {l(s)}
                </MenuItem>,
            ].filter(Boolean))}
        </TextField>
    );
}
export function Password({
    value,
    set,
    label = "password",
    helper,
}: Omit<FieldProps, "label"> & {label?: string; helper?: string}) {
    const l = useLabel();
    return (
        <TextField
            fullWidth
            type="password"
            size="small"
            helperText={helper}
            autoComplete="new-password"
            label={l(label)}
            value={value}
            onChange={(e) => set(e.target.value)}
        />
    );
}
export function Fold({title, children}: {title: string; children: ReactNode}) {
    return (
        <Accordion variant="outlined" disableGutters sx={{borderRadius: 1, "&:before": {display: "none"}}}>
            <AccordionSummary expandIcon={<ExpandMore />}>
                <Typography variant="subtitle2">{title}</Typography>
            </AccordionSummary>
            <AccordionDetails>
                <Stack spacing={1.5}>{children}</Stack>
            </AccordionDetails>
        </Accordion>
    );
}

function FileRow({file, remove}: {file: File; remove: () => void}) {
    const {t, i18n} = useTranslation();
    const size = new Intl.NumberFormat(i18n.language, {style: "unit", unit: "byte", unitDisplay: "long"}).format(
        file.size,
    );
    return (
        <Stack
            direction="row"
            sx={{alignItems: "center", gap: 1.5, bgcolor: "action.hover", borderRadius: 1, pl: 1.5, pr: 0.5, py: 0.75}}
        >
            <DescriptionOutlined color="action" />
            <Box sx={{flex: 1, minWidth: 0}}>
                <Typography variant="body2" sx={{fontWeight: 500, overflowWrap: "anywhere"}}>
                    <bdi>{file.name}</bdi>
                </Typography>
                <Typography variant="caption" color="textSecondary">
                    {size}
                </Typography>
            </Box>
            <Tooltip title={t("hash.remove")}>
                <IconButton aria-label={t("hash.remove") + " " + file.name} onClick={remove}>
                    <Close fontSize="small" />
                </IconButton>
            </Tooltip>
        </Stack>
    );
}

type FileFieldProps = FieldProps & {
    placeholder?: string;
    helper?: string;
    attachment?: {file?: File; setFile: (file?: File) => void};
};
export function Input({label, value, set, placeholder, helper, attachment}: FileFieldProps) {
    const l = useLabel(),
        id = useId();
    const picker = useRef<HTMLInputElement>(null);
    const [loaded, setLoaded] = useState<File>();
    const [failed, setFailed] = useState(false);
    const file = attachment ? attachment.file : loaded;
    const read = async (file: File) => {
        if (!file) return;
        if (attachment) {
            attachment.setFile(file);
            return;
        }
        setFailed(false);
        try {
            const b = new Uint8Array(await file.arrayBuffer());
            // Small SPKI and PKCS#8 files use the short ASN.1 length form.
            const der = b[0] === 48 && (b[1] >= 128 || (b[1] === b.length - 2 && (b[2] === 2 || b[2] === 48)));
            set(der ? bytesToBase64(b) : new TextDecoder().decode(b));
            setLoaded(file);
        } catch {
            setFailed(true);
        }
    };
    return (
        <Stack
            spacing={1}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
                e.preventDefault();
                void read(e.dataTransfer.files[0]);
            }}
        >
            <Row>
                <Typography component="label" id={id + "-label"} htmlFor={id} variant="subtitle2" sx={{flexGrow: 1}}>
                    {l(label)}
                </Typography>
                <Button
                    variant="outlined"
                    aria-describedby={id + "-label"}
                    startIcon={<FolderOpen />}
                    onClick={() => picker.current?.click()}
                >
                    {l("open")}
                </Button>
                <input
                    id={attachment && file ? id : undefined}
                    ref={picker}
                    hidden
                    type="file"
                    onChange={(e) => {
                        void read(e.target.files[0]);
                        e.target.value = "";
                    }}
                />
            </Row>
            {file && (
                <FileRow
                    file={file}
                    remove={() => {
                        if (attachment) attachment.setFile();
                        else {
                            setLoaded(undefined);
                            set("");
                        }
                    }}
                />
            )}
            {failed && <Alert severity="error">{l("error")}</Alert>}
            {!(attachment && file) && (
                <TextField
                    id={id}
                    fullWidth
                    multiline
                    minRows={3}
                    maxRows={8}
                    size="small"
                    value={value}
                    placeholder={placeholder ?? (attachment ? undefined : "-----BEGIN \u2026")}
                    slotProps={{
                        htmlInput: {dir: attachment ? "auto" : "ltr", spellCheck: false, autoComplete: "off"},
                        input: {sx: attachment ? {} : {fontFamily: "monospace", fontSize: 14}},
                    }}
                    onChange={(e) => {
                        setLoaded(undefined);
                        set(e.target.value);
                    }}
                    helperText={helper}
                />
            )}
        </Stack>
    );
}

export function Fingerprint({value, label = "SHA-256"}: {value: string; label?: string}) {
    return (
        <Stack direction="row" sx={{alignItems: "center", gap: 1}}>
            <Box sx={{flex: 1, minWidth: 0}}>
                <Typography variant="caption" color="textSecondary">
                    {label}
                </Typography>
                <Typography dir="ltr" sx={{fontFamily: "monospace", fontSize: 13, overflowWrap: "anywhere"}}>
                    {value}
                </Typography>
            </Box>
            <CopyIconButton onCopy={() => copyText(value)} />
        </Stack>
    );
}

export function Output({
    label,
    text,
    file,
    secret,
    extra,
    children,
}: {
    label: string;
    text: string;
    file: string;
    extra?: ReactNode;
    secret?: SuiteKey | Uint8Array;
    children?: ReactNode;
}) {
    const l = useLabel();
    const [show, setShow] = useState(false);
    const pending = useKeyStatus();
    const download = () => {
        file.endsWith(".der") ? downloadBlob(file, new Blob([base64ToBytes(text)])) : downloadText(file, text);
        if (secret) pending.release(secret);
    };
    return (
        <Stack
            spacing={1}
            sx={{
                border: 1,
                borderColor: "divider",
                borderRadius: 2,
                p: {xs: 1, sm: 1.5},
                "& .MuiIconButton-root": {minWidth: 40, minHeight: 40},
            }}
        >
            <Row>
                <Stack direction="row" sx={{flex: "1 1 0", minWidth: 0, alignItems: "center", gap: 0.5}}>
                    <Typography variant="subtitle1" sx={{fontWeight: 600, overflowWrap: "anywhere"}}>{l(label)}</Typography>
                    {secret && (
                        <Tooltip title={l(show ? "hide" : "reveal")}>
                            <IconButton aria-label={l(show ? "hide" : "reveal")} onClick={() => setShow(!show)}>
                                {show ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                            </IconButton>
                        </Tooltip>
                    )}
                </Stack>
                {children && (
                    <Box sx={{width: {xs: "100%", sm: 215}, order: {xs: 2, sm: 0}, display: "flex"}}>{children}</Box>
                )}
                <Stack direction="row" sx={{alignItems: "center"}}>
                    <CopyIconButton
                        disabled={!text}
                        onCopy={async () => {
                            await copyText(text);
                            if (secret) pending.release(secret);
                        }}
                    />
                    <DownloadIconButton disabled={!text} onDownload={download} />
                </Stack>
            </Row>
            {extra}
            <Box
                component="pre"
                dir="ltr"
                sx={{
                    textAlign: "start",
                    m: 0,
                    p: 1.5,
                    bgcolor: "action.hover",
                    borderRadius: 1,
                    maxHeight: 210,
                    overflow: "auto",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-all",
                    fontSize: 13,
                }}
            >
                {secret && !show ? "••••••••••••••••••••••••" : text}
            </Box>
        </Stack>
    );
}
export function useTask() {
    const l = useLabel();
    const [busy, setBusy] = useState(false),
        [error, setError] = useState("");
    async function run(job: () => Promise<void>) {
        if (busy) return;
        setBusy(true);
        setError("");
        try {
            await job();
        } catch (e) {
            const code = e instanceof Error ? e.message : "";
            setError(
                ["mismatch", "issuerError", "names", "unsupportedKey", "kemKey", "kemPrivate"].includes(code)
                    ? (code === "names" ? "badNames" : code) : "error",
            );
        } finally {
            setBusy(false);
        }
    }
    return {
        busy,
        run,
        status: busy ? (
            <LinearProgress
                sx={{position: "fixed", top: 0, insetInline: 0, zIndex: (theme) => theme.zIndex.modal + 1}}
            />
        ) : error ? (
            <Alert severity="error" onClose={() => setError("")}>
                {l(error)}
            </Alert>
        ) : null,
    };
}
export function zip(name: string, files: Record<string, string>) {
    const data = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, utf(v)])));
    downloadBlob(name + ".zip", new Blob([new Uint8Array(data)]));
}
