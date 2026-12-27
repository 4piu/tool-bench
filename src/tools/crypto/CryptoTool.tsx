import {useEffect, useState, type ReactNode} from "react";
import DeleteSweepOutlined from "@mui/icons-material/DeleteSweepOutlined";
import KeyOutlined from "@mui/icons-material/KeyOutlined";
import Download from "@mui/icons-material/Download";
import Search from "@mui/icons-material/Search";
import EditOutlined from "@mui/icons-material/EditOutlined";
import VerifiedOutlined from "@mui/icons-material/VerifiedOutlined";
import {CopyIconButton, DownloadIconButton} from "../shared/ToolScaffold";
import {Alert, Box, Button, Stack, TextField, Typography, Chip, Divider, LinearProgress} from "@mui/material";
import {readSuiteKey as parseKey, generateSuiteKey, supportedAlgorithms, type Providers} from "../../lib/crypto/capabilities";
import {isDsa, isKem, pqcNames, type SuiteKey} from "../../lib/crypto/pqc";
import {Exchange} from "./Exchange";
import {
    algorithms,
    describe,
    fingerprint,
    formatKey,
    hex,
    publicOf,
    signature,
    spki,
    utf,
} from "../../lib/crypto/keys";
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
import {copyText, downloadText, base64ToBytes, bytesToBase64} from "../shared/browser";
import {useKeyStatus} from "../shared/PendingKeys";

