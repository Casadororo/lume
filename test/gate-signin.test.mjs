import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { cbor, checkNewPasskey, checkPasskey } from "../src/gate/webauthn.mjs";
import { forwardClock } from "../src/gate/http.mjs";
import { b64, Device, enc, Passkey, setUp, streamOf, unseal, until } from "./gate-kit.mjs";

const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE;
const NO = [401, { error: "no" }];
const told = ({ status, json }) => [status, json];
const signedIn = async (kit, ...pairing) => {
  const device = new Device(kit);
  assert.equal((await device.pair(...pairing)).status, 200);
  assert.equal((await device.enter()).status, 200);
  return device;
};

// ---- pairing

test("a device comes in only after the right code and the click at the PC", async t => {
  const kit = await setUp(t), { gate } = kit, device = new Device(kit);
  assert.deepEqual(told(await device.askIn("12345678")), NO); // no pairing is open
  const { code, until: end } = gate.pair({ levels: ["read"] });
  assert.match(code, /^\d{8}$/);
  assert.equal(end, kit.clock.at + 2 * MINUTE);
  const { json } = await device.askIn(code, "  My\u202e phone\n\u200b ");
  device.ticket = json.ticket;
  const [asks] = kit.asked;
  assert.equal(asks.name, "My phone");
  assert.match(asks.words, /^\d{6}$/);

  const passkey = device.passkey.create(device.text("enrol", device.ticket), device.origin);
  assert.deepEqual((await device.post("/gate/wait", { ticket: device.ticket })).json, { state: "waiting" });
  assert.deepEqual(told(await device.enrolWith({ passkey })), NO); // nobody has said yes
  assert.equal(gate.answer("other", true), false);
  assert.equal(gate.answer(asks.id, true), true);
  assert.deepEqual((await device.post("/gate/wait", { ticket: device.ticket })).json, { state: "yes", phrase: false });
  assert.deepEqual(told(await device.post("/gate/wait", { ticket: b64(randomBytes(32)) })), NO);
  assert.deepEqual(told(await device.enrolWith({ phrase: "correct horse battery" })), NO); // not allowed at the PC
  const other = new Device(kit);
  other.ticket = device.ticket;
  assert.deepEqual(told(await other.enrolWith({ passkey })), NO); // the ticket alone is not the key

  assert.equal((await device.enrolWith({ passkey })).status, 200);
  assert.deepEqual(told(await device.enrolWith({ passkey })), NO); // once
  assert.deepEqual(gate.devices().map(d => [d.name, d.levels, d.how]), [["My phone", ["read"], "passkey"]]);
});

test("a code is good once, for two minutes, for one pairing, and not after a no", async t => {
  const kit = await setUp(t), { gate } = kit, device = new Device(kit), other = new Device(kit);
  let { code } = gate.pair({ levels: ["read"] });
  assert.equal((await device.askIn(code)).status, 200);
  assert.deepEqual(told(await other.askIn(code)), NO);
  gate.answer(kit.asked[0].id, false);
  assert.deepEqual(told(await device.askIn(code)), NO);

  ({ code } = gate.pair({ levels: ["read"] }));
  kit.clock.at += 2 * MINUTE;
  assert.deepEqual(told(await device.askIn(code)), NO);

  const first = gate.pair({ levels: ["read"] }).code, second = gate.pair({ levels: ["read"] }).code;
  assert.deepEqual(told(await device.askIn(first)), NO);
  assert.equal((await device.askIn(second)).status, 200);
  kit.clock.at += 2 * MINUTE; // the click came too late
  assert.equal(gate.answer(kit.asked.at(-1).id, true), false);
  assert.deepEqual(gate.devices(), []);
});

test("five wrong codes end the pairing", async t => {
  const kit = await setUp(t), device = new Device(kit);
  const { code } = kit.gate.pair({ levels: ["read"] }), wrong = code === "00000000" ? "00000001" : "00000000";
  for (let i = 0; i < 4; i++) assert.deepEqual(told(await device.askIn(wrong)), NO);
  const again = kit.gate.pair({ levels: ["read"] }).code; // a new one counts from the start
  for (let i = 0; i < 5; i++) await device.askIn(again === "00000000" ? "00000001" : "00000000");
  assert.deepEqual(told(await device.askIn(again)), NO);
});

test("the right code with a key that is not held, or is no key, is a wrong one", async t => {
  const kit = await setUp(t), device = new Device(kit), other = new Device(kit);
  const { code } = kit.gate.pair({ levels: ["read"] });
  const sig = device.sign(device.text("pair", code, "a", device.key.x, device.key.y));
  const body = { code, name: "a", key: device.key, sig };
  for (const wrong of [{ key: other.key }, { name: "b" }, { sig: b64(randomBytes(64)) }, { key: { x: device.key.x, y: device.key.x } }]) {
    assert.deepEqual(told(await device.post("/gate/pair", { ...body, ...wrong })), NO);
  }
  assert.equal(kit.asked.length, 0);
  assert.equal((await device.post("/gate/pair", body)).status, 200);
});

