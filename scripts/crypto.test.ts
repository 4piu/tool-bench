import {expect, test} from "bun:test";
import {fingerprint, formatKey, generate, parseKey, signature, spki, utf} from "../src/lib/crypto/keys";
import {
    certificate,
    chain,
    checkKey,
    defaults,
    importCA,
    inspectChain,
    isCA,
    issue,
    matches,
    request,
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

test("a self-signed site signs itself and cannot issue other certificates", async () => {
    const form = {...defaults, name: "app.example.test", names: "app.example.test"};
    const site = await issue(form, false);
    expect(site.parent).toBeUndefined();
    expect(isCA(site.cert)).toBe(false);
    expect(site.cert.issuer.isEqual(site.cert.subject)).toBe(true);
    expect(await site.cert.verify(site.cert)).toBe(true);
    await expect(issue(form, false, site)).rejects.toThrow();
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
