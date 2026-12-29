// The access from afar as the person at the PC has it: until when, what comes back after a restart, pairing, and what is shown of it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { commands, hostOf, openAccess, untilOf } from "../src/access.mjs";
import { Device, callOf, seal, unseal, until } from "./gate-kit.mjs";

const HOUR = 36e5, NOON = new Date(2026, 11, 28, 12).getTime();
const day = (n, h = 23, m = 59, s = 59, ms = 999) => new Date(2026, 11, 28 + n, h, m, s, ms).getTime();

// make() is the app started again: the same files, nothing else of before.
function setUp(t, more = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "access-")), clock = { at: NOON }, open = [], problems = [];
  const kit = { dir, clock, problems, make(extra = {}) {
    const a = openAccess({ file: path.join(dir, "acesso"), mark: path.join(dir, "mark"), seal, unseal, ports: [0, 0], localhost: true, now: () => clock.at, serve: async () => null,
      files: { "/": { body: "<!doctype html>", type: "text/html" } }, changed() {}, problem: e => problems.push(e),
      calls: gate => gate.route("GET", "/api/all", { level: "read" }, () => ({ fine: true })), ...more, ...extra }); open.push(a); return a;
  } };
  t.after(async () => {
    for (const a of open) await a.gate.close();
    for (const f of ["mark", "mark.part", "old", "acesso", "acesso.part", "acesso.log", "acesso.log.part", "acesso.broken", "acesso.escolha", "acesso.escolha.part"]) fs.rmSync(path.join(dir, f), { force: true });
    fs.rmdirSync(dir);
  });
  return kit;
}
const answers = async origin => { try { return (await callOf(origin, "GET", "/gate/here", {})).status === 204; } catch { return false; } };
const deviceOf = a => new Device({ gate: a.gate, call: (...x) => callOf(a.gate.state().origin, ...x) });

test("the name of the PC and the last day, as a person gives them", () => {
  for (const s of ["pc.tail1.ts.net", " https://PC.tail1.ts.net:47610/x?y ", "pc.tail1.ts.net."]) assert.equal(hostOf(s), "pc.tail1.ts.net");
  assert.equal(untilOf("2026-12-28", NOON), day(0)); assert.equal(untilOf("2027-01-10", NOON), day(13));
  for (const s of ["2026-12-27", "2027-01-11", "2027-02-30", "2026-13-01", "tomorrow", "", undefined]) assert.equal(untilOf(s, NOON), null, String(s));
  assert.deepEqual(commands([1, 2]), { on: ["tailscale serve --bg --https=1 http://127.0.0.1:1", "tailscale serve --bg --https=2 http://127.0.0.1:2"], off: ["tailscale serve --https=1 off", "tailscale serve --https=2 off"] });
});

test("it is off as it comes, and refuses a name that is none of Tailscale", async t => {
  const kit = setUp(t), a = kit.make(); assert.equal(await a.resume(), false); assert.equal(a.state().on, false); assert.equal(a.sign(), null);
  for (const host of ["", "pc", "example.com", "ts.net", "pc.ts.net.evil.com", "127.0.0.1"]) assert.equal(await a.turnOn({ host }), "host", host);
  assert.equal(await kit.make({ localhost: false }).turnOn({ host: "localhost" }), "host", "localhost is for tests");
  assert.equal(await a.turnOn({ host: "localhost", day: "2027-03-01" }), "day"); assert.equal(await a.turnOn({ host: "localhost", day: "" }), "day"); assert.equal(a.state().on, false);
});