test("a passkey for another place, text or person is not taken when pairing", async t => {
  const kit = await setUp(t), device = new Device(kit);
  device.ticket = (await device.askIn(kit.gate.pair({ levels: ["read"] }).code)).json.ticket;
  kit.gate.answer(kit.asked[0].id, true);
  const text = device.text("enrol", device.ticket), { origin, passkey } = device;
  const wrong = [
    passkey.create(`${text} `, origin), passkey.create(text, "https://evil.example"),
    passkey.create(text, origin, { rpId: "evil.example" }), passkey.create(text, origin, { flags: 0x41 }),
    passkey.get(text, origin), { client: "", object: "" }, "text", 5,
  ];
  for (const answer of wrong) assert.deepEqual(told(await device.enrolWith({ passkey: answer })), NO);
  assert.deepEqual(kit.gate.devices(), []);
  assert.equal((await device.enrolWith({ passkey: passkey.create(text, origin) })).status, 200);
});

// ---- the passkey itself

test("each rule of the passkey refuses alone", () => {
  for (const kind of ["ES256", "RS256"]) {
    const place = { text: "a text", origin: "https://pc.tail1.ts.net:47610", rpId: "pc.tail1.ts.net" };
    const key = new Passkey(kind), right = { rpId: place.rpId };
    const make = how => key.create(place.text, place.origin, { ...right, ...how });
    const known = checkNewPasskey(make(), place);
    const get = how => key.get(place.text, place.origin, { ...right, ...how });
    const check = (answer, count = 0) => checkPasskey(answer, { ...known, count }, place);
    assert.equal(check(get()), 0);
    assert.equal(check(get({ count: 6 }), 5), 6);
    assert.equal(check(get({ client: { crossOrigin: undefined } })), 0);

    const refused = {
      "another origin": get({ client: { origin: "https://evil.example" } }),
      "another port": get({ client: { origin: "https://pc.tail1.ts.net:47620" } }),
      "another type": get({ client: { type: "webauthn.create" } }),
      "another challenge": get({ client: { challenge: b64(randomBytes(32)) } }),
      "a challenge spelt otherwise": get({ client: { challenge: `${JSON.parse(Buffer.from(get().client, "base64url")).challenge}=` } }),
      "inside another page": get({ client: { crossOrigin: true } }),
      "with a page around it": get({ client: { topOrigin: "https://evil.example" } }),
      "another name": get({ rpId: "evil.ts.net" }),
      "nobody there": get({ flags: 0x04 }),
      "person not verified": get({ flags: 0x01 }),
      "synced but not able to": get({ flags: 0x15 }),
      "a key in a proof": get({ flags: 0x45 }),
      "something after the end": get({ extra: Buffer.from([0]) }),
      "another passkey": get({ id: randomBytes(20) }),
      "another signature": { ...get(), sig: new Passkey(kind).get(place.text, place.origin, right).sig },
      "no signature": { ...get(), sig: "" },
    };
    for (const [why, answer] of Object.entries(refused)) assert.throws(() => check(answer), Error, `${kind}: ${why}`);
    assert.throws(() => check(get({ count: 5 }), 5), /count/);
    assert.throws(() => check(get({ count: 4 }), 5), /count/);
    assert.throws(() => check(get({ count: 0 }), 5), /count/);
  }
});

test("a new passkey: mangled CBOR, odd keys and random bytes throw and nothing else", () => {
  const place = { text: "a", origin: "http://localhost:1", rpId: "localhost" }, key = new Passkey();
  const make = how => checkNewPasskey(key.create(place.text, place.origin, how), place);
  assert.equal(make().id, b64(key.id));
  const cose = more => enc(new Map([...key.cose(), ...more]));
  for (const bad of [cose([[3, -8]]), cose([[-1, 2]]), cose([[-2, randomBytes(32)]]), cose([[-3, randomBytes(31)]]), enc(5)]) {
    assert.throws(() => make({ cose: bad }));
  }
  assert.throws(() => make({ after: Buffer.from([0]) }), /after the end/);
  const weak = enc(new Map([[1, 3], [3, -257], [-1, randomBytes(128)], [-2, Buffer.from([1, 0, 1])]]));
  assert.throws(() => make({ cose: weak }));

  const hex = text => cbor(Buffer.from(text, "hex"));
  assert.deepEqual(hex("a1616101")[0], new Map([["a", 1]]));
  assert.deepEqual(hex("8301f5f6")[0], [1, true, null]);
  assert.equal(hex("1b001fffffffffffff")[0], Number.MAX_SAFE_INTEGER);
  const bad = {
    "endless": "5fff", "tag": "c100", "float": "f93c00", "key twice": "a2616101616102", "too large": "1b0020000000000000",
    "list that lies": "9affffffff", "map that lies": "baffffffff", "text that lies": "7a7fffffff61", "nothing": "",
    "not UTF-8": "61ff", "key is a list": "a18000", "too deep": "81".repeat(9) + "00", "reserved": "1c",
  };
  for (const [why, text] of Object.entries(bad)) assert.throws(() => hex(text), Error, why);

  const good = key.create(place.text, place.origin), object = Buffer.from(good.object, "base64url");
  for (let i = 0; i < 3000; i++) {
    const bytes = i % 2 ? randomBytes(1 + i % 300) : Buffer.from(object);
    if (!(i % 2)) bytes[i / 2 % 40] ^= 1 + i % 255; // the frame of the object: all of it is looked at up to here
    try {
      const { id } = checkNewPasskey({ ...good, object: b64(bytes) }, place);
      assert.equal(id, b64(key.id));
    } catch (e) {
      assert.ok(e instanceof Error && !(e instanceof RangeError) && !(e instanceof assert.AssertionError), String(e.stack));
    }
  }
});

