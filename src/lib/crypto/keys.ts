import * as p from "pkijs";
import * as a from "asn1js";
import {base64ToBytes as decode, bytesToBase64 as encode} from "../../tools/shared/browser";
import {readSSH, ssh} from "./ssh";
import {derivePublic, isKem, kemUsage, pqcNames, pqcOids, type SuiteKey} from "./pqc";

export const algorithms = ["P-256", "P-384", "P-521", "RSA 2048", "RSA 3072", "RSA 4096"];
export const utf = (text: string) => new TextEncoder().encode(text);
export const hex = (b: Uint8Array) => Array.from(b, (v) => v.toString(16).padStart(2, "0")).join("");
export const pem = (label: string, b: Uint8Array) =>
    "-----BEGIN " +
    label +
    "-----\n" +
    encode(b)
        .match(/.{1,64}/g)
        .join("\n") +
    "\n-----END " +
    label +
    "-----\n";
export const binary = (s: string) => decode(s.replace(/-----[^-]+-----|\s/g, ""));
export const fingerprint = async (b: Uint8Array<ArrayBuffer>) =>
    hex(new Uint8Array(await crypto.subtle.digest("SHA-256", b)))
        .toUpperCase()
        .match(/../g)
        .join(":");
export const der = (o: {toSchema(): a.AsnType}) => new Uint8Array(o.toSchema().toBER(false));
const raw = (s: string) => decode(s.replace(/-/g, "+").replace(/_/g, "/"));
const algorithm = (name: string, pss = false) =>
    name.startsWith("RSA")
        ? {
              name: pss ? "RSA-PSS" : "RSASSA-PKCS1-v1_5",
              modulusLength: Number(name.split(" ")[1]),
              publicExponent: new Uint8Array([1, 0, 1]),
              hash: "SHA-256",
          }
        : name.startsWith("P-")
          ? {name: "ECDSA", namedCurve: name}
          : {name};
const usages = (name: string, priv: boolean): KeyUsage[] =>
    name === "X25519" ? (priv ? ["deriveBits"] : []) : [isKem(name) ? kemUsage(priv) : priv ? "sign" : "verify"];
