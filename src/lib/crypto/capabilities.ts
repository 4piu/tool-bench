import {formatKey, generate, importNativePqc, parseKey, publicOf, signature} from "./keys";
import {NobleKey} from "./noble";
import {decapsulate, encapsulate, isKem, pqcNames} from "./pqc";

// Test the complete workflow. Some engines accept a name but lack key derivation
// or one of the import/export formats. Cache only provider names.
export async function probeAlgorithm(name: string, provider: Provider = "native") {
    try {
        const js = provider === "javascript";
        const pair = js ? await NobleKey.generate(name) : await generate(name);
        const importer = js ? NobleKey.import : importNativePqc;
        const priv = await parseKey(await formatKey(pair.privateKey), "", importer);
        const spki = await formatKey(pair.publicKey, "DER");
        if (await formatKey(await publicOf(priv), "DER") !== spki) return false;
        const pub = await parseKey(spki, "", importer);
        if (isKem(name)) {
            const {secret, ciphertext} = await encapsulate(pub);
            const recovered = await decapsulate(priv, ciphertext);
            return secret.length === 32 && recovered.length === 32 && secret.every((v, i) => recovered[i] === v);
        }
        if (name === "X25519") return true;
        const message = new Uint8Array([1]);
        const sig = await signature(priv, name, message);
        return sig instanceof Uint8Array && (await signature(pub, name, message, sig)) === true;
    } catch {
        return false;
    }
}

type Provider = "native" | "javascript";
export type Providers = Map<string, Provider>;

async function detect(name: string): Promise<Provider | undefined> {
    if (await probeAlgorithm(name)) return "native";
    if (pqcNames.includes(name) && await probeAlgorithm(name, "javascript")) return "javascript";
}

let detected: Promise<Providers>;
export function supportedAlgorithms() {
    const names = ["Ed25519", "X25519", ...pqcNames];
    return detected ??= Promise.all(names.map(detect)).then((results) => {
        const providers: Providers = new Map();
        results.forEach((provider, i) => {
            if (provider) providers.set(names[i], provider);
        });
        return providers;
    });
}

export async function generateSuiteKey(name: string) {
    if (!pqcNames.includes(name)) return generate(name);
    const provider = (await supportedAlgorithms()).get(name);
    if (!provider) throw Error("unsupportedKey");
    return provider === "native" ? generate(name) : NobleKey.generate(name);
}

export async function readSuiteKey(input: string, password = "") {
    return parseKey(input, password, async (name, priv, bytes) => {
        const provider = (await supportedAlgorithms()).get(name);
        if (!provider) throw Error("unsupportedKey");
        return provider === "native" ? importNativePqc(name, priv, bytes) : NobleKey.import(name, priv, bytes);
    });
}