// ---- signing in

test("signing in needs the key of the device and the passkey, both over this nonce", async t => {
  const kit = await setUp(t), device = new Device(kit), other = new Device(kit);
  await device.pair();
  const refused = async (what, body) => assert.deepEqual(told(await device.post("/gate/enter", body)), NO, what);
  const good = await device.entry();
  await refused("another key", { ...await device.entry(), sig: other.sign("x") });
  await refused("no passkey", { ...await device.entry(), passkey: undefined });
  await refused("a phrase instead", { ...await device.entry(), passkey: undefined, phrase: "correct horse battery" });
  await refused("the passkey of an older nonce", { ...await device.entry(), passkey: good.passkey });
  await refused("a person not verified", await device.entry({ how: { flags: 0x01 } }));
  await refused("another app", await (async () => {
    device.app = "leme";
    try { return await device.entry(); } finally { device.app = "lume"; }
  })());
  assert.equal((await device.post("/gate/enter", good)).status, 200);
  assert.deepEqual(told(await device.post("/gate/enter", good)), NO, "the same once more");
  const late = await device.entry();
  kit.clock.at += MINUTE;
  await refused("too late", late);
});

test("a nonce belongs to one device and cannot be made", async t => {
  const kit = await setUp(t), a = new Device(kit), b = new Device(kit);
  await a.pair();
  await b.pair();
  const nonce = await b.nonce();
  assert.deepEqual(told(await a.post("/gate/enter", await a.entry({ nonce }))), NO);
  const [end, salt, seal] = (await a.nonce()).split(".");
  const later = (parseInt(end, 36) + HOUR).toString(36);
  for (const made of [`${later}.${salt}.${seal}`, `${end}.${salt}`, `${end}.${salt}.`, `${end}.${salt}.${seal}.x`]) {
    assert.deepEqual(told(await a.post("/gate/enter", await a.entry({ nonce: made }))), NO, made);
  }
});

test("somebody unknown gets the same answers as a device that is known", async t => {
  const kit = await setUp(t), device = new Device(kit), nobody = new Device(kit);
  await device.pair();
  nobody.id = b64(randomBytes(16));
  const shape = nonce => nonce.split(".").map(part => part.length);
  assert.deepEqual(shape(await nobody.nonce()), shape(await device.nonce()));
  const wrong = { ...await device.entry(), sig: b64(randomBytes(64)) };
  assert.deepEqual(told(await nobody.enter()), told(await device.post("/gate/enter", wrong)));
});

test("a flood of strangers is slowed and does not keep the owner out", async t => {
  const kit = await setUp(t), device = new Device(kit), stranger = new Device(kit);
  await device.pair();
  stranger.id = device.id; // they even know its id
  const seen = [];
  for (let i = 0; i < 30; i++) seen.push((await stranger.enter()).status);
  assert.deepEqual([...new Set(seen)], [401, 429]);
  const slowed = await stranger.enter();
  assert.ok(slowed.json.retry >= 1 && slowed.headers["retry-after"]);
  assert.equal((await device.enter()).status, 200);
  const { code } = kit.gate.pair({ levels: ["read"] });
  assert.equal((await new Device(kit).askIn(code)).status, 200);
  kit.clock.at += MINUTE;
  assert.equal((await stranger.enter()).status, 401);
});

test("one device that fails with its passkey is slowed alone", async t => {
  const kit = await setUp(t), device = new Device(kit), other = new Device(kit);
  await device.pair();
  await other.pair();
  const seen = [];
  for (let i = 0; i < 12; i++) seen.push((await device.enter({ how: { flags: 0x01 } })).status);
  assert.deepEqual([...new Set(seen)], [401, 429]);
  assert.equal((await other.enter()).status, 200);
});

