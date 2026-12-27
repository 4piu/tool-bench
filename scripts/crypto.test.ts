import {expect, test} from "bun:test";
import * as a from "asn1js";
import {PrivateKeyInfo} from "pkijs";
import {ml_dsa65} from "@noble/post-quantum/ml-dsa.js";
import {binary, der, fingerprint, formatKey, generate, parseKey, pem, signature, spki, utf} from "../src/lib/crypto/keys";
import {probeAlgorithm, readSuiteKey, supportedAlgorithms} from "../src/lib/crypto/capabilities";
import {NobleKey} from "../src/lib/crypto/noble";
import {decapsulate, encapsulate, isKem, pqcNames} from "../src/lib/crypto/pqc";
import {
    certificate,
    chain,
    checkKey,
    defaults,
    findAuthority,
    importCA,
    inspectChain,
    isCA,
    issue,
    issuerChain,
    matches,
    request,
    verifyDocument,
} from "../src/tools/certificates/pki";

for (const name of ["P-256", "P-384", "P-521", "RSA 2048", "Ed25519", "X25519"]) {
    test(name + " conversion and public derivation", async () => {
        const pair = await generate(name);
        const expected = await fingerprint(await spki(pair.publicKey));
        for (const key of [pair.privateKey, pair.publicKey]) {
            const formats = ["PEM", "JWK", "DER"];
            if (name !== "X25519") formats.push("OpenSSH");
            if (name.startsWith("RSA")) formats.push("PKCS#1");
            if (key.type === "private" && name.startsWith("P-")) formats.push("SEC1");
            for (const format of formats) {
                const result = await parseKey(await formatKey(key, format));
                expect(result.type).toBe(key.type);
                expect(await fingerprint(await spki(result))).toBe(expected);
            }
        }
        if (name === "X25519") return;
        const modes = name.startsWith("RSA")
            ? ["RSA-PSS", "RSA-PKCS1"]
            : name.startsWith("P-")
              ? ["DER", "P1363"]
              : ["Ed25519"];
        for (const mode of modes) {
            const msg = utf("sample");
            const sig = (await signature(pair.privateKey, mode, msg)) as Uint8Array<ArrayBuffer>;
            for (const key of [pair.privateKey, pair.publicKey]) {
                expect(await signature(key, mode, msg, sig)).toBe(true);
                expect(await signature(key, mode, utf("different"), sig)).toBe(false);
            }
        }
    });
}

for (const name of pqcNames) {
    test(name + " JavaScript round-trip and native interoperability", async () => {
        expect(await probeAlgorithm(name, "javascript")).toBe(true);
        const native = await probeAlgorithm(name);
        expect((await supportedAlgorithms()).get(name)).toBe(native ? "native" : "javascript");
        const jsPair = await NobleKey.generate(name);
        const encrypted = await formatKey(jsPair.privateKey, "protected", "test");
        const restored = await parseKey(encrypted, "test", NobleKey.import);
        expect(await spki(restored)).toEqual(await spki(jsPair.publicKey));
        await expect(parseKey(encrypted, "wrong", NobleKey.import)).rejects.toThrow();
        if (!native) return;

        const nativePair = await generate(name);
        const nativePrivate = await parseKey(encrypted, "test");
        const jsPrivate = await parseKey(await formatKey(nativePair.privateKey), "", NobleKey.import);
        const nativePublic = await parseKey(await formatKey(jsPair.publicKey));
        const jsPublic = await parseKey(await formatKey(nativePair.publicKey), "", NobleKey.import);
        expect(await spki(nativePrivate)).toEqual(await spki(jsPair.publicKey));
        expect(await spki(jsPrivate)).toEqual(await spki(nativePair.publicKey));
        if (isKem(name)) {
            const fromNative = await encapsulate(nativePublic);
            expect(await decapsulate(jsPair.privateKey, fromNative.ciphertext)).toEqual(fromNative.secret);
            const fromJs = await encapsulate(jsPublic);
            expect(await decapsulate(nativePair.privateKey, fromJs.ciphertext)).toEqual(fromJs.secret);
        } else {
            const data = utf("interoperability");
            const fromNative = await signature(nativePair.privateKey, name, data) as Uint8Array<ArrayBuffer>;
            const fromJs = await signature(jsPair.privateKey, name, data) as Uint8Array<ArrayBuffer>;
            expect(await signature(jsPublic, name, data, fromNative)).toBe(true);
            expect(await signature(nativePublic, name, data, fromJs)).toBe(true);
            expect(await signature(jsPublic, name, utf("other"), fromNative)).toBe(false);
        }
    });

    test(name + " native capability and key round-trip", async () => {
        let pair: CryptoKeyPair;
        try {
            pair = await generate(name);
        } catch (error) {
            if (!(error instanceof DOMException && error.name === "NotSupportedError")) throw error;
            expect(await probeAlgorithm(name)).toBe(false);
            return;
        }
        expect(await probeAlgorithm(name)).toBe(true);
        const priv = await readSuiteKey(await formatKey(pair.privateKey, "protected", "test"), "test");
        const pub = await readSuiteKey(await formatKey(pair.publicKey, "DER"));
        expect(await spki(priv)).toEqual(await spki(pub));
        if (isKem(name)) {
            const {secret, ciphertext} = await encapsulate(pub);
            expect(secret.length).toBe(32);
            expect(await decapsulate(priv, ciphertext)).toEqual(secret);
            await expect(decapsulate(pub, ciphertext)).rejects.toThrow("kemPrivate");
        } else {
            const data = utf("test message");
            const sig = await signature(priv, name, data) as Uint8Array<ArrayBuffer>;
            expect(await signature(pub, name, data, sig)).toBe(true);
            expect(await signature(pub, name, utf("changed"), sig)).toBe(false);
            await expect(encapsulate(pub)).rejects.toThrow("kemKey");
        }
    });
}

