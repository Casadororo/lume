// The passkey, checked with node:crypto alone. Everything here comes from a stranger: whatever is not exactly
// as expected throws, and the caller tells nobody what it was.
import { createHash, createPublicKey, timingSafeEqual, verify } from "node:crypto";

const wrong = why => { throw new Error(`passkey: ${why}`); };
const sha256 = data => createHash("sha256").update(data).digest();
const UP = 0x01, UV = 0x04, BE = 0x08, BS = 0x10, AT = 0x40, ED = 0x80;

/** base64url without padding, in its one valid spelling, at most `max` bytes. */
export function bytesOf(text, max = 4096) {
  if (typeof text !== "string" || text.length > Math.ceil(max * 4 / 3)) wrong("text");
  const bytes = Buffer.from(text, "base64url");
  if (bytes.toString("base64url") !== text) wrong("base64url");
  return bytes;
}

export function same(a, b) {
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * A small part of CBOR: whole numbers, bytes, text, lists, maps, true, false and null, all with a length.
 * Tags, fractions and endless items are refused. Returns [value, where it ended]; a map becomes a Map.
 */
export function cbor(buf, at = 0, depth = 0) {
  if (depth > 6) wrong("too deep");
  if (at >= buf.length) wrong("ends early");
  const major = buf[at] >> 5, low = buf[at] & 31;
  at++;
  if (major === 7) {
    if (low === 20) return [false, at];
    if (low === 21) return [true, at];
    if (low === 22) return [null, at];
    wrong("simple value");
  }
  if (major === 6) wrong("tag");

  let n = low;
  if (low > 27) wrong("length");
  if (low >= 24) {
    const size = 2 ** (low - 24);
    if (at + size > buf.length) wrong("ends early");
    const big = size === 8 ? buf.readBigUInt64BE(at) : BigInt(buf.readUIntBE(at, size));
    if (big > BigInt(Number.MAX_SAFE_INTEGER)) wrong("number");
    n = Number(big);
    at += size;
  }
  if (major === 0) return [n, at];
  if (major === 1) return [-1 - n, at];

  if (major === 2 || major === 3) {
    if (n > buf.length - at) wrong("ends early");
    const part = buf.subarray(at, at + n);
    if (major === 2) return [part, at + n];
    return [new TextDecoder("utf-8", { fatal: true }).decode(part), at + n];
  }

  // Each item takes at least one byte, so a count beyond the rest is a lie: no memory is taken for it.
  if (n > buf.length - at) wrong("ends early");
  if (major === 4) {
    const list = [];
    for (let i = 0; i < n; i++) {
      const [value, end] = cbor(buf, at, depth + 1);
      list.push(value);
      at = end;
    }
    return [list, at];
  }
  const map = new Map();
  for (let i = 0; i < n; i++) {
    const [key, afterKey] = cbor(buf, at, depth + 1);
    if (typeof key !== "string" && typeof key !== "number") wrong("key of a map");
    if (map.has(key)) wrong("key twice");
    const [value, end] = cbor(buf, afterKey, depth + 1);
    map.set(key, value);
    at = end;
  }
  return [map, at];
}

/** The public key of a passkey (COSE) as a JWK: ES256 or RS256, nothing else. */
export function coseKey(map) {
  if (!(map instanceof Map)) wrong("key");
  const bytes = (label, min, max) => {
    const part = map.get(label);
    if (!Buffer.isBuffer(part) || part.length < min || part.length > max) wrong("key");
    return part.toString("base64url");
  };
  const type = map.get(1), alg = map.get(3);
  let jwk;
  if (type === 2 && alg === -7 && map.get(-1) === 1) {
    jwk = { kty: "EC", crv: "P-256", x: bytes(-2, 32, 32), y: bytes(-3, 32, 32) };
  } else if (type === 3 && alg === -257) {
    jwk = { kty: "RSA", n: bytes(-1, 256, 512), e: bytes(-2, 3, 3) };
    if (jwk.e !== "AQAB") wrong("key");
  } else {
    wrong("kind of key");
  }
  createPublicKey({ key: jwk, format: "jwk" }); // throws when the point is not on the curve
  return jwk;
}

function checkClient(bytes, { type, text, origin }) {
  const client = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!client || typeof client !== "object") wrong("client");
  if (client.type !== type) wrong("type");
  if (!same(bytesOf(client.challenge, 64), sha256(text))) wrong("challenge");
  if (client.origin !== origin) wrong("origin");
  if (client.crossOrigin !== undefined && client.crossOrigin !== false) wrong("inside another page");
  if (client.topOrigin !== undefined) wrong("inside another page");
}

function readAuth(auth, rpId, withKey) {
  if (auth.length < 37) wrong("data");
  if (!same(auth.subarray(0, 32), sha256(rpId))) wrong("name");
  const flags = auth[32], count = auth.readUInt32BE(33);
  if (!(flags & UP)) wrong("nobody there");
  if (!(flags & UV)) wrong("person not verified");
  if ((flags & BS) && !(flags & BE)) wrong("flags");
  if (Boolean(flags & AT) !== withKey) wrong("flags");

  let at = 37, id = null, key = null;
  if (withKey) {
    if (auth.length < 55) wrong("data");
    const size = auth.readUInt16BE(53);
    if (size < 1 || size > 1023 || auth.length < 55 + size) wrong("id");
    id = auth.subarray(55, 55 + size).toString("base64url");
    const [map, end] = cbor(auth, 55 + size);
    key = coseKey(map);
    at = end;
  }
  if (flags & ED) {
    const [more, end] = cbor(auth, at);
    if (!(more instanceof Map)) wrong("extensions");
    at = end;
  }
  if (at !== auth.length) wrong("something after the end");
  return { count, id, key };
}

/** A new passkey → { id, key, count }. Who made the authenticator is not asked. */
export function checkNewPasskey(answer, { text, origin, rpId }) {
  checkClient(bytesOf(answer.client), { type: "webauthn.create", text, origin });
  const object = bytesOf(answer.object, 16384);
  const [map, end] = cbor(object);
  if (!(map instanceof Map) || end !== object.length) wrong("object");
  const auth = map.get("authData");
  if (!Buffer.isBuffer(auth)) wrong("object");
  return readAuth(auth, rpId, true);
}

/** The proof of a passkey that is known: { id, key, count } → the new count. */
export function checkPasskey(answer, passkey, { text, origin, rpId }) {
  if (answer.id !== passkey.id) wrong("another passkey");
  const client = bytesOf(answer.client), auth = bytesOf(answer.auth);
  checkClient(client, { type: "webauthn.get", text, origin });
  const { count } = readAuth(auth, rpId, false);
  const key = createPublicKey({ key: passkey.key, format: "jwk" });
  const signed = Buffer.concat([auth, sha256(client)]);
  if (!verify("sha256", signed, key, bytesOf(answer.sig, 1024))) wrong("signature");
  // Synced passkeys always say 0. One that counts has to count upwards, or there are two of it.
  if ((passkey.count > 0 || count > 0) && count <= passkey.count) wrong("count went back");
  return count;
}
