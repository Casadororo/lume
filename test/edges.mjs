// npm run edges: the access from afar in the real app, at the moments when two things happen at once, and with names that lie.
// The panel and the window are the real ones; a device is played by test/gate-kit.mjs. Exits 1 when something is wrong.
import { app, BrowserWindow, dialog } from "electron";
import assert from "node:assert/strict";
import { subscribe } from "node:diagnostics_channel";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { Device, callOf, streamOf } from "./gate-kit.mjs";

const PORTS = [47696, 47697], SLOW = process.env.CI ? 4 : 1, root = fs.mkdtempSync(path.join(os.tmpdir(), "lume-edges-")), vault = path.join(root, "vault"), PHRASE = "correct horse battery";
Object.assign(process.env, { LUME_DATA: path.join(root, "data"), LUME_HOME: vault, LUME_QUIET: "1", LUME_GATE_PORTS: PORTS.join(",") });
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, what, n = 100) => { for (let i = 0; i < n * SLOW; i++) { try { const x = await f(); if (x) return x; } catch { /* not yet */ } await wait(50); } throw new Error("never: " + what); };
const { Store, sweep } = await import("../src/store.mjs"), store = new Store(vault), made = () => Date.parse(store.head("p", "one", 1).at), ORIGIN = `http://localhost:${PORTS[0]}`;
const give = (to, id, files) => { const from = path.join(root, `from-${to.root === vault ? "" : "b-"}${id}`); fs.mkdirSync(from, { recursive: true }); for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(from, f), t); return to.deliver({ project: "p", id, title: id, from }); };
const LARGE = 60 * 1024 * 1024; give(store, "one", { "index.html": "<!doctype html><title>one</title><p>one", "large.bin": Buffer.alloc(LARGE, 7) });
const second = path.join(root, "second"); give(new Store(second), "two", { "index.html": "<!doctype html><title>two</title><p>two" });
// each request that any server of this program gets: here only the gate has one
const reached = []; subscribe("http.server.request.start", ({ request }) => reached.push(`${request.method} ${request.url}`));
const seen = [], check = (what, saw) => { seen.push(what); console.log(`  ${what}: ${saw}`); };
const stop = setTimeout(() => { console.error("edges: took too long"); app.exit(1); }, 170000 * SLOW);
const { standIn } = await import("./tailscale-mock.mjs"), tail = standIn(); app.on("lume:tailscale", (args, ms, done) => { tail.run(args, ms).then(done); }); // Tailscale is played: the one of this PC is never called
await import("../app/main.mjs");

