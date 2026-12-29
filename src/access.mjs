// "Acesso de fora", as the person at the PC has it: on and off, until when, pairing, devices and log. The gate
// (gate/README.md) does the work; here stands what is decided about it. Nothing in here can be asked from afar.
//   - It is off as it comes. On means today only, and it ends when Lume or the PC is closed.
//   - "Until a date, also after a restart" is a choice of its own. The gate keeps it, sealed among the devices, and opens by itself at the start.
//   - While its port is taken or the clock is wrong it is closed, says why, and comes back by itself.
import diagnostics from "node:diagnostics_channel";
import fs from "node:fs";
import { openGate } from "./gate/gate.mjs";

const DAY = 864e5, CALM = 450, FRESH_CODE = 2 * 60e3, ENROL = 5 * 60e3, HOUR = 60 * 60e3, WRONG = 5, WRONG_HOUR = 20;
export const PORTS = [47610, 47611], MOST_DAYS = 13; // the gate takes 14 days at most, and the last day counts whole
const NAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2,}ts\.net$/;

// The name of the PC as a person may give it: the whole address is fine too.
export const hostOf = s => String(s ?? "").trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/:?#].*$/s, "").replace(/\.+$/, "");
const endOfDay = (now, days) => { const d = new Date(now); d.setHours(23, 59, 59, 999); d.setDate(d.getDate() + days); return d.getTime(); };
// "2027-01-02" -> the end of that day here, or null when it is no day from today on, or too far.
export function untilOf(day, now) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(day); if (!m) return null;
  const d = new Date(+m[1], m[2] - 1, +m[3], 23, 59, 59, 999); if (d.getMonth() !== m[2] - 1) return null;
  return d.getTime() > now && d.getTime() <= endOfDay(now, MOST_DAYS) ? d.getTime() : null;
}

// What the person types for Tailscale when they do it by hand. Lume itself runs the same (tailscale.mjs), after a press.
export const commands = ports => ({ on: ports.map(p => `tailscale serve --bg --https=${p} http://127.0.0.1:${p}`), off: ports.map(p => `tailscale serve --https=${p} off`) });