test("the phrase: long enough, slower with each wrong one, and after ten the PC has to help", async t => {
  const kit = await setUp(t), device = new Device(kit), phrase = "correct horse battery";
  assert.deepEqual(told(await device.pair(["read"], { phrase: "short" })), [400, { error: "short" }]);
  assert.equal((await device.enrolWith({ phrase: "aaaaaaaaaaaaaaaa" })).status, 400);
  device.id = (await device.enrolWith({ phrase })).json.device;
  assert.equal((await device.enter({ phrase })).status, 200);

  assert.deepEqual(told(await device.enter({ phrase: "wrong" })), NO);
  const early = await device.enter({ phrase });
  assert.deepEqual(told(early), [429, { error: "wait", retry: 2 }]);
  kit.clock.at += 2 * SECOND;
  assert.equal((await device.enter({ phrase })).status, 200); // a right one begins the count again

  const many = await Promise.all(Array.from({ length: 5 }, () => device.enter({ phrase: "wrong" })));
  assert.deepEqual(many.map(a => a.status).sort(), [401, 429, 429, 429, 429]); // at once is no way around
  for (let i = 0; i < 9; i++) {
    kit.clock.at += 5 * MINUTE;
    assert.deepEqual(told(await device.enter({ phrase: "wrong" })), NO, String(i));
  }
  kit.clock.at += 5 * MINUTE;
  assert.deepEqual(told(await device.enter({ phrase })), [403, { error: "pc" }]);
  assert.equal(kit.gate.devices()[0].blocked, true);
  const stranger = new Device(kit);
  stranger.id = device.id;
  assert.deepEqual(told(await stranger.enter({ phrase })), NO); // only the device itself is told
  kit.gate.unblock(device.id);
  assert.equal((await device.enter({ phrase })).status, 200);
});

test("a wrong phrase while the clock on the wall is a day ahead makes nobody wait for a day", async t => {
  const run = { at: 5000 }, kit = await setUp(t, { run: () => run.at }), device = new Device(kit), phrase = "correct horse battery";
  await kit.gate.stop();
  await kit.gate.start({ host: "localhost", until: kit.clock.at + 120 * HOUR, wait: true });
  await device.pair(["read"], { phrase });
  kit.clock.at += 24 * HOUR;
  assert.deepEqual(told(await device.enter({ phrase: "wrong" })), NO);
  kit.clock.at -= 24 * HOUR;
  assert.equal((await device.enter({ phrase })).status, 429, "it still slows");
  run.at += 2 * SECOND;
  assert.equal((await device.enter({ phrase })).status, 200);
});

test("a phrase never has the strong level", async t => {
  const kit = await setUp(t), { gate } = kit, device = new Device(kit), phrase = "correct horse battery";
  assert.throws(() => gate.pair({ levels: ["read", "decide"], phrase: true }), /cannot have decide/);
  assert.throws(() => gate.pair({ levels: [] }), /levels/);
  assert.throws(() => gate.pair({ levels: ["all"] }), /levels/);
  await device.pair(["read"], { phrase });
  assert.throws(() => gate.setLevels(device.id, ["decide"]), /cannot have decide/);
  assert.deepEqual(gate.devices()[0].levels, ["read"]);
});

test("a phrase does not count as a fresh proof", async t => {
  const kit = await setUp(t, { passkeyOnly: [] }), device = new Device(kit), phrase = "correct horse battery";
  await device.pair(["decide"], { phrase });
  await device.enter({ phrase });
  assert.deepEqual(told(await device.call("POST", "/api/decide", { body: { card: 1 } })), [403, { error: "proof" }]);
});

// ---- sessions

test("a session ends after 30 idle minutes, and a page that only refreshes itself does not hold it", async t => {
  const kit = await setUp(t), device = await signedIn(kit), all = headers => device.call("GET", "/api/all", { headers });
  const here = { "gate-touched": "1" };
  kit.clock.at += 29 * MINUTE;
  assert.equal((await all(here)).status, 200);
  kit.clock.at += 29 * MINUTE;
  assert.equal((await all()).status, 200); // the page alone
  kit.clock.at += MINUTE;
  assert.equal((await all(here)).status, 401);
});

