// "Conectar um celular" as the PC does it: what is looked at and in which order, each thing that can be missing, and that the lines at Tailscale are there
// exactly while the access is on. The Tailscale here is a stand-in (tailscale-mock.mjs); the gate is the real one.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { PAGES, TYPED, openConnect, reach } from "../src/connect.mjs";
import { clear, linesOf, look, offArgs, onArgs, put } from "../src/tailscale.mjs";
import { Device, callOf, seal, unseal } from "./gate-kit.mjs";
import { standIn } from "./tailscale-mock.mjs";

const wait = ms => new Promise(y => setTimeout(y, ms));
const until = async (f, what, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { const x = await f(); if (x) return x; await wait(10); } throw new Error(`never: ${what}`); };
const free = () => new Promise(y => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => y(port)); }); });
const DAY = 864e5, day = n => { const d = new Date(Date.now() + n * DAY); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, "0")).join("-"); };

async function setUp(t, more = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "connect-")), ports = [await free(), await free()], tail = standIn(more), open = [], problems = [], clock = { shift: 0 }, asked = [];
  const kit = { dir, ports, tail, problems, clock, asked, make(extra = {}) {
    const a = openConnect({ run: tail.run, answers: async (address, ms) => { asked.push(address); return kit.answers ? kit.answers(address) : reach(address, Math.min(ms, 2000)); }, file: path.join(dir, "acesso"), mark: path.join(dir, "mark"), seal, unseal, ports, localhost: true, now: () => Date.now() + clock.shift, serve: async () => null, tick: 30, again: 60,
      pace: { look: 40, watch: 60, again: 80, lease: 60000, first: 300, try: 2000, pause: 30 }, files: { "/": { body: "<!doctype html>", type: "text/html" } }, changed() {}, problem: e => problems.push(e), calls: gate => gate.route("GET", "/api/all", { level: "read" }, () => ({ fine: true })), ...extra }); open.push(a); return a;
  }, async made(extra) { const a = kit.make(extra); await a.resume(); return a; } };
  t.after(async () => {
    for (const a of open) { a.close(); await a.gate.close(); await a.idle(); } assert.deepEqual(tail.odd, [], "no command that Lume does not have"); assert.equal(tail.most <= 2, true);
    for (const f of ["mark", "mark.part", "acesso", "acesso.part", "acesso.log", "acesso.log.part", "acesso.broken", "acesso.linhas", "acesso.linhas.part"]) fs.rmSync(path.join(dir, f), { force: true }); fs.rmdirSync(dir);
  }); return kit;
}
const trip = a => a.state().trip, code = a => a.state().pairing?.stage === "code" && a.state().pairing.code, at = (a, step, why) => until(() => trip(a)?.step === step && (why === undefined || trip(a).why === why), `${step} ${why || ""}`);
const deviceOf = a => new Device({ gate: a.gate, call: (...x) => callOf(a.gate.state().origin, ...x) });
const gone = kit => until(() => !kit.tail.ports().length, "the lines are gone");

test("the commands are fixed, and what stands on a port is ours only when it is exactly that", () => {
  assert.deepEqual([onArgs(47610), offArgs(47610)], [["serve", "--bg", "--https=47610", "http://127.0.0.1:47610"], ["serve", "--https=47610", "off"]]);
  const good = { TCP: { 1: { HTTPS: true } }, Web: { "pc.x.ts.net:1": { Handlers: { "/": { Proxy: "http://127.0.0.1:1" } } } } }, of = (more, host = "pc.x.ts.net") => linesOf(JSON.stringify({ ...structuredClone(good), ...more }), [1], host)[1];
  assert.deepEqual(of({}), { line: "ours", here: true, funnel: false }); assert.deepEqual(of({}, "new.x.ts.net"), { line: "ours", here: false, funnel: false }, "the PC had another name"); assert.deepEqual(linesOf("{}", [1, 2]), { 1: { line: "none", here: false, funnel: false }, 2: { line: "none", here: false, funnel: false } });
  for (const more of [{ Web: { "pc.x.ts.net:1": { Handlers: { "/": { Proxy: "http://127.0.0.1:3000" } } } } }, { Web: { "pc.x.ts.net:1": { Handlers: { "/": { Text: "x" } } } } }, { Web: { "pc.x.ts.net:1": { Handlers: { "/": { Proxy: "http://127.0.0.1:11" } } } } }]) assert.equal(of(more).line, "other", JSON.stringify(more));
  for (const more of [{ TCP: { 1: { TCPForward: "127.0.0.1:1" } }, Web: {} }, { TCP: { 1: { HTTP: true } } }, { TCP: { 1: { HTTPS: true, New: 1 } } }, { Web: { "pc.x.ts.net:1": { Handlers: { "/": { Proxy: "http://127.0.0.1:1" }, "/more": { Path: "C:/" } } } } }, { TCP: {}, Foreground: { s: good } }]) assert.equal(of(more).line, "changed", JSON.stringify(more));
  assert.equal(of({ AllowFunnel: { "pc.x.ts.net:1": true } }).funnel, true); assert.equal(of({ AllowFunnel: { "pc.x.ts.net:11": true, "pc.x.ts.net:1": false } }).funnel, false); assert.equal(of({ Foreground: { s: { AllowFunnel: { "pc.x.ts.net:1": true } } } }).funnel, true);
  for (const text of ["", "null", "[]", "no"]) assert.equal(linesOf(text, [1]), null);
});

test("of the status nothing but the name of the PC and whether a phone is there is kept", async () => {
  const t = standIn({ host: "pc.x.ts.net" }), s = await look(t.run); assert.deepEqual(s, { why: "", host: "pc.x.ts.net", phone: true }); assert.doesNotMatch(JSON.stringify(s), /secret/); t.phone = false; assert.equal((await look(t.run)).phone, false);
});

