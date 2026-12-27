import {useEffect, useState} from "react";
import {
    Alert,
    IconButton,
    Menu,
    MenuItem,
    ListItemIcon,
    Tooltip,
    List,
    ListItem,
    InputAdornment,
    Box,
    Button,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Divider,
    Paper,
    Stack,
    TextField,
    Typography,
    useMediaQuery,
} from "@mui/material";
import MoreHoriz from "@mui/icons-material/MoreHoriz";
import Add from "@mui/icons-material/Add";
import UploadFile from "@mui/icons-material/UploadFile";
import Download from "@mui/icons-material/Download";
import Language from "@mui/icons-material/Language";
import Search from "@mui/icons-material/Search";
import Refresh from "@mui/icons-material/Refresh";
import Close from "@mui/icons-material/Close";
import DeleteOutline from "@mui/icons-material/DeleteOutlined";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import DeleteSweepOutlined from "@mui/icons-material/DeleteSweepOutlined";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import {algorithms, der, describe, fingerprint, formatKey, hex, parseKey} from "../../lib/crypto/keys";
import {
    Input,
    Fold,
    Fingerprint,
    Output,
    Password,
    Row,
    Select,
    useLabel,
    useTask,
    Workspace,
    zip,
} from "../shared/CryptoFields";
import {downloadBlob, downloadText} from "../shared/browser";
import {useKeyStatus} from "../shared/PendingKeys";
import {
    certificate,
    chain,
    checkKey,
    defaults,
    extension,
    importCA,
    isCA,
    issue,
    matches,
    namesOf,
    pfx,
    inspectChain,
    request,
    subject,
    valid,
    type Entry,
    type Form,
} from "./pki";