test("a clock that is put back holds no session, and a computer that slept ends it", async t => {
  const run = { at: 5000 }, kit = await setUp(t, { run: () => run.at }), { clock } = kit;
  const here = { "gate-touched": "1" };
  let device;
  const status = async headers => (await device.call("GET", "/api/all", { headers })).status;
  const pass = ms => { clock.at += ms; run.at += ms; };
  await kit.gate.stop();
  await kit.gate.start({ host: "localhost", until: clock.at + 5 * 24 * HOUR, wait: true });
  pass(24 * HOUR);

  device = await signedIn(kit);
  clock.at -= 5 * HOUR;
  run.at += 29 * MINUTE;
  assert.equal(await status(), 200);
  run.at += MINUTE;
  assert.equal(await status(), 401);

  // The length as a whole, with the clock put back again and again.
  device = await signedIn(kit);
  for (let i = 0; i < 35; i++) {
    pass(20 * MINUTE);
    clock.at -= 20 * MINUTE;
    assert.equal(await status(here), 200, String(i));
  }
  run.at += 20 * MINUTE;
  assert.equal(await status(here), 401);

  // Asleep: only the clock on the wall went on.
  device = await signedIn(kit);
  clock.at += 31 * MINUTE;
  assert.equal(await status(here), 401);
  // The end date belongs to the clock on the wall.
  assert.equal(kit.gate.state().on, true);
  clock.at = kit.gate.state().until;
  await until(() => !kit.gate.state().on);
});

test("many small steps do not make the forward clock run ahead", () => {
  let real = 0;
  const clock = forwardClock(() => 1e12 + Math.floor(real), () => real), start = clock();
  for (let i = 0; i < 100_000; i++) { real += 0.3; clock(); }
  assert.ok(Math.abs(clock() - start - real) <= 1);
});

test("a session ends after 12 hours, and its stream with it", async t => {
  const kit = await setUp(t), device = await signedIn(kit), stream = streamOf(device);
  await until(() => stream.lines.length);
  for (let i = 0; i < 35; i++) {
    kit.clock.at += 20 * MINUTE;
    if (i === 0) await kit.gate.stop().then(() => kit.gate.start({ host: "localhost", until: kit.clock.at + 48 * HOUR, wait: true })).then(() => device.enter());
    assert.equal((await device.call("GET", "/api/all", { headers: { "gate-touched": "1" } })).status, 200, String(i));
  }
  const last = streamOf(device);
  await until(() => last.lines.length);
  kit.clock.at += 40 * MINUTE;
  await until(() => last.ended);
  assert.equal((await device.call("GET", "/api/all")).status, 401);
});

// ---- a device that stays in

const back = async (device, { nonce, text } = {}) => {
  nonce ??= await device.nonce();
  const done = await device.post("/gate/back", { device: device.id, nonce, sig: device.sign(text?.(nonce) ?? device.text("back", device.id, nonce)) });
  if (done.status === 200) device.token = done.json.token;
  return done;
};
const long = (kit, more = {}) => kit.gate.start({ host: "localhost", until: kit.clock.at + 10 * 24 * HOUR, wait: true, ...more });

const touch = { headers: { "gate-touched": "1" } };

test("with stay the person is wanted again after an hour without a touch: until then the key is enough, and coming back is no touch", async t => {
  const kit = await setUp(t, { stay: true }); await kit.gate.stop(); await long(kit);
  const device = await signedIn(kit), stream = streamOf(device), all = more => device.call("GET", "/api/all", more);
  for (let i = 0; i < 3; i++) { kit.clock.at += 50 * MINUTE; assert.equal((await all(touch)).status, 200, `${i}`); }
  kit.clock.at += 50 * MINUTE;
  const came = await back(device);
  assert.deepEqual([came.status, came.json.idle, came.json.used], [200, 60 * MINUTE, 50 * MINUTE]);
  assert.equal((await all()).status, 200); // the page alone
  kit.clock.at += 10 * MINUTE;
  await until(() => stream.ended);
  assert.equal((await all()).status, 401);
  assert.equal((await back(device)).status, 401);
  assert.equal((await device.enter()).status, 200);
  assert.equal((await back(device)).status, 200);
});

test("with stay a touch in one tab counts for the others, and twelve hours after the finger it is wanted all the same", async t => {
  const kit = await setUp(t, { stay: true }); await kit.gate.stop(); await long(kit);
  const device = await signedIn(kit), first = device.token;
  assert.equal((await back(device)).status, 200);
  for (let i = 0; i < 14; i++) {
    kit.clock.at += 50 * MINUTE;
    assert.equal((await device.call("GET", "/api/all", touch)).status, 200);
    assert.equal((await kit.call("GET", "/api/all", { token: first })).status, 200, "the tab that nobody touched");
  }
  kit.clock.at += 20 * MINUTE;
  assert.equal((await device.call("GET", "/api/all", touch)).status, 401);
  assert.equal((await back(device)).status, 401);
});

test("the hour goes on while the PC is off, and a clock that was put back does not make it longer", async t => {
  const kit = await setUp(t, { stay: true }); await kit.gate.stop(); await long(kit);
  const device = await signedIn(kit), again = async ms => { await kit.gate.close(); kit.clock.at += ms; kit.gate = kit.make(); await kit.gate.resume(); return (await back(device)).status; };
  assert.equal(await again(40 * MINUTE), 200);
  assert.equal(await again(21 * MINUTE), 401);
  assert.equal((await device.enter()).status, 200);
  kit.clock.at += 6 * MINUTE;
  assert.equal((await device.call("GET", "/api/all", touch)).status, 200); // this one is noted on the disk
  assert.equal(await again(58 * MINUTE), 200);
  assert.equal((await device.enter()).status, 200);
  assert.equal(await again(-MINUTE), 401);
});