function KeyOutput({item}: {item: SuiteKey}) {
    const [format, setFormat] = useState("PEM"),
        [text, setText] = useState(""),
        [password, setPassword] = useState("");
    const l = useLabel(),
        priv = item.type === "private",
        name = item.algorithm.name;
    const options = ["PEM", "DER"];
    if (!pqcNames.includes(name)) {
        options.push("JWK");
        if (name !== "X25519") options.push("OpenSSH");
        if (name.startsWith("RSA")) options.push("PKCS#1");
        else {
            if (priv && name === "ECDSA") options.push("SEC1");
            options.push("Hex", "Base64");
        }
    }
    if (priv) options.push("protected");
    const locked = format === "protected";
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        let live = true;
        setText("");
        setFailed(false);
        const timer = setTimeout(
            () => {
                if (!locked || password)
                    formatKey(item, format, locked ? password : "")
                        .then((s) => {
                            if (live) setText(s);
                        })
                        .catch(() => {
                            if (live) setFailed(true);
                        });
            },
            locked ? 350 : 0,
        );
        return () => {
            live = false;
            clearTimeout(timer);
        };
    }, [item, format, password]);
    const suffix =
        format === "DER"
            ? "der"
            : format === "JWK"
              ? "json"
              : format === "OpenSSH"
                ? priv
                    ? "key"
                    : "pub"
                : format === "Hex" || format === "Base64"
                  ? "txt"
                  : "pem";
    return (
        <Stack spacing={1}>
            <Output
                extra={
                    locked && (
                        <Password
                            value={password}
                            set={(v) => {
                                setText("");
                                setPassword(v);
                            }}
                            label="protect"
                        />
                    )
                }
                label={priv ? "private" : "public"}
                text={text}
                file={(priv ? "private." : "public.") + suffix}
                secret={priv ? item : undefined}
            >
                <Select
                    label="format"
                    value={format}
                    set={(s) => {
                        setText("");
                        setFormat(s);
                        setPassword("");
                    }}
                    options={options}
                />
            </Output>
            {failed && <Alert severity="error">{l("error")}</Alert>}
        </Stack>
    );
}
function Results({item}: {item: SuiteKey}) {
    const pending = useKeyStatus();
    const l = useLabel(),
        task = useTask();
    const [info, setInfo] = useState<{pub: SuiteKey; hash: string; name: string}>();
    const [other, setOther] = useState(""),
        [match, setMatch] = useState(false);
    useEffect(() => {
        void task.run(async () => {
            setInfo({pub: await publicOf(item), name: await describe(item), hash: await fingerprint(await spki(item))});
        });
    }, [item]);
    return (
        <Stack spacing={2}>
            {info && (
                <>
                    <Divider />
                    <Row>
                        <Chip size="small" color="primary" variant="outlined" label={info.name} />
                        <Typography variant="subtitle2">{l(item.type==="private"?"pair":"public")}</Typography>
                    </Row>
                    <Fingerprint label="SHA-256 (SPKI)" value={info.hash} />
                    <KeyOutput item={info.pub} />
                    {item.type === "private" && (
                        <>
                            <KeyOutput item={item} />
                            <Row>
                                <Button
                                    variant="outlined"
                                    startIcon={<Download />}
                                    onClick={() => {
                                        if (confirm(l("plain")))
                                            void task.run(async () => {
                                                zip("keys", {
                                                    "public.pem": await formatKey(info.pub),
                                                    "private.pem": await formatKey(item),
                                                });
                                                pending.release(item);
                                            });
                                    }}
                                >
                                    {l("bothKeys")}
                                </Button>
                            </Row>
                            <Fold title={l("check")}>
                                <Input
                                    label="compare"
                                    value={other}
                                    set={(s) => {
                                        setOther(s);
                                        setMatch(false);
                                    }}
                                />
                                <Row>
                                    <Button
                                        variant="outlined"
                                        disabled={!other || task.busy}
                                        onClick={() =>
                                            task.run(async () => {
                                                if (
                                                    (await fingerprint(await spki(await parseKey(other)))) !== info.hash
                                                )
                                                    throw Error("mismatch");
                                                setMatch(true);
                                            })
                                        }
                                    >
                                        {l("check")}
                                    </Button>
                                    {match && <Alert severity="success">{l("match")}</Alert>}
                                </Row>
                            </Fold>
                        </>
                    )}
                </>
            )}
            {task.status}
        </Stack>
    );
}
type ClearProps = {clear: ReactNode; onDirty: (value: boolean) => void};
function Inspector({done, clear, onDirty}: ClearProps & {done: (key: SuiteKey) => void}) {
    const [value, set] = useState(""),
        [password, setPassword] = useState("");
    const task = useTask(),
        l = useLabel();
    useEffect(() => onDirty(!!value), [value, onDirty]);
    return (
        <Stack spacing={2}>
            <Input
                label="key"
                value={value}
                set={(s) => {
                    set(s);
                    setPassword("");
                    done(null);
                }}
                helper={l("formats")}
            />
            {value.includes("ENCRYPTED") && <Password value={password} set={setPassword} />}
            <Row>
                <Button
                    variant="contained"
                    startIcon={<Search />}
                    disabled={task.busy || !value}
                    onClick={() => task.run(async () => done(await parseKey(value, password)))}
                >
                    {l("inspect")}
                </Button>
                {clear}
            </Row>
            {task.status}
        </Stack>
    );
}
const symmetric = ["AES-256", "AES-192", "AES-128", "ChaCha20", "HMAC-SHA-256", "HMAC-SHA-512"];
function Generator({done, item, clear, onDirty, providers}: ClearProps & {
    done: (key: SuiteKey) => void; item: SuiteKey; providers: Providers;
}) {
    const pending = useKeyStatus();
    const [kind, setKind] = useState("pair"),
        [name, setName] = useState("P-256"),
        [length, setLength] = useState(32);
    const [bytes, setBytes] = useState<Uint8Array>(),
        [format, setFormat] = useState("Hex");
    const l = useLabel(),
        task = useTask();
    useEffect(() => onDirty(!!bytes || !!item), [bytes, item, onDirty]);
    const supported = [...providers.keys()];
    const pqc = supported.filter((n) => pqcNames.includes(n));
    return (
        <Stack spacing={2}>
            <Row>
                <Select
                    label="type"
                    value={kind}
                    options={["pair", "symmetric", "random"]}
                    set={(s) => {
                        setKind(s);
                        setName(s === "pair" ? "P-256" : "AES-256");
                    }}
                />
                {kind === "random" ? (
                    <TextField
                        size="small"
                        type="number"
                        label={l("bytes")}
                        value={length}
                        onChange={(e) => setLength(+e.target.value)}
                        sx={{flex: "1 1 150px"}}
                    />
                ) : (
                    <Select
                        label="algorithm"
                        value={name}
                        set={setName}
                        options={kind === "pair" ? [...algorithms, ...supported] : symmetric}
                        groups={kind === "pair" && pqc.length ? {"P-256": "classical", [pqc[0]]: "pqc"} : undefined}
                    />
                )}
            </Row>
            {kind === "pair" && (isDsa(name) || isKem(name)) && (
                <Row>
                    <Chip size="small" variant="outlined" label={l(providers.get(name))} />
                    <Typography variant="body2" color="textSecondary">{l(isKem(name) ? "kemHint" : "dsaHint")}</Typography>
                </Row>
            )}
            <Row>
                <Button
                    startIcon={<KeyOutlined />}
                    variant="contained"
                    disabled={task.busy}
                    onClick={() =>
                        task.run(async () => {
                            if (pending.has(item ?? bytes) && !confirm(l("discard"))) return;
                            if (kind === "pair") {
                                const key = (await generateSuiteKey(name)).privateKey;
                                pending.release(item ?? bytes);
                                pending.track(key);
                                done(key);
                                setBytes(undefined);
                            } else {
                                const n =
                                    kind === "random"
                                        ? length
                                        : name === "ChaCha20"
                                          ? 32
                                          : Number(name.split("-").pop()) / 8;
                                if (!Number.isInteger(n) || n < 1 || n > 65536) throw Error();
                                const secret = crypto.getRandomValues(new Uint8Array(n));
                                pending.release(item ?? bytes);
                                pending.track(secret);
                                setBytes(secret);
                                done(null);
                            }
                        })
                    }
                >
                    {l("generate")}
                </Button>
                {clear}
            </Row>
            {task.status}
            {kind === "pair" && (
                <Fold title={l("pqcSupport")}>
                    <Typography variant="body2" color="textSecondary">{l("probeHint")}</Typography>
                    {pqcNames.map((algorithm) => (
                        <Stack key={algorithm} direction="row" sx={{alignItems: "center", justifyContent: "space-between", gap: 1}}>
                            <Typography variant="body2" dir="ltr">{algorithm}</Typography>
                            <Chip
                                size="small"
                                variant="outlined"
                                color={providers.get(algorithm) === "native" ? "success" : providers.has(algorithm) ? "primary" : "default"}
                                label={l(providers.get(algorithm) ?? "unavailable")}
                            />
                        </Stack>
                    ))}
                    {pqc.some((algorithm) => providers.get(algorithm) === "javascript") && (
                        <Typography variant="body2" color="textSecondary">{l("fallbackNote")}</Typography>
                    )}
                </Fold>
            )}
            {bytes && (
                <Output
                    label="secret"
                    secret={bytes}
                    text={format === "Hex" ? hex(bytes) : bytesToBase64(bytes)}
                    file="secret.txt"
                >
                    <Select label="format" options={["Hex", "Base64"]} value={format} set={setFormat} />
                </Output>
            )}
        </Stack>
    );
}
function decode(s: string, format: string) {
    if (format === "Hex") {
        if (!/^(?:[a-f\d]{2})+$/i.test(s)) throw Error();
        return Uint8Array.from(s.match(/../g), (v) => parseInt(v, 16));
    }
    return base64ToBytes(s.replace(/-/g, "+").replace(/_/g, "/"));
}
function Sign({item, clear, onDirty, supported}: ClearProps & {item?: SuiteKey; supported: string[]}) {
    const l = useLabel(),
        task = useTask();
    const [mode, setMode] = useState("ECDSA (DER)"),
        [key, setKey] = useState(""),
        [pass, setPass] = useState("");
    const [message, setMessage] = useState(""),
        [file, setFile] = useState<File>(),
        [sig, setSig] = useState("");
    const [format, setFormat] = useState("Base64"),
        [valid, setValid] = useState<boolean>();
    useEffect(() => onDirty(!!(key || message || file || sig)), [key, message, file, sig, onDirty]);
    const [identity, setIdentity] = useState("");
    useEffect(() => {
        setValid(undefined);
        setIdentity("");
        if (!item || key) return;
        const name = item.algorithm.name;
        if (name === "X25519" || isKem(name)) return;
        setMode(name.startsWith("RSA") ? "RSA-PSS" : name === "ECDSA" ? "ECDSA (DER)" : name);
        let active = true;
        spki(item)
            .then(fingerprint)
            .then((hash) => {
                if (active) setIdentity(hash.slice(0, 23));
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [item, key]);
    const family = mode.startsWith("RSA") ? "RSA" : mode.startsWith("ECDSA") ? "ECDSA" : mode;
    const useCurrent = identity && item?.algorithm.name.startsWith(family);
    const run = (verify: boolean) =>
        task.run(async () => {
            setValid(undefined);
            const data = file ? new Uint8Array(await file.arrayBuffer()) : utf(message);
            const hmac = mode === "HMAC";
            const k = hmac
                ? await crypto.subtle.importKey(
                      "raw",
                      decode(key.trim(), "Hex"),
                      {name: "HMAC", hash: "SHA-256"},
                      false,
                      ["sign", "verify"],
                  )
                : key
                  ? await parseKey(key, pass)
                  : item;
            if (!k || !k.algorithm.name.startsWith(family)) throw Error();
            const result = await signature(
                k,
                mode === "ECDSA (DER)" ? "DER" : mode,
                data,
                verify ? decode(sig.trim(), format) : undefined,
            );
            if (typeof result === "boolean") setValid(result);
            else
                setSig(
                    format === "Hex"
                        ? hex(result)
                        : format === "Base64"
                          ? bytesToBase64(result)
                          : bytesToBase64(result).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
                );
        });
    return (
        <Stack spacing={2} onChangeCapture={() => setValid(undefined)}>
            <Row>
                <Select
                    label="algorithm"
                    value={mode}
                    options={["ECDSA (DER)", "ECDSA (P1363)", "RSA-PSS", "RSA-PKCS1", "HMAC",
                        ...supported.filter((name) => name === "Ed25519" || isDsa(name))]}
                    set={(v) => {
                        setMode(v);
                        setValid(undefined);
                    }}
                />
                <Select
                    label="format"
                    value={format}
                    set={(v) => {
                        setFormat(v);
                        setValid(undefined);
                    }}
                    options={["Base64", "Base64URL", "Hex"]}
                />
            </Row>
            <Input
                label="key"
                value={key}
                set={(s) => {
                    setKey(s);
                    setPass("");
                    setValid(undefined);
                }}
                placeholder={mode === "HMAC" ? "Hex" : useCurrent ? l("current") : "-----BEGIN …"}
                helper={
                    (mode === "Ed25519" || isDsa(mode) ? mode : "SHA-256") +
                    (useCurrent ? " · SPKI " + identity + "…" : "")
                }
            />
            {key.includes("ENCRYPTED") && <Password value={pass} set={setPass} />}
            <Input
                label="message"
                value={message}
                set={setMessage}
                attachment={{
                    file,
                    setFile: (f) => {
                        setFile(f);
                        setValid(undefined);
                    },
                }}
            />
            <Stack spacing={1}>
                <Row>
                    <Typography variant="subtitle2" component="label" htmlFor="crypto-signature" sx={{flexGrow: 1}}>
                        {l("signature")}
                    </Typography>
                    <Stack direction="row">
                            <CopyIconButton disabled={!sig} onCopy={() => copyText(sig)} />
                            <DownloadIconButton disabled={!sig} onDownload={() => downloadText("signature.txt", sig)} />
                        </Stack>
                </Row>
                <TextField
                    multiline
                    maxRows={5}
                    id="crypto-signature"
                    size="small"
                    minRows={2}
                    value={sig}
                    onChange={(e) => setSig(e.target.value)}
                    slotProps={{htmlInput: {dir: "ltr", spellCheck: false},input:{sx:{fontFamily:"monospace",fontSize:14}}}}
                />
            </Stack>
            <Row>
                <Button
                    variant="contained"
                    startIcon={<EditOutlined />}
                    disabled={task.busy || (!key && (!useCurrent || item?.type === "public"))}
                    onClick={() => run(false)}
                >
                    {l("sign")}
                </Button>
                <Button
                    variant="outlined"
                    startIcon={<VerifiedOutlined />}
                    disabled={!sig || task.busy || (!key && !useCurrent)}
                    onClick={() => run(true)}
                >
                    {l("verify")}
                </Button>
                {clear}
            </Row>
            {task.status}
            {valid !== undefined && (
                <Alert severity={valid ? "success" : "error"}>{l(valid ? "validSig" : "invalidSig")}</Alert>
            )}
        </Stack>
    );
}
function Suite({clear, tab, setTab, providers}: {
    clear: () => void; tab: string; setTab: (tab: string) => void; providers: Providers;
}) {
    const [generated, setGenerated] = useState<SuiteKey>(),
        [imported, setImported] = useState<SuiteKey>();
    const [id, setId] = useState(0),
        l = useLabel();
    const pending = useKeyStatus();
    const [hasGenerated, setHasGenerated] = useState(false),
        [hasInput, setHasInput] = useState(false),
        [hasSigning, setHasSigning] = useState(false),
        [hasExchange, setHasExchange] = useState(false);
    const [lastGenerated, setLastGenerated] = useState(false);
    const current = lastGenerated ? generated ?? imported : imported ?? generated;
    const supported = [...providers.keys()];
    const kem = supported.filter(isKem);
    const reset = (hasGenerated || hasInput || hasSigning || hasExchange) && (
        <Button
            variant="outlined"
            color="inherit"
            startIcon={<DeleteSweepOutlined />}
            onClick={() => {
                if (pending.active && !confirm(l("discard"))) return;
                pending.clear();
                clear();
            }}
        >
            {l("clear")}
        </Button>
    );
    return (
        <Workspace tabs={["generate", "convert", "signVerify", ...(kem.length ? ["exchange"] : [])]} tab={tab} onTab={setTab}>
            <Box hidden={tab !== "generate"}>
                <Stack spacing={2}>
                    <Generator
                        providers={providers}
                        clear={reset}
                        onDirty={setHasGenerated}
                        item={generated}
                        done={(k) => {
                            setGenerated(k);
                            setLastGenerated(true);
                            setId((i) => i + 1);
                        }}
                    />
                    {generated && <Results key={id} item={generated} />}
                </Stack>
            </Box>
            <Box hidden={tab !== "convert"}>
                <Stack spacing={2}>
                    <Inspector
                        clear={reset}
                        onDirty={setHasInput}
                        done={(k) => {
                            setImported(k);
                            setLastGenerated(false);
                            setId((i) => i + 1);
                        }}
                    />
                    {imported && <Results key={id} item={imported} />}
                </Stack>
            </Box>
            <Box hidden={tab !== "signVerify"}>
                <Sign clear={reset} onDirty={setHasSigning} item={current} supported={supported} />
            </Box>
            {!!kem.length && (
                <Box hidden={tab !== "exchange"}>
                    <Exchange clear={reset} onDirty={setHasExchange} item={current} algorithms={kem} />
                </Box>
            )}
        </Workspace>
    );
}
export default function CryptoTool() {
    const l = useLabel();
    const [id, set] = useState(0);
    const [tab, setTab] = useState("generate");
    const [supported, setSupported] = useState<Providers>();
    useEffect(() => {
        if (crypto.subtle) void supportedAlgorithms().then(setSupported);
    }, []);
    if (crypto.subtle && !supported) return <LinearProgress aria-label={l("pqcSupport")} />;
    return <Suite providers={supported ?? new Map()} tab={tab} setTab={setTab} key={id} clear={() => set(id + 1)} />;
}