function Summary({entry}: {entry: Entry}) {
    const l = useLabel(),
        c = entry.cert;
    const remaining = Math.ceil((c.notAfter.value.getTime() - Date.now()) / 86400000);
    const names = namesOf(c),
        title = subject(c.subject) || names[0];
    const Icon = isCA(c) ? WorkspacePremiumOutlined : Language;
    return (
        <Stack direction="row" sx={{alignItems: "flex-start", gap: 1.5, minWidth: 0}}>
            <Box
                sx={{
                    display: "grid",
                    placeItems: "center",
                    bgcolor: "action.selected",
                    borderRadius: 2,
                    width: 40,
                    height: 40,
                    flexShrink: 0,
                }}
            >
                <Icon color="primary" />
            </Box>
            <Stack spacing={0.5} sx={{minWidth: 0, overflowWrap: "anywhere"}}>
                <Row>
                    <Typography variant="subtitle2" sx={{fontWeight: 600}}>
                        <bdi>{title}</bdi>
                    </Typography>
                    <Chip
                        size="small"
                        variant="outlined"
                        color={!valid(c) ? "error" : remaining < 30 ? "warning" : "success"}
                        label={l(!valid(c) ? "invalid" : remaining < 30 ? "soon" : "valid")}
                    />
                </Row>
                <Typography variant="body2" color="textSecondary">
                    {l("expires")} {c.notAfter.value.toLocaleDateString()}
                </Typography>
                {names.length > 0 && names.join(", ") !== title && (
                    <Typography variant="body2" color="textSecondary">
                        <bdi>{names.join(", ")}</bdi>
                    </Typography>
                )}
            </Stack>
        </Stack>
    );
}
function Property({label, value}: {label: string; value: string}) {
    return (
        <Box
            sx={{
                display: "grid",
                gridTemplateColumns: {xs: "1fr", sm: "minmax(125px, 30%) 1fr"},
                gap: {xs: 0, sm: 1},
                overflowWrap: "anywhere",
            }}
        >
            <Typography variant="body2" color="textSecondary">
                {label}
            </Typography>
            <Typography variant="body2">
                <bdi>{value}</bdi>
            </Typography>
        </Box>
    );
}
function Details({entry}: {entry: Entry}) {
    const pending = useKeyStatus();
    const l = useLabel(),
        c = entry.cert,
        task = useTask();
    const [password, setPassword] = useState("");
    const [hash, setHash] = useState(""),
        [algorithm, setAlgorithm] = useState("");
    useEffect(() => {
        let active = true;
        fingerprint(der(c)).then((value) => {
            if (active) setHash(value);
        });
        c.getPublicKey()
            .then(describe)
            .catch(() => c.subjectPublicKeyInfo.algorithm.algorithmId)
            .then((name) => {
                if (active) setAlgorithm(name);
            });
        return () => {
            active = false;
        };
    }, [c]);
    const full = chain(entry).map(certificate).join("");
    const name = (namesOf(c)[0] || subject(c.subject) || "certificate").replace(/[^a-zA-Z0-9.-]/g, "_");
    const usage = extension(c, "2.5.29.15")?.valueBlock.valueHexView[0] ?? 0;
    const purposes: string[] = extension(c, "2.5.29.37")?.keyPurposes ?? [];
    const keyFile = () => formatKey(entry.key, "PEM", password);
    const usages = [
        usage & 128 ? "digitalSignature" : "",
        usage & 32 ? "keyEncipherment" : "",
        usage & 4 ? "keyCertSign" : "",
        usage & 2 ? "cRLSign" : "",
        ...purposes.map((v) =>
            v === "1.3.6.1.5.5.7.3.1" ? "serverAuth" : v === "1.3.6.1.5.5.7.3.2" ? "clientAuth" : v,
        ),
    ]
        .filter(Boolean)
        .join(", ");
    const sig =
        {"1.2.840.10045.4.3.2": "ECDSA SHA-256", "1.2.840.113549.1.1.11": "RSA SHA-256"}[
            c.signatureAlgorithm.algorithmId
        ] ?? c.signatureAlgorithm.algorithmId;
    return (
        <Stack spacing={2}>
            <Summary entry={entry} />
            <Stack spacing={0.75}>
                <Property label={l("issuer")} value={subject(c.issuer)} />
                <Property label={l("algorithm")} value={algorithm} />
                <Property label={l("serial")} value={hex(c.serialNumber.valueBlock.valueHexView)} />
                {hash && <Fingerprint value={hash} />}
            </Stack>
            <Fold title={l("extensions")}>
                <Property
                    label={l("validity")}
                    value={c.notBefore.value.toLocaleString() + " – " + c.notAfter.value.toLocaleString()}
                />
                <Property label={l("signature")} value={sig} />
                <Property label={l("type")} value={[isCA(c) ? "CA" : "TLS", usages].filter(Boolean).join(" \u00b7 ")} />
                <Property
                    label="OID"
                    value={c.extensions?.map((e) => e.extnID + (e.critical ? "*" : "")).join(", ") || "\u2014"}
                />
            </Fold>
            <Output label="cert" text={certificate(c)} file={name + ".crt"} />
            <Row>
                <Button
                    variant="outlined"
                    startIcon={<Download />}
                    onClick={() => downloadBlob(name + ".cer", new Blob([der(c)]))}
                >
                    DER
                </Button>
                <Button variant="outlined" startIcon={<Download />} onClick={() => downloadText("fullchain.pem", full)}>
                    fullchain.pem
                </Button>
            </Row>
            {entry.key && (
                <>
                    <Divider />
                    <Password label="protect" value={password} set={setPassword} helper={l("passHint")} />
                    <Row>
                        <Button
                            variant="outlined"
                            startIcon={<Download />}
                            disabled={task.busy}
                            onClick={() => {
                                if (password || confirm(l("plain")))
                                    void task.run(async () => {
                                        downloadText(name + ".key", await keyFile());
                                        pending.release(entry.key);
                                    });
                            }}
                        >
                            {l("private")}
                        </Button>
                        <Button
                            variant="outlined"
                            startIcon={<Download />}
                            disabled={!password || task.busy}
                            onClick={() =>
                                task.run(async () => {
                                    downloadBlob(name + ".p12", new Blob([await pfx(entry, password)]));
                                    pending.release(entry.key);
                                })
                            }
                        >
                            PKCS#12
                        </Button>
                        <Button
                            variant="contained"
                            startIcon={<Download />}
                            disabled={task.busy}
                            onClick={() => {
                                if (password || confirm(l("plain")))
                                    void task.run(async () => {
                                        zip(name, {
                                            [name + ".crt"]: certificate(c),
                                            [name + ".key"]: await keyFile(),
                                            "fullchain.pem": full,
                                        });
                                        pending.release(entry.key);
                                    });
                            }}
                        >
                            {l("bundle")}
                        </Button>
                    </Row>
                </>
            )}
            {task.status}
        </Stack>
    );
}
function Editor({
    mode,
    parent,
    previous,
    save,
}: {
    mode: string;
    parent?: Entry;
    previous?: Entry;
    save: (e: Entry) => void;
}) {
    const ca = ["root", "intermediate", "importCA"].includes(mode);
    const l = useLabel(),
        task = useTask();
    const [form, setForm] = useState<Form>(() => {
        if (!previous)
            return {
                ...defaults,
                days: ca ? (mode === "root" ? 3650 : 1825) : 365,
                name: ca ? "ToolBench " + (mode === "root" ? "Root" : "Intermediate") + " CA" : "",
            };
        const c = previous.cert;
        const attr = (oid: string) =>
            String(c.subject.typesAndValues.find((v) => v.type === oid)?.value.valueBlock.value ?? "");
        const purposes: string[] = extension(c, "2.5.29.37")?.keyPurposes ?? [];
        const alg = previous.key?.algorithm;
        return {
            ...defaults,
            names: namesOf(c).join("\n"),
            name: attr("2.5.4.3"),
            org: attr("2.5.4.10"),
            country: attr("2.5.4.6"),
            days: Math.max(1, Math.round((c.notAfter.value.getTime() - c.notBefore.value.getTime()) / 86400000)),
            algorithm:
                alg?.name === "ECDSA"
                    ? (alg as EcKeyAlgorithm).namedCurve
                    : alg
                      ? "RSA " + (alg as RsaKeyAlgorithm).modulusLength
                      : defaults.algorithm,
            profile: purposes.length === 2 ? "both" : purposes[0]?.endsWith(".2") ? "client" : "server",
        };
    });
    const [source, setSource] = useState(mode === "importCA" ? "existing" : "newKey");
    const [text, setText] = useState("");
    const [result, setResult] = useState<Awaited<ReturnType<typeof request>>>();
    const props = (k: keyof Form) => ({
        label: k,
        value: String(form[k]),
        set: (v: string) => setForm((s) => ({...s, [k]: k === "days" ? Number(v) : v})),
    });
    const field = (k: keyof Form) => (
        <TextField
            size="small"
            type={k === "days" ? "number" : "text"}
            sx={{flex: k === "name" ? undefined : "1 1 200px", minWidth: 0}}
            label={l(k)}
            value={form[k]}
            onChange={(e) => props(k).set(e.target.value)}
        />
    );
    const submit = () =>
        task.run(async () => {
            const f = {
                ...form,
                privateKey: source === "existing" ? form.privateKey : "",
                csr: source === "CSR" ? form.csr : "",
            };
            if ((source === "existing" && !f.privateKey) || (source === "CSR" && !f.csr)) throw Error();
            if (mode === "CSR") {
                const result = await request(f);
                if (source === "newKey") pending.track(result.key);
                setResult(result);
            } else {
                const entry =
                    mode === "importCA"
                        ? await importCA(text, f)
                        : await issue(f, ca, parent, source === "reuse" ? previous.key : undefined);
                if (source === "newKey") pending.track(entry.key);
                save(entry);
            }
        });
    const [exportPass, setExportPass] = useState("");
    const pending = useKeyStatus();
    if (result)
        return (
            <Stack spacing={2}>
                <Output label="CSR" text={result.text} file="request.csr" />
                <Password label="protect" value={exportPass} set={setExportPass} />
                <Row>
                    <Button
                        variant="contained"
                        startIcon={<Download />}
                        onClick={() => {
                            if (exportPass || confirm(l("plain")))
                                void task.run(async () => {
                                    downloadText("request.key", await formatKey(result.key, "PEM", exportPass));
                                    pending.release(result.key);
                                });
                        }}
                    >
                        {l("private")}
                    </Button>
                    <Button
                        variant="outlined"
                        color="inherit"
                        startIcon={<DeleteSweepOutlined />}
                        onClick={() => {
                            if (confirm(l("discard"))) {
                                pending.release(result.key);
                                setResult(undefined);
                                setExportPass("");
                                setForm(defaults);
                                setSource("newKey");
                            }
                        }}
                    >
                        {l("clear")}
                    </Button>
                </Row>
                {task.status}
            </Stack>
        );
    return (
        <Stack spacing={2} sx={{pt: 1}}>
            {parent && (
                <Typography color="textSecondary">
                    {l("issuer")} · {subject(parent.cert.subject)}
                </Typography>
            )}
            {mode === "importCA" ? (
                <Input label="cert" value={text} set={setText} />
            ) : (
                <>
                    {!ca && (
                        <TextField
                            multiline
                            minRows={3}
                            label={l("names")}
                            placeholder={"localhost\n*.home.arpa\n127.0.0.1"}
                            value={form.names}
                            onChange={(e) => props("names").set(e.target.value)}
                            slotProps={{inputLabel: {shrink: true}, htmlInput: {dir: "ltr", spellCheck: false}}}
                            helperText={l("separators")}
                        />
                    )}
                    {source !== "CSR" && (
                        <>
                            {field("name")}
                            <Row>
                                {field("org")}
                                {field("country")}
                            </Row>
                        </>
                    )}
                    {mode !== "CSR" && (
                        <Row>
                            {field("days")}
                            {!ca && <Select {...props("profile")} options={["server", "client", "both"]} />}
                        </Row>
                    )}
                    <Row>
                        <Select
                            label="source"
                            value={source}
                            set={setSource}
                            options={[
                                "newKey",
                                ...(previous?.key ? ["reuse"] : []),
                                "existing",
                                ...(parent && !ca ? ["CSR"] : []),
                            ]}
                        />
                        {source === "newKey" && <Select {...props("algorithm")} options={algorithms} />}
                    </Row>
                </>
            )}
            {source === "existing" && (
                <>
                    <Input {...props("privateKey")} label="private" />
                    {form.privateKey.includes("ENCRYPTED") && <Password {...props("password")} />}
                </>
            )}
            {source === "CSR" && <Input {...props("csr")} label="CSR" helper={l("csrNames")} />}
            {task.status}
            <Row>
                <Button
                    variant="contained"
                    startIcon={mode === "importCA" ? <UploadFile /> : <Add />}
                    disabled={
                        task.busy ||
                        (mode === "importCA" && !text) ||
                        (source === "existing" && !form.privateKey) ||
                        (source === "CSR" && !form.csr) ||
                        (ca && mode !== "importCA" && !form.name.trim()) ||
                        (!ca && !form.names.trim())
                    }
                    onClick={submit}
                >
                    {mode === "CSR" ? l("generate") + " CSR" : l(mode)}
                </Button>
            </Row>
        </Stack>
    );
}
function Inspect({reset}: {reset: () => void}) {
    const l = useLabel(),
        task = useTask();
    const [text, setText] = useState(""),
        [host, setHost] = useState(""),
        [issuer, setIssuer] = useState(""),
        [key, setKey] = useState("");
    const [entry, setEntry] = useState<Entry>();
    const [pass, setPass] = useState("");
    return (
        <Stack spacing={2}>
            <Input
                label="cert"
                value={text}
                set={(s) => {
                    setText(s);
                    setEntry(undefined);
                }}
            />
            <Fold title={l("checks")}>
                <TextField
                    label={l("host")}
                    placeholder="localhost"
                    value={host}
                    onChange={(e) => {
                        setHost(e.target.value);
                        setEntry(undefined);
                    }}
                />
                <Input
                    label="issuer"
                    value={issuer}
                    set={(s) => {
                        setIssuer(s);
                        setEntry(undefined);
                    }}
                />
                <Input
                    label="compare"
                    value={key}
                    set={(s) => {
                        setKey(s);
                        setEntry(undefined);
                    }}
                />
                {key.includes("ENCRYPTED") && <Password value={pass} set={setPass} />}
            </Fold>
            <Row>
                <Button
                    variant="contained"
                    startIcon={<Search />}
                    disabled={!text || task.busy}
                    onClick={() =>
                        task.run(async () => {
                            const {cert, parent} = await inspectChain(text, issuer);
                            if (host && !matches(cert, host.trim())) throw Error("mismatch");
                            if (key) await checkKey(cert, await parseKey(key, pass));
                            setEntry({cert, parent});
                        })
                    }
                >
                    {l("inspect")}
                </Button>
                {(text || key || issuer || host) && (
                    <Button variant="outlined" color="inherit" startIcon={<DeleteSweepOutlined />} onClick={reset}>
                        {l("clear")}
                    </Button>
                )}
            </Row>
            {task.status}
            {entry && (
                <>
                    {(host || key || entry.parent) && <Alert severity="success">{l("match")}</Alert>}
                    <Details key={text + issuer} entry={entry} />
                    {entry.parent && <AuthorityChain entry={entry.parent} />}
                </>
            )}
        </Stack>
    );
}
function AuthorityChain({entry}: {entry: Entry}) {
    return (
        <>
            <Divider />
            <Summary entry={entry} />
            {entry.parent && <AuthorityChain entry={entry.parent} />}
        </>
    );
}
export default function CertificatesTool() {
    const l = useLabel(),
        small = useMediaQuery("(max-width:600px)");
    const [tab, setTab] = useState("manage"),
        [entries, setEntries] = useState<Entry[]>([]),
        [authority, setAuthority] = useState<Entry>();
    const [mode, setMode] = useState(""),
        [selected, setSelected] = useState<Entry>(),
        [query, setQuery] = useState("");
    const [actions, setActions] = useState<HTMLElement | null>(null);
    const [inspection, setInspection] = useState(0);
    const authorities = entries.filter((e) => isCA(e.cert));
    const sites = entries.filter((e) => !isCA(e.cert) && e.parent === authority);
    const filtered = sites.filter((e) =>
        [subject(e.cert.subject), ...namesOf(e.cert)].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
    );
    const open = (action: string, entry?: Entry) => {
        setActions(null);
        setSelected(entry);
        setMode(action);
    };
    const save = (e: Entry) => {
        setQuery("");
        setEntries([...entries, e]);
        setAuthority(isCA(e.cert) ? e : e.parent);
        open("details", e);
    };
    const pending = useKeyStatus();
    return (
        <Workspace tabs={["manage", "inspect", "CSR"]} tab={tab} onTab={setTab}>
            <Box hidden={tab !== "manage"}>
                <Stack spacing={2}>
                    {!entries.length ? (
                        <Stack direction={{xs: "column", sm: "row"}} sx={{gap: 1.5, flexWrap: "wrap"}}>
                            <Button variant="contained" startIcon={<Add />} onClick={() => open("root")}>
                                {l("root")}
                            </Button>
                            <Button variant="outlined" startIcon={<UploadFile />} onClick={() => open("importCA")}>
                                {l("importCA")}
                            </Button>
                            <Button variant="outlined" startIcon={<Language />} onClick={() => open("self")}>
                                {l("self")}
                            </Button>
                        </Stack>
                    ) : (
                        <Row>
                            <TextField
                                select
                                size="small"
                                label={l("issuer")}
                                sx={{
                                    flex: "1 1 160px",
                                    minWidth: 0,
                                    "& .MuiSelect-select.MuiInputBase-input": {
                                        whiteSpace: "normal",
                                        overflowWrap: "anywhere",
                                        height: "auto",
                                    },
                                }}
                                value={authorities.indexOf(authority)}
                                onChange={(e) => {
                                    setQuery("");
                                    setAuthority(authorities[Number(e.target.value)]);
                                }}
                            >
                                <MenuItem value={-1}>{l("self")}</MenuItem>
                                {authorities.map((e, i) => (
                                    <MenuItem key={i} value={i}>
                                        {subject(e.cert.subject)}
                                        {authorities.length > 1 ? " (" + (i + 1) + ")" : ""}
                                    </MenuItem>
                                ))}
                            </TextField>
                            <Tooltip title={l("actions")}>
                                <Button
                                    variant="outlined"
                                    aria-label={l("actions")}
                                    sx={{minWidth: 40, px: {xs: 1, sm: 2}, gap: {sm: 1}}}
                                    aria-haspopup="menu"
                                    aria-expanded={!!actions}
                                    onClick={(e) => setActions(e.currentTarget)}
                                >
                                    <MoreHoriz />
                                    <Box component="span" sx={{display: {xs: "none", sm: "inline"}}}>
                                        {l("actions")}
                                    </Box>
                                </Button>
                            </Tooltip>
                            <Menu
                                anchorEl={actions}
                                open={!!actions}
                                onClose={() => setActions(null)}
                                sx={{"& .MuiMenuItem-root": {whiteSpace: "normal"}}}
                            >
                                <MenuItem onClick={() => open("root")}>
                                    <ListItemIcon>
                                        <Add />
                                    </ListItemIcon>
                                    {l("root")}
                                </MenuItem>
                                <MenuItem onClick={() => open("importCA")}>
                                    <ListItemIcon>
                                        <UploadFile />
                                    </ListItemIcon>
                                    {l("importCA")}
                                </MenuItem>
                                <MenuItem onClick={() => open("self")}>
                                    <ListItemIcon>
                                        <Language />
                                    </ListItemIcon>
                                    {l("self")}
                                </MenuItem>
                                {authority && extension(authority.cert, "2.5.29.19")?.pathLenConstraint !== 0 && (
                                    <MenuItem onClick={() => open("intermediate")}>
                                        <ListItemIcon>
                                            <WorkspacePremiumOutlined />
                                        </ListItemIcon>
                                        {l("intermediate")}
                                    </MenuItem>
                                )}
                            </Menu>
                        </Row>
                    )}
                    {authority && (
                        <Paper variant="outlined" sx={{p: {xs: 1.5, sm: 2}, display: "grid", gap: 2}}>
                            <Summary entry={authority} />
                            <Stack direction={{xs: "column", sm: "row"}} sx={{gap: 1, flexWrap: "wrap"}}>
                                <Button variant="contained" startIcon={<Add />} onClick={() => open("issue")}>
                                    {l("issue")}
                                </Button>
                                <Button
                                    variant="outlined"
                                    startIcon={<InfoOutlined />}
                                    onClick={() => open("details", authority)}
                                >
                                    {l("details")}
                                </Button>
                                <Button
                                    variant="outlined"
                                    startIcon={<Download />}
                                    onClick={() => downloadText("ca.crt", certificate(authority.cert))}
                                >
                                    {l("downloadCA")}
                                </Button>
                            </Stack>
                        </Paper>
                    )}
                    {!!sites.length && (
                        <>
                            <Row>
                                <Typography variant="subtitle1" sx={{fontWeight: 600, flexGrow: 1}}>
                                    {l("manage")} ({sites.length})
                                </Typography>
                                <TextField
                                    size="small"
                                    label={l("search")}
                                    value={query}
                                    sx={{flex: {xs: "1 1 100%", sm: "0 1 280px"}, minWidth: 0}}
                                    slotProps={{
                                        input: {
                                            startAdornment: (
                                                <InputAdornment position="start">
                                                    <Search />
                                                </InputAdornment>
                                            ),
                                        },
                                    }}
                                    onChange={(e) => setQuery(e.target.value)}
                                />
                            </Row>
                            <List disablePadding sx={{border: 1, borderColor: "divider", borderRadius: 2}}>
                                {!filtered.length && (
                                    <ListItem>
                                        <Typography variant="body2" color="textSecondary">
                                            {l("noMatches")}
                                        </Typography>
                                    </ListItem>
                                )}
                                {filtered.map((e, index) => (
                                    <ListItem
                                        key={hex(e.cert.serialNumber.valueBlock.valueHexView)}
                                        divider={index < filtered.length - 1}
                                        sx={{p: {xs: 1.5, sm: 2}, gap: 1.5, flexWrap: "wrap"}}
                                    >
                                        <Box sx={{flex: "1 1 280px", minWidth: 0}}>
                                            <Summary entry={e} />
                                        </Box>
                                        <Row>
                                            <Button
                                                variant="outlined"
                                                startIcon={<InfoOutlined />}
                                                onClick={() => open("details", e)}
                                            >
                                                {l("details")}
                                            </Button>
                                            <Button
                                                variant="outlined"
                                                startIcon={<Refresh />}
                                                onClick={() => open(e.parent ? "issue" : "self", e)}
                                            >
                                                {l("reissue")}
                                            </Button>
                                        </Row>
                                    </ListItem>
                                ))}
                            </List>
                        </>
                    )}
                </Stack>
            </Box>
            <Box hidden={tab !== "inspect"}>
                <Inspect key={inspection} reset={() => setInspection((i) => i + 1)} />
            </Box>
            <Box hidden={tab !== "CSR"}>
                <Editor mode="CSR" save={save} />
            </Box>
            <Dialog open={!!mode} fullWidth maxWidth="sm" fullScreen={small} onClose={() => setMode("")}>
                <DialogTitle
                    sx={{
                        display: "flex",
                        gap: 1,
                        alignItems: "center",
                        justifyContent: "space-between",
                        px: {xs: 1.5, sm: 3},
                        py: 1.5,
                    }}
                >
                    {l(mode)}
                    {mode !== "details" && (
                        <Tooltip title={l("close")}>
                            <IconButton aria-label={l("close")} onClick={() => open("")}>
                                <Close />
                            </IconButton>
                        </Tooltip>
                    )}
                </DialogTitle>
                <DialogContent
                    dividers
                    sx={{px: {xs: 1.5, sm: 3}, overflowWrap: "anywhere", "& .MuiButton-root": {minHeight: 40}}}
                >
                    {mode === "details" ? (
                        <Details entry={selected} />
                    ) : (
                        mode && (
                            <Editor
                                mode={mode}
                                previous={selected}
                                parent={["issue", "intermediate"].includes(mode) ? authority : undefined}
                                save={save}
                            />
                        )
                    )}
                </DialogContent>
                {mode === "details" && (
                    <DialogActions disableSpacing sx={{flexWrap: "wrap", gap: 1, px: {xs: 1.5, sm: 3}, py: 1.5}}>
                        {!entries.some((e) => e.parent === selected) && (
                            <Button
                                variant="outlined"
                                startIcon={<DeleteOutline />}
                                sx={{marginInlineEnd: "auto"}}
                                color="error"
                                onClick={() => {
                                    if (!confirm(l("discard"))) return;
                                    const remaining = entries.filter((e) => e !== selected);
                                    if (!remaining.some((e) => e.key === selected.key)) pending.release(selected.key);
                                    setEntries(remaining);
                                    if (selected === authority) setAuthority(selected.parent);
                                    open("");
                                }}
                            >
                                {l("remove")}
                            </Button>
                        )}
                        <Button variant="outlined" onClick={() => open("")}>
                            {l("close")}
                        </Button>
                    </DialogActions>
                )}
            </Dialog>
        </Workspace>
    );
}
