import {formatKey, generate, parseKey, publicOf, signature} from "./keys";
import {decapsulate, encapsulate, isKem, pqcNames} from "./pqc";

// Test the complete workflow. Some engines accept a name but lack key derivation
// or one of the import/export formats. Cache only the supported names.
export async function probeAlgorithm(name: string) {
    try {
        const pair = await generate(name);
        const priv = await parseKey(await formatKey(pair.privateKey));
        const spki = await formatKey(pair.publicKey, "DER");
        if (await formatKey(await publicOf(priv), "DER") !== spki) return false;
        const pub = await parseKey(spki);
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

let detected: Promise<string[]>;
export function supportedAlgorithms() {
    const names = ["Ed25519", "X25519", ...pqcNames];
    return detected ??= Promise.all(names.map(probeAlgorithm)).then((results) => names.filter((_, i) => results[i]));
}

export async function readSuiteKey(input: string, password = "") {
    const key = await parseKey(input, password);
    if (pqcNames.includes(key.algorithm.name) && !(await supportedAlgorithms()).includes(key.algorithm.name))
        throw Error("unsupportedKey");
    return key;
}