test("one press: the gate listens, then the lines, then the address is asked, and only then there is a square and a code", async t => {
  const kit = await setUp(t), a = await kit.made(), order = []; kit.tail.before = said => { if (/--bg/.test(said)) order.push([a.state().on, trip(a)?.step]); }; let ask; kit.answers = () => new Promise(y => { ask = y; });
  assert.equal(a.state().on, false); assert.equal(a.begin({ day: null }), ""); assert.equal(a.begin({}), "", "a double press"); await at(a, "preparing"); assert.deepEqual(order, [[true, "opening"], [true, "opening"]], "it listened before each line");
  assert.deepEqual(kit.tail.commands(), kit.ports.map(p => onArgs(p).join(" ")), "each once"); assert.deepEqual([trip(a).square, a.state().pairing], [null, null], "nothing before the address answers"); await wait(50); assert.equal(a.state().pairing, null);
  ask(true); await until(() => code(a), "a code"); const s = a.state(); assert.ok(s.trip.square.path); assert.equal(s.again, false, "today only"); assert.deepEqual(kit.asked, [s.address]); assert.ok(!JSON.stringify(s.address).includes(s.pairing.code)); assert.equal(s.trip.say, true, "all three rights are the default"); assert.deepEqual(kit.problems, []);
  assert.equal((await fetch(`${s.address}/`)).status, 200);
});

test("the whole of a pairing over it, and what the phone may do", async t => {
  const kit = await setUp(t), a = await kit.made(); a.begin({ day: day(5) }); await until(() => code(a), "a code"); assert.equal(a.state().again, true); const d = deviceOf(a); d.ticket = (await d.askIn(code(a), "Celular")).json.ticket;
  assert.equal(a.state().pairing.stage, "asks"); await wait(150); assert.equal(a.state().pairing.stage, "asks", "looking at Tailscale disturbs nothing"); await wait(400); assert.equal(a.answer(a.state().pairing.id, true), true); a.leave(); assert.equal(a.state().pairing.stage, "enrol", "the panel may be closed now");
  d.id = (await d.enrolWith({ passkey: d.passkey.create(d.text("enrol", d.ticket), d.origin) })).json.device; assert.equal((await d.enter()).status, 200); assert.equal(a.state().devices[0].say, true); assert.equal(a.state().on, true, "and it stays on"); assert.deepEqual(kit.tail.ports().sort(), [...kit.ports].sort());
  // nothing of it can be reached from there, whatever is asked
  for (const [m, p] of [["POST", "/api/far"], ["POST", "/api/far-do"], ["POST", "/api/off"], ["POST", "/api/begin"], ["GET", "/api/far"], ["POST", "/gate/off"]]) { const r = await d.call(m, p, { body: m === "POST" ? { what: "off" } : undefined }); assert.ok([400, 401, 404, 405].includes(r.status), `${p}: ${r.status}`); } assert.equal(a.state().on, true);
  // a second device, without a new turn of anything
  a.begin({ say: false }); await until(() => code(a), "another"); assert.equal(kit.tail.commands().length, 2, "the lines were there");
});

test("each thing that is missing is said, nothing is on meanwhile, and it goes on by itself", async t => {
  for (const [why, before, after] of [["install", { installed: false }, { installed: true }], ["asleep", { state: "Stopped" }, { state: "Running" }], ["asleep", { state: "gone" }, { state: "Running" }], ["login", { state: "NeedsLogin" }, { state: "Running" }], ["https", { certs: false }, { certs: true }], ["phone", { phone: false }, { phone: true }]]) await t.test(why, async t => {
    const kit = await setUp(t, before), a = await kit.made(); a.begin({}); await at(a, "missing", why); assert.deepEqual([a.state().on, trip(a).square, kit.tail.commands()], [false, null, []]); const n = kit.tail.said.length; await until(() => kit.tail.said.length > n + 2, "it looks again"); assert.equal(trip(a).step, "missing", "without a flicker");
    a.here("hidden"); await wait(90); const m = kit.tail.said.length; await wait(120); assert.ok(kit.tail.said.length <= m + 1, "not while nobody looks"); Object.assign(kit.tail, after); await wait(100); assert.equal(a.state().on, false, "and nothing turns on then"); a.here("front"); await until(() => code(a), "a code"); assert.equal(a.state().on, true);
  });
  await t.test("the phone is there, says the person", async t => { const kit = await setUp(t, { phone: false }), a = await kit.made(); a.begin({}); await at(a, "missing", "phone"); a.anyway(); await until(() => code(a), "a code"); });
  await t.test("for the devices that are there no phone has to be online", async t => { const kit = await setUp(t, { phone: false }), a = await kit.made(); a.begin({ pair: false }); await until(() => !trip(a) && a.state().on, "on"); assert.equal(a.state().pairing, null); assert.equal(kit.tail.ports().length, 2); });
});

