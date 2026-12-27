import {useEffect, useState, type ReactNode} from "react";
import {Button, Chip, Divider, Stack, Typography} from "@mui/material";
import LockOutlined from "@mui/icons-material/LockOutlined";
import LockOpenOutlined from "@mui/icons-material/LockOpenOutlined";
import {readSuiteKey} from "../../lib/crypto/capabilities";
import {fingerprint, publicOf, spki} from "../../lib/crypto/keys";
import {decapsulate, encapsulate, isKem, type SuiteKey} from "../../lib/crypto/pqc";
import {base64ToBytes, bytesToBase64} from "../shared/browser";
import {Input, Output, Password, Row, Select, useLabel, useTask} from "../shared/CryptoFields";
import {useKeyStatus} from "../shared/PendingKeys";

type Result = {id: number; secret: Uint8Array; ciphertext?: Uint8Array; algorithm: string; identity: string};

export function Exchange({item, clear, onDirty, algorithms}: {
    item?: SuiteKey;
    clear: ReactNode;
    onDirty: (dirty: boolean) => void;
    algorithms: string[];
}) {
    const l = useLabel(), task = useTask(), pending = useKeyStatus();
    const [mode, setMode] = useState("encapsulate");
    const [key, setKey] = useState("");
    const [password, setPassword] = useState("");
    const [ciphertext, setCiphertext] = useState("");
    const [result, setResult] = useState<Result>();
    const [identity, setIdentity] = useState("");
    const receive = mode === "decapsulate";
    const current = item && algorithms.includes(item.algorithm.name) ? item : undefined;
    const usable = current && (!receive || current.type === "private");
    useEffect(() => onDirty(!!(key || ciphertext || result)), [onDirty, key, ciphertext, result]);
    useEffect(() => {
        let active = true;
        setIdentity("");
        if (current) {
            spki(current).then(fingerprint).then((hash) => {
                if (active) setIdentity(hash.slice(0, 23));
            }).catch(() => {});
        }
        return () => { active = false; };
    }, [current]);

    const run = () => task.run(async () => {
        if (result && pending.has(result.secret) && !confirm(l("replaceSecret"))) return;
        const input = key.trim() ? await readSuiteKey(key, password) : current;
        if (!input || !isKem(input.algorithm.name)) throw Error("kemKey");
        const hash = (await fingerprint(await spki(input))).slice(0, 23);
        const output = receive
            ? {secret: await decapsulate(input, base64ToBytes(ciphertext.trim()))}
            : await encapsulate(await publicOf(input));
        if (result) pending.release(result.secret);
        pending.track(output.secret);
        setResult({id: (result?.id ?? 0) + 1, ...output, algorithm: input.algorithm.name, identity: hash});
    });

    return (
        <Stack spacing={2}>
            <Select label="operation" value={mode} set={setMode} options={["encapsulate", "decapsulate"]} />
            <Typography variant="body2" color="textSecondary">{l(receive ? "receiveHint" : "sendHint")}</Typography>
            <Input
                label={receive ? "private" : "public"}
                value={key}
                set={(s) => { setKey(s); setPassword(""); }}
                placeholder={usable ? l("current") : "-----BEGIN …"}
                helper={!key && usable ? current.algorithm.name + " · SPKI " + identity : algorithms.join(", ") + " · PEM / DER"}
            />
            {key.includes("ENCRYPTED") && <Password value={password} set={setPassword} />}
            {receive && <Input label="ciphertext" value={ciphertext} set={setCiphertext} placeholder="Base64" />}
            <Row>
                <Button
                    variant="contained"
                    startIcon={receive ? <LockOpenOutlined /> : <LockOutlined />}
                    disabled={task.busy || (!key.trim() && !usable) || (receive && !ciphertext.trim())}
                    onClick={run}
                >
                    {l(mode)}
                </Button>
                {clear}
            </Row>
            {task.status}
            {result && (
                <>
                    <Divider />
                    <Row>
                        <Typography variant="subtitle2">{l("lastResult")}</Typography>
                        <Chip size="small" label={result.algorithm} />
                        <Typography variant="body2" color="textSecondary" dir="ltr">SPKI {result.identity}</Typography>
                    </Row>
                    {result.ciphertext && (
                        <Output label="ciphertext" file="ciphertext.txt" text={bytesToBase64(result.ciphertext)} />
                    )}
                    <Output key={result.id} label="sharedSecret" secret={result.secret}
                        file="shared-secret.txt" text={bytesToBase64(result.secret)} />
                </>
            )}
        </Stack>
    );
}
