import {useEffect, useState} from "react";
import {
    Alert,
    IconButton,
    MenuItem,
    Tooltip,
    CardActionArea,
    Tab,
    Tabs,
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
import Add from "@mui/icons-material/Add";
import UploadFile from "@mui/icons-material/UploadFile";
import Download from "@mui/icons-material/Download";
import Language from "@mui/icons-material/Language";
import Search from "@mui/icons-material/Search";
import Refresh from "@mui/icons-material/Refresh";
import Close from "@mui/icons-material/Close";
import DeleteOutline from "@mui/icons-material/DeleteOutlined";
import DrawOutlined from "@mui/icons-material/DrawOutlined";
import DeleteSweepOutlined from "@mui/icons-material/DeleteSweepOutlined";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import {algorithms, der, describe, fingerprint, formatKey, hex, pem} from "../../lib/crypto/keys";
import {readSuiteKey, supportedAlgorithms, type Providers} from "../../lib/crypto/capabilities";
import {isDsa, pqcNames, pqcOids} from "../../lib/crypto/pqc";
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
import {DownloadIconButton} from "../shared/ToolScaffold";
import {useKeyStatus} from "../shared/PendingKeys";
import {
    certificate,
    chain,
    checkKey,
    defaults,
    extension,
    findAuthority,
    importCA,
    isCA,
    issue,
    issuerChain,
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

function Summary({entry, signer, label}: {entry: Entry; signer?: string; label?: string}) {
    const l = useLabel(),
        c = entry.cert;
    const remaining = Math.ceil((c.notAfter.value.getTime() - Date.now()) / 86400000);
    const names = namesOf(c),
        title = label || subject(c.subject) || names[0];
    const pqc = pqcOids.get(c.subjectPublicKeyInfo.algorithm.algorithmId);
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
                    {pqc && <Chip size="small" variant="outlined" label={pqc} />}
                    <Chip
                        size="small"
                        variant="outlined"
                        color={!valid(c) ? "error" : remaining < 30 ? "warning" : "success"}
                        label={l(!valid(c) ? "invalid" : remaining < 30 ? "soon" : "valid")}
                    />
                </Row>
                {signer && (
                    <Typography variant="body2" color="textSecondary">
                        {l("issuer")} · <bdi>{signer}</bdi>
                    </Typography>
                )}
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
function certificateFileName(c: Entry["cert"]) {
    return (namesOf(c)[0] || subject(c.subject) || "certificate").replace(/[^a-zA-Z0-9.-]/g, "_");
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
        const oid = c.subjectPublicKeyInfo.algorithm.algorithmId;
        const pqc = pqcOids.get(oid);
        if (pqc) setAlgorithm(pqc);
        else {
            readSuiteKey(pem("PUBLIC KEY", der(c.subjectPublicKeyInfo)))
                .then(describe)
                .catch(() => oid)
                .then((name) => {
                    if (active) setAlgorithm(name);
                });
        }
        return () => {
            active = false;
        };
    }, [c]);
    const full = chain(entry).map(certificate).join("");
    const name = certificateFileName(c);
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
        ] ?? pqcOids.get(c.signatureAlgorithm.algorithmId) ?? c.signatureAlgorithm.algorithmId;
    return (
        <Stack spacing={2}>
            <Summary entry={entry} />
            <Stack spacing={0.75}>
                <Property label={l("issuer")} value={subject(c.issuer)} />
                <Property label={l("public")} value={algorithm || "…"} />
                <Property label={l("signature")} value={sig} />
                <Property label={l("serial")} value={hex(c.serialNumber.valueBlock.valueHexView)} />
                {hash && <Fingerprint value={hash} />}
            </Stack>
            {(isDsa(algorithm) || isDsa(sig)) && (
                <Typography variant="body2" color="textSecondary">{l("pqcCertHint")}</Typography>
            )}
            <Fold title={l("extensions")}>
                <Property
                    label={l("validity")}
                    value={c.notBefore.value.toLocaleString() + " – " + c.notAfter.value.toLocaleString()}
                />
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
                {entry.parent && (
                    <Button
                        variant="outlined"
                        startIcon={<Download />}
                        onClick={() => downloadText("ca-chain.pem", issuerChain(entry).map(certificate).join(""))}
                    >
                        ca-chain.pem
                    </Button>
                )}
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
function authorityLabel(entry: Entry, authorities: Entry[]) {
    const name = subject(entry.cert.subject);
    const duplicates = authorities.filter((e) => subject(e.cert.subject) === name);
    return duplicates.length > 1 ? name + " (" + (duplicates.indexOf(entry) + 1) + ")" : name;
}

const caDefaults = (parent?: Entry) => parent
    ? {name: "ToolBench Intermediate CA", days: 1825}
    : {name: "ToolBench Root CA", days: 3650};

function Editor({
    mode,
    providers,
    authorities = [],
    previous,
    save,
}: {
    mode: string;
    providers: Providers;
    authorities?: Entry[];
    previous?: Entry;
    save: (e: Entry) => void;
}) {
    const ca = mode === "createCA" || mode === "importCA";
    // Keep an unavailable issuer distinct from an intentional self-signing choice.
    const [signer, setSigner] = useState<Entry | "unavailable" | undefined>(() =>
        previous?.parent ? findAuthority(previous.parent, authorities) ?? "unavailable" : undefined,
    );
    const unavailable = signer === "unavailable";
    const parent = unavailable ? undefined : signer;
    const issuers = authorities.filter((e) =>
        valid(e.cert) && (!ca || extension(e.cert, "2.5.29.19")?.pathLenConstraint !== 0),
    );
    const l = useLabel(),
        task = useTask();
    const [form, setForm] = useState<Form>(() => {
        if (!previous)
            return {
                ...defaults,
                ...(ca ? caDefaults() : {days: 365, name: ""}),
            };
        const c = previous.cert;
        const attr = (oid: string) =>
            String(c.subject.typesAndValues.find((v) => v.type === oid)?.value.valueBlock.value ?? "");
        const purposes: string[] = extension(c, "2.5.29.37")?.keyPurposes ?? [];
        const alg = previous.key?.algorithm;
        const pqc = pqcOids.get(c.subjectPublicKeyInfo.algorithm.algorithmId);
        return {
            ...defaults,
            names: namesOf(c).join("\n"),
            name: attr("2.5.4.3"),
            org: attr("2.5.4.10"),
            country: attr("2.5.4.6"),
            days: Math.max(1, Math.round((c.notAfter.value.getTime() - c.notBefore.value.getTime()) / 86400000)),
            algorithm: pqc ?? (alg?.name === "ECDSA"
                ? (alg as EcKeyAlgorithm).namedCurve
                : alg ? "RSA " + (alg as RsaKeyAlgorithm).modulusLength : defaults.algorithm),
            profile: purposes.length === 2 ? "both" : purposes[0]?.endsWith(".2") ? "client" : "server",
        };
    });
    const [source, setSource] = useState(mode === "importCA" ? "existing" : "newKey");
    const variants = [...providers.keys()];
    const subjectAlgorithm = source === "newKey" ? form.algorithm : source === "reuse" ? previous?.key?.algorithm.name : "";
    const signerAlgorithm = parent?.key?.algorithm.name ?? subjectAlgorithm;
    const pqc = [subjectAlgorithm, signerAlgorithm].filter((name) => name && isDsa(name));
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
    const changeIssuer = (next?: Entry) => {
        if (!next && source === "CSR") setSource("newKey");
        if (ca) {
            const before = caDefaults(parent);
            const after = caDefaults(next);
            setForm((f) => ({
                ...f,
                name: f.name === before.name ? after.name : f.name,
                days: f.days === before.days ? after.days : f.days,
            }));
        }
        setSigner(next);
    };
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
            {mode === "createCA" && !authorities.length && <Typography color="textSecondary">{l("caHelp")}</Typography>}
            {(mode === "signCert" || (mode === "createCA" && issuers.length > 0)) && (
                <TextField
                    select
                    size="small"
                    label={l("issuer")}
                    value={unavailable ? "" : authorities.indexOf(parent)}
                    disabled={task.busy || (!issuers.length && !signer)}
                    helperText={unavailable ? l("issuerMissing") : !ca && !parent ? l("selfHelp") : undefined}
                    onChange={(event) => changeIssuer(authorities[Number(event.target.value)])}
                >
                    <MenuItem value={-1}>{l(ca ? "rootIssuer" : "standalone")}</MenuItem>
                    {authorities.map((e, i) => (
                        <MenuItem key={i} value={i} disabled={!issuers.includes(e)} sx={{whiteSpace: "normal", overflowWrap: "anywhere"}}>
                            {authorityLabel(e, authorities)}
                        </MenuItem>
                    ))}
                </TextField>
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
                        {source === "newKey" && (
                            <Select
                                {...props("algorithm")}
                                options={[...algorithms, ...variants]}
                                groups={variants.length ? {"P-256": "classical", [variants[0]]: "pqc"} : undefined}
                            />
                        )}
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
            {!!pqc.length && (
                <Stack spacing={1}>
                    <Row>
                        {[...new Set(pqc)].map((name) => (
                            <Chip key={name} size="small" variant="outlined"
                                label={name + " · " + l(providers.get(name) ?? "unavailable")} />
                        ))}
                    </Row>
                    <Typography variant="body2" color="textSecondary">{l("pqcCertHint")}</Typography>
                    {pqc.some((name) => providers.get(name) === "javascript") && (
                        <Typography variant="body2" color="textSecondary">{l("fallbackNote")}</Typography>
                    )}
                </Stack>
            )}
            {task.status}
            <Row>
                <Button
                    variant="contained"
                    startIcon={mode === "importCA" ? <UploadFile /> : <Add />}
                    disabled={
                        task.busy ||
                        pqc.some((name) => !providers.has(name)) ||
                        unavailable ||
                        (parent && !issuers.includes(parent)) ||
                        (mode === "importCA" && !text) ||
                        (source === "existing" && !form.privateKey) ||
                        (source === "CSR" && !form.csr) ||
                        (ca && mode !== "importCA" && !form.name.trim()) ||
                        (!ca && !form.names.trim())
                    }
                    onClick={submit}
                >
                    {mode === "CSR" ? l("generate") + " CSR" :
                        mode === "createCA" ? l(parent ? "intermediate" : "root") :
                        mode === "signCert" && !unavailable ? l(parent ? "issue" : "self") : l(mode)}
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
                            if (key) await checkKey(cert, await readSuiteKey(key, pass));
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
        [entries, setEntries] = useState<Entry[]>([]);
    const [mode, setMode] = useState(""),
        [selected, setSelected] = useState<Entry>(),
        [query, setQuery] = useState("");
    const [inspection, setInspection] = useState(0);
    const [providers, setProviders] = useState<Providers>(new Map());
    useEffect(() => {
        if (crypto.subtle) void supportedAlgorithms(pqcNames.filter(isDsa)).then(setProviders);
    }, []);
    const authorities = entries.filter((e) => isCA(e.cert));
    const sites = entries.filter((e) => !isCA(e.cert));
    const filtered = sites.filter((e) =>
        [subject(e.cert.subject), ...namesOf(e.cert), subject(e.cert.issuer)]
            .join(" ").toLowerCase().includes(query.trim().toLowerCase()),
    );
    const open = (action: string, entry?: Entry) => {
        setSelected(entry);
        setMode(action);
    };
    const save = (entry: Entry) => {
        setQuery("");
        setEntries((current) => [...current, entry]);
        open("details", entry);
    };
    const pending = useKeyStatus();
    const remove = (entry: Entry) => {
        if (!confirm(l(isCA(entry.cert) ? "removeCA" : "discard"))) return;
        const remaining = entries.filter((e) => e !== entry);
        if (!remaining.some((e) => e.key === entry.key)) pending.release(entry.key);
        setEntries(remaining);
        if (remaining.every((e) => isCA(e.cert))) setQuery("");
    };
    const card = (entry: Entry) => {
        const ca = isCA(entry.cert);
        const issuer = entry.parent && findAuthority(entry.parent, authorities);
        const signer = issuer ? authorityLabel(issuer, authorities)
            : entry.parent ? subject(entry.parent.cert.subject)
            : ca ? undefined : l("standalone");
        const name = ca ? authorityLabel(entry, authorities) : subject(entry.cert.subject) || namesOf(entry.cert)[0];
        return (
            <Paper
                key={hex(entry.cert.serialNumber.valueBlock.valueHexView)}
                variant="outlined"
                sx={{
                    display: "flex", flexDirection: {xs: "column", sm: "row"}, overflow: "hidden",
                    "& .MuiIconButton-root": {minWidth: 40, minHeight: 40},
                }}
            >
                <CardActionArea
                    component="div"
                    aria-label={l("details") + " - " + name}
                    aria-haspopup="dialog"
                    onClick={() => open("details", entry)}
                    sx={{p: {xs: 1.5, sm: 2}, flex: "1 1 auto", minWidth: 0, textAlign: "start"}}
                >
                    <Summary entry={entry} signer={signer} label={name} />
                </CardActionArea>
                <Stack direction="row" sx={{alignItems: "center", justifyContent: "flex-end", gap: 0.5, px: 1, pb: {xs: 1, sm: 0}}}>
                    {!ca && (
                        <Tooltip title={l("reissue")}>
                            <IconButton aria-label={l("reissue")} onClick={() => open("signCert", entry)}>
                                <Refresh fontSize="small" />
                            </IconButton>
                        </Tooltip>
                    )}
                    <DownloadIconButton
                        title={ca ? l("downloadCA") : undefined}
                        onDownload={() => downloadText(certificateFileName(entry.cert) + ".crt", certificate(entry.cert))}
                    />
                    <Tooltip title={l("remove")}>
                        <IconButton aria-label={l("remove")} color="error" onClick={() => remove(entry)}>
                            <DeleteOutline fontSize="small" />
                        </IconButton>
                    </Tooltip>
                </Stack>
            </Paper>
        );
    };
    const addingCA = mode === "createCA" || mode === "importCA";
    return (
        <Workspace tabs={["manage", "inspect", "CSR"]} tab={tab} onTab={setTab}>
            <Box hidden={tab !== "manage"}>
                <Stack spacing={2.5}>
                    <Stack direction={{xs: "column", sm: "row"}} sx={{gap: 1.5}}>
                        <Button variant="outlined" startIcon={<Add />} onClick={() => open("createCA")}>
                            {l("addCA")}
                        </Button>
                        <Button variant="contained" startIcon={<DrawOutlined />} onClick={() => open("signCert")}>
                            {l("signCert")}
                        </Button>
                    </Stack>
                    {!!authorities.length && (
                        <Stack spacing={1}>
                            <Typography variant="subtitle1" sx={{fontWeight: 600}}>
                                {l("authorities")} ({authorities.length})
                            </Typography>
                            {authorities.map(card)}
                        </Stack>
                    )}
                    {!!sites.length && (
                        <Stack spacing={1.5}>
                            <Row>
                                <Typography variant="subtitle1" sx={{fontWeight: 600, flexGrow: 1}}>
                                    {l("sites")} ({sites.length})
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
                            {!filtered.length && <Typography color="textSecondary">{l("noMatches")}</Typography>}
                            {filtered.map(card)}
                        </Stack>
                    )}
                </Stack>
            </Box>
            <Box hidden={tab !== "inspect"}>
                <Inspect key={inspection} reset={() => setInspection((i) => i + 1)} />
            </Box>
            <Box hidden={tab !== "CSR"}>
                <Editor mode="CSR" providers={providers} save={save} />
            </Box>
            <Dialog open={!!mode} fullWidth maxWidth="sm" fullScreen={small} onClose={() => open("")}>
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
                    {l(addingCA ? "addCA" : mode)}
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
                    {addingCA ? (
                        <>
                            <Tabs value={mode} variant="fullWidth" onChange={(_, next) => setMode(next)} sx={{mb: 2}}>
                                <Tab value="createCA" label={l("createCA")} />
                                <Tab value="importCA" label={l("importCA")} />
                            </Tabs>
                            <Box hidden={mode !== "createCA"}>
                                <Editor mode="createCA" providers={providers} authorities={authorities} save={save} />
                            </Box>
                            <Box hidden={mode !== "importCA"}>
                                <Editor mode="importCA" providers={providers} save={save} />
                            </Box>
                        </>
                    ) : mode === "details" ? (
                        <Details entry={selected} />
                    ) : (
                        mode === "signCert" && (
                            <Editor mode={mode} providers={providers} previous={selected} authorities={authorities} save={save} />
                        )
                    )}
                </DialogContent>
                {mode === "details" && (
                    <DialogActions disableSpacing sx={{flexWrap: "wrap", gap: 1, px: {xs: 1.5, sm: 3}, py: 1.5}}>
                        <Button variant="outlined" onClick={() => open("")}>
                            {l("close")}
                        </Button>
                    </DialogActions>
                )}
            </Dialog>
        </Workspace>
    );
}