test("with stay a device comes back by its key, also after the PC began anew, and tells the PC who is there", async t => {
  const kit = await setUp(t, { stay: true }), device = await signedIn(kit), first = device.token;
  assert.equal((await back(device)).status, 200);
  assert.notEqual(device.token, first);
  assert.equal((await device.call("GET", "/api/all")).status, 200);
  await kit.gate.close();
  kit.gate = kit.make();
  await kit.gate.resume();
  assert.equal((await device.call("GET", "/api/all")).status, 401, "the old session is gone");
  assert.equal((await back(device)).status, 200);
  assert.equal((await device.call("GET", "/api/all")).status, 200);
  assert.deepEqual(kit.gate.sessions().map(s => s.there), [true]);
  kit.clock.at += 2 * MINUTE;
  assert.deepEqual(kit.gate.sessions().map(s => s.there), [false], "its page is gone");
  const stream = streamOf(device);
  await until(() => stream.lines.length);
  assert.deepEqual(kit.gate.sessions().map(s => s.there), [true]);
  assert.ok(kit.gate.log(50).some(l => l.what === "enter" && l.result === "back"));
});

test("a device does not come back without the person: never been in, left, turned off, removed, another key, another text, twice", async t => {
  const kit = await setUp(t, { stay: true }), device = new Device(kit);
  await device.pair();
  assert.equal((await back(device)).status, 401, "let in at the PC, but the person never proved to be there");
  await device.enter();
  const nonce = await device.nonce();
  assert.equal((await back(device, { nonce })).status, 200);
  assert.equal((await back(device, { nonce })).status, 401, "once is once");
  assert.equal((await back(device, { text: n => device.text("enter", device.id, n) })).status, 401, "the text of signing in");
  const other = new Device(kit); other.id = device.id;
  assert.equal((await back(other)).status, 401, "another key");
  assert.equal((await device.post("/gate/enter", { device: device.id, nonce: await device.nonce(), sig: "x" })).status, 401);
  assert.equal((await back(device)).status, 200);
  assert.equal((await device.call("POST", "/gate/leave", { body: {} })).status, 204);
  assert.equal((await back(device)).status, 401, "it left");
  await device.enter();
  await kit.gate.stop();
  await long(kit);
  assert.equal((await back(device)).status, 401, "turned off and on again");
  await device.enter();
  assert.equal((await back(device)).status, 200);
  kit.gate.setLevels(device.id, ["read"]);
  assert.deepEqual((await back(device)).json.levels, ["read"], "with what it may do now");
  kit.gate.remove(device.id);
  assert.equal((await back(device)).status, 401, "removed");
});

test("with stay, leaving ends every session of the device, also one that comes back meanwhile, and not that of another", async t => {
  const kit = await setUp(t, { stay: true }), a = await signedIn(kit), other = await signedIn(kit), tokens = [a.token];
  for (let i = 0; i < 2; i++) { await back(a); tokens.push(a.token); }
  await Promise.all([a.call("POST", "/gate/leave", { body: {} }), back(a), back(a)]);
  for (const token of [...tokens, a.token]) assert.equal((await kit.call("GET", "/api/all", { token })).status, 401);
  assert.equal((await back(a)).status, 401);
  assert.equal((await other.call("GET", "/api/all")).status, 200);
});

test("quit is leaving without a session: only by the key, once, and with its own text", async t => {
  const kit = await setUp(t, { stay: true }), device = await signedIn(kit), { token } = device;
  const quit = async (d, nonce, purpose = "quit") => (await device.post("/gate/quit", { device: device.id, nonce, sig: d.sign(d.text(purpose, device.id, nonce)) })).status;
  assert.equal(await quit(new Device(kit), await device.nonce()), 401);
  assert.equal(await quit(device, await device.nonce(), "back"), 401);
  assert.equal((await kit.call("GET", "/api/all", { token })).status, 200);
  const nonce = await device.nonce();
  assert.equal(await quit(device, nonce), 200);
  assert.equal((await kit.call("GET", "/api/all", { token })).status, 401);
  assert.equal((await back(device)).status, 401);
  await device.enter();
  assert.equal(await quit(device, nonce), 401, "once is once");
  assert.equal((await back(device)).status, 200);
});

test("without stay nobody comes back by the key alone", async t => {
  const kit = await setUp(t), device = await signedIn(kit);
  assert.equal((await back(device)).status, 401);
});