test("on means today only: it ends at midnight, when the app closes, and when the PC goes down", async t => {
  const kit = setUp(t); let a = kit.make(); assert.equal(await a.turnOn({ host: "localhost" }), "");
  assert.equal(a.state().until, day(0)); assert.deepEqual(a.sign(), { until: day(0), again: false }); assert.equal(await a.turnOn({ host: "localhost" }), "on");
  const { address } = a.state(); assert.ok(await answers(address)); a.close(); assert.equal(await answers(address), false);
  a = kit.make(); assert.equal(await a.resume(), false, "closed and opened again"); assert.equal(a.state().on, false); assert.equal(a.state().host, "localhost", "the name is remembered");
  // the PC goes down without a word: nobody called close
  await a.turnOn({ host: "localhost" }); const b = kit.make(); await a.gate.close();
  assert.equal(await b.resume(), false, "after a crash"); assert.equal(b.state().on, false); assert.equal(await b.gate.resume(), false, "and nothing is left that could come back");
  await b.turnOn({ host: "localhost" }); kit.clock.at = day(1, 0, 0, 0, 0); assert.equal(await answers(b.state().address), false, "after midnight"); await until(() => !b.state().on);
});

test("only the choice of a day brings it back after a restart, until that day, and turning off ends it", async t => {
  const kit = setUp(t); let a = kit.make(); assert.equal(await a.turnOn({ host: "localhost", day: "2027-01-03" }), ""); assert.deepEqual(a.sign(), { until: day(6), again: true });
  a.close(); assert.equal(a.state().on, false); a = kit.make(); assert.equal(await a.resume(), true, "closed by hand"); assert.ok(await answers(a.state().address)); assert.equal(a.state().until, day(6));
  let b = kit.make(); await a.gate.close(); assert.equal(await b.resume(), true, "after a crash");
  assert.equal(await b.turnOff(), ""); b = kit.make(); assert.equal(await b.resume(), false, "it was turned off");
  await b.turnOn({ host: "localhost", day: "2027-01-03" }); b.close(); kit.clock.at = day(7, 1); a = kit.make(); assert.equal(await a.resume(), false, "the day is over"); assert.equal(a.state().on, false);
  // then for today only: the choice of before does not live on
  await a.turnOn({ host: "localhost" }); await a.gate.close(); assert.equal(await kit.make().resume(), false);
});

test("since when it is on: since it was turned on, also after a restart of a day that was chosen", async t => {
  const kit = setUp(t); let a = kit.make(); assert.equal(a.state().since, null); await a.turnOn({ host: "localhost" }); assert.equal(a.state().since, NOON);
  kit.clock.at = NOON + HOUR; assert.equal(a.state().since, NOON); await a.turnOff(); assert.equal(a.state().since, null); await a.turnOn({ host: "localhost" }); assert.equal(a.state().since, NOON + HOUR, "a new beginning");
  await a.turnOff(); await a.turnOn({ host: "localhost", day: "2027-01-03" }); a.close(); kit.clock.at = NOON + 3 * HOUR; a = kit.make(); assert.equal(await a.resume(), true); assert.equal(a.state().since, NOON + HOUR);
});

test("what brings it back is sealed, and the file of an older Lume is taken away and is in nobody's way", async t => {
  const kit = setUp(t); let a = kit.make(); await a.turnOn({ host: "localhost" }); await a.gate.close();
  assert.ok(!fs.readFileSync(path.join(kit.dir, "acesso"), "latin1").includes("localhost"));
  fs.writeFileSync(path.join(kit.dir, "acesso.escolha"), JSON.stringify({ host: "localhost", again: true, until: day(0) })); assert.equal(await kit.make().resume(), false); assert.ok(!fs.existsSync(path.join(kit.dir, "acesso.escolha")));
  // left over and held by another program (here: a folder that is not empty): it is neither read nor in the way of what the gate keeps
  a = kit.make(); await a.turnOn({ host: "localhost", day: "2026-12-30" }); await a.gate.close(); const left = path.join(kit.dir, "acesso.escolha"); fs.mkdirSync(left); fs.writeFileSync(path.join(left, "held"), "x");
  try { a = kit.make(); assert.equal(await a.resume(), true); assert.deepEqual([a.state().until, a.state().again], [day(2), true]); assert.ok(fs.existsSync(left)); await a.gate.close(); } finally { fs.rmSync(path.join(left, "held")); fs.rmdirSync(left); }
  fs.writeFileSync(left, "x"); assert.equal(await kit.make().resume(), true); assert.ok(!fs.existsSync(left));
});

