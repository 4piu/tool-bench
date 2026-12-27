import * as a from "asn1js";
import {isKem, pqcOids} from "./pqc";

async function implementation(name: string) {
    if (isKem(name)) {
        const {ml_kem512, ml_kem768, ml_kem1024} = await import("@noble/post-quantum/ml-kem.js");
        const variants: Record<string, typeof ml_kem512> = {
            "ML-KEM-512": ml_kem512, "ML-KEM-768": ml_kem768, "ML-KEM-1024": ml_kem1024,
        };
        return variants[name];
    }
    const {ml_dsa44, ml_dsa65, ml_dsa87} = await import("@noble/post-quantum/ml-dsa.js");
    const variants: Record<string, typeof ml_dsa44> = {
        "ML-DSA-44": ml_dsa44, "ML-DSA-65": ml_dsa65, "ML-DSA-87": ml_dsa87,
    };
    return variants[name];
}

type Bytes = Uint8Array<ArrayBuffer>;
type Implementation = Awaited<ReturnType<typeof implementation>>;

// RFC 9881 / 9935: absent parameters, raw SPKI public key, and the
// seed-only [0] IMPLICIT OCTET STRING inside PKCS#8 used by Web Crypto.
function encode(name: string, privateKey: boolean, bytes: Bytes) {
    const oid = Array.from(pqcOids).find(([, algorithm]) => algorithm === name)[0];
    const id = new a.Sequence({value: [new a.ObjectIdentifier({value: oid})]});
    if (!privateKey) {
        return new a.Sequence({value: [id, new a.BitString({valueHex: bytes})]}).toBER(false);
    }
    const seed = new a.Primitive({idBlock: {tagClass: 3, tagNumber: 0}, valueHex: bytes});
    return new a.Sequence({value: [
        new a.Integer({value: 0}), id, new a.OctetString({valueHex: seed.toBER(false)}),
    ]}).toBER(false);
}

// OpenSSL's default ML-DSA PKCS#8 representation contains both the seed and
// expanded key. Validate their consistency before converting to seed-only DER.
export async function normalizeDsaKey(name: string, der: Bytes) {
    const outer = a.fromBER(der);
    if (outer.offset !== der.length || !(outer.result instanceof a.Sequence)) throw Error();
    const [version, id, payload] = outer.result.valueBlock.value;
    if (!(payload instanceof a.OctetString)) throw Error();
    const data = payload.getValue();
    const inner = a.fromBER(data);
    if (!(inner.result instanceof a.Sequence)) return der;
    const [seed, expanded] = inner.result.valueBlock.value;
    if (
        !(version instanceof a.Integer) || version.valueBlock.valueDec !== 0 ||
        !(id instanceof a.Sequence) || id.valueBlock.value.length !== 1 ||
        outer.result.valueBlock.value.length !== 3 || inner.offset !== data.byteLength ||
        inner.result.valueBlock.value.length !== 2 ||
        !(seed instanceof a.OctetString) || !(expanded instanceof a.OctetString)
    ) throw Error();
    const impl = await implementation(name);
    const bytes = new Uint8Array(seed.getValue());
    const {equalBytes} = await import("@noble/post-quantum/utils.js");
    const {secretKey} = impl.keygen(bytes);
    try {
        if (!equalBytes(secretKey, new Uint8Array(expanded.getValue()))) throw Error("mismatch");
        return new Uint8Array(encode(name, true, bytes));
    } finally {
        secretKey.fill(0);
    }
}

export class NobleKey {
    readonly algorithm: {name: string};
    readonly type: "private" | "public";
    readonly #bytes: Bytes;
    readonly #impl: Implementation;

    private constructor(name: string, impl: Implementation, priv: boolean, bytes: Bytes) {
        this.algorithm = {name};
        this.type = priv ? "private" : "public";
        this.#bytes = bytes;
        this.#impl = impl;
    }

    static async generate(name: string) {
        const impl = await implementation(name);
        const seed = crypto.getRandomValues(new Uint8Array(impl.lengths.seed));
        const privateKey = new NobleKey(name, impl, true, seed);
        return {privateKey, publicKey: privateKey.publicKey()};
    }

    static async import(name: string, priv: boolean, der: Bytes) {
        const impl = await implementation(name);
        const size = priv ? impl.lengths.seed : impl.lengths.publicKey;
        // Both supported encodings end in fixed-size key material. Check every
        // header byte against canonical DER before accepting the payload.
        const template = new Uint8Array(encode(name, priv, new Uint8Array(size)));
        const start = template.length - size;
        if (der.length !== template.length || !template.subarray(0, start).every((v, i) => der[i] === v))
            throw Error();
        return new NobleKey(name, impl, priv, der.slice(start));
    }

    exportDer() {
        return encode(this.algorithm.name, this.type === "private", this.#bytes);
    }

    private withPair<T>(use: (pair: ReturnType<Implementation["keygen"]>) => T) {
        if (this.type !== "private") throw Error();
        const pair = this.#impl.keygen(this.#bytes);
        try {
            return use(pair);
        } finally {
            pair.secretKey.fill(0);
        }
    }

    publicKey() {
        if (this.type === "public") return this;
        return this.withPair(({publicKey}) => new NobleKey(this.algorithm.name, this.#impl, false, publicKey));
    }

    signature(data: Bytes, signature?: Bytes) {
        const impl = this.#impl;
        if (!("sign" in impl)) throw Error();
        if (signature) return this.type === "public" && impl.verify(signature, data, this.#bytes);
        return this.withPair(({secretKey}) => impl.sign(data, secretKey));
    }

    encapsulate() {
        if (this.type !== "public" || !("encapsulate" in this.#impl)) throw Error("kemKey");
        const {cipherText, sharedSecret} = this.#impl.encapsulate(this.#bytes);
        return {ciphertext: cipherText, secret: sharedSecret};
    }

    decapsulate(ciphertext: Bytes) {
        const impl = this.#impl;
        if (!("decapsulate" in impl)) throw Error("kemPrivate");
        return this.withPair(({secretKey}) => impl.decapsulate(ciphertext, secretKey));
    }
}