// file: the list of devices. seal, unseal: the encryption of Windows for this user. files, serve: see client.mjs.
// calls(gate): the calls of the app. changed(): what stands here is another now. localhost: only in a test.
// mark: a second file, elsewhere on the disk, that tells an older list of devices from the last one (gate/README.md).
export function openAccess({ file, mark, seal, unseal, ports = PORTS, files, serve, calls, changed, problem = () => {}, localhost = false, now = Date.now, run, again, tick }) {
  const gate = openGate({ app: "lume", file, mark, seal, unseal, port: ports[0], levels: ["read", "say"], passkeyOnly: [], stay: true, now, run, again, tick }); // run, again, tick: only for tests
  gate.files(files); gate.pages({ port: ports[1], serve }); calls(gate);
  // A file in which an older Lume kept the choice: it is never read, and goes when it can.
  try { fs.rmSync(`${file}.escolha`, { force: true }); } catch (e) { problem(e); }
  let pairing = null, clock = null;

  // ---- wrong codes, counted here and not from the log, in which strangers can push lines together or out ----
  // Each answer to a code that was typed is seen as the web server of this program gives it. One that was cut off before its answer counts as wrong.
  const steady = run ?? (() => performance.now()), tried = []; let wrongs = 0;
  const typed = ({ request, response, socket }) => {
    const { origin } = gate.state(); if (!origin || socket.localPort !== Number(new URL(origin).port) || request.method !== "POST" || request.url.split("?")[0] !== "/gate/pair") return;
    response.once("close", () => { if (response.headersSent ? [401, 429].includes(response.statusCode) : request.complete) { wrongs++; tried.push(steady()); if (tried.length > WRONG_HOUR) tried.shift(); moved(); } });
  };
  diagnostics.subscribe("http.server.request.start", typed);
  const stopped = (why, until) => { pairing = null; gate.unpair(); step({ stage: "over", why, until }); };
  // When the next code may be made: 0, or a time on the clock, after twenty wrong ones within an hour, whoever pressed meanwhile.
  const rest = () => { const left = tried.length < WRONG_HOUR ? 0 : tried[0] + HOUR - steady(); return left > 0 ? now() + left : 0; };

  // ---- pairing, step by step: code -> asks -> enrol -> done, or over ----
  const step = p => { pairing = p; clearTimeout(clock); if (p?.until) { clock = setTimeout(moved, Math.max(0, p.until - now()) + 50); clock.unref(); } changed(); };
  function moved() {
    if (!pairing) return changed(); const { stage, until, known, since } = pairing;
    if (stage === "enrol") { const d = gate.devices().find(d => !known.includes(d.id)); if (d) return step({ stage: "done", name: d.name }); }
    if (!["code", "asks", "enrol"].includes(stage)) return changed();
    if (!gate.state().on) return step(null);
    if (stage === "code" && wrongs - pairing.from >= WRONG) return stopped("codes");
    if (stage === "code" && gate.log(20).some(l => l.what === "pair" && l.result === "too many wrong codes" && Date.parse(l.at) >= since)) return step({ stage: "over", why: "codes" });
    if (now() >= until) return step({ stage: "over", why: "late", from: stage });
    changed();
  }
  gate.on("change", moved); gate.on("problem", problem);
  gate.on("asks", ({ id, name, words }) => { if (pairing?.stage === "code") step({ ...pairing, stage: "asks", code: undefined, id, name, words, at: now(), until: now() + FRESH_CODE }); });

  // ---- on and off ----
  // host: the name of the PC. day: null for today only, or "2027-01-02", and then it comes back after a restart too.
  // Gives "" or one word that says what is wrong: host, day, devices, port, start, disk; what was chosen before still stands then. "off": it was turned off meanwhile.
  async function turnOn({ host, day = null }) {
    host = hostOf(host); if (!(NAME.test(host) || (localhost && host === "localhost"))) return "host";
    const again = day !== null, until = again ? Math.min(untilOf(day, now()) ?? 0, now() + 14 * DAY) : endOfDay(now(), 0); if (!until) return "day"; // the clock may be put back once within these days
    if (gate.state().on) return "on"; if (gate.state().problem) return "devices";
    try { await gate.start({ host, until, wait: again }); } catch (e) { if (/turned off meanwhile/.test(e.message)) return "off"; problem(e); return e.code === "EADDRINUSE" || e.code === "EACCES" ? "port" : e.syscall === "listen" ? "start" : "disk"; }
    changed(); return "";
  }
  // Everybody is out before anything is written, so a full disk does not keep it on. "disk": it is off, and the gate still tries to write that.
  async function turnOff() { await gate.stop(); return gate.state().unsaved ? "disk" : ""; }
  // At the start of the app, once, whatever state() says: from then on the gate opens by itself what was chosen until a date. Nothing that
  // cannot be read turns it off.
  const resume = () => gate.resume();
  // The app quits. All of it is done when this returns: nothing has to be waited for.
  const close = () => { clearTimeout(clock); diagnostics.unsubscribe("http.server.request.start", typed); gate.close().catch(problem); };

  const levels = say => (say ? ["read", "say"] : ["read"]);
  return {
    gate, turnOn, turnOff, resume, close,
    pair({ say, phrase }) {
      if (rest()) { stopped("hour", rest()); return "hour"; } const known = gate.devices().map(d => d.id), since = now();
      try { const { code, until } = gate.pair({ levels: levels(say === true), phrase: phrase === true }); step({ stage: "code", code, until, known, since, from: wrongs, phrase: phrase === true }); return ""; } catch (e) { problem(e); return gate.state().on ? "many" : "off"; }
    },
    // A yes that comes right after the question was drawn was meant for something else.
    answer(id, yes) {
      if (pairing?.stage !== "asks" || pairing.id !== id || (yes === true && now() - pairing.at < CALM)) return false; const p = pairing;
      pairing = yes === true ? { stage: "enrol", name: p.name, known: p.known, until: now() + ENROL, phrase: p.phrase } : null;
      if (!gate.answer(id, yes === true)) step({ stage: "over", why: "late" }); else step(pairing); return true;
    },
    // How many wrong codes there were since Lume opened: a code that is made anew by itself begins no new count.
    wrongs: () => wrongs,
    tooMany: () => stopped("codes"),
    unpair() { pairing = null; gate.unpair(); step(null); },
    // A right that goes and a device that goes are gone at once, also when the disk refuses to write it: state().unsaved. A right more is only given once it is written, or it throws.
    allow: (id, say) => gate.setLevels(id, levels(say === true)),
    remove(id) { if (pairing?.stage === "done") pairing = null; return gate.remove(id); }, unblock: id => gate.unblock(id),
    // "" or "disk", and then nothing has changed. A list that opens is never thrown away.
    reset() { if (!gate.state().problem) return ""; try { gate.reset(); return ""; } catch (e) { problem(e); return "disk"; } },
    reopen: () => gate.reopen(),
    // Another folder is open now: what the devices have on the screen is of the one before.
    other() { gate.endAll(); },
    said: () => gate.push("changed", null, { level: "read" }),
    sign: () => { const { on, until, stays } = gate.state(); return on ? { until, again: stays } : null; },
    state() {
      const s = gate.state(), there = new Set(gate.sessions().filter(x => x.there).map(x => x.device)), { stage, code, words, id, name, until, why, from, phrase } = pairing || {};
      return { on: s.on, since: s.since, until: s.until, again: s.on && s.stays, host: s.host || s.last || "", address: s.origin, problem: !!s.problem, older: s.older, gone: s.gone, renewed: s.renewed, unread: s.unread, unsaved: s.unsaved, waiting: s.waiting && { ...s.waiting, again: s.stays }, days: MOST_DAYS,
        pairing: pairing && { stage, code, words, id, name, until, why, from, phrase },
        devices: gate.devices().map(d => ({ id: d.id, name: d.name, say: d.levels.includes("say"), how: d.how, since: d.since, last: d.last, blocked: d.blocked, there: there.has(d.id) })),
        log: gate.log(60).reverse(), commands: commands(ports) };
    },
  };
}