test("a port that is taken, and a disk that does not write, leave it off, and turning off always works", async t => {
  const kit = setUp(t), a = kit.make(); await a.turnOn({ host: "localhost" }); const port = +new URL(a.state().address).port;
  const b = kit.make({ ports: [port, 0], file: path.join(kit.dir, "acesso") }); assert.equal(await b.turnOn({ host: "localhost" }), "port"); assert.deepEqual([b.state().on, b.state().waiting], [false, null]);
  // for today nothing has to be on the disk; a choice that stays is only on when it is written
  let full = false; const c = kit.make({ tick: 30, seal: s => { if (full) throw new Error("the disk is full"); return seal(s); } }); full = true;
  assert.equal(await c.turnOn({ host: "localhost", day: "2027-01-03" }), "disk"); assert.deepEqual([c.state().on, c.state().waiting], [false, null]);
  assert.equal(await c.turnOn({ host: "localhost" }), ""); assert.deepEqual([c.state().on, c.state().again], [true, false]); assert.equal(await c.turnOff(), ""); assert.equal(c.state().on, false);
  full = false; await c.turnOn({ host: "localhost", day: "2027-01-03" }); full = true; assert.equal(await c.turnOff(), "disk"); assert.deepEqual([c.state().on, c.state().unsaved], [false, true], "off all the same");
  full = false; await until(() => !c.state().unsaved); assert.equal(await kit.make().resume(), false);
});

test("pressed twice, on and off are one thing, and off wins over an on that is on its way", async t => {
  const kit = setUp(t), a = kit.make(), o = { host: "localhost", day: "2026-12-30" }; assert.deepEqual(await Promise.all([a.turnOn(o), a.turnOn(o)]), ["", ""]); assert.equal(a.state().on, true); assert.equal(await a.turnOn(o), "on");
  assert.deepEqual(await Promise.all([a.turnOff(), a.turnOff()]), ["", ""]); assert.equal(a.state().on, false);
  const on = a.turnOn(o); await a.turnOff(); assert.equal(await on, "off"); assert.equal(a.state().on, false); assert.deepEqual(kit.problems, [], "that is no fault"); assert.equal(await kit.make().resume(), false);
  a.reset(); await a.turnOn(o); assert.equal(a.reset(), "", "a list that opens is not thrown away"); assert.equal(a.state().on, true);
});

test("pairing goes step by step, and a yes in a hurry counts for nothing", async t => {
  const kit = setUp(t), a = kit.make(), d = deviceOf(a); assert.equal(a.pair({ say: false }), "off"); await a.turnOn({ host: "localhost" });
  assert.equal(a.pair({ say: false, phrase: false }), ""); let p = a.state().pairing; assert.equal(p.stage, "code"); assert.match(p.code, /^\d{8}$/);
  const { json } = await d.askIn(p.code, "Celular"); d.ticket = json.ticket; p = a.state().pairing; assert.deepEqual([p.stage, p.name, p.code], ["asks", "Celular", undefined]); assert.match(p.words, /^\d{6}$/);
  assert.equal(a.answer(p.id, true), false, "too soon"); assert.equal(a.answer("other", true), false); kit.clock.at += 500; assert.equal(a.answer(p.id, true), true); assert.equal(a.state().pairing.stage, "enrol");
  const done = await d.enrolWith({ passkey: d.passkey.create(d.text("enrol", d.ticket), d.origin) }); d.id = done.json.device; assert.deepEqual([a.state().pairing.stage, a.state().pairing.name], ["done", "Celular"]);
  assert.equal((await d.enter()).status, 200); let [x] = a.state().devices; assert.deepEqual([x.name, x.say, x.how, x.there], ["Celular", false, "passkey", true]);
  a.allow(x.id, true); [x] = a.state().devices; assert.deepEqual([x.say, x.there], [true, true]); a.allow(x.id, false); assert.equal(a.state().devices[0].there, false, "fewer rights end the session");
  await d.enter(); a.other(); assert.equal((await d.call("GET", "/api/all")).status, 401, "another folder ends every session"); await d.enter(); a.remove(d.id); assert.deepEqual(a.state().devices, []); assert.equal((await d.call("GET", "/api/all")).status, 401);
  assert.ok(!JSON.stringify(a.state()).includes(d.key.x), "no key is shown"); assert.ok(a.state().log.some(l => l.device === "Celular" && l.what === "enrol"));
});

