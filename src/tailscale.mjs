// The Tailscale of this PC, as far as Lume needs it: whether it is there, the name of the PC, and two lines of Tailscale Serve, one for each port.
//   - The program is taken from its fixed places, never from PATH, a setting or the environment. It runs without a shell and without a window, and has a limit of time.
//   - These are all the commands there are: status, serve status, and serve on and off for the two ports. There is no funnel.
//   - Of the status only four things leave this file: how it stands, the name of this PC, whether it may have a certificate, and whether a phone is online.
//   - A line that is not exactly the one Lume makes belongs to somebody else and is never changed.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const PLACES = { win32: ["C:\\Program Files\\Tailscale\\tailscale.exe"], linux: ["/usr/bin/tailscale", "/usr/local/bin/tailscale"] }[process.platform] || [];
export const APP = process.platform === "win32" ? "C:\\Program Files\\Tailscale\\tailscale-ipn.exe" : ""; // what the person opens to sign in
const isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };

// run(args, ms) -> { none } without the program, or { ok, late, out, err }. This is the only place that starts it; a test gives another function.
export const program = (args, ms) => new Promise(done => {
  const file = PLACES.find(isFile); if (!file) { done({ none: true }); return; }
  execFile(file, args, { cwd: path.dirname(file), shell: false, windowsHide: true, timeout: ms, killSignal: "SIGKILL", maxBuffer: 32e6, encoding: "utf8" }, (e, out, err) => done({ ok: !e, late: !!e?.killed, out: String(out), err: String(err) }));
});

export const onArgs = port => ["serve", "--bg", `--https=${port}`, `http://127.0.0.1:${port}`], offArgs = port => ["serve", `--https=${port}`, "off"];
const read = text => { try { const v = JSON.parse(text); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { return null; } }, of = v => (v && typeof v === "object" ? v : {});

// -> { why, host, phone }. why: "" when all is there, or "install", "asleep", "login", "https", "slow".
export async function look(run) {
  const r = await run(["status", "--json"], 10000); if (r.none) return { why: "install" }; const s = read(r.out); if (!s) return { why: r.late ? "slow" : "asleep" };
  if (["NeedsLogin", "NeedsMachineAuth"].includes(s.BackendState)) return { why: "login" }; if (s.BackendState !== "Running") return { why: "asleep" };
  const own = String(of(s.Self).DNSName || "").replace(/\.$/, "").toLowerCase(), named = (Array.isArray(s.CertDomains) ? s.CertDomains : []).map(d => String(d).toLowerCase()), host = named.includes(own) ? own : named[0] || "";
  return { why: host ? "" : "https", host: host || own, phone: Object.values(of(s.Peer)).some(p => p?.Online === true && /^(android|ios)$/i.test(p.OS)) };
}

// What stands on each port: -> { why, ports: { 47610: { line: "none" | "ours" | "changed" | "other", here, funnel } } }. here: it is ours, under the name the PC has now.
// changed: it leads to the port of Lume, but not in the form that Lume makes. It is not touched either, and the person is told.
export function linesOf(text, ports, host) {
  const all = read(text); if (!all) return null; const layers = [all, ...Object.values(of(all.Foreground)).map(of)];
  return Object.fromEntries(ports.map(port => {
    const at = key => key.slice(key.lastIndexOf(":") + 1) === String(port), tcp = layers.filter(l => Object.hasOwn(of(l.TCP), port)), webs = layers.flatMap(l => Object.entries(of(l.Web)).filter(([k]) => at(k))), funnel = layers.some(l => Object.entries(of(l.AllowFunnel)).some(([k, v]) => v && at(k)));
    const plain = JSON.stringify({ Handlers: { "/": { Proxy: `http://127.0.0.1:${port}` } } }), ours = tcp.length === 1 && tcp[0] === all && JSON.stringify(all.TCP[port]) === '{"HTTPS":true}' && webs.length > 0 && webs.every(([, v]) => JSON.stringify(v) === plain);
    const leads = new RegExp(`(127\\.0\\.0\\.1|localhost|\\[::1\\]):${port}(?!\\d)`).test(JSON.stringify([webs.map(([, v]) => v), tcp.map(l => l.TCP[port])]));
    return [port, { line: ours ? "ours" : leads ? "changed" : tcp.length || webs.length ? "other" : "none", here: ours && webs.some(([k]) => k.toLowerCase() === `${host}:${port}`), funnel }];
  }));
}
export async function lines(run, ports, host) {
  const r = await run(["serve", "status", "--json"], 10000); if (r.none) return { why: "install" };
  const l = r.ok ? linesOf(r.out, ports, host) : null; return l ? { why: "", ports: l } : { why: r.late ? "slow" : "asleep" };
}

// "" or what went wrong. The program waits for ever when Serve is not allowed in the account yet: then it has said so before its time was over.
export async function put(run, port) {
  const r = await run(onArgs(port), 25000), said = `${r.out} ${r.err}`; if (r.none) return "install"; if (r.ok) return "";
  return /access denied|permission denied|--operator|must be root|access is denied/i.test(said) ? "rights" : /not enabled|enable https|https.*disabled/i.test(said) ? "https" : r.late ? "slow" : "failed";
}
// Takes away the lines that are exactly Lume's, and looks again. go(): asked before each command. -> { why, left }. left: the ports that may still lead to Lume; why: "" or what is in the way.
export async function clear(run, ports, go = () => true) {
  const l = await lines(run, ports); if (l.why) return { why: l.why, left: ports }; const mine = ports.filter(p => l.ports[p].line === "ours");
  for (const p of mine) { if (!go()) return { why: "", left: ports }; await run(offArgs(p), 15000); }
  const after = mine.length ? await lines(run, ports) : l; if (after.why) return { why: after.why, left: ports }; const is = what => ports.filter(p => after.ports[p].line === what), still = is("ours"), changed = is("changed");
  return { why: still.length ? "failed" : changed.length ? "changed" : "", left: [...still, ...changed] };
}