test("a line of somebody else and a funnel are told, and nothing is touched or turned on", async t => {
  await t.test("another line", async t => { const kit = await setUp(t), [p, q] = kit.ports; kit.tail.serve = { TCP: { [q]: { HTTPS: true } }, Web: { [`localhost:${q}`]: { Handlers: { "/": { Proxy: "http://127.0.0.1:3000" } } } } }; const was = structuredClone(kit.tail.serve), a = await kit.made(); a.begin({}); await at(a, "missing", "foreign"); assert.deepEqual([trip(a).port, a.state().on, kit.tail.serve, kit.tail.commands()], [q, false, was, []]); a.turnOff(); await a.idle(); assert.deepEqual(kit.tail.serve, was, "nor by off"); assert.ok(p); });
  await t.test("funnel", async t => { const kit = await setUp(t); for (const p of kit.ports) kit.tail.ours(p); kit.tail.serve.AllowFunnel = { [`localhost:${kit.ports[0]}`]: true }; const a = await kit.made(); a.begin({}); await at(a, "missing", "funnel"); assert.deepEqual([a.state().on, kit.tail.commands()], [false, []]); });
  await t.test("funnel comes while it is turned on", async t => { const kit = await setUp(t), a = await kit.made(); kit.tail.before = said => { if (said.includes(`=${kit.ports[1]} http`)) kit.tail.serve.AllowFunnel = { [`localhost:${kit.ports[0]}`]: true }; }; a.begin({}); await until(() => trip(a).why === "funnel", "told"); assert.equal(a.state().on, false); kit.tail.before = null; await gone(kit); });
});

test("refused, too slow, or not what it claims: nothing stays on, no line is left, and it waits for a press", async t => {
  for (const [why, more, press] of [["rights", { refuse: "Access denied: serve config denied\n\nUse 'sudo tailscale serve'.\nTo not require root, use 'sudo tailscale set --operator=$USER' once." }, true], ["failed", { refuse: "something else" }, true], ["slow", { hang: "--bg" }, true], ["https", { hang: "--bg", hanging: "Serve is not enabled on your tailnet.\nTo enable, visit:\n" }, false]]) await t.test(why, async t => {
    const kit = await setUp(t, more), a = await kit.made(); a.begin({ day: day(5) }); await at(a, "missing", why); assert.deepEqual([a.state().on, a.state().waiting, trip(a).press], [false, null, press]); await a.idle(); assert.deepEqual(kit.tail.ports(), []);
    if (press) { const n = kit.tail.said.length; await wait(150); assert.equal(kit.tail.said.length, n, "no second try by itself"); } Object.assign(kit.tail, { refuse: "", hang: "" }); if (press) a.again(); await until(() => code(a), "a code"); assert.equal(a.state().again, true, "with the day that was chosen");
  });
  await t.test("the second line is refused: the first is taken back", async t => { const kit = await setUp(t), a = await kit.made(); kit.tail.before = said => { kit.tail.refuse = said.includes(`=${kit.ports[1]} http`) ? "no" : ""; }; a.begin({}); await at(a, "missing", "failed"); await gone(kit); assert.equal(a.state().on, false); });
  await t.test("it says yes and does nothing", async t => { const kit = await setUp(t), a = await kit.made(), real = kit.tail.ours; kit.tail.ours = () => {}; a.begin({}); await at(a, "missing", "failed"); assert.equal(a.state().on, false); kit.tail.ours = real; });
  await t.test("the address does not answer: it stays on, without a square", async t => { const kit = await setUp(t), a = await kit.made(); kit.answers = () => false; a.begin({}); await at(a, "missing", "address"); assert.deepEqual([a.state().on, trip(a).square, a.state().pairing], [true, null, null]); assert.ok(kit.asked.length > 2, "asked more than once"); kit.answers = null; a.again(); await until(() => code(a), "a code"); });
  await t.test("a port of this PC is taken", async t => { const kit = await setUp(t), s = net.createServer().listen(kit.ports[0], "127.0.0.1"); await new Promise(y => s.once("listening", y)); t.after(() => s.close()); const a = await kit.made(); a.begin({}); await at(a, "missing", "port"); assert.deepEqual([a.state().on, kit.tail.commands()], [false, []]); });
});

test("off closes at once and waits for nobody; then the lines go, and what is not possible is told and tried again", async t => {
  const kit = await setUp(t), a = await kit.made(); a.begin({}); await until(() => code(a), "a code"); const { address } = a.state(); let go; kit.tail.before = said => (/off$/.test(said) ? new Promise(y => { go = y; }) : null);
  assert.equal(await a.turnOff(), ""); assert.deepEqual([a.state().on, trip(a), a.state().pairing], [false, null, null]); await assert.rejects(fetch(address)); await until(() => go, "the first is asked"); assert.equal(kit.tail.ports().length, 2, "Tailscale is still at it"); kit.tail.before = null; go(); await gone(kit); await a.idle(); assert.equal(a.state().stuck, "");
  assert.deepEqual(kit.tail.commands().slice(-2), kit.ports.map(p => offArgs(p).join(" ")));
  // Tailscale is closed when it is turned off
  a.begin({}); await until(() => code(a), "again"); kit.tail.state = "gone"; await a.turnOff(); await until(() => a.state().stuck === "asleep", "told"); assert.equal(kit.tail.ports().length, 2); kit.tail.state = "Running"; await gone(kit); await until(() => a.state().stuck === "", "no word of it any more");
});

test("off in the middle of it wins, wherever it is", async t => {
  for (const when of ["status --json", "serve status --json", "--bg", "address"]) await t.test(when, async t => {
    const kit = await setUp(t), a = await kit.made(); await a.idle(); let go = null; const hold = () => new Promise(y => { go = y; }); if (when === "address") kit.answers = hold; else kit.tail.before = said => (said.endsWith(when) || (when === "--bg" && said.includes(when)) ? (kit.tail.before = null, hold()) : null);
    a.begin({ day: day(2) }); await until(() => go, "it is there"); await a.turnOff(); assert.equal(trip(a), null); go(true); await wait(150); await a.idle(); assert.deepEqual([a.state().on, kit.tail.ports(), a.state().pairing], [false, [], null]);
  });
  await t.test("the panel is closed while the lines are made: off as well", async t => { const kit = await setUp(t), a = await kit.made(); let go = null; kit.tail.before = said => (said.includes("--bg") ? (kit.tail.before = null, new Promise(y => { go = y; })) : null); a.begin({}); await until(() => go, "there"); a.leave(); go(); await wait(100); await a.idle(); assert.equal(a.state().on, false); await gone(kit); });
  await t.test("on, off and on again", async t => { const kit = await setUp(t, { delay: 20 }), a = await kit.made(); a.begin({}); await at(a, "opening"); a.turnOff(); a.begin({}); await until(() => code(a), "a code"); await wait(100); await a.idle(); assert.equal(a.state().on, true); assert.equal(kit.tail.ports().length, 2, "the lines of the second press stay"); });
});