test("a pairing that is refused, too late, guessed at or called off lets nobody in", async t => {
  const kit = setUp(t), a = kit.make(); await a.turnOn({ host: "localhost" }); const stage = () => a.state().pairing?.stage;
  a.pair({}); await deviceOf(a).askIn(a.state().pairing.code); assert.equal(a.answer(a.state().pairing.id, false), true); assert.equal(a.state().pairing, null, "refused");
  a.pair({}); a.unpair(); assert.equal(a.state().pairing, null, "called off");
  a.pair({}); const { code } = a.state().pairing, wrong = code === "00000000" ? "00000001" : "00000000"; for (let i = 0; i < 5; i++) await deviceOf(a).askIn(wrong); assert.deepEqual([stage(), a.state().pairing.why], ["over", "codes"]); assert.equal((await deviceOf(a).askIn(code)).status, 401);
  kit.clock.at += 1000; a.pair({}); kit.clock.at += HOUR / 20; await until(() => stage() === "over", 8000); assert.equal(a.state().pairing.why, "late"); assert.deepEqual(a.state().devices, []);
  a.pair({}); await a.turnOff(); assert.equal(a.state().pairing, null);
});

test("what was on until a date and finds its port taken waits, says why, and comes back by itself when the port is free", async t => {
  const other = net.createServer().listen(0, "127.0.0.1"); await new Promise(y => other.once("listening", y)); const port = other.address().port; t.after(() => other.close());
  const kit = setUp(t); let a = kit.make(); assert.equal(await a.turnOn({ host: "localhost", day: "2026-12-30" }), ""); await a.gate.close(); kit.clock.at += HOUR;
  a = kit.make({ ports: [0, port], again: 30 }); assert.equal(await a.resume(), false); assert.deepEqual([a.state().on, a.state().waiting, a.sign()], [false, { why: "port", host: "localhost", until: day(2), again: true }, null]);
  await new Promise(y => other.close(y)); await until(() => a.state().on); assert.deepEqual([a.state().until, a.state().again, a.state().waiting], [day(2), true, null]);
  // turned off while it waits it is off for good, and a new choice takes its place
  const held = net.createServer().listen(0, "127.0.0.1"); await new Promise(y => held.once("listening", y)); const ports = [0, held.address().port]; t.after(() => held.close());
  await a.gate.close(); a = kit.make({ ports }); await a.resume(); assert.equal(await a.turnOff(), ""); assert.equal(a.state().waiting, null); assert.equal(await kit.make().resume(), false);
  a = kit.make(); await a.turnOn({ host: "localhost", day: "2026-12-30" }); await a.gate.close(); a = kit.make({ ports }); await a.resume(); assert.equal(await a.turnOn({ host: "localhost" }), "port"); assert.deepEqual(a.state().waiting, { why: "port", host: "localhost", until: day(2), again: true }, "a new choice that does not open takes nothing away");
  await a.gate.close(); a = kit.make(); assert.equal(await a.resume(), true); await a.gate.close(); a = kit.make({ ports }); await a.resume(); await new Promise(y => held.close(y)); assert.equal(await a.turnOn({ host: "localhost" }), ""); assert.equal(a.state().again, false); await a.gate.close(); assert.equal(await kit.make().resume(), false, "and one that opens takes its place");
});