test("leaving ends the session, and endAll every one", async t => {
  const kit = await setUp(t), a = await signedIn(kit), b = await signedIn(kit);
  assert.equal((await a.call("POST", "/gate/leave", { body: {} })).status, 204);
  assert.equal((await a.call("GET", "/api/all")).status, 401);
  assert.equal((await b.call("GET", "/api/all")).status, 200);
  assert.equal(kit.gate.sessions().length, 1);
  kit.gate.endAll();
  assert.equal((await b.call("GET", "/api/all")).status, 401);
});

test("a sign-in with a phrase that is being checked ends with everything else", async t => {
  const kit = await setUp(t), phrase = "correct horse battery";
  const ways = {
    "end all": () => kit.gate.endAll(),
    removed: device => kit.gate.remove(device.id),
    off: async () => { const { until } = kit.gate.state(); await kit.gate.stop(); await kit.gate.start({ host: "localhost", until }); },
    "less rights": device => kit.gate.setLevels(device.id, ["read"]),
  };
  for (const [name, way] of Object.entries(ways)) {
    const device = new Device(kit);
    await device.pair(["read", "say"], { phrase });
    const wrong = () => JSON.parse(unseal(fs.readFileSync(path.join(kit.dir, "devices")))).devices.find(d => d.id === device.id).wrong;
    const answer = device.enter({ phrase }).catch(() => ({ status: "cut" }));
    await until(() => wrong() === 1); // it is counted before it is checked
    await way(device);
    const { status, json } = await answer;
    if (name !== "less rights") assert.ok([401, "cut"].includes(status), `${name}: ${status}`);
    else assert.deepEqual([status, json.levels], [200, ["read"]], "it comes in with what is left");
    assert.equal(kit.gate.sessions().length, name === "less rights" ? 1 : 0, name);
  }
});

test("a device that is removed is out at once, everywhere", async t => {
  const kit = await setUp(t), device = await signedIn(kit), other = await signedIn(kit), stream = streamOf(device);
  await until(() => stream.lines.length);
  const entry = await device.entry();
  assert.equal(kit.gate.remove(device.id), true);
  await until(() => stream.ended);
  assert.equal((await device.call("GET", "/api/all")).status, 401);
  assert.deepEqual(told(await device.post("/gate/enter", entry)), NO);
  assert.equal((await other.call("GET", "/api/all")).status, 200);
  await kit.gate.close();
  kit.gate = kit.make();
  await kit.gate.resume();
  assert.deepEqual(told(await device.enter()), NO);
});

test("removing holds even when the disk refuses to write", async t => {
  let full = false;
  const { seal } = await import("./gate-kit.mjs");
  const kit = await setUp(t, { seal: text => { if (full) throw new Error("disk"); return seal(text); } });
  const device = await signedIn(kit);
  full = true;
  assert.equal(kit.gate.remove(device.id), true);
  assert.equal(kit.gate.state().unsaved, true); // the PC is told
  assert.equal((await device.call("GET", "/api/all")).status, 401);
  assert.deepEqual(told(await device.enter()), NO);
  assert.deepEqual(kit.gate.devices(), []);
  full = false;
});

test("removed while its request is still arriving, it does nothing", async t => {
  let ran = 0;
  const kit = await setUp(t, {}, gate => gate.route("POST", "/api/slow", { level: "say", proof: async () => {
    kit.gate.remove(device.id);
    return "x";
  } }, () => { ran++; }));
  const device = await signedIn(kit);
  assert.notEqual((await device.call("POST", "/api/slow", { body: {}, headers: { "gate-proof": "e30" } })).status, 200);
  const net = await import("node:net"), { host, port } = new URL(device.origin);
  const again = await signedIn(kit);
  const head = `POST /api/say HTTP/1.1\r\nHost: ${host}\r\nOrigin: http://${host}\r\nContent-Type: application/json\r\n`
    + `Authorization: Bearer ${again.token}\r\nContent-Length: 12\r\nConnection: close\r\n\r\n{"text":`;
  let said = "";
  const socket = net.connect(port, "127.0.0.1", () => socket.write(head));
  socket.on("data", part => { said += part; });
  await new Promise(resolve => setTimeout(resolve, 100));
  kit.gate.remove(again.id);
  socket.write("\"a\"}");
  await until(() => socket.destroyed || socket.readableEnded);
  assert.match(said, /^HTTP\/1\.1 401 /);
  assert.equal(ran, 0);
});

test("levels stand for themselves and change at once", async t => {
  const kit = await setUp(t), device = await signedIn(kit, ["say"]);
  const all = () => device.call("GET", "/api/all"), say = () => device.call("POST", "/api/say", { body: { text: "a" } });
  assert.deepEqual(told(await all()), [403, { error: "level" }]);
  assert.deepEqual((await say()).json, { said: "a", by: "Phone" });
  kit.gate.setLevels(device.id, ["read", "say"]);
  assert.equal((await all()).status, 200);
  kit.gate.setLevels(device.id, ["read"]);
  assert.equal((await say()).status, 401); // with fewer rights it signs in again
  await device.enter();
  assert.equal((await say()).status, 403);
  assert.equal((await all()).status, 200);
});