export async function generate(name: string) {
    return (await crypto.subtle.generateKey(
        algorithm(name),
        true,
        [...usages(name, true), ...usages(name, false)],
    )) as CryptoKeyPair;
}
export async function describe(key: SuiteKey) {
    if ("exportDer" in key || pqcNames.includes(key.algorithm.name)) return key.algorithm.name;
    const j = await crypto.subtle.exportKey("jwk", key);
    return j.crv || "RSA " + (key.algorithm as RsaKeyAlgorithm).modulusLength;
}
export async function loadJwk(j: JsonWebKey, pss = false) {
    const name = j.kty === "RSA" ? "RSA" : j.crv;
    const {alg, key_ops, ...fields} = j;
    return crypto.subtle.importKey("jwk", fields, algorithm(name, pss), true, usages(name, !!j.d));
}
export function publicOf(key: CryptoKey): Promise<CryptoKey>;
export function publicOf(key: SuiteKey): Promise<SuiteKey>;
export async function publicOf(key: SuiteKey) {
    if (key.type === "public") return key;
    if ("publicKey" in key) return key.publicKey();
    if (pqcNames.includes(key.algorithm.name)) return derivePublic(key);
    const {kty, crv, x, y, n, e} = await crypto.subtle.exportKey("jwk", key);
    return loadJwk(kty === "RSA" ? {kty, n, e} : kty === "EC" ? {kty, crv, x, y} : {kty, crv, x});
}
async function exportDer(key: SuiteKey) {
    return "exportDer" in key ? key.exportDer() :
        crypto.subtle.exportKey(key.type === "private" ? "pkcs8" : "spki", key);
}
export async function spki(key: SuiteKey) {
    return new Uint8Array(await exportDer(await publicOf(key)));
}
export async function protectedKey(key: SuiteKey, password: string) {
    if (!password || key.type !== "private") throw Error();
    const bag = new p.PKCS8ShroudedKeyBag({
        parsedValue: p.PrivateKeyInfo.fromBER(await exportDer(key)),
    });
    await bag.makeInternalValues({
        password: utf(password).buffer,
        contentEncryptionAlgorithm: {name: "AES-CBC", length: 256, iv: crypto.getRandomValues(new Uint8Array(16))},
        hmacHashAlgorithm: "SHA-256",
        iterationCount: 600000,
    });
    bag.encryptedData = new a.OctetString({valueHex: bag.encryptedData.getValue()});
    return bag;
}
export async function formatKey(key: SuiteKey, format = "PEM", password = "") {
    const priv = key.type === "private";
    if (password) return pem("ENCRYPTED PRIVATE KEY", der(await protectedKey(key, password)));
    if (format === "PEM" || format === "DER") {
        const b = new Uint8Array(await exportDer(key));
        return format === "DER" ? encode(b) : pem(priv ? "PRIVATE KEY" : "PUBLIC KEY", b);
    }
    if ("exportDer" in key) throw Error();
    const j = await crypto.subtle.exportKey("jwk", key);
    if (format === "JWK") return JSON.stringify(j, null, 2);
    if (format === "OpenSSH") return priv ? pem("OPENSSH PRIVATE KEY", decode(ssh(j))) : ssh(j);
    if (format === "PKCS#1")
        return pem(
            priv ? "RSA PRIVATE KEY" : "RSA PUBLIC KEY",
            der(
                priv
                    ? new p.RSAPrivateKey({json: j as p.RSAPrivateKeyJson})
                    : new p.RSAPublicKey({json: j as p.RSAPublicKeyJson}),
            ),
        );
    if (format === "SEC1") return pem("EC PRIVATE KEY", der(new p.ECPrivateKey({json: j as p.ECPrivateKeyJson})));
    if (format === "Hex" || format === "Base64") {
        const b = priv ? raw(j.d) : new Uint8Array(await crypto.subtle.exportKey("raw", key));
        return format === "Hex" ? hex(b) : encode(b);
    }
    throw Error();
}
type PqcImporter = (name: string, priv: boolean, bytes: Uint8Array<ArrayBuffer>) => Promise<SuiteKey>;
export function parseKey(input: string, password?: string): Promise<CryptoKey>;
export function parseKey(input: string, password: string, importer: PqcImporter): Promise<SuiteKey>;
export async function parseKey(input: string, password = "", importer?: PqcImporter): Promise<SuiteKey> {
    const s = input.trim();
    if (s.startsWith("{")) return loadJwk(JSON.parse(s));
    if (/^(ssh-|ecdsa-)/.test(s)) return loadJwk(readSSH(s, false));
    const b = binary(s);
    if (s.includes("BEGIN OPENSSH")) return loadJwk(readSSH(encode(b), true));
    if (s.includes("BEGIN RSA PRIVATE")) return loadJwk({kty: "RSA", ...p.RSAPrivateKey.fromBER(b).toJSON()});
    if (s.includes("BEGIN RSA PUBLIC")) return loadJwk({kty: "RSA", ...p.RSAPublicKey.fromBER(b).toJSON()});
    if (s.includes("BEGIN EC PRIVATE")) return loadJwk({kty: "EC", ...p.ECPrivateKey.fromBER(b).toJSON()});
    if (s.includes("BEGIN ENCRYPTED")) {
        const bag = p.PKCS8ShroudedKeyBag.fromBER(b);
        const decrypted = await new p.EncryptedData({
            encryptedContentInfo: new p.EncryptedContentInfo({
                contentEncryptionAlgorithm: bag.encryptionAlgorithm,
                encryptedContent: bag.encryptedData,
            }),
        }).decrypt({password: utf(password).buffer});
        return parseKey(encode(new Uint8Array(decrypted)), "", importer);
    }
    const fields = (a.fromBER(b).result as a.Sequence).valueBlock.value;
    const priv = fields[0] instanceof a.Integer;
    const identifier = fields[priv ? 1 : 0];
    const oid = identifier instanceof a.Sequence && identifier.valueBlock.value[0];
    const pqc = oid instanceof a.ObjectIdentifier && pqcOids.get(oid.valueBlock.toString());
    if (pqc) {
        if (importer) return importer(pqc, priv, b);
        return importNativePqc(pqc, priv, b);
    }
    for (const name of ["RSA", "P-256", "P-384", "P-521", "Ed25519", "X25519"]) {
        try {
            return await crypto.subtle.importKey(priv ? "pkcs8" : "spki", b, algorithm(name), true, usages(name, priv));
        } catch {
            /* Try the next supported Web Crypto algorithm. */
        }
    }
    throw Error();
}

export async function importNativePqc(pqc: string, priv: boolean, b: Uint8Array<ArrayBuffer>) {
    try {
        return await crypto.subtle.importKey(priv ? "pkcs8" : "spki", b, pqc, true, usages(pqc, priv));
    } catch (error) {
        if (error instanceof DOMException && error.name === "NotSupportedError") throw Error("unsupportedKey");
        throw error;
    }
}

export async function signature(
    key: SuiteKey,
    mode: string,
    data: Uint8Array<ArrayBuffer>,
    sig?: Uint8Array<ArrayBuffer>,
) {
    if (sig && key.type === "private") key = await publicOf(key);
    if ("signature" in key) return key.signature(data, sig);
    if (mode === "RSA-PSS") key = await loadJwk(await crypto.subtle.exportKey("jwk", key), true);
    const name = key.algorithm.name;
    const options = {name, hash: "SHA-256", saltLength: 32};
    const cms = name === "ECDSA" && mode === "DER";
    if (sig) {
        if (cms) {
            const size = {"P-256": 32, "P-384": 48, "P-521": 66}[(key.algorithm as EcKeyAlgorithm).namedCurve];
            sig = new Uint8Array(p.createECDSASignatureFromCMS(a.fromBER(sig).result, size));
        }
        return crypto.subtle.verify(options, key, sig, data);
    }
    const result = await crypto.subtle.sign(options, key, data);
    return new Uint8Array(cms ? p.createCMSECDSASignature(result) : result);
}