test("a clock that is wrong for a while closes the access and not the choice; a day past the end it is over", async t => {
  const kit = setUp(t), steady = { at: 0 }, more = { again: 30, tick: 30, run: () => steady.at }, pass = ms => { kit.clock.at += ms; steady.at += ms; }, why = a => a.state().waiting?.why; let a = kit.make(more);
  await a.turnOn({ host: "localhost", day: "2026-12-30" }); const { address } = a.state(); kit.clock.at += 40 * 24 * HOUR; assert.equal(await answers(address), false); assert.deepEqual([a.state().waiting.why, a.state().waiting.until], ["over", day(2)]);
  kit.clock.at -= 40 * 24 * HOUR; await until(() => a.state().on); assert.equal(a.state().until, day(2)); a.close();
  kit.clock.at -= 300 * 24 * HOUR; a = kit.make(more); assert.equal(await a.resume(), false); assert.equal(why(a), "clock", "the battery of the PC is empty"); kit.clock.at += 300 * 24 * HOUR; await until(() => a.state().on);
  // ahead when Lume opens, and then right
  a.close(); kit.clock.at += 40 * 24 * HOUR; a = kit.make(more); assert.equal(await a.resume(), false); assert.equal(why(a), "over"); kit.clock.at -= 40 * 24 * HOUR; await until(() => a.state().on);
  pass(3 * 24 * HOUR); assert.equal(await answers(a.state().address), false); assert.equal(why(a), "over"); pass(25 * HOUR); await until(() => !a.state().waiting); assert.equal(a.state().on, false); a.close(); kit.clock.at = NOON + HOUR; assert.equal(await kit.make().resume(), false);
  // for today only it waits as well, and a restart ends it
  a = kit.make(more); await a.turnOn({ host: "localhost" }); const today = a.state().address; kit.clock.at += 24 * HOUR; assert.equal(await answers(today), false); assert.deepEqual([why(a), a.state().waiting.again], ["over", false]); kit.clock.at -= 24 * HOUR; await until(() => a.state().on); a.close(); assert.equal(await kit.make().resume(), false);
});

test("files that another program holds for a moment leave it closed, and then what was chosen comes back", async t => {
  const kit = setUp(t); let a = kit.make(); await a.turnOn({ host: "localhost", day: "2026-12-30" }); await a.gate.close(); const file = path.join(kit.dir, "acesso"), aside = path.join(kit.dir, "old");
  // a folder in the place of the file: it is there and cannot be read
  fs.renameSync(file, aside); fs.mkdirSync(file); a = kit.make(); assert.equal(await a.resume(), false); assert.deepEqual([a.state().problem, a.state().unread, a.reopen()], [true, true, false]); assert.equal(await a.turnOn({ host: "localhost" }), "devices");
  fs.rmdirSync(file); fs.renameSync(aside, file); assert.equal(a.reopen(), true); await until(() => a.state().on); assert.deepEqual([a.state().until, a.state().again], [day(2), true]);
  // and with nobody at the PC: held when Lume opens, free later, for the list and for the second file
  for (const f of [file, path.join(kit.dir, "mark")]) {
    await a.gate.close(); fs.renameSync(f, aside); fs.mkdirSync(f); a = kit.make({ again: 30 }); assert.equal(await a.resume(), false); assert.deepEqual([a.state().on, a.state().unread], [false, true], f);
    fs.rmdirSync(f); fs.renameSync(aside, f); await until(() => a.state().on); assert.deepEqual([a.state().until, a.state().again, a.state().problem], [day(2), true, false]);
  }
});

test("a removal, a right less and off that the disk refuses are told, tried again, and do not come back", async t => {
  const kit = setUp(t); let full = false; const sealing = s => { if (full) throw new Error("the disk is full"); return seal(s); }; let a = kit.make({ seal: sealing, tick: 30 });
  await a.turnOn({ host: "localhost", day: "2026-12-30" }); a.pair({ say: true, phrase: true }); const d = deviceOf(a); d.ticket = (await d.askIn(a.state().pairing.code)).json.ticket; kit.clock.at += 1000; a.answer(a.state().pairing.id, true); d.id = (await d.enrolWith({ phrase: "correct horse battery" })).json.device;
  full = true; assert.equal(a.allow(d.id, false), true); assert.deepEqual([a.state().devices[0].say, a.state().unsaved], [false, true]); assert.throws(() => a.allow(d.id, true), /full/); assert.equal(a.state().devices[0].say, false, "a right more needs the disk");
  assert.equal(a.remove(d.id), true); assert.deepEqual([a.state().devices, a.state().unsaved], [[], true]); assert.equal(await a.turnOff(), "disk"); assert.deepEqual([a.state().on, a.state().unsaved], [false, true]);
  // until it is written the panel says so (unsaved): if the app went down now, the list on the disk would still be the one of before
  full = false; await until(() => !a.state().unsaved, 9000); a = kit.make(); assert.deepEqual([await a.resume(), a.state().devices, a.state().problem], [false, [], false]);
});