test("when its time is over the lines go; when Lume opens they stay for what comes back, and go when nothing does", async t => {
  await t.test("midnight", async t => { const kit = await setUp(t), a = await kit.made(); a.begin({}); await until(() => code(a), "a code"); kit.clock.shift = DAY; await until(() => !a.state().on, "over"); assert.equal(trip(a), null); await gone(kit); });
  await t.test("after a restart until a date", async t => { const kit = await setUp(t); let a = await kit.made(); a.begin({ day: day(3) }); await until(() => code(a), "a code"); a.close(); assert.equal(kit.tail.ports().length, 2); const n = kit.tail.commands().length; a = await kit.made(); assert.equal(a.state().on, true); await wait(80); await a.idle(); assert.equal(kit.tail.commands().length, n, "nothing is run for it"); });
  await t.test("after a restart, today only", async t => { const kit = await setUp(t); let a = await kit.made(); a.begin({}); await until(() => code(a), "a code"); a.close(); await a.gate.close(); a = await kit.made(); assert.equal(a.state().on, false); await gone(kit); });
  await t.test("lines that somebody typed: opening leaves them and says so; while it is on they are ours", async t => {
    const kit = await setUp(t); let a = await kit.made(); assert.equal(kit.tail.said.length, 0, "never used: Tailscale is not even asked"); await a.turnOn({ host: "localhost" }); await until(() => a.state().way?.why === "", "the lines come with the look"); await a.turnOff(); await gone(kit); await a.idle(); a.close(); await a.gate.close(); for (const p of kit.ports) kit.tail.ours(p);
    a = await kit.made(); await until(() => a.state().loose, "said"); await wait(250); assert.equal(kit.tail.ports().length, 2, "and left"); const n = kit.tail.commands().length; await a.turnOn({ host: "localhost", day: day(2) }); await until(() => a.state().way?.why === "", "they lead here"); assert.equal(kit.tail.commands().length, n); assert.equal(a.state().loose, false); await a.turnOff(); await gone(kit); });
  await t.test("the port is taken when it opens: the lines go, and come back with the gate, also when Lume was closed meanwhile", async t => {
    const kit = await setUp(t); let a = await kit.made(); a.begin({ day: day(3) }); await until(() => code(a), "a code"); a.close(); await a.gate.close(); assert.equal(kit.tail.ports().length, 2); const s = net.createServer().listen(kit.ports[0], "127.0.0.1"); await new Promise(y => s.once("listening", y));
    a = await kit.made(); assert.equal(a.state().waiting.why, "port"); assert.equal(a.shut(), "waits"); await gone(kit); await until(() => a.state().taken, "said"); a.close(); await a.gate.close(); await a.idle(); a = await kit.made(); await wait(150); assert.deepEqual([a.state().taken, kit.tail.ports()], [true, []]);
    await new Promise(y => s.close(y)); await until(() => a.state().on && kit.tail.ports().length === 2, "both are back"); await until(() => a.state().way?.why === "", "and that is known"); assert.deepEqual([a.state().taken, a.shut()], [false, null]); const n = kit.tail.commands().length; await wait(250); assert.equal(kit.tail.commands().length, n, "once");
  });
  await t.test("they do not come back over a line of somebody else, nor after a press on off", async t => {
    const kit = await setUp(t); let a = await kit.made(); a.begin({ day: day(3) }); await until(() => code(a), "a code"); a.close(); await a.gate.close(); const s = net.createServer().listen(kit.ports[0], "127.0.0.1"); await new Promise(y => s.once("listening", y)); a = await kit.made(); await gone(kit); await a.idle();
    kit.tail.serve = { TCP: { [kit.ports[0]]: { HTTPS: true } }, Web: { [`localhost:${kit.ports[0]}`]: { Handlers: { "/": { Proxy: "http://127.0.0.1:3000" } } } } }; const was = structuredClone(kit.tail.serve); await new Promise(y => s.close(y)); await until(() => a.state().way?.why === "foreign", "told"); assert.deepEqual(kit.tail.serve.Web[`localhost:${kit.ports[0]}`], was.Web[`localhost:${kit.ports[0]}`]); assert.equal(kit.tail.ports().length, 2, "the other port is free, and its line is back"); await a.turnOff(); await wait(200); await a.idle(); assert.deepEqual([kit.tail.serve, a.state().on], [was, false]); });
});

test("Tailscale goes away while the square stands there: it is taken off, told, and comes back; and the panel says what is so", async t => {
  const kit = await setUp(t), a = await kit.made(); a.begin({}); await until(() => code(a), "a code"); kit.tail.state = "Stopped"; await at(a, "missing", "asleep"); assert.deepEqual([trip(a).square, a.state().pairing, a.state().on], [null, null, true]); kit.tail.state = "Running"; await until(() => code(a), "a code again");
  a.leave(); assert.deepEqual([a.state().pairing, a.state().on], [null, true]); const way = async why => { await until(() => { a.here("front"); return a.state().way?.why === why; }, `the way: ${why}`); }; await way(""); kit.tail.state = "gone"; await way("asleep"); assert.equal(a.sign().cut, true); kit.tail.state = "Running"; await way(""); assert.equal(a.sign().cut, false);
  kit.tail.refuse = "no"; kit.tail.serve = {}; await way("failed"); kit.tail.refuse = ""; a.begin({ pair: false }); await until(() => !trip(a), "mended by a press"); assert.equal(kit.tail.ports().length, 2); await way("");
});

