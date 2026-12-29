// The browser's side of a device that stays in (src/gate/web/gate.js), in node against the real gate: several tabs, a network that hangs, leaving.
// Each tab is the module loaded once more; the passkey, IndexedDB and the network between them are played here.
import test from "node:test";
import assert from "node:assert/strict";
import { Passkey, b64, setUp, until } from "./gate-kit.mjs";

const wait = ms => new Promise(resolve => setTimeout(resolve, ms)), raw = text => Buffer.from(text, "base64url"), realFetch = globalThis.fetch;
class Finger extends Passkey {
  client(type, challenge, origin) { return Buffer.from(JSON.stringify({ type, challenge: b64(challenge), origin, crossOrigin: false })); }
}
let loaded = 0;

async function world(t) {
  const kit = await setUp(t, { stay: true, now: Date.now, run: () => performance.now() }), seen = [];
  await kit.gate.stop();
  await kit.gate.start({ host: "localhost", until: Date.now() + 24 * 3_600_000, wait: true });
  const { origin } = kit.gate.state();
  const w = { kit, calls: {}, fingers: 0, disk: new Map(), hidden: false, net: null, stuck: false, reloads: 0 };
  const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  const halts = [], ticks = [];
  let key, over = false;
  set("location", { origin, hostname: "localhost", reload: () => { w.reloads++; } });
  set("addEventListener", () => {});
  set("document", { get hidden() { return w.hidden; }, addEventListener: (what, fn) => seen.push(fn) });
  w.show = hidden => { w.hidden = hidden; for (const fn of seen) fn(); };
  set("fetch", async (at, o = {}) => {
    w.calls[at] = (w.calls[at] ?? 0) + 1;
    return await w.net?.(at, o) ?? realFetch(origin + at, { method: o.method, body: o.body, signal: o.signal, headers: { ...o.headers, origin } });
  });
  set("indexedDB", { open() {
    const opening = {};
    setTimeout(() => {
      if (w.stuck) return;
      const did = result => ({ result, addEventListener: (what, fn) => fn() }), change = { objectStore: () => ({
        get: k => did(w.disk.get(k) && { ...w.disk.get(k) }), put: (v, k) => { w.disk.set(k, { ...v }); return did(); }, delete: k => { w.disk.delete(k); return did(); },
      }) };
      opening.result = { transaction: () => { setTimeout(() => change.oncomplete?.(), 1); return change; }, close() {} };
      opening.onsuccess?.();
    }, 1);
    return opening;
  } });
  Object.defineProperty(navigator, "credentials", { configurable: true, value: {
    async create({ publicKey }) {
      w.fingers++; key = new Finger();
      const made = key.create(Buffer.from(publicKey.challenge), origin);
      return { rawId: key.id, response: { clientDataJSON: raw(made.client), attestationObject: raw(made.object) } };
    },
    async get({ publicKey }) {
      w.fingers++;
      const made = key.get(Buffer.from(publicKey.challenge), origin);
      return { rawId: key.id, response: { clientDataJSON: raw(made.client), authenticatorData: raw(made.auth), signature: raw(made.sig) } };
    },
  } });
  w.tab = async () => {
    const gate = await import(`../src/gate/web/gate.js?tab=${++loaded}`);
    gate.onState(state => { if (state === "in") setTimeout(() => { if (!over) halts.push(gate.stream(() => {})); }, 0); });
    await gate.start({ app: "lume" });
    return gate;
  };
  w.pair = async gate => {
    const { code } = kit.gate.pair({ levels: ["read", "say"] }), before = kit.asked.length, pairing = gate.pair(code, "Phone");
    await until(() => kit.asked.length > before);
    kit.gate.answer(kit.asked.at(-1).id, true);
    await pairing; await gate.enrol(); await gate.signIn();
  };
  // The modules would go on ticking after their test, and node would never end.
  const realInterval = globalThis.setInterval;
  set("setInterval", (fn, ms) => { const timer = realInterval(fn, ms); timer.unref(); ticks.push(timer); return timer; });
  t.after(() => {
    over = true;
    ticks.forEach(clearInterval);
    halts.forEach(halt => halt());
    set("setInterval", realInterval);
    w.hidden = true;
    w.net = () => new Promise(() => {});
  });
  return w;
}
const net = async () => { throw new TypeError("no network"); };
const is = (gate, state, ms = 5000) => until(() => gate.state === state, ms);

test("seven tabs of one device do not throw each other out without end", async t => {
  const w = await world(t);
  await w.pair(await w.tab());
  for (let i = 0; i < 6; i++) { await w.tab(); await wait(100); }
  await wait(5000);
  // Each may come back four times at once, then it pauses. How fast they do that is up to the computer; without the pause it is hundreds.
  assert.ok(w.calls["/gate/back"] <= 7 * 5, `${w.calls["/gate/back"]} times`);
  assert.equal(w.fingers, 2, "pairing and the first time in");
});

test("a page that nobody sees does not come back before it is seen", async t => {
  const w = await world(t), gate = await w.tab();
  await w.pair(gate);
  w.show(true);
  w.kit.gate.endAll();
  await is(gate, "again");
  await wait(500);
  assert.equal(w.kit.gate.sessions().length, 0);
  w.show(false);
  await is(gate, "in");
});