test("an older list of devices that was put back is told as what it is, and opens nothing", async t => {
  const kit = setUp(t), file = path.join(kit.dir, "acesso"); let a = kit.make(); await a.turnOn({ host: "localhost" }); a.pair({ say: true, phrase: true }); const d = deviceOf(a); d.ticket = (await d.askIn(a.state().pairing.code)).json.ticket; kit.clock.at += 1000; a.answer(a.state().pairing.id, true); d.id = (await d.enrolWith({ phrase: "correct horse battery" })).json.device;
  fs.copyFileSync(file, path.join(kit.dir, "old")); a.remove(d.id); await a.gate.close(); fs.copyFileSync(path.join(kit.dir, "old"), file);
  a = kit.make(); assert.deepEqual([a.state().problem, a.state().older, a.state().devices.length], [true, true, 0]); assert.equal(await a.turnOn({ host: "localhost" }), "devices"); a.reset(); assert.deepEqual([a.state().problem, a.state().older], [false, false]); assert.equal(await a.turnOn({ host: "localhost" }), "");
});

test("the list of devices is gone: told as that, tried again until it is there, or begun empty when the person says so", async t => {
  const kit = setUp(t), file = path.join(kit.dir, "acesso"), aside = path.join(kit.dir, "old"); let a = kit.make(); await a.turnOn({ host: "localhost", day: "2026-12-30" }); assert.equal(a.state().gone, false); await a.gate.close(); fs.renameSync(file, aside);
  a = kit.make({ again: 30 }); assert.equal(await a.resume(), false); assert.deepEqual([a.state().problem, a.state().gone, a.state().unread, a.state().older], [true, true, false, false]); assert.equal(await a.turnOn({ host: "localhost" }), "devices");
  fs.renameSync(aside, file); await until(() => a.state().on); assert.deepEqual([a.state().gone, a.state().until], [false, day(2)]); await a.gate.close(); fs.rmSync(file);
  // off that is pressed while there is no list counts, and is told as not written yet
  a = kit.make({ tick: 30 }); await a.resume(); assert.equal(await a.turnOff(), "disk"); assert.deepEqual([a.state().on, a.state().unsaved], [false, true]);
  assert.equal(a.reset(), ""); assert.deepEqual([a.state().problem, a.state().gone, a.state().devices], [false, false, []]); assert.equal(await a.turnOn({ host: "localhost" }), "");
});

test("a start that loses to off says off, and not that the disk refused", async t => {
  const a = setUp(t).make(), start = a.turnOn({ host: "localhost" }); await a.turnOff(); assert.equal(await start, "off"); assert.equal(a.state().on, false);
});

test("the second file is gone: the devices stay, and the panel is told once", async t => {
  const kit = setUp(t); let a = kit.make(); await a.turnOn({ host: "localhost" }); assert.equal(a.state().renewed, false); await a.gate.close(); fs.rmSync(path.join(kit.dir, "mark"));
  a = kit.make(); assert.deepEqual([a.state().problem, a.state().renewed], [false, true]); assert.equal(await a.turnOn({ host: "localhost" }), ""); await a.gate.close(); assert.equal(kit.make().state().renewed, false);
});

test("a list of devices that was changed by somebody keeps it off until the person begins again", async t => {
  const kit = setUp(t); await kit.make().turnOn({ host: "localhost" }); fs.writeFileSync(path.join(kit.dir, "acesso"), "{}");
  const a = kit.make(); assert.equal(a.state().problem, true); assert.equal(await a.resume(), false); assert.equal(await a.turnOn({ host: "localhost" }), "devices"); a.reset(); assert.equal(a.state().problem, false); assert.equal(await a.turnOn({ host: "localhost" }), "");
});