test("the code is made anew while the window is in front, goes when nobody sees it, and stops after wrong ones", async t => {
  const kit = await setUp(t), a = await kit.made({ pace: { look: 40, watch: 50, again: 80, lease: 400, first: 300, try: 2000, pause: 30 } }), alive = setInterval(() => a.here(how), 50); let how = "front"; t.after(() => clearInterval(alive)); a.begin({}); const first = await until(() => code(a), "a code");
  const next = async was => until(() => { const c = code(a); return c && c !== was && c; }, "another code", 9000);
  how = "behind"; await wait(60); assert.equal(code(a), first, "another window in front: the code stays"); how = "hidden"; await until(() => !code(a), "hidden"); assert.equal(a.state().pairing, null); assert.equal((await deviceOf(a).askIn(first)).status, 401); how = "front"; const second = await next(first);
  clearInterval(alive); await until(() => !code(a), "a window that says nothing any more"); a.here("front"); const third = await next(second); const beats = setInterval(() => a.here("front"), 50); t.after(() => clearInterval(beats));
  const wrong = c => (c === "00000000" ? "00000001" : "00000000"); for (let i = 0; i < 5; i++) await deviceOf(a).askIn(wrong(third)); await until(() => a.state().pairing?.why === "codes", "too many"); await wait(200); assert.equal(a.state().pairing.why, "codes", "none by itself"); a.here("hidden"); a.here("front"); await wait(80); assert.equal(code(a), false, "nor by looking away"); kit.tail.state = "Stopped"; await wait(150); kit.tail.state = "Running"; await wait(250); assert.equal(code(a), false, "nor when Tailscale was away"); a.another(); const pressed = code(a); assert.ok(pressed, "a press makes one"); a.here("hidden"); a.here("front"); assert.ok(code(a) && code(a) !== pressed, "and from then on they come by themselves again");
  const d = deviceOf(a); await d.askIn(code(a), "Celular"); a.answer(a.state().pairing.id, false); await wait(150); assert.equal(a.state().pairing, null, "refused: none by itself"); a.another(); assert.ok(code(a)); a.leave(); await wait(60); assert.equal(a.state().pairing, null, "closed");
});

test("a code whose time is over is followed by another without a press", async t => {
  const kit = await setUp(t), a = await kit.made(); a.begin({}); const first = await until(() => code(a), "a code"), end = a.state().pairing.until; assert.ok(end - Date.now() > 100000);
  const late = () => { kit.clock.shift += 121000; a.gate.unpair(); }; late(); const second = await until(() => code(a) !== first && code(a), "another"); assert.ok(a.state().pairing.until > end); a.here("behind"); late(); await wait(100); assert.deepEqual([code(a), trip(a).due], [false, true], "not while another window is in front"); a.here("front"); assert.ok(code(a) && code(a) !== second);
});

