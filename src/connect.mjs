// "Conectar um celular": one press at the PC, and Lume does the rest. It finds the name of the PC, opens the gate, has Tailscale point to it, waits until
// the address answers, and then shows a square for the camera and a code. access.mjs decides about the gate and the pairing; tailscale.mjs runs the
// commands. Nothing in here can be asked from afar, by a page or by the command line: only the window has the calls (app/main.mjs, "far-do").
//   - On: the gate listens first, then Tailscale points to it. Off: the gate closes at once and waits for nobody, then the two lines are taken away.
//   - While it is on, the two lines are there: each minute it is looked, whether the panel is open or not, and what is missing is put up again, as long as
//     nobody else has a line on that port. That is the way that the person chose together with the time. Until it is there, the window and the sign
//     beside the clock say that no phone gets through.
//   - The same look tells whether somebody opened a port to the whole internet (Funnel). Then the access is turned off and stays off.
//     A Tailscale that does not answer turns nothing off.
//   - Whenever the gate does not listen, also when it only waits, the lines go, because another program could have the port. Ours are those that led here
//     while it was on, whoever typed them. They stand in a file beside the list of devices ("acesso.linhas"), so that a later start knows them. What is
//     not possible is shown, and tried again each minute.
//   - Lines in the form of ours that the file does not know are taken away by themselves only when the gate waits within a time that was chosen until a
//     date, once. While it is off they are shown, with a button: they may be of another Lume, of another user of this PC.
//   - A code is made anew by itself only while the window is in front and says so every few seconds.
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import { PORTS, hostOf, openAccess, untilOf } from "./access.mjs";
import { square } from "./qr.mjs";
import { clear, lines, look, put } from "./tailscale.mjs";