// ---- the fresh proof

test("a decision takes a fresh proof, good once and for this request alone", async t => {
  const kit = await setUp(t), device = await signedIn(kit), body = { card: 7 };
  const decide = (proof, more = {}) => device.call("POST", "/api/decide", { body, headers: { "gate-proof": proof }, ...more });
  const ask = async () => (await device.call("POST", "/api/decide", { body })).json;
  const asked = await ask();
  assert.equal(asked.what, "card 7");
  const proof = device.proof(asked, { body });
  assert.deepEqual((await decide(proof)).json, { done: true });
  assert.deepEqual(told(await decide(proof)), NO, "once more");

  const refused = async (what, how, more) => {
    const next = await ask();
    assert.equal((await decide(device.proof({ ...next, ...how.asked }, { body, ...how }), more)).status, 401, what);
  };
  await refused("signed for another body", { body: { card: 8 } });
  await refused("sent with another body", {}, { body: { card: 7, more: 1 } });
  await refused("sent with another card", {}, { body: { card: 8 } });
  await refused("another address", { at: "/api/decide?x=1" });
  await refused("another method", { method: "GET" });
  await refused("another text", { asked: { what: "card 8" } });
  await refused("a nonce of nobody", { asked: { nonce: b64(randomBytes(16)) } });
  kit.clock.at += MINUTE; // the slowing of the device has passed
  await refused("no person", { how: { flags: 0x01 } });
  await refused("another origin", { how: { client: { origin: "http://localhost:1" } } });
  for (const text of ["", "x", b64("null"), b64("5"), b64("{}"), "é"]) {
    assert.notEqual((await decide(text)).status, 200);
  }
  kit.clock.at += MINUTE;
  const late = await ask();
  kit.clock.at += MINUTE;
  assert.equal((await decide(device.proof(late, { body }))).status, 401);
});

test("a proof of one session is nothing in another, nor is the one of signing in", async t => {
  const kit = await setUp(t), device = await signedIn(kit), body = { card: 1 }, first = device.token;
  const asked = (await device.call("POST", "/api/decide", { body })).json, proof = device.proof(asked, { body });
  const entry = await device.entry();
  await device.enter();
  const send = (token, header) => device.call("POST", "/api/decide", { body, token, headers: { "gate-proof": header } });
  assert.equal((await send(device.token, proof)).status, 401);
  const other = b64(JSON.stringify({ nonce: entry.nonce, ...entry.passkey }));
  assert.equal((await send(device.token, other)).status, 401);
  assert.equal((await send(first, proof)).status, 200);
});

test("what changed between the question and the proof is not decided", async t => {
  let shown = "old";
  const kit = await setUp(t, {}, gate => {
    gate.route("POST", "/api/card", { level: "decide", proof: () => shown }, () => ({ done: true }));
  });
  const device = await signedIn(kit), body = {};
  const asked = (await device.call("POST", "/api/card", { body })).json;
  const proof = device.proof(asked, { at: "/api/card", body });
  shown = "new";
  assert.equal((await device.call("POST", "/api/card", { body, headers: { "gate-proof": proof } })).status, 401);
});

test("the count of a passkey is remembered, and a copy that lags behind is refused", async t => {
  const kit = await setUp(t), device = new Device(kit);
  await device.pair();
  assert.equal((await device.enter({ how: { count: 5 } })).status, 200);
  assert.deepEqual(told(await device.enter({ how: { count: 5 } })), NO);
  await kit.gate.close();
  kit.gate = kit.make();
  await kit.gate.resume();
  assert.deepEqual(told(await device.enter({ how: { count: 3 } })), NO);
  assert.equal((await device.enter({ how: { count: 6 } })).status, 200);
});

test("what is sent to the open calls may be anything", async t => {
  const kit = await setUp(t), device = new Device(kit);
  await device.pair();
  kit.gate.pair({ levels: ["read"] });
  const odd = [null, 5, "", "x".repeat(5000), [], {}, true, { x: 1, y: 2 }, "\ud800"];
  for (const at of ["pair", "wait", "enrol", "begin", "enter"]) {
    for (const value of odd) {
      const body = Object.fromEntries(["code", "name", "key", "sig", "ticket", "device", "nonce", "passkey", "phrase"].map(k => [k, value]));
      const { status } = await device.post(`/gate/${at}`, body);
      assert.ok([400, 401, 429].includes(status) || (at === "begin" && status === 200), `${at} ${JSON.stringify(value)} ${status}`);
    }
  }
  assert.deepEqual(kit.problems, []);
  assert.equal((await device.enter()).status, 200);
  assert.ok(fs.existsSync(kit.dir));
});
