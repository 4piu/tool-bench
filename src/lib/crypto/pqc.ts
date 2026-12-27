import type {NobleKey} from "./noble";

export type SuiteKey = CryptoKey | NobleKey;

// RFC 9881 and RFC 9935. Use the algorithm identifier, never the key length.
export const pqcOids = new Map([
    ["2.16.840.1.101.3.4.3.17", "ML-DSA-44"],
    ["2.16.840.1.101.3.4.3.18", "ML-DSA-65"],
    ["2.16.840.1.101.3.4.3.19", "ML-DSA-87"],
    ["2.16.840.1.101.3.4.4.1", "ML-KEM-512"],
    ["2.16.840.1.101.3.4.4.2", "ML-KEM-768"],
    ["2.16.840.1.101.3.4.4.3", "ML-KEM-1024"],
]);
export const pqcNames = Array.from(pqcOids.values());
export const isKem = (name: string) => name.startsWith("ML-KEM-");
export const isDsa = (name: string) => name.startsWith("ML-DSA-");

// These Web Crypto extensions are still missing from some DOM type definitions.
type ModernCrypto = SubtleCrypto & {
    getPublicKey(key: CryptoKey, usages: string[]): Promise<CryptoKey>;
    encapsulateBits(name: string, key: CryptoKey): Promise<{ciphertext: ArrayBuffer; sharedKey: ArrayBuffer}>;
    decapsulateBits(name: string, key: CryptoKey, ciphertext: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer>;
};
const subtle = () => crypto.subtle as ModernCrypto;
export const kemUsage = (priv: boolean) => (priv ? "decapsulateBits" : "encapsulateBits") as KeyUsage;
export const derivePublic = (key: CryptoKey) =>
    subtle().getPublicKey(key, [isKem(key.algorithm.name) ? kemUsage(false) : "verify"]);

export async function encapsulate(key: SuiteKey) {
    if (!isKem(key.algorithm.name) || key.type !== "public") throw Error("kemKey");
    if ("encapsulate" in key) return key.encapsulate();
    const {ciphertext, sharedKey} = await subtle().encapsulateBits(key.algorithm.name, key);
    return {ciphertext: new Uint8Array(ciphertext), secret: new Uint8Array(sharedKey)};
}

export async function decapsulate(key: SuiteKey, ciphertext: Uint8Array<ArrayBuffer>) {
    if (!isKem(key.algorithm.name) || key.type !== "private") throw Error("kemPrivate");
    if ("decapsulate" in key) return key.decapsulate(ciphertext);
    return new Uint8Array(await subtle().decapsulateBits(key.algorithm.name, key, ciphertext));
}
