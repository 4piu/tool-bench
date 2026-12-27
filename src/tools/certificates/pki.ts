import * as p from "pkijs";
import * as a from "asn1js";
import ip from "ipaddr.js";
import {binary, der, generate, parseKey, pem, protectedKey, publicOf, spki, utf, hex} from "../../lib/crypto/keys";

type CertificateLink = {cert: p.Certificate; parent?: CertificateLink};
export type Entry = CertificateLink & {key?: CryptoKey};
export type Form = {
    name: string;
    org: string;
    country: string;
    names: string;
    days: number;
    algorithm: string;
    profile: string;
    privateKey: string;
    password: string;
    csr: string;
};
export const defaults: Form = {
    name: "",
    org: "",
    country: "",
    names: "",
    days: 365,
    algorithm: "P-256",
    profile: "server",
    privateKey: "",
    password: "",
    csr: "",
};
export const certificate = (c: p.Certificate) => pem("CERTIFICATE", der(c));
export const readCert = (s: string) => p.Certificate.fromBER(binary(s));
export const subject = (dn: p.RelativeDistinguishedNames) =>
    dn.typesAndValues.map((v) => v.value.valueBlock.value).join(", ");
export const extension = (c: p.Certificate, id: string) => c.extensions?.find((e) => e.extnID === id)?.parsedValue;
export const isCA = (c: p.Certificate) => !!extension(c, "2.5.29.19")?.cA;

// Match the exact certificate after reimport. Different CAs can share a subject.
export function findAuthority(link: CertificateLink, authorities: Entry[]) {
    const current = authorities.find((e) => e.cert === link.cert);
    if (current) return current;
    const pem = certificate(link.cert);
    return authorities.find((e) => certificate(e.cert) === pem);
}
// Inspect issuer links in the order supplied. No system trust store is involved.
export async function inspectChain(text: string, issuer: string): Promise<Entry> {
    const split = (s: string) => s.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? [s];
    const blocks = split(text);
    if (issuer.trim()) blocks.push(...split(issuer));
    let parent: Entry | undefined;
    for (const block of blocks.reverse()) {
        const cert = readCert(block);
        if (
            parent &&
            (!isCA(parent.cert) || !cert.issuer.isEqual(parent.cert.subject) || !(await cert.verify(parent.cert)))
        )
            throw Error("mismatch");
        parent = {cert, parent};
    }
    return parent;
}
export const valid = (c: p.Certificate) => c.notBefore.value <= new Date() && c.notAfter.value > new Date();
export const namesOf = (c: p.Certificate) =>
    ((extension(c, "2.5.29.17")?.altNames ?? []) as p.GeneralName[])
        .filter((n) => n.type === 2 || n.type === 7)
        .map((n) =>
            n.type === 2
                ? String(n.value)
                : ip.fromByteArray(Array.from(new Uint8Array(n.value.valueBlock.valueHex))).toString(),
        );