export const PAGES = { download: "https://tailscale.com/download", dns: "https://login.tailscale.com/admin/dns" }, SHOP = square(PAGES.download);
export const TYPED = { rights: "sudo tailscale set --operator=$USER", up: "sudo tailscale up" }; // for Ubuntu, once
const WRONG = 5, MOST = 20, dayOf = t => { const d = new Date(t); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-"); };

// Whether the address answers, with its certificate checked: the way that the phone will take. The first time Tailscale gets the certificate meanwhile.
export const reach = (address, ms) => new Promise(done => {
  const q = (address.startsWith("https:") ? https : http).get(`${address}/`, { agent: false, timeout: ms }, r => { r.resume(); done(r.statusCode === 200); }), late = setTimeout(() => q.destroy(), ms); // the whole of it, not only each silence
  q.on("timeout", () => q.destroy()); q.on("error", () => done(false)); q.on("close", () => { clearTimeout(late); done(false); });
});

// run, answers: Tailscale, and whether an address answers. pace: milliseconds, shorter in a test. passes: the clock that only goes forward, only for tests.
export function openConnect({ run, answers = reach, ports = PORTS, changed, problem = () => {}, now = Date.now, pace = {}, passes, ...rest }) {
  const P = { look: 4000, watch: 10000, again: 60000, lease: 15000, first: 120000, try: 60000, pause: 2000, ...pace }, steady = () => performance.now();
  let trip = null, way = null, stuck = "", begun = false, closed = false, chain = Promise.resolve(), clearing = false, wasOn = false, said = 0, watched = -Infinity, minding = false, cut = false, swept = false, loose = [];
  const a = openAccess({ ...rest, run: passes, ports, now, problem, changed: () => { if (begun) heard(); changed(); } });
  const alone = f => { const p = chain.then(f); chain = p.catch(problem); return p; }; // one after the other: what puts the lines up and what takes them away never mix
  const isOn = () => a.gate.state().on;

  // ---- which lines are ours ----
  // ports: ours, and not seen gone yet. back: the last time they were taken away because the gate could not listen. funnel: the port for which Lume turned the
  // access off, until the person has turned it on again or said that it is read. day: the last choice of until when, "" for today only. It is what the panel
  // marks the next time, while that day is ahead, and turns nothing on.
  const file = `${rest.file}.linhas`, all = (...l) => ports.filter(p => l.some(x => x?.includes?.(p))); let own = { ports: [], back: false, funnel: 0, day: "" }, read = false;
  function load() {
    if (read) return; try { const v = JSON.parse(fs.readFileSync(file, "utf8")); own = { ports: all(own.ports, v?.ports), back: v?.back === true, funnel: own.funnel || (ports.includes(v?.funnel) ? v.funnel : 0), day: own.day || (typeof v?.day === "string" ? v.day : "") }; read = true; } catch (e) { read = e.code === "ENOENT" || e instanceof SyntaxError; if (e.code !== "ENOENT") problem(e); }
  }
  // -> whether it is written. What is not written still counts until Lume closes.
  function keep(more) { load(); const next = { ...own, ...more }, same = JSON.stringify(next) === JSON.stringify(own); own = next; if (same) return true; try { fs.writeFileSync(`${file}.part`, JSON.stringify(own), { mode: 0o600 }); fs.renameSync(`${file}.part`, file); return true; } catch (e) { problem(e); return false; } }

  const chose = () => { const g = a.gate.state(); if (g.on) keep({ day: g.stays ? dayOf(g.until) : "" }); };

  // ---- the lines go when the gate does not listen ----
  async function tidy(list, go, by = run) { const r = await clear(by, list, go); keep({ ports: own.ports.filter(p => !list.includes(p) || r.left.includes(p)) }); return r.why; }
  const waits = () => { const w = a.gate.state().waiting; return w && w.why !== "over" ? w : null; }, dated = () => !!waits() && a.gate.state().stays;
  function settle() {
    if (closed || !begun) return; load();
    if (isOn()) { swept = false; loose = []; if (stuck) { stuck = ""; changed(); } return; } if (clearing) return; if (!own.ports.length && !(dated() && !swept)) { if (stuck) { stuck = ""; changed(); } return; }
    clearing = true; alone(async () => {
      const free = () => !closed && !isOn(); if (!free()) return;
      if (dated() && !swept) { const l = await lines(run, ports); if (!free()) return; if (!l.why) { swept = true; keep({ ports: all(own.ports, ports.filter(p => l.ports[p].line === "ours")) }); } if (!own.ports.length) return; }
      if (waits()) keep({ back: true }); const why = await tidy(own.ports, free).catch(e => { problem(e); return "failed"; }); if (free() && why !== stuck) { stuck = why; changed(); }
    }).finally(() => { clearing = false; });
  }
  // Lines like ours while it is off, that the file does not know: only shown.
  const seek = () => { if (closed || !begun || isOn() || waits()) return; alone(async () => {
    if (closed || isOn()) return; const l = await lines(run, ports); if (l.why || closed || isOn()) return; const now = ports.filter(p => l.ports[p].line === "ours" && !own.ports.includes(p)); if (String(now) !== String(loose)) { loose = now; changed(); }
  }); };

  // ---- while it is on: the lines are there, and no port is open to the whole internet ----
  // Only what Tailscale clearly says of a funnel counts. The choice goes too, so it does not come back by itself, also not after a restart.
  async function shut(port) { if (!isOn()) return; way = null; keep({ funnel: port }); await a.turnOff(); }
  const open = l => ports.find(p => l.ports[p].funnel);
  // cut: no phone gets through. A look that got no answer in time says nothing about that.
  const tell = (why, port) => { if (why !== "slow") cut = !!why; if (way?.why !== why || way.port !== port) { way = { why, port }; changed(); } };
  async function look1() {
    const g = a.gate.state(), on = () => !closed && isOn() && now() < g.until, there = l => ports.filter(p => l.ports[p].here); if (!on()) return;
    let l = await lines(run, ports, g.host); if (!on()) return; if (!l.why && open(l)) return shut(open(l)); const s = l.why ? l : await look(run); if (!on()) return;
    if (s.why || s.host !== g.host) return tell(s.why || "lines"); keep({ ports: all(own.ports, there(l)), back: false }); const missing = ports.filter(p => !l.ports[p].here && ["none", "ours"].includes(l.ports[p].line));
    if (missing.length) {
      tell("lines"); keep({ ports: all(own.ports, missing) }); let why = ""; for (const p of missing) { if (!on()) return; if ((why = await put(run, p))) break; } if (!on()) return;
      l = await lines(run, ports, g.host); if (!on()) return; if (!l.why && open(l)) return shut(open(l)); if (why || l.why) return tell(why || l.why);
    }
    const other = ports.find(p => ["other", "changed"].includes(l.ports[p].line)); tell(other ? "foreign" : there(l).length === ports.length ? "" : "lines", other);
  }
  // now: also when another look is on its way, which may have begun before
  function mind(now) { if (closed || !begun || !isOn() || (minding && !now)) return; minding = true; watched = steady(); alone(look1).catch(() => {}).finally(() => { minding = false; }); }
  const minute = setInterval(() => { settle(); mind(); }, P.again); minute.unref?.();

  // ---- the trip: from the press to the code ----
  const step = (t, more) => { if (trip !== t) return; Object.assign(t, more); changed(); };
  const front = t => t.seen === "front" && steady() - t.beat < P.lease;
  // A phone that was accepted goes on to the finger, also when the panel is closed.
  function end(t = trip) { if (!t || trip !== t) return; trip = null; clearInterval(t.clock); t.wake?.(); const p = a.state().pairing; if (p && !["enrol", "done"].includes(p.stage)) a.unpair(); changed(); }
  // ms: how long, or null: until somebody presses. Nothing is looked at while the window is not in front.
  const wait = (t, ms) => new Promise(go => { const from = steady(), clock = setInterval(() => { if (trip !== t || (ms !== null && steady() - from >= ms && front(t))) t.wake?.(); }, Math.min(250, ms ?? 250)); t.wake = () => { clearInterval(clock); t.wake = null; go(); }; });

  // What Tailscale lacks, seen without changing anything: these are looked at again by themselves.
  async function lacks(t) {
    const s = await look(run); if (s.why) return s; const l = await lines(run, ports, s.host); if (l.why) return l;
    const wide = open(l); if (wide) { await shut(wide); return { why: "funnel", port: wide }; } for (const p of ports) if (["other", "changed"].includes(l.ports[p].line)) return { why: "foreign", port: p };
    if (t?.pair && !t.anyway && !s.phone) return { why: "phone" }; return { why: "", host: s.host, there: ports.every(p => l.ports[p].here), ports: l.ports };
  }
  // The gate, and then the lines. What this trip has begun and cannot finish is undone before anything is said.
  const raise = t => alone(async () => {
    const s = await lacks(t); if (trip !== t) return null; if (s.why) return s; step(t, { step: "opening", why: "" });
    let { day } = t; const was = said, stop = () => (isOn() && said === was ? a.turnOff() : null); /* the last press counts: what a person turned on meanwhile stays */ const g = a.gate.state(), mine = !(g.on && g.host === hostOf(s.host)); if (mine) {
      if (g.on) { day = g.stays ? dayOf(g.until) : null; await a.turnOff(); if (trip !== t) return null; } // it was on under another name
      const w = await a.turnOn({ host: s.host, day }); if (trip !== t) { if (!w) await stop(); return null; } if (w && w !== "on") return { why: w === "off" ? "failed" : w, press: true };
    }
    const made = []; let why = keep({ ports: all(ports) }) ? "" : "disk"; if (!why) for (const p of ports) { if (s.ports[p].here) continue; made.push(p); why = await put(run, p); if (trip !== t || why) break; }
    if (trip !== t) { if (mine) await stop(); return null; } // given up half way: then it is off
    const after = why ? null : await lines(run, ports, s.host); if (after) why = after.why || (open(after) ? "funnel" : ports.every(p => after.ports[p].here) ? "" : "failed");
    if (!why && isOn()) { keep({ back: false, funnel: 0 }); tell(""); return { why: "" }; }
    if (!mine && why === "funnel") await shut(open(after)); if (mine) await stop(); if (!isOn()) await tidy(own.ports).catch(problem); else if (made.length) await tidy(made).catch(problem); return { why: why || "failed", press: !["https", "install"].includes(why) };
  });
  async function walk(t) {
    while (trip === t) {
      if (t.step !== "missing") step(t, { step: "looking" }); const s = await raise(t); if (trip !== t || !s) return;
      if (s.why) { step(t, { step: "missing", why: s.why, port: s.port, press: !!s.press }); await wait(t, s.press ? null : P.look); if (s.press && trip === t) step(t, { step: "looking", why: "" }); continue; }
      const { address } = a.state(); if (t.ready !== address) {
        step(t, { step: "preparing", why: "" }); const until = steady() + P.first; let there = false;
        while (trip === t && !(there = await answers(address, P.try)) && steady() < until) await new Promise(y => setTimeout(y, P.pause)); if (trip !== t) return; if (!isOn()) return end(t);
        if (!there) { step(t, { step: "missing", why: "address", press: true }); await wait(t, null); if (trip === t) step(t, { step: "looking", why: "" }); continue; }
        t.ready = address; t.square = square(address);
      }
      if (!t.pair) return end(t); step(t, { step: "ready", why: "" }); fresh(t);
      // Tailscale may go away meanwhile, and then the square leads nowhere
      while (trip === t) { await wait(t, P.watch); if (trip !== t) return; const s = await lacks({}).catch(() => ({ why: "asleep" })); if (trip !== t) return; if ((s.why || !s.there) && !["asks", "enrol", "done"].includes(a.state().pairing?.stage)) { if (a.state().pairing) a.unpair(); break; } }
    }
  }
  // held: the last one ended in a way that a person has to look at first (too many wrong codes, a no, nobody who answered), so only a press makes another.
  function fresh(t, pressed = false) {
    if (trip !== t || t.step !== "ready" || (t.held && !pressed)) return; t.held = false; if (!front(t)) { step(t, { due: true }); return; } t.due = false;
    if (a.wrongs() - t.since >= WRONG) { t.held = true; a.tooMany(); return; } const w = a.pair({ say: t.say, phrase: t.phrase }); t.held = w === "hour"; t.due = false; if (t.held) return; /* the gate says "changed" while the one of before still stands here */ if (w) step(t, { step: "missing", why: w, press: true });
  }
  // Something has changed at the gate.
  function heard() {
    const on = isOn(), came = on && !wasOn; wasOn = on; if (came) chose(); settle(); if (came) { way = null; cut = false; mind(true); } const t = trip; if (!t || t.step !== "ready") return; if (!isOn()) return end(t); const p = a.state().pairing; if (p?.stage === "code" && a.wrongs() - t.since >= WRONG) { t.held = true; a.tooMany(); return; }
    if (p?.stage === "over" && p.why === "late" && p.from === "code") { if (!t.due) { t.due = true; queueMicrotask(() => { if (t.due) fresh(t); }); } } else if (["over", "done"].includes(p?.stage)) t.held = true;
  }
  // "front": the window is in front and the panel open. "behind": it can be seen, but another one is in front: the code that is there stays until it is over. "hidden": nobody sees it, and there is no code.
  function here(how) {
    const t = trip; if (!t) { if (how !== "hidden" && steady() - watched >= P.watch) { watched = steady(); mind(); if (a.gate.state().last) seek(); } return; } const was = t.seen; t.beat = steady(); t.seen = ["front", "behind"].includes(how) ? how : "hidden";
    if (t.seen === "hidden" && t.step === "ready" && a.state().pairing?.stage === "code") { t.due = true; a.unpair(); } else if (t.seen === "front" && t.due) fresh(t); else if (was !== t.seen) changed();
  }

  return {
    ...a, here,
    // The press. pair: also let a phone in; without it only the way is made, for the devices that are there. day: null for today only.
    begin({ pair = true, say = true, phrase = false, day = null } = {}) {
      if (trip) return ""; const s = a.state(); if (s.problem) return "devices"; if (pair && s.devices.length >= MOST) return "many"; if (s.pairing) a.unpair(); stuck = "";
      const t = trip = { pair: !!pair, say: !!say, phrase: !!phrase, day, step: "looking", why: "", seen: "front", beat: steady(), since: a.wrongs() };
      // A window that says nothing any more is not in front, whatever it said last.
      t.clock = setInterval(() => { if (t.seen !== "hidden" && steady() - t.beat >= P.lease) here("hidden"); }, Math.min(1000, P.lease / 3)); t.clock.unref?.();
      changed(); walk(t).catch(e => { problem(e); if (trip === t) { step(t, { step: "missing", why: "failed", press: true }); wait(t, null).then(() => { if (trip === t) walk(t).catch(problem); }); } }); return "";
    },
    again() { trip?.wake?.(); }, anyway() { if (trip?.why === "phone") { trip.anyway = true; trip.wake?.(); } }, leave: () => end(),
    // Another code, because a person pressed: the count of wrong ones begins again.
    another() { const t = trip; if (!t || t.step !== "ready" || ["asks", "enrol"].includes(a.state().pairing?.stage)) return; t.since = a.wrongs(); t.beat = steady(); t.seen = "front"; fresh(t, true); },
    answer(id, yes) { const done = a.answer(id, yes); if (done && yes !== true && trip) trip.held = true; return done; },
    unpair() { end(); a.unpair(); },
    async turnOn(o) { end(); said++; const w = await a.turnOn(o); if (!w && isOn()) keep({ funnel: 0 }); return w; }, // by hand, with the name that the person gives; the lines come with the look
    async turnOff() { end(); said++; const w = await a.turnOff(); settle(); seek(); return w; },
    release: () => settle(), // once more, now
    take() { keep({ ports: all(own.ports, loose) }); loose = []; settle(); seek(); }, // the person says that these are to go too
    calm() { keep({ funnel: 0 }); changed(); }, // the person has read why it was turned off
    async resume() { try { return await a.resume(); } finally { begun = true; load(); wasOn = isOn(); chose(); settle(); mind(true); if (a.gate.state().last) seek(); changed(); } },
    close() { closed = true; end(); clearInterval(minute); a.close(); },
    // The app quits: the gate closes now. What was for today only takes its lines along; a promise when that has to be waited for, ms at most. With a date
    // they stay, so that a restart works while nobody is there.
    quit(ms = 2000) {
      if (closed) return null; const s = a.gate.state(), stay = s.on && s.stays, ends = steady() + ms, left = () => ends - steady(); if (begun && !stay && own.ports.length && waits()) keep({ back: true }); this.close(); if (!begun || stay || !own.ports.length) return null;
      const quick = (args, most) => run(args, Math.max(1, Math.min(most, left()))); return Promise.race([chain.then(() => (left() > 0 ? tidy(own.ports, () => left() > 0, quick) : null)).catch(problem), new Promise(y => setTimeout(y, ms))]);
    },
    sign: () => { const s = a.sign(); return s && { ...s, cut }; },
    // Why it is closed although it was chosen, for the signs outside the panel: "funnel", "waits", or null.
    shut: () => { const s = a.gate.state(); return s.on ? null : own.funnel ? "funnel" : s.waiting && s.waiting.why !== "over" ? "waits" : null; },
    idle: () => chain, // for tests: all commands that were begun are through
    state() {
      const t = trip; return { ...a.state(), way: isOn() ? way : null, cut: isOn() && cut, loose: !isOn() && !waits() && loose.length > 0, stuck, funnel: isOn() ? 0 : own.funnel, taken: !!waits() && own.back && !own.ports.length, chosen: untilOf(own.day, now()) ? own.day : "", linux: process.platform === "linux", typed: TYPED, shop: SHOP,
        trip: t && { step: t.step, why: t.why, port: t.port, press: t.press, pair: t.pair, say: t.say, phrase: t.phrase, due: !!t.due, square: t.step === "ready" ? t.square : null } };
    },
  };
}