test("an old tab does not write the removed device over the new one", async t => {
  const w = await world(t), a = await w.tab();
  await w.pair(a);
  const old = w.disk.get("device").device, b = await w.tab();
  await is(b, "in");
  w.net = net; w.show(true); w.kit.gate.endAll();
  await a.look(); await b.look();
  w.kit.gate.remove(old); w.net = null; w.show(false);
  await is(a, "out"); await is(b, "out");
  await a.forget(); await w.pair(a);
  const fresh = w.disk.get("device").device;
  assert.notEqual(fresh, old);
  await assert.rejects(b.signIn(), e => e.code === "cancelled"); // the old tab, with the key of before: it loads itself again
  await assert.rejects(b.forget(), e => e.code === "cancelled");
  assert.equal(w.reloads, 2);
  assert.equal(w.disk.get("device").device, fresh);
  await is(await w.tab(), "in");
});

test("an old tab that comes back after the browser was paired anew loads itself again", async t => {
  const w = await world(t), a = await w.tab();
  await w.pair(a);
  const b = await w.tab(), old = w.disk.get("device").device;
  await is(b, "in");
  w.show(true); // b is in the background, and learns nothing
  w.kit.gate.remove(old);
  await is(b, "again");
  await a.forget(); await w.pair(a);
  w.show(false);
  await until(() => w.reloads === 1);
  assert.notEqual(w.disk.get("device").device, old);
});

test("an answer whose bytes never end, or stop half way, is asked for again, without the finger", async t => {
  const w = await world(t);
  await w.pair(await w.tab());
  const half = start => new Response(new ReadableStream({ start }), { status: 200 });
  w.net = async at => (at === "/gate/back" ? half(c => c.error(new TypeError("cut"))) : null);
  const cut = await w.tab();
  await is(cut, "off");
  w.net = async at => (at === "/gate/back" ? half(() => {}) : null);
  const hangs = await w.tab();
  await is(hangs, "off", 12_000);
  w.net = null;
  await is(cut, "in", 12_000); await is(hangs, "in", 12_000);
  assert.equal(w.fingers, 2);
});

test("after an hour a tab that nobody touched asks the PC: it is there again when another one was used, and else wants the finger", async t => {
  const real = Date.now;
  let shift = 0;
  Date.now = () => real() + shift;
  t.after(() => { Date.now = real; });
  const w = await world(t), a = await w.tab();
  await w.pair(a);
  const b = await w.tab(), hour = 61 * 60_000;
  await is(b, "in");
  shift += hour / 2;
  a.touch(); await a.api("GET", "/api/all");
  shift += hour / 2;
  w.show(false);
  await wait(500);
  await is(b, "in");
  assert.equal(w.fingers, 2);
  shift += hour;
  w.show(false);
  await is(a, "out"); await is(b, "out");
  await b.signIn();
  assert.equal(b.state, "in");
  assert.equal(w.fingers, 3);
});

test("a call with a bound does not hang", async t => {
  const w = await world(t), gate = await w.tab();
  await w.pair(gate);
  w.net = async at => (at === "/api/all" ? new Promise(() => {}) : null);
  await assert.rejects(gate.api("GET", "/api/all", undefined, { within: 300 }), e => e.code === "off");
  w.net = null;
  await is(gate, "in", 12_000);
  assert.deepEqual(await gate.api("GET", "/api/all"), { all: true });
});

test("leaving takes it off the screen at once, with a browser that hangs too, and the other tabs are out", async t => {
  const w = await world(t), a = await w.tab();
  await w.pair(a);
  const b = await w.tab();
  await is(b, "in");
  w.stuck = true;
  a.leave();
  assert.equal(a.state, "out");
  w.stuck = false;
  await is(b, "out");
  assert.equal(w.kit.gate.sessions().length, 0);
});

test("leaving without a network is told to the PC when there is one again, also after the page was closed", async t => {
  const w = await world(t), a = await w.tab();
  await w.pair(a);
  w.net = net;
  await a.leave();
  assert.equal(w.kit.gate.sessions().length, 1);
  assert.equal(w.disk.get("device").leaving, true);
  w.net = null;
  const b = await w.tab();
  assert.equal(b.state, "out");
  await until(() => w.kit.gate.sessions().length === 0, 12_000);
  await until(() => !w.disk.get("device").leaving);
  await b.signIn();
  assert.equal(b.state, "in");
  await is(await w.tab(), "in");
});

test("signing in while the PC is still being told of the leaving: the new session stays", async t => {
  const w = await world(t), gate = await w.tab();
  await w.pair(gate);
  w.net = net;
  await gate.leave();
  w.net = async at => { if (at === "/gate/quit") await wait(1500); return null; };
  await until(() => w.calls["/gate/quit"], 12_000);
  await gate.signIn();
  await wait(2500);
  assert.equal(gate.state, "in");
  assert.equal(w.kit.gate.sessions().length, 1);
  assert.deepEqual(await gate.api("GET", "/api/all"), { all: true });
});

test("a leaving that was noted in an old tab does not end what began since in another one", async t => {
  const w = await world(t), a = await w.tab();
  await w.pair(a);
  w.net = net;
  await a.leave();
  w.show(true);
  w.net = null;
  const c = await w.tab();
  await c.signIn();
  w.show(false);
  await is(a, "in", 12_000); // it takes over what the browser knows
  assert.equal(w.calls["/gate/quit"], undefined);
  assert.equal(c.state, "in");
  assert.equal(w.disk.get("device").stays, true);
});

test("an answer that comes slowly but comes is waited for", async t => {
  const w = await world(t), gate = await w.tab();
  await w.pair(gate);
  w.net = async at => (at !== "/api/all" ? null : new Response(new ReadableStream({ async start(c) {
    for (const part of ['{"all"', ":", "tr", "ue", "}"]) { await wait(250); c.enqueue(Buffer.from(part)); }
    c.close();
  } }), { status: 200 }));
  assert.deepEqual(await gate.api("GET", "/api/all", undefined, { within: 500 }), { all: true });
  assert.equal(gate.state, "in");
});