test("a self-signed site signs itself and cannot issue other certificates", async () => {
    const form = {...defaults, name: "app.example.test", names: "app.example.test"};
    const site = await issue(form, false);
    expect(site.parent).toBeUndefined();
    expect(isCA(site.cert)).toBe(false);
    expect(site.cert.issuer.isEqual(site.cert.subject)).toBe(true);
    expect(await site.cert.verify(site.cert)).toBe(true);
    await expect(issue(form, false, site)).rejects.toThrow();
});

test("OpenSSL-style ML-DSA PKCS#8 must contain a consistent seed and expanded key", async () => {
    const pair = await NobleKey.generate("ML-DSA-65");
    const info = PrivateKeyInfo.fromBER(pair.privateKey.exportDer());
    const seed = new Uint8Array(info.privateKey.getValue()).slice(2);
    const {secretKey} = ml_dsa65.keygen(seed);
    const combined = () => {
        const value = [seed, secretKey].map((bytes) => new a.OctetString({valueHex: bytes}));
        info.privateKey = new a.OctetString({valueHex: new a.Sequence({value}).toBER(false)});
        return pem("PRIVATE KEY", der(info));
    };
    expect(await spki(await readSuiteKey(combined()))).toEqual(await spki(pair.publicKey));
    secretKey[0] ^= 1;
    await expect(readSuiteKey(combined())).rejects.toThrow("mismatch");
});

test("ML-DSA CA import, mixed issuers, CSR proof of possession and reissue", async () => {
    const root = await issue({...defaults, name: "Root", algorithm: "ML-DSA-65"}, true);
    expect(await verifyDocument(root.cert)).toBe(true);
    const ca = await importCA(certificate(root.cert), {
        ...defaults, privateKey: await formatKey(root.key, "protected", "test"), password: "test",
    });
    const mid = await issue({...defaults, name: "Classical"}, true, ca);
    const form = {...defaults, names: "app.example.test", algorithm: "ML-DSA-44"};
    const csr = await request(form);
    const site = await issue({...form, csr: csr.text}, false, mid);
    await checkKey(site.cert, csr.key);
    expect(site.cert.signatureAlgorithm.algorithmId).toBe("1.2.840.10045.4.3.2");
    expect(site.cert.subjectPublicKeyInfo.algorithm.algorithmId).toBe("2.16.840.1.101.3.4.3.17");
    const full = chain(site).map(certificate).join("");
    await inspectChain(full, certificate(root.cert));
    const changed = binary(csr.text);
    changed[changed.length - 1] ^= 1;
    await expect(issue({...form, csr: pem("CERTIFICATE REQUEST", changed)}, false, mid)).rejects.toThrow();
    const renewed = await issue(form, false, ca, csr.key);
    expect(await verifyDocument(renewed.cert, ca.cert)).toBe(true);
    await checkKey(renewed.cert, csr.key);
    expect(renewed.cert.signatureAlgorithm.algorithmParams).toBeUndefined();
    renewed.cert.signatureValue.valueBlock.valueHexView[0] ^= 1;
    expect(await verifyDocument(renewed.cert, ca.cert)).toBe(false);
});