export function matches(c: p.Certificate, host: string) {
    const names: p.GeneralName[] = extension(c, "2.5.29.17")?.altNames ?? [];
    if (ip.isValid(host))
        return names.some(
            (n) =>
                n.type === 7 &&
                hex(n.value.valueBlock.valueHexView) === hex(new Uint8Array(ip.parse(host).toByteArray())),
        );
    const h = host.toLowerCase();
    if (!h.split(".").every((s) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s))) return false;
    return names
        .filter((n) => n.type === 2)
        .some(
            ({value}) =>
                value.toLowerCase() === h ||
                (value.startsWith("*.") && h.includes(".") && h.slice(h.indexOf(".")) === value.slice(1).toLowerCase()),
        );
}
function san(names: string) {
    const values = [
        ...new Set(
            names
                .trim()
                .toLowerCase()
                .split(/[\s,]+/)
                .filter(Boolean),
        ),
    ];
    if (!values.length) throw Error("names");
    return new p.AltName({
        altNames: values.map((value) => {
            if (ip.IPv6.isValid(value) || ip.IPv4.isValidFourPartDecimal(value)) {
                if (value.includes("%")) throw Error("names");
                return new p.GeneralName({
                    type: 7,
                    value: new a.OctetString({valueHex: new Uint8Array(ip.parse(value).toByteArray())}),
                });
            }
            if (
                value.length > 253 ||
                /^[\d.]+$/.test(value) ||
                !value
                    .replace(/^\*\./, "")
                    .split(".")
                    .every((s) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s))
            )
                throw Error("names");
            return new p.GeneralName({type: 2, value});
        }),
    });
}
function ext(extnID: string, value: a.AsnType, critical = false) {
    return new p.Extension({extnID, critical, extnValue: value.toBER(false)});
}
function dn(f: Form) {
    const cn = f.name.trim() || f.names.trim().split(/[,\s]/)[0];
    if (!cn || (f.country && !/^[a-z]{2}$/i.test(f.country))) throw Error();
    return new p.RelativeDistinguishedNames({
        typesAndValues: [
            ["2.5.4.6", f.country.toUpperCase()],
            ["2.5.4.10", f.org.trim()],
            ["2.5.4.3", cn],
        ]
            .filter(([, v]) => v)
            .map(
                ([type, s]) =>
                    new p.AttributeTypeAndValue({
                        type,
                        value: type === "2.5.4.6" ? new a.PrintableString({value: s}) : new a.Utf8String({value: s}),
                    }),
            ),
    });
}
async function keys(f: Form) {
    if (!f.privateKey) return generate(f.algorithm);
    const privateKey = await parseKey(f.privateKey, f.password);
    if (privateKey.type !== "private" || !["ECDSA", "RSASSA-PKCS1-v1_5"].includes(privateKey.algorithm.name))
        throw Error();
    return {privateKey, publicKey: await publicOf(privateKey)};
}
export async function request(f: Form) {
    const names = san(f.names);
    const {privateKey, publicKey} = await keys(f);
    const csr = new p.CertificationRequest({
        version: 0,
        subject: dn(f),
        attributes: [
            new p.Attribute({
                type: "1.2.840.113549.1.9.14",
                values: [new p.Extensions({extensions: [ext("2.5.29.17", names.toSchema())]}).toSchema()],
            }),
        ],
    });
    await csr.subjectPublicKeyInfo.importKey(publicKey);
    await csr.sign(privateKey, "SHA-256");
    return {text: pem("CERTIFICATE REQUEST", der(csr)), key: privateKey};
}
export async function checkKey(c: p.Certificate, key: CryptoKey) {
    if (key.type !== "private" || hex(await spki(key)) !== hex(der(c.subjectPublicKeyInfo))) throw Error("mismatch");
}
export async function importCA(text: string, f: Form) {
    const cert = readCert(text);
    if (!f.privateKey) throw Error();
    const key = (await keys(f)).privateKey;
    await checkKey(cert, key);
    checkIssuer(cert, false);
    return {cert, key};
}
function checkIssuer(cert: p.Certificate, intermediate: boolean) {
    const usage = extension(cert, "2.5.29.15") as a.BitString;
    const path = extension(cert, "2.5.29.19")?.pathLenConstraint;
    if (
        !isCA(cert) ||
        !valid(cert) ||
        (usage && !(usage.valueBlock.valueHexView[0] & 4)) ||
        (intermediate && path !== undefined && Number(path) < 1)
    )
        throw Error("issuerError");
}
export async function issue(f: Form, ca: boolean, parent?: Entry, reuse?: CryptoKey): Promise<Entry> {
    if (parent && !parent.key) throw Error("issuerError");
    if (parent) checkIssuer(parent.cert, ca);
    if (!Number.isInteger(f.days) || f.days < 1 || f.days > 36500) throw Error();
    const serial = crypto.getRandomValues(new Uint8Array(16));
    serial[0] = (serial[0] & 127) | 1;
    const cert = new p.Certificate({version: 2, serialNumber: new a.Integer({valueHex: serial})});
    const start = new Date(Math.max(Date.now() - 60000, parent?.cert.notBefore.value.getTime() ?? 0));
    const end = new Date(Math.min(Date.now() + f.days * 86400000, parent?.cert.notAfter.value.getTime() ?? Infinity));
    cert.notBefore = new p.Time({type: start.getUTCFullYear() >= 2050 ? 1 : 0, value: start});
    cert.notAfter = new p.Time({type: end.getUTCFullYear() >= 2050 ? 1 : 0, value: end});
    let key: CryptoKey;
    if (f.csr) {
        const csr = p.CertificationRequest.fromBER(binary(f.csr));
        if (ca || !parent || !(await csr.verify())) throw Error();
        cert.subject = csr.subject;
        cert.subjectPublicKeyInfo = csr.subjectPublicKeyInfo;
    } else {
        cert.subject = dn(f);
        const pair = reuse ? {privateKey: reuse, publicKey: await publicOf(reuse)} : await keys(f);
        key = pair.privateKey;
        await cert.subjectPublicKeyInfo.importKey(pair.publicKey);
    }
    cert.issuer = parent?.cert.subject ?? cert.subject;
    const rsa = cert.subjectPublicKeyInfo.algorithm.algorithmId === "1.2.840.113549.1.1.1";
    const ski = await crypto.subtle.digest("SHA-256", cert.subjectPublicKeyInfo.subjectPublicKey.valueBlock.valueHex);
    cert.extensions = [
        ext(
            "2.5.29.19",
            new p.BasicConstraints({cA: ca, ...(ca && {pathLenConstraint: parent ? 0 : 1})}).toSchema(),
            true,
        ),
        ext(
            "2.5.29.15",
            new a.BitString({valueHex: new Uint8Array([ca ? 6 : rsa ? 160 : 128]), unusedBits: ca ? 1 : rsa ? 5 : 7}),
            true,
        ),
        ext("2.5.29.14", new a.OctetString({valueHex: ski})),
    ];
    const issuerId = parent ? extension(parent.cert, "2.5.29.14") : new a.OctetString({valueHex: ski});
    if (issuerId)
        cert.extensions.push(ext("2.5.29.35", new p.AuthorityKeyIdentifier({keyIdentifier: issuerId}).toSchema()));
    if (!ca) {
        const purposes = f.profile === "both" ? [1, 2] : [f.profile === "client" ? 2 : 1];
        cert.extensions.push(
            ext("2.5.29.17", san(f.names).toSchema(), !cert.subject.typesAndValues.length),
            ext("2.5.29.37", new p.ExtKeyUsage({keyPurposes: purposes.map((n) => "1.3.6.1.5.5.7.3." + n)}).toSchema()),
        );
    }
    await cert.sign(parent ? parent.key : key, "SHA-256");
    const result = readCert(certificate(cert));
    if (!(await result.verify(parent?.cert ?? result))) throw Error();
    // Issued certificates retain public chain data only. The CA owns its signing key.
    return {cert: result, key, parent: parent && {cert: parent.cert, parent: parent.parent}};
}
export function issuerChain(entry: Entry) {
    const list: p.Certificate[] = [];
    for (let current = entry.parent; current; current = current.parent) {
        list.push(current.cert);
    }
    return list;
}
export function chain(entry: Entry) {
    return [entry.cert, ...issuerChain(entry).filter((c) => !c.subject.isEqual(c.issuer))];
}
export async function pfx(entry: Entry, password: string) {
    const id = new p.Attribute({
        type: "1.2.840.113549.1.9.21",
        values: [new a.OctetString({valueHex: entry.cert.serialNumber.valueBlock.valueHex})],
    });
    const safeBags = [
        new p.SafeBag({
            bagId: "1.2.840.113549.1.12.10.1.2",
            bagValue: await protectedKey(entry.key, password),
            bagAttributes: [id],
        }),
        ...chain(entry).map(
            (cert, i) =>
                new p.SafeBag({
                    bagId: "1.2.840.113549.1.12.10.1.3",
                    bagValue: new p.CertBag({parsedValue: cert}),
                    bagAttributes: i ? [] : [id],
                }),
        ),
    ];
    const authenticatedSafe = new p.AuthenticatedSafe({
        parsedValue: {safeContents: [{privacyMode: 0, value: new p.SafeContents({safeBags})}]},
    });
    await authenticatedSafe.makeInternalValues({safeContents: [{}]});
    const bundle = new p.PFX({parsedValue: {authenticatedSafe, integrityMode: 0}});
    await bundle.makeInternalValues({
        password: utf(password).buffer,
        iterations: 10000,
        pbkdf2HashAlgorithm: {name: "SHA-256"},
        hmacHashAlgorithm: "SHA-256",
    });
    return der(bundle);
}