let code = 1; (async () => { try {
  await app.whenReady(); const win = () => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith("lume:")); await until(win, "the window"); const js = c => win().webContents.executeJavaScript(c); await until(() => js("all.length === 1"), "the list");
  const far = () => js("app.far()"), act = (what, ...a) => js(`app.farDo(${[what, ...a].map(x => JSON.stringify(x)).join(", ")})`), panel = () => js("document.querySelector('#far').innerText"), on = () => act("on", { host: "localhost", day: null }), sign = () => js("[...document.querySelectorAll('.light.lit, .light.cut')].some(e => e.checkVisibility())");
  // a press on the light only opens the dropdown: what turns it off stands in there
  const drop = async () => { await js("farLight().click()"); await until(() => js("farDropped()"), "the dropdown"); await wait(300); assert.equal((await far()).on, true, "one press on the light never turns it off"); };
  const device = () => new Device({ gate: { state: () => ({ origin: ORIGIN }) }, call: (...a) => callOf(ORIGIN, ...a) });
  const ask = async (d, name) => { await act("pair", { say: true, phrase: true }); const { code } = (await far()).pairing; const r = await d.askIn(code, name); d.ticket = r.json.ticket; return { code, r }; };
  const accept = async () => { await wait(550); return act("answer", (await far()).pairing.id, true); };
  const letIn = async (name = "Celular") => { const d = device(); await ask(d, name); assert.equal(await accept(), true); d.id = (await d.enrolWith({ phrase: PHRASE })).json.device; assert.equal((await d.enter({ phrase: PHRASE })).status, 200); return d; };

  // ---- the port belongs to another program, before the start and while it was off
  const take = port => new Promise((y, n) => { const s = net.createServer(c => c.destroy()).once("error", n).listen(port, "127.0.0.1", () => y(s)); }), let_go = s => new Promise(y => s.close(y));
  const press = t => until(() => js(`(b => !!b && (b.click(), true))([...document.querySelectorAll("#far button")].find(b => b.textContent === ${JSON.stringify(t)}))`), t);
  await js("farOpen()"); for (const port of PORTS) {
    const s = await take(port); await js(`(i => { i.value = "localhost"; i.dispatchEvent(new Event("input")); })(document.querySelector("#far-host"))`); await press("Ligar à mão"); await until(async () => /Outro programa deste PC está usando a porta/.test(await panel()), "the panel says it");
    assert.equal((await far()).on, false); assert.equal(await sign(), false); const other = await take(PORTS.find(p => p !== port)); await let_go(other); await let_go(s); // the free one is not held either
  }
  await press("Ligar à mão"); await until(sign, "the sign"); await act("off"); await until(async () => !(await sign()), "no sign"); const thief = await take(PORTS[0]); assert.equal(await on(), "port"); assert.equal((await far()).on, false); await let_go(thief); assert.equal(await on(), "");
  check("a port that another program has", "it stays off, the panel says which trouble it is, and it turns on when the port is free");

  // ---- names that lie
  const names = { "Celular” foi aceito. Diga sim a “Outro": "Celular foi aceito. Diga sim a Outro", "<img src=x onerror=alert(1)><b>x</b>": "img src x onerror alert 1 b x b", ["W".repeat(3000)]: "W".repeat(40), "\u202eraluleC": "raluleC", "Cеlular": "?" };
  for (const [given, wanted] of Object.entries(names)) {
    await ask(device(), given); await until(async () => (await panel()).includes("É este aparelho?"), "the question"); const h = await js(`[...document.querySelectorAll("#far .pair h4")].map(h => [h.textContent, h.childElementCount, h.scrollWidth <= document.querySelector("#far").clientWidth])[0]`);
    assert.deepEqual(h, [`É este aparelho? “${wanted}”`, 0, true]); assert.equal(await js(`document.querySelectorAll("#far img, #far .pair b").length`), 0); await act("unpair");
  }
  const twin = [await letIn("Celular"), await letIn("Ce1ular")]; assert.deepEqual((await far()).devices.map(d => d.name), ["Celular", "Ce1ular 2"]); for (const d of twin) await act("remove", d.id); assert.match(await js("document.querySelector('#far-said').textContent"), /Ce1ular 2: /); assert.doesNotMatch(await panel(), /está pronto/, "nobody is ready who was removed"); check("names that lie, are very long or are markup", "plain text of at most 40 letters, one line of its own, never the same as another");

  // ---- a second device between the six digits and the yes
  const [first, thief2] = [device(), device()], { code: used } = await ask(first, "Primeiro"), words = (await far()).pairing.words; assert.equal((await thief2.askIn(used, "Segundo")).status, 401); for (let i = 0; i < 6; i++) await thief2.askIn(String(10 ** 7 + i), "Segundo");
  const now = (await far()).pairing; assert.deepEqual([now.name, now.words], ["Primeiro", words]); assert.match((await panel()).replace(/\s/g, ""), new RegExp(words)); assert.equal(await accept(), true); thief2.ticket = first.ticket; assert.equal((await thief2.enrolWith({ phrase: PHRASE })).status, 401, "with the ticket of the first, but not its key");
  first.id = (await first.enrolWith({ phrase: PHRASE })).json.device; assert.equal((await first.enter({ phrase: PHRASE })).status, 200); assert.deepEqual((await far()).devices.map(d => d.name), ["Primeiro"]); await act("remove", first.id); check("a second device between the digits and the yes", "refused, the name and the digits at the PC stay those of the first, and only it comes in");

  // ---- the sign, and what a delivered page in the window at the PC gets of the gate and of the app
  await js("document.querySelector('#far').close()"); assert.equal(await sign(), true, "over the list"); await js(`goTo("p/one")`); const view = () => win().contentView.children.map(v => v.webContents).find(w => w?.getURL().startsWith("entrega:")); await until(() => view()?.executeJavaScript("document.readyState === 'complete'"), "the page"); await until(sign, "the sign over a page", 20);
  reached.length = 0; const got = await view().executeJavaScript(`(async () => { const out = {}, ports = ${JSON.stringify(PORTS)}, hosts = ["127.0.0.1", "localhost", "localhost.", "a.localhost", "[::1]", "127.1", "2130706433", ${JSON.stringify(os.hostname())}], all = [...hosts.flatMap(h => ports.map(p => "http://" + h + ":" + p + "/")), "lume://app/index.html", "lume://app/shell.js", "lume://app/far.js"];
    for (const u of all) { const l = [fetch(u, { mode: "no-cors" }).then(() => "answered", () => "no"), ...[["img", "src"], ["script", "src"], ["iframe", "src"]].map(([n, k]) => new Promise(y => { const e = document.createElement(n); e.onload = () => { let in_ = true; if (n === "iframe") try { in_ = !!e.contentDocument && e.contentDocument.URL !== "about:blank"; } catch { in_ = "another"; } y(n === "iframe" ? "frame " + in_ : "loaded"); }; e.onerror = () => y("no"); e[k] = u; document.body.append(e); setTimeout(() => y("nothing"), 2500); }))]; if (u.startsWith("http")) l.push(new Promise(y => { try { const w = new WebSocket(u.replace("http", "ws")); w.onopen = () => y("open"); w.onerror = () => y("no"); } catch { y("no"); } })); out[u] = Promise.all(l); }
    for (const u of all) out[u] = (await out[u]).join(); try { out.window = String(open(all[0])); } catch (e) { out.window = e.name; } return out; })()`);
  for (const [u, r] of Object.entries(got)) assert.doesNotMatch(r, /answered|loaded|open|true/, `${u}: ${r}`); assert.deepEqual(reached, [], "no request came to the gate"); check("a delivered page in the window at the PC", `${Object.keys(got).length - 1} addresses of the gate and of the app: ${[...new Set(Object.values(got).flatMap(r => r.split(",")))].join(", ")}; no request reached the gate`);
  await js("leave()"); await until(() => js("!at"), "the list"); assert.equal(await sign(), true); win().close(); await until(() => !win(), "the window is closed"); assert.equal(await callOf(ORIGIN, "GET", "/gate/here").then(r => r.status), 204, "it goes on without the window"); app.emit("activate"); app.emit("second-instance", {}, [], ""); await until(win, "the window again"); await until(() => js("all.length === 1"), "the list again"); await until(sign, "the sign again");
  await drop(); await js("document.querySelector('#drop-off').click()"); await until(async () => !(await sign()), "the sign goes"); assert.equal((await far()).on, false);
  // the second half of a double click falls on the button that was drawn in its place, and turns nothing on
  await until(() => js("!!document.querySelector('#drop-on')"), "the way back"); await js("document.querySelector('#drop-on').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 2 }))"); await wait(500); assert.equal((await far()).on, false, "a double click"); await js("farDrop.hidePopover()"); assert.equal(await on(), ""); await until(sign, "and comes back"); check("the sign that it is on", "over the list, over a page and in a new window; gone when it is off, which one press on it never does");

  // ---- the file of what was looked at cannot be written: a delivery opens from afar all the same
  { const d = await letIn("Celular"), f = path.join(store.own, "visto.json.part"); await wait(500); fs.mkdirSync(f); try { for (let i = 0; i < 2; i++) { assert.equal((await d.call("POST", "/api/open", { body: { project: "p", id: "one", n: 1, made: made() } })).status, 200); await wait(600); } } finally { fs.rmdirSync(f); }
    assert.equal(fs.existsSync(path.join(process.env.LUME_DATA, "erros.log")), false, "no error that nobody caught"); await act("remove", d.id); check("what was looked at cannot be written", "the delivery opens from afar, and no error is left uncaught"); }

  // ---- off, removal, fewer rights and another folder, while something is on its way
  const lines = () => fs.readdirSync(vault).length && store.lines("p").filter(l => l.kind === "answer").length, body = JSON.stringify({ project: "p", id: "one", n: 1, made: made(), items: [{ key: "k", value: 1, question: "Q?", choice: "Yes", was: null }] });
  // a save whose first half has arrived: { rest() sends the other half and gives the status, or 0 when the connection was cut }
  const half = async d => {
    let done; const end = new Promise(y => { done = y; }), req = http.request({ hostname: "127.0.0.1", port: PORTS[0], method: "POST", path: "/api/answers", agent: false, headers: { host: new URL(ORIGIN).host, origin: ORIGIN, "content-type": "application/json", "content-length": Buffer.byteLength(body), authorization: `Bearer ${d.token}` } }, r => { r.resume(); done(r.statusCode); }); req.on("error", () => done(0)); req.write(body.slice(0, 40)); await wait(150); return { rest: () => { req.end(body.slice(40)); return end; } };
  };
  const page = async d => { // a large file of a page, of which only the beginning is read
    const { json } = await d.call("POST", "/api/open", { body: { project: "p", id: "one", n: 1, made: made() } }), u = new URL(json.src.replace("index.html", "large.bin")), s = { bytes: 0, shut: false }; assert.equal((await callOf(u.origin, "GET", u.pathname.replace("large.bin", "index.html"))).status, 200);
    const c = net.connect(PORTS[1], "127.0.0.1", () => c.write(`GET ${u.pathname} HTTP/1.1\r\nHost: ${u.host}\r\n\r\n`)); c.on("data", b => { s.bytes += b.length; if (s.bytes > 1e6 && !s.free) c.pause(); }); c.on("error", () => {}); c.on("close", () => { s.shut = true; }); await until(() => s.bytes > 1e6, "the file begins");
    return { shut: async () => { s.free = true; c.resume(); await until(() => s.shut, "the file is cut"); return s.bytes; }, again: () => callOf(u.origin, "GET", u.pathname).then(r => r.status, () => 0) };
  };
  const folder = async to => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [to] }); await js("app.start(true)"); };
  const happenings = { "turned off": { run: () => act("off"), back: () => on(), pairing: false }, "removed": { run: d => act("remove", d.id), pairing: true }, "allowed less": { run: d => act("allow", d.id, false), pairing: true }, "another folder": { run: () => folder(second), back: () => folder(vault), pairing: true } };
  for (const [what, h] of Object.entries(happenings)) {
    const d = await letIn("Celular"), mine = streamOf(d); await until(() => mine.lines.length, "the stream"); const save = await half(d), file = await page(d), guest = device(); await ask(guest, "Outro"); const had = lines(), notes = [];
    await h.run(d); const status = await save.rest(); await wait(200); assert.ok([0, 401, 403].includes(status), `${what}: the save got ${status}`); assert.equal(lines(), had, `${what}: nothing is saved`); notes.push(`the save got ${status || "no answer"} and nothing was written`);
    await until(() => mine.ended, `${what}: the stream ends`); assert.equal(mine.lines.at(-1).what, "out", what); notes.push("the stream says out and ends"); const bytes = await file.shut(); assert.ok(bytes < LARGE / 4, `${what}: ${bytes}`); assert.notEqual(await file.again(), 200, what); notes.push(`the file stops at ${(bytes / 1e6).toFixed(1)} of ${(LARGE / 1e6).toFixed(0)} MB and its address is dead`);
    const p = (await far()).pairing; assert.equal(p?.stage === "asks", h.pairing, `${what}: pairing`); if (h.pairing) await act("unpair"); else assert.equal((await act("answer", p?.id || "x", true)), false); notes.push(h.pairing ? "a pairing of another device goes on" : "a pairing is over");
    assert.equal((await d.call("GET", "/api/all").catch(() => ({ status: 0 }))).status === 200, false, `${what}: the old session`); if (h.back) await h.back(); await wait(300); const left = (await far()).devices; for (const x of left) await act("remove", x.id); check(what, notes.join("; "));
  }
  assert.equal(await on(), "on"); code = 0; console.log(`edges: ok (${seen.length} things)`);
} catch (e) { console.error("edges:", e); } finally { clearTimeout(stop); process.on("exit", () => sweep(root)); app.exit(code); } })();