test("classical CA signs ML-DSA intermediate, which issues a classical site", async () => {
    const root = await issue({...defaults, name: "Root"}, true);
    const mid = await issue({...defaults, name: "Intermediate", algorithm: "ML-DSA-87"}, true, root);
    const form = {...defaults, names: "app.example.test"};
    const site = await issue(form, false, mid);
    expect(site.cert.signatureAlgorithm.algorithmId).toBe("2.16.840.1.101.3.4.3.19");
    await inspectChain(chain(site).map(certificate).join(""), certificate(root.cert));
    const standalone = await issue({...form, algorithm: "ML-DSA-44"}, false);
    expect(await verifyDocument(standalone.cert)).toBe(true);
    expect(isCA(standalone.cert)).toBe(false);
    await expect(issue({...form, algorithm: "ML-KEM-768"}, false)).rejects.toThrow();
});

test("issued certificates retain only public issuers and match the exact CA on reimport", async () => {
    const rootForm = {...defaults, name: "Root"};
    const root = await issue(rootForm, true);
    const other = await issue(rootForm, true);
    const intermediate = await issue({...defaults, name: "Intermediate"}, true, root);
    const form = {...defaults, names: "app.example.test"};
    const site = await issue(form, false, intermediate);
    expect(site.parent).not.toHaveProperty("key");
    expect(site.parent.parent).not.toHaveProperty("key");
    expect(issuerChain(site)).toEqual([intermediate.cert, root.cert]);
    expect(chain(site)).toEqual([site.cert, intermediate.cert]);
    await expect(issue(form, false, site.parent)).rejects.toThrow("issuerError");
    expect(findAuthority(intermediate.parent, [other])).toBeUndefined();
    const imported = await importCA(certificate(root.cert), {
        ...defaults, privateKey: await formatKey(root.key, "PEM", "test"), password: "test",
    });
    expect(findAuthority(intermediate.parent, [other, imported])).toBe(imported);
});

test("protected CA import, path limits, CSR issuance and host matching", async () => {
    const root = await issue({...defaults, name: "Root"}, true);
    const encrypted = await formatKey(root.key, "PEM", "test");
    const form = {...defaults, privateKey: encrypted, password: "test"};
    const ca = await importCA(certificate(root.cert), form);
    await expect(parseKey(encrypted, "incorrect")).rejects.toThrow();
    const intermediate = await issue({...defaults, name: "Intermediate", days: 30}, true, ca);
    await expect(issue({...defaults, name: "Extra"}, true, intermediate)).rejects.toThrow();
    const f = {...defaults, names: "*.example.test,127.0.0.1,::1"};
    const csr = await request(f);
    const site = await issue({...f, csr: csr.text}, false, intermediate);
    expect(site.key).toBeUndefined();
    expect(chain(site)).toEqual([site.cert, intermediate.cert]);
    const full = chain(site).map(certificate).join("");
    const checked = await inspectChain(full, certificate(root.cert));
    expect(certificate(checked.parent.parent.cert)).toBe(certificate(root.cert));
    await expect(inspectChain(certificate(site.cert), certificate(root.cert))).rejects.toThrow();
    expect(site.cert.notAfter.value.getTime()).toBeLessThanOrEqual(intermediate.cert.notAfter.value.getTime());
    await checkKey(site.cert, csr.key);
    await expect(checkKey(site.cert, ca.key)).rejects.toThrow();
    for (const h of ["app.example.test", "127.0.0.1", "::1"]) expect(matches(site.cert, h)).toBe(true);
    for (const h of ["example.test", "a.b.example.test", "127.0.0.2"]) expect(matches(site.cert, h)).toBe(false);
});
