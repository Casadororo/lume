// For the tests of the gate: a gate with keys made here, a client that can lie in every header, and a passkey in software.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { openGate } from "../src/gate/gate.mjs";

export const sha = data => createHash("sha256").update(data).digest();
export const b64 = data => Buffer.from(data).toString("base64url");
const MINUTE = 60_000;

// Stands in for Windows: enough to see that nothing readable is written.
const turn = bytes => Buffer.from(bytes.map(b => b ^ 0x5a));
export const seal = text => turn(Buffer.from(text));
export const unseal = bytes => turn(bytes).toString();

export async function setUp(t, more = {}, prepare = () => {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gate-"));
  const clock = { at: Date.now() };
  const problems = [], asked = [];
  const make = (extra = {}) => {
    const gate = openGate({
      app: "lume", file: path.join(dir, "devices"), mark: path.join(dir, "mark"), port: 0, levels: ["read", "say", "decide"],
      seal, unseal, now: () => clock.at, run: () => clock.at, tick: 20, ...more, ...extra, // without a `run` of its own, clock.at += is time that passes
    });
    gate.on("problem", e => problems.push(e));
    gate.on("asks", who => asked.push(who));
    gate.files({ "/": { body: "<!doctype html>", type: "text/html" } });
    gate.route("GET", "/api/all", { level: "read" }, () => ({ all: true }));
    gate.route("GET", "/api/one/:a/*rest", { level: "read" }, ctx => ({ ...ctx.params }));
    gate.route("GET", "/api/picture", { level: "read" }, ctx => ctx.bytes("abc", "image/png"));
    gate.route("POST", "/api/say", { level: "say" }, ctx => ({ said: ctx.body.text, by: ctx.device.name }));
    gate.route("POST", "/api/decide", { level: "decide", proof: ctx => `card ${ctx.body.card}` }, () => ({ done: true }));
    gate.route("GET", "/api/broken", { level: "read" }, () => { throw new Error("secret of the inside"); });
    prepare(gate);
    return gate;
  };
  const gate = make();
  await gate.start({ host: "localhost", until: clock.at + 60 * MINUTE, wait: true });
  const kit = { gate, make, dir, clock, problems, asked, call: (...a) => callOf(kit.gate.state().origin, ...a) };
  t.after(async () => {
    await kit.gate.close();
    // File by file: a test that deletes a whole folder by an address it worked out can delete another one.
    for (const name of ["mark", "mark.part", "devices", "devices.part", "devices.log", "devices.log.part", "devices.broken"]) {
      fs.rmSync(path.join(dir, name), { force: true });
    }
    fs.rmdirSync(dir);
  });
  return kit;
}

/** One request → { status, headers, body, json }. Headers given as undefined are left out. */
export function callOf(origin, method, at, { body, headers = {}, raw, token } = {}) {
  const { hostname, port, host } = new URL(origin);
  const text = raw ?? (body === undefined ? undefined : JSON.stringify(body));
  const all = { host, ...(method === "GET" ? {} : { origin, "content-type": "application/json" }) };
  if (token) all.authorization = `Bearer ${token}`;
  if (text !== undefined) all["content-length"] = Buffer.byteLength(text);
  Object.assign(all, headers);
  for (const name of Object.keys(all)) if (all[name] === undefined) delete all[name];
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, method, path: at, headers: all, agent: false }, res => {
      const parts = [];
      res.on("data", part => parts.push(part));
      res.on("error", reject);
      res.on("end", () => {
        const bytes = Buffer.concat(parts).toString();
        let json = null;
        try { json = JSON.parse(bytes); } catch { /* not every answer is JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, body: bytes, json });
      });
    });
    req.on("error", reject);
    req.end(text);
  });
}

// ---- a passkey in software, which can be told to do everything wrong

const head = (major, n) => {
  if (n < 24) return Buffer.from([major << 5 | n]);
  if (n < 256) return Buffer.from([major << 5 | 24, n]);
  return Buffer.from([major << 5 | 25, n >> 8, n & 255]);
};
export function enc(value) {
  if (typeof value === "number") return value < 0 ? head(1, -1 - value) : head(0, value);
  if (typeof value === "string") return Buffer.concat([head(3, Buffer.byteLength(value)), Buffer.from(value)]);
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  return Buffer.concat([head(5, value.size), ...[...value].flatMap(([k, v]) => [enc(k), enc(v)])]);
}

export class Passkey {
  constructor(kind = "ES256") {
    this.kind = kind;
    this.id = randomBytes(20);
    this.count = 0;
    this.keys = kind === "RS256"
      ? generateKeyPairSync("rsa", { modulusLength: 2048 })
      : generateKeyPairSync("ec", { namedCurve: "P-256" });
  }
  cose() {
    const jwk = this.keys.publicKey.export({ format: "jwk" });
    const part = name => Buffer.from(jwk[name], "base64url");
    if (this.kind === "RS256") return new Map([[1, 3], [3, -257], [-1, part("n")], [-2, part("e")]]);
    return new Map([[1, 2], [3, -7], [-1, 1], [-2, part("x")], [-3, part("y")]]);
  }
  auth({ rpId = "localhost", flags = 0x05, count = this.count, extra = Buffer.alloc(0) } = {}) {
    const number = Buffer.alloc(4);
    number.writeUInt32BE(count);
    return Buffer.concat([sha(rpId), Buffer.from([flags]), number, extra]);
  }
  client(type, text, origin, more = {}) {
    return Buffer.from(JSON.stringify({ type, challenge: b64(sha(text)), origin, crossOrigin: false, ...more }));
  }
  create(text, origin, { client, cose = enc(this.cose()), after = Buffer.alloc(0), ...how } = {}) {
    const size = Buffer.from([0, this.id.length]);
    const extra = Buffer.concat([Buffer.alloc(16), size, this.id, cose, after]);
    const authData = this.auth({ flags: 0x45, ...how, extra });
    const object = enc(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]));
    return { client: b64(this.client("webauthn.create", text, origin, client)), object: b64(object) };
  }
  get(text, origin, { client, id = this.id, ...how } = {}) {
    const data = this.client("webauthn.get", text, origin, client), auth = this.auth(how);
    const sig = sign("sha256", Buffer.concat([auth, sha(data)]), this.keys.privateKey);
    return { id: b64(id), client: b64(data), auth: b64(auth), sig: b64(sig) };
  }
}

/** A device as the browser part would be, one step at a time. */
export class Device {
  constructor(kit, { kind, app = "lume" } = {}) {
    Object.assign(this, { kit, app, passkey: new Passkey(kind) });
    this.keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const { x, y } = this.keys.publicKey.export({ format: "jwk" });
    this.key = { x, y };
  }
  get origin() { return this.kit.gate.state().origin; }
  text(purpose, ...rest) { return JSON.stringify(["gate/1", purpose, this.app, this.origin, ...rest]); }
  sign(text) { return b64(sign("sha256", Buffer.from(text), { key: this.keys.privateKey, dsaEncoding: "ieee-p1363" })); }
  post(at, body, more = {}) { return this.kit.call("POST", at, { body, ...more }); }

  askIn(code, name = "Phone") {
    const sig = this.sign(this.text("pair", code, name, this.key.x, this.key.y));
    return this.post("/gate/pair", { code, name, key: this.key, sig });
  }
  enrolWith(more) {
    return this.post("/gate/enrol", { ticket: this.ticket, sig: this.sign(this.text("enrol", this.ticket)), ...more });
  }
  /** Through the whole pairing. */
  async pair(levels = ["read", "say", "decide"], { phrase, name } = {}) {
    const { code } = this.kit.gate.pair({ levels, phrase: phrase !== undefined });
    const { json } = await this.askIn(code, name);
    this.ticket = json.ticket;
    this.kit.gate.answer(this.kit.asked.at(-1).id, true);
    const passkey = this.passkey.create(this.text("enrol", this.ticket), this.origin);
    const done = await this.enrolWith(phrase === undefined ? { passkey } : { phrase });
    this.id = done.json.device;
    return done;
  }
  async nonce() { return (await this.post("/gate/begin", { device: this.id })).json.nonce; }
  /** The body of `enter`, right in everything; `how` makes the passkey lie. */
  async entry({ phrase, how, nonce } = {}) {
    nonce ??= await this.nonce();
    const text = this.text("enter", this.id, nonce);
    const body = { device: this.id, nonce, sig: this.sign(text) };
    if (phrase === undefined) body.passkey = this.passkey.get(text, this.origin, how);
    else body.phrase = phrase;
    return body;
  }
  async enter(more) {
    const done = await this.post("/gate/enter", await this.entry(more));
    if (done.status === 200) this.token = done.json.token;
    return done;
  }
  call(method, at, more = {}) { return this.kit.call(method, at, { token: this.token, ...more }); }
  /** The header with a fresh proof. The action can be told to be another one. */
  proof({ nonce, what }, { method = "POST", at = "/api/decide", body, how } = {}) {
    const sum = body === undefined ? "" : b64(sha(JSON.stringify(body)));
    const text = this.text("prove", this.id, nonce, method, at, sum, what);
    return b64(JSON.stringify({ nonce, ...this.passkey.get(text, this.origin, how) }));
  }
}

export async function until(what, ms = 3000) {
  const end = Date.now() + ms;
  while (!await what()) {
    if (Date.now() > end) throw new Error("it did not happen in time");
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

/** The stream of a device: { lines, ended }. */
export function streamOf(device) {
  const seen = { lines: [], ended: false, status: 0 };
  const { port, host } = new URL(device.origin);
  const headers = { host, authorization: `Bearer ${device.token}` };
  const req = http.get({ hostname: "127.0.0.1", port, path: "/gate/stream", headers, agent: false }, res => {
    seen.status = res.statusCode;
    let rest = "";
    res.on("data", part => {
      const parts = (rest + part).split("\n");
      rest = parts.pop();
      seen.lines.push(...parts.map(line => JSON.parse(line)));
    });
    res.on("error", () => {});
    res.on("close", () => { seen.ended = true; });
  });
  req.on("error", () => { seen.ended = true; });
  return seen;
}
