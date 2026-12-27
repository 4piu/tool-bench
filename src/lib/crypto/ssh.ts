import {Buffer} from "buffer";

const curves = {"P-256": "nistp256", "P-384": "nistp384", "P-521": "nistp521"};
const magic = Buffer.from("openssh-key-v1\0");
const uint = (n: number) => {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(n);
    return b;
};
const field = (data: Buffer | string) => {
    const b = typeof data === "string" ? Buffer.from(data) : data;
    return Buffer.concat([uint(b.length), b]);
};
const bytes = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
const url = (b: Buffer) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function integer(s: string) {
    let b = bytes(s);
    while (b.length > 1 && !b[0]) b = b.subarray(1);
    return field(b[0] & 128 ? Buffer.concat([Buffer.of(0), b]) : b);
}

export function ssh(j: JsonWebKey) {
    const rsa = j.kty === "RSA",
        ec = j.kty === "EC",
        curve = curves[j.crv];
    const name = rsa ? "ssh-rsa" : ec ? "ecdsa-sha2-" + curve : "ssh-ed25519";
    const parts = rsa
        ? [integer(j.e), integer(j.n)]
        : ec
          ? [field(curve), field(Buffer.concat([Buffer.of(4), bytes(j.x), bytes(j.y)]))]
          : [field(bytes(j.x))];
    const pub = Buffer.concat([field(name), ...parts]);
    if (!j.d) return name + " " + pub.toString("base64");
    const secret = rsa
        ? [j.n, j.e, j.d, j.qi, j.p, j.q].map(integer)
        : ec
          ? [...parts, integer(j.d)]
          : [...parts, field(Buffer.concat([bytes(j.d), bytes(j.x)]))];
    const check = Buffer.from(crypto.getRandomValues(new Uint8Array(4)));
    const body = Buffer.concat([check, check, field(name), ...secret, field("")]);
    const padding = Buffer.from(Array.from({length: (8 - (body.length % 8)) % 8}, (_, i) => i + 1));
    return Buffer.concat([
        magic,
        field("none"),
        field("none"),
        field(""),
        uint(1),
        field(pub),
        field(Buffer.concat([body, padding])),
    ]).toString("base64");
}

function reader(b: Buffer) {
    let offset = 0;
    const number = () => {
        const n = b.readUInt32BE(offset);
        offset += 4;
        return n;
    };
    const read = () => {
        const n = number();
        if (offset + n > b.length) throw Error();
        return b.subarray(offset, (offset += n));
    };
    return {number, read};
}

export function readSSH(data: string, priv: boolean): JsonWebKey {
    let r = reader(bytes(priv ? data : data.split(/\s+/)[1]));
    if (priv) {
        const b = bytes(data);
        if (!b.subarray(0, magic.length).equals(magic)) throw Error();
        r = reader(b.subarray(magic.length));
        if (r.read().toString() !== "none" || r.read().toString() !== "none" || r.read().length || r.number() !== 1)
            throw Error();
        r.read();
        r = reader(r.read());
        if (r.number() !== r.number()) throw Error();
    }
    const name = r.read().toString();
    if (name === "ssh-ed25519") {
        const x = url(r.read());
        return {kty: "OKP", crv: "Ed25519", x, ...(priv && {d: url(r.read().subarray(0, 32))})};
    }
    const positive = () => {
        const b = r.read();
        return b[0] === 0 ? b.subarray(1) : b;
    };
    if (name === "ssh-rsa") {
        const [a, b] = [url(positive()), url(positive())];
        if (!priv) return {kty: "RSA", e: a, n: b};
        const [d, qi, p, q] = Array.from({length: 4}, () => url(positive()));
        // SSH omits the two CRT exponents required by JWK.
        const exponent = (factor: string) => {
            const n = BigInt("0x" + bytes(d).toString("hex")) % (BigInt("0x" + bytes(factor).toString("hex")) - 1n);
            const h = n.toString(16);
            return url(Buffer.from(h.length % 2 ? "0" + h : h, "hex"));
        };
        return {kty: "RSA", n: a, e: b, d, qi, p, q, dp: exponent(p), dq: exponent(q)};
    }
    const curve = r.read().toString(),
        crv = Object.keys(curves).find((k) => curves[k] === curve);
    const point = r.read(),
        size = Math.ceil(Number(crv?.slice(2)) / 8);
    if (!crv || name !== "ecdsa-sha2-" + curve || point[0] !== 4 || point.length !== 1 + 2 * size) throw Error();
    const key: JsonWebKey = {kty: "EC", crv, x: url(point.subarray(1, 1 + size)), y: url(point.subarray(1 + size))};
    if (priv) {
        const d = positive();
        key.d = url(Buffer.concat([Buffer.alloc(size - d.length), d]));
    }
    return key;
}