test("the pages that open are of Tailscale, and what is typed on Ubuntu is fixed", () => { for (const u of Object.values(PAGES)) assert.match(u, /^https:\/\/(login\.)?tailscale\.com\//); assert.deepEqual(TYPED, { rights: "sudo tailscale set --operator=$USER", up: "sudo tailscale up" }); });

test("whether an address answers: yes for a page, no for anything else, and never longer than its time", async t => {
  const s = http.createServer((q, r) => { if (q.url === "/") { if (s.slow) return; r.statusCode = s.says; r.end("x"); } }).listen(0, "127.0.0.1"); s.says = 200; await new Promise(y => s.once("listening", y)); t.after(() => { s.closeAllConnections(); s.close(); }); const u = `http://127.0.0.1:${s.address().port}`;
  assert.equal(await reach(u, 1000), true); s.says = 502; assert.equal(await reach(u, 1000), false); s.slow = true; const from = Date.now(); assert.equal(await reach(u, 150), false); assert.ok(Date.now() - from < 1000); assert.equal(await reach("http://127.0.0.1:1", 500), false);
});
test("put and clear on their own", async () => { const s = standIn(); assert.equal(await put(s.run, 5), ""); s.serve.TCP[6] = { TCPForward: "127.0.0.1:6" }; assert.deepEqual(await clear(s.run, [5, 6]), { why: "changed", left: [6] }, "it leads to the port, and is left"); assert.deepEqual(s.ports(), [6]); s.installed = false; assert.deepEqual([await put(s.run, 5), await clear(s.run, [5])], ["install", { why: "install", left: [5] }]); });

const wide = (kit, n = 0) => { kit.tail.serve.AllowFunnel = { [`localhost:${kit.ports[n]}`]: true }; };
test("a funnel that somebody opens while it is on, with the panel closed: off, the lines go, it is said, and it does not come back", async t => {
  for (const n of [0, 1]) await t.test(`port ${n}`, async t => {
    const kit = await setUp(t); let a = await kit.made(); a.begin({ day: day(3) }); await until(() => code(a), "a code"); a.leave(); wide(kit, n); await until(() => !a.state().on, "off"); assert.deepEqual([a.shut(), a.state().funnel], ["funnel", kit.ports[n]]); await gone(kit); kit.tail.serve = {}; await wait(250); assert.equal(a.state().on, false, "not by itself");
    a.close(); await a.gate.close(); a = await kit.made(); await wait(100); assert.deepEqual([a.state().on, a.state().waiting, a.state().funnel], [false, null, kit.ports[n]], "still said after a restart"); a.calm(); assert.deepEqual([a.shut(), a.state().funnel], [null, 0]); a.begin({}); await until(() => code(a), "a press turns it on"); });
  await t.test("it was opened while Lume was closed", async t => { const kit = await setUp(t); let a = await kit.made(); a.begin({ day: day(3) }); await until(() => code(a), "a code"); a.close(); await a.gate.close(); wide(kit); a = await kit.made({ pace: { again: 60000 } }); await until(() => a.shut() === "funnel", "seen at the start, not a minute later"); await gone(kit); });
  await t.test("while the square stands there, and by hand", async t => { const kit = await setUp(t), a = await kit.made(); a.begin({}); await until(() => code(a), "a code"); wide(kit); await until(() => !a.state().on && a.shut() === "funnel", "off"); assert.equal(a.state().pairing, null); await gone(kit); wide(kit); await a.turnOn({ host: "localhost" }); await until(() => !a.state().on, "off again"); assert.equal(a.shut(), "funnel"); });
  for (const [name, more] of [["slow", { hang: "status" }], ["gone", { state: "gone" }], ["not installed", { installed: false }]]) await t.test(`a look that fails closes nothing: ${name}`, async t => { const kit = await setUp(t), a = await kit.made(); a.begin({ day: day(3) }); await until(() => code(a), "a code"); a.leave(); wide(kit); Object.assign(kit.tail, more); await a.idle(); if (!a.state().on) return t.skip("it was seen before"); await wait(400); assert.deepEqual([a.state().on, a.shut()], [true, null]); assert.equal((await fetch(a.state().address)).status, 200); });
});

test("quitting: what is for today takes its lines along, in two seconds at most; with a date they stay", async t => {
  await t.test("today", async t => { const kit = await setUp(t), a = await kit.made(); a.begin({}); await until(() => code(a), "a code"); const { address } = a.state(), last = a.quit(); assert.ok(last); assert.equal(a.gate.state().on, false, "closed at once"); await assert.rejects(fetch(address)); await last; assert.deepEqual(kit.tail.ports(), []); assert.equal(a.quit(), null, "once"); });
  await t.test("a date", async t => { const kit = await setUp(t), a = await kit.made(); a.begin({ day: day(3) }); await until(() => code(a), "a code"); const n = kit.tail.said.length; assert.equal(a.quit(), null); await wait(60); assert.ok(kit.tail.said.length <= n + 1); assert.equal(kit.tail.ports().length, 2); });
  await t.test("nothing was ever made", async t => { const kit = await setUp(t), a = await kit.made(); assert.equal(a.quit(), null); assert.equal(kit.tail.said.length, 0); });
  await t.test("Tailscale stands still: the limit holds, and the next opening does it", async t => { const kit = await setUp(t); let a = await kit.made(); a.begin({}); await until(() => code(a), "a code"); await a.idle(); let go; kit.tail.before = () => new Promise(y => { go = y; }); const from = Date.now(); await a.quit(200); assert.ok(Date.now() - from < 1000); assert.equal(kit.tail.ports().length, 2); kit.tail.before = null; go?.(); await a.idle(); await wait(50); kit.tail.said.length = 0; a = await kit.made(); await gone(kit); });
});

test("a line that cannot be taken away or known again is said, looked at again, and forgotten when it is gone", async t => {
  const on = async (t, more) => { const kit = await setUp(t, more), a = await kit.made(); a.begin({}); await until(() => code(a), "a code"); a.leave(); await a.idle(); return [kit, a]; };
  for (const [name, change] of [["another form", kit => { for (const p of kit.ports) kit.tail.serve.TCP[p] = { HTTPS: true, New: 1 }; }], ["one more path", kit => { kit.tail.serve.Web[`localhost:${kit.ports[0]}`].Handlers["/more"] = { Text: "x" }; }]]) await t.test(name, async t => { const [kit, a] = await on(t); change(kit); await a.turnOff(); await until(() => a.state().stuck === "changed", "said"); const n = kit.tail.commands().length; await wait(250); assert.ok(kit.tail.ports().length); assert.equal(kit.tail.commands().length, n, "not touched"); kit.tail.serve = {}; await until(() => a.state().stuck === "", "gone, by hand"); });
  await t.test("the program is missing for a while", async t => { const [kit, a] = await on(t); kit.tail.installed = false; await a.turnOff(); await until(() => a.state().stuck === "install", "said"); kit.tail.installed = true; await gone(kit); await until(() => a.state().stuck === "", "done"); });
  await t.test("it refuses, also over a restart", async t => { const [kit, first] = await on(t); kit.tail.refuse = "no"; await first.turnOff(); await until(() => first.state().stuck === "failed", "said"); first.close(); await first.gate.close(); await first.idle(); const a = await kit.made(); await until(() => a.state().stuck === "failed", "said again"); kit.tail.refuse = ""; await gone(kit); });
  await t.test("somebody else has the port now: not ours any more, and no word of it", async t => { const [kit, a] = await on(t); kit.tail.serve = { TCP: { [kit.ports[0]]: { HTTPS: true } }, Web: { [`localhost:${kit.ports[0]}`]: { Handlers: { "/": { Proxy: "http://127.0.0.1:3000" } } } } }; await a.turnOff(); await wait(100); await a.idle(); assert.equal(a.state().stuck, ""); assert.equal(kit.tail.ports().length, 1); });
  await t.test("a file of it that is damaged harms nothing", async t => { const kit = await setUp(t); fs.writeFileSync(path.join(kit.dir, "acesso.linhas"), '{"ports":"x","want":7,"back":1,"funnel":22}'); const a = await kit.made(); assert.deepEqual([a.shut(), a.state().stuck, a.state().funnel], [null, "", 0]); a.begin({}); await until(() => code(a), "a code"); });
});

test("the last choice of until when is remembered over a restart, while its day is ahead, and turns nothing on", async t => {
  const kit = await setUp(t), wants = async (a, last) => { assert.equal(a.state().on, false); assert.equal(a.state().chosen, last); }; let a = await kit.made(); await wants(a, "");
  assert.equal(await a.turnOn({ host: "localhost", day: day(5) }), ""); assert.equal(a.state().chosen, day(5)); await a.turnOff(); await a.idle(); await wants(a, day(5)); a.close(); await a.gate.close(); a = await kit.made(); await a.idle(); await wants(a, day(5));
  assert.equal(await a.turnOn({ host: "localhost" }), ""); await a.turnOff(); await a.idle(); await wants(a, ""); a.close(); await a.gate.close();
  for (const [d, last] of [[day(-1), ""], [day(0), day(0)], [day(5), day(5)], [day(14), ""], ["x", ""], [7, ""]]) { fs.writeFileSync(path.join(kit.dir, "acesso.linhas"), JSON.stringify({ ports: [], back: false, funnel: 0, day: d })); a = await kit.made(); await wants(a, last); a.close(); await a.gate.close(); }
});

test("the last press counts: connect, off, and on by hand while Tailscale is slow", async t => {
  const kit = await setUp(t), a = await kit.made(); let go; kit.tail.before = said => (said.includes("--bg") ? (kit.tail.before = null, new Promise(y => { go = y; })) : null); a.begin({}); await until(() => go, "it is at it"); await a.turnOff(); assert.equal(await a.turnOn({ host: "localhost", day: day(2) }), ""); go(); await wait(300); await a.idle(); assert.deepEqual([a.state().on, a.state().again], [true, true]);
});

test("wrong codes are counted here: noise in the log changes nothing, and an hour has a ceiling", async t => {
  const kit = await setUp(t); let ahead = 0; const a = await kit.made({ passes: () => performance.now() + ahead }), wrong = async () => { const c = code(a); assert.equal((await deviceOf(a).askIn(c === "00000000" ? "00000001" : "00000000")).status >= 400, true); };
  const noise = async () => { for (let i = 0; i < 90; i++) a.gate.remove("nobody"); fs.appendFileSync(path.join(kit.dir, "acesso.log"), `${JSON.stringify({ at: new Date().toISOString(), device: null, what: "request", result: "host" })}\n`.repeat(90)); };
  // a date, and not only today: the clock runs on for more than an hour here, and today ends at midnight
  a.begin({ day: day(2) }); await until(() => code(a), "a code"); let tries = 0; for (let n = 0; n < 12 && code(a); n++) { const was = code(a); await wrong(); tries++; await noise(); await wait(30); if (a.state().pairing?.why === "codes") break; kit.clock.shift += 121000; ahead += 121000; await until(() => (code(a) && code(a) !== was) || a.state().pairing?.why === "codes", "the next"); } assert.deepEqual([tries, a.state().pairing.why], [5, "codes"], "one for each code, five in all");
  // whoever presses again and again
  for (let press = 0; press < 3; press++) { a.another(); assert.ok(code(a), `press ${press}`); while (code(a)) { await wrong(); tries++; await noise(); await wait(20); } } assert.equal(tries, 20); a.another(); const p = a.state().pairing; assert.deepEqual([p.stage, p.why], ["over", "hour"]); assert.ok(p.until > Date.now() + kit.clock.shift); a.leave(); a.begin({ day: day(2) }); await until(() => trip(a)?.step === "ready", "opened anew"); assert.equal(a.state().pairing.why, "hour"); a.leave(); assert.equal(a.pair({ say: true }), "hour", "nor by hand"); assert.equal(a.state().on, true);
  ahead += 36e5; kit.clock.shift += 36e5; a.begin({ day: day(2) }); await until(() => code(a), "an hour later");
});

const foreign = (kit, n) => { ((kit.tail.serve.TCP ||= {})[kit.ports[n]] = { HTTPS: true }); (kit.tail.serve.Web ||= {})[`localhost:${kit.ports[n]}`] = { Handlers: { "/": { Proxy: "http://127.0.0.1:3000" } } }; }, taker = async (t, port) => { const s = net.createServer().listen(port, "127.0.0.1"); await new Promise(y => s.once("listening", y)); t.after(() => s.close()); return { free: () => new Promise(y => s.close(y)) }; };
test("the lines vanish while it is on, and nobody is there: each minute what is missing is put up again, and until then no phone gets through and that is said", async t => {
  for (const [name, d] of [["a date", day(3)], ["today", null]]) await t.test(name, async t => {
    const kit = await setUp(t), a = await kit.made(); a.begin({ day: d }); await until(() => code(a), "a code"); a.leave(); await a.idle(); kit.tail.refuse = "not now"; kit.tail.serve = {}; await until(() => a.sign().cut, "the sign says it"); assert.deepEqual([a.state().on, a.state().cut], [true, true]); kit.tail.refuse = ""; await until(() => kit.tail.ports().length === 2 && !a.sign().cut, "back"); });
  await t.test("the panel was left open with the square, and no window is in front", async t => { const kit = await setUp(t), a = await kit.made(); a.begin({ day: day(3) }); await until(() => code(a), "a code"); a.here("hidden"); kit.tail.serve = {}; await until(() => kit.tail.ports().length === 2, "back"); });
  for (const [name, spoil] of [["torn", f => fs.writeFileSync(f, "")], ["gone", f => fs.rmSync(f)], ["not to be written", f => { fs.rmSync(f); fs.mkdirSync(`${f}.part`); }]]) await t.test(`the note is ${name}, over a restart with the port taken, and another one`, async t => {
    const kit = await setUp(t); let a = await kit.made(); t.after(() => fs.rmSync(path.join(kit.dir, "acesso.linhas.part"), { recursive: true, force: true })); a.begin({ day: day(3) }); await until(() => code(a), "a code"); a.close(); await a.gate.close(); spoil(path.join(kit.dir, "acesso.linhas")); const s = await taker(t, kit.ports[0]);
    a = await kit.made(); await gone(kit); a.close(); await a.gate.close(); await a.idle(); await s.free(); a = await kit.made(); await until(() => kit.tail.ports().length === 2 && a.state().way?.why === "", "back"); if (name === "not to be written") fs.rmdirSync(path.join(kit.dir, "acesso.linhas.part")); });
  await t.test("one line of the two, and a line of somebody else on the other port", async t => { const kit = await setUp(t), a = await kit.made(); a.begin({ day: day(3) }); await until(() => code(a), "a code"); a.leave(); await a.idle(); kit.tail.serve = {}; foreign(kit, 1); await until(() => kit.tail.serve.TCP[kit.ports[0]], "the free one"); await until(() => a.state().way?.why === "foreign", "said"); assert.equal(a.sign().cut, true); assert.equal(kit.tail.serve.Web[`localhost:${kit.ports[1]}`].Handlers["/"].Proxy, "http://127.0.0.1:3000", "not touched"); await a.turnOff(); await until(() => !kit.tail.ports().includes(kit.ports[0]), "ours goes"); assert.deepEqual(kit.tail.ports(), [kit.ports[1]]); });
  await t.test("never after off, after its time, after a funnel, or under another name", async t => {
    for (const how of ["off", "time", "funnel", "name"]) { const kit = await setUp(t), a = await kit.made(); a.begin({ day: day(2) }); await until(() => code(a), "a code"); a.leave(); await a.idle(); if (how === "off") await a.turnOff(); if (how === "time") { kit.clock.shift = 5 * DAY; await until(() => !a.state().on, "over"); } if (how === "funnel") { wide(kit); await until(() => !a.state().on, "shut"); } if (how === "name") kit.tail.host = "new.x.ts.net"; else await gone(kit); kit.tail.serve = {}; await a.idle(); const n = kit.tail.commands().filter(c => c.includes("--bg")).length; await wait(300); assert.equal(kit.tail.commands().filter(c => c.includes("--bg")).length, n, how); assert.deepEqual(kit.tail.ports(), [], how); if (how === "name") assert.equal(a.sign().cut, true); } });
  await t.test("off while a line is on its way back", async t => { const kit = await setUp(t), a = await kit.made(); a.begin({ day: day(3) }); await until(() => code(a), "a code"); a.leave(); await a.idle(); let go; kit.tail.before = said => (said.includes("--bg") ? (kit.tail.before = null, new Promise(y => { go = y; })) : null); kit.tail.serve = {}; await until(() => go, "on its way"); await a.turnOff(); go(); await wait(200); await a.idle(); assert.deepEqual([a.state().on, kit.tail.ports()], [false, []]); });
  await t.test("a look that gets no answer in time does not say that no phone gets through", async t => { const kit = await setUp(t), a = await kit.made(); a.begin({}); await until(() => code(a), "a code"); a.leave(); await a.idle(); kit.tail.hang = "status"; await until(() => a.state().way?.why === "slow", "slow"); assert.equal(a.sign().cut, false); });
});

test("only for today, the clock put back and right again: the lines are there again", async t => {
  const kit = await setUp(t), a = await kit.made(); a.begin({}); await until(() => code(a), "a code"); a.leave(); kit.clock.shift = -2 * 36e5; await until(() => a.state().waiting?.why === "clock", "closed"); await gone(kit); kit.clock.shift = 0; await until(() => a.state().on && kit.tail.ports().length === 2 && a.state().way?.why === "", "back, with its lines"); assert.equal(a.state().again, false);
});

test("the note is lost and it is off: lines like ours are said, stay until a press, and then go; those of others are not said", async t => {
  const kit = await setUp(t); let a = await kit.made(); a.begin({}); await until(() => code(a), "a code"); a.close(); await a.gate.close(); fs.writeFileSync(path.join(kit.dir, "acesso.linhas"), "{"); a = await kit.made(); await until(() => a.state().loose, "said"); await wait(250); assert.equal(kit.tail.ports().length, 2); a.take(); await gone(kit); await until(() => !a.state().loose && !a.state().stuck, "no word any more");
  foreign(kit, 0); await a.idle(); await wait(80); a.here("front"); await wait(80); assert.equal(a.state().loose, false); a.take(); await wait(150); assert.deepEqual(kit.tail.ports(), [kit.ports[0]]);
});

test("lines that were typed count when the port is taken; and the Lume of another user is troubled once at most", async t => {
  const kit = await setUp(t); let a = await kit.made(); await a.turnOn({ host: "localhost", day: day(3) }); await until(() => a.state().way?.why === "", "on"); a.close(); await a.gate.close(); fs.rmSync(path.join(kit.dir, "acesso.linhas")); const s = await taker(t, kit.ports[0]); a = await kit.made(); await gone(kit); await until(() => a.state().taken, "said");
  for (const p of kit.ports) kit.tail.ours(p); await wait(300); assert.equal(kit.tail.ports().length, 2, "somebody put them there again: they stay"); await s.free(); await until(() => a.state().on, "on"); await a.turnOff(); await gone(kit);
});
