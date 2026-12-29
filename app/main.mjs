// The app. The window (the shell) shows lists and comments; a delivery runs in a view of its own, in another session,
// sandboxed, on an origin of its own: entrega://v<n>.<delivery>.<project>.vitrine/ (vitrine was the
// name of the app, and what a page kept in its storage hangs on this address). It reaches its own files and the
// internet, never the disk, the shell, another delivery or what listens on this computer and the network around it.
import { app, BrowserWindow, WebContentsView, clipboard, dialog, ipcMain, nativeTheme, net, protocol, safeStorage, session, shell } from "electron";
import fs from "node:fs";
import os from "node:os"; import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { PAGES, openConnect } from "../src/connect.mjs"; import { APP, program } from "../src/tailscale.mjs";
import { RULES } from "../src/agent.mjs";
import { client } from "../src/client.mjs";
import { entry } from "../src/entry.mjs";
import { keyOf, notices, nowsOf, readWords, sawNow } from "../src/notices.mjs";
import { answerCalls } from "../src/remote.mjs";
import { LIMITS, answerOf, asWritten, asked, choiceNow, newest, pageIn, placeOf as spotOf, prose, readable, room, same, sayAnswers, sayChoice, sayComment, sayOnPiece, word } from "../src/say.mjs";
import { Store, chosen, flat, isName } from "../src/store.mjs";
import { beside, choose, data, folder, prefs, setPrefs } from "../src/where.mjs";
import { bell, boot, hushed } from "./bell.mjs";
import { writeCommand } from "./command.mjs";
import { isHere, launch } from "./run.mjs";
import { updates } from "./update.mjs";

const here = path.dirname(fileURLToPath(import.meta.url)), QUIET = !!process.env.LUME_QUIET;
const privileges = { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true };
protocol.registerSchemesAsPrivileged([{ scheme: "lume", privileges }, { scheme: "entrega", privileges }]);
fs.mkdirSync(data(), { recursive: true }); app.setPath("userData", data());
// the appId of package.json: with another one Windows would hold two apps. An app with data of its own, for a test, is another one.
if (process.platform === "win32") app.setAppUserModelId(process.env.LUME_DATA ? "lume.teste" : "vitrine");
if (QUIET) app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion"); // a window outside the screen is still drawn. Linux does not draw one, so there the tests have a screen of their own (see README.md)

const TYPES = { html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json", map: "application/json", txt: "text/plain; charset=utf-8", md: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif", ico: "image/x-icon", woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf", wasm: "application/wasm", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4", mp4: "video/mp4", webm: "video/webm", pdf: "application/pdf", glb: "model/gltf-binary", gltf: "model/gltf+json" };
const type = f => TYPES[path.extname(f).slice(1).toLowerCase()] || "application/octet-stream";
const none = () => new Response("Not here", { status: 404, headers: { "content-type": "text/plain" } });

function send(file, kind, request, headers = {}) {
  let size; try { size = fs.statSync(file).size; } catch { return none(); }
  const base = { "content-type": kind, "accept-ranges": "bytes", "x-content-type-options": "nosniff", ...headers };
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  if (m && (m[1] || m[2])) {
    const from = m[1] ? +m[1] : Math.max(0, size - +m[2]), to = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (from > to) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    return new Response(Readable.toWeb(fs.createReadStream(file, { start: from, end: to })), { status: 206, headers: { ...base, "content-range": `bytes ${from}-${to}/${size}`, "content-length": String(to - from + 1) } });
  }
  return new Response(size ? Readable.toWeb(fs.createReadStream(file)) : null, { headers: { ...base, "content-length": String(size) } });
}

const hostOf = d => `v${d.n}.${d.id}.${d.project}.vitrine`;
const ofHost = h => { const m = /^v(\d+)\.([a-z0-9-]+)\.([a-z0-9-]+)\.vitrine$/.exec(h); return m && { n: +m[1], id: m[2], project: m[3] }; };
const pathOf = url => { try { return decodeURIComponent(url.pathname).replace(/^\/+/, ""); } catch { return ""; } };

function delivered(request) {
  const url = new URL(request.url), d = ofHost(url.hostname); if (!d || !store) return none();
  let p = pathOf(url); if (!p || p.endsWith("/")) p += "index.html";
  const f = store.file(d.project, d.id, d.n, p); return f ? send(f, type(p), request, { "cache-control": "no-cache" }) : none();
}
const SHELL = new Set(["index.html", "shell.js", "shell.css", "main-view.js", "main-view.css", "now.js", "now.css", "seen.js", "seen.css", "far.js", "far.css", "connect.js", "connect.css", "news.js", "news.css", "settings.js", "settings.css", "archivo.woff2", "strip.html", "strip.js", "strip.css", "note.html", "note.js", "sound.wav"]);
function own(request) {
  const url = new URL(request.url), p = pathOf(url), [kind, name, ext, n, ...rest] = p.split("/");
  if (SHELL.has(p)) return send(path.join(here, p), type(p), request, { "cache-control": "no-store" });
  if (p === "icon.svg") return send(path.join(here, "../assets/icon.svg"), type(p), request); // the sign of the app, in "Sobre"
  if (!store) return none();
  try {
    if (kind === "cover") { const f = store.cover(name, ext, +n); return f ? send(f, type(f), request) : none(); }
    if (kind === "shot" && store.shot(name, ext)) return send(store.shot(name, ext), "image/png", request);
    if (kind === "file") { const f = store.file(name, ext, +n, rest.join("/")); return f && type(f).startsWith("image/") ? send(f, type(f), request) : none(); } // the pictures of a main page
    if (kind === "drawn" && isName(name) && isName(ext) && /^\d+$/.test(n)) return send(drawing({ project: name, id: ext, n }), "image/jpeg", request);
  } catch { /* not here */ }
  return none();
}

// The open folder, and in it the last version of each delivery that was opened. seen.main has, for each main page, the word of each piece that was seen (see marksOf);
// seen.now what stood in the page "Agora" of each project when the person last looked (see notices.mjs); seen.words how many of the notices of each project were read; seen.told the last version that rang.
let store = null, seen = {}, watcher = null, soon, lost = "";
// A file that the app writes for itself, beside the deliveries. What the disk refuses is tried again every two seconds, and the app goes on with what it
// has in its memory: a disk that is full, or a program that holds the file, stops no delivery. soon(): at most 200 ms after the first change.
// It is read once, when the folder opens and before any page is there; join() takes in what stood in it. One that cannot be read then is left as it is, and
// until the app ends another file beside it, <name>-<time>.json, takes its place. The next time all that can be read are joined, the older first, and
// written as one, and only then the others go. LUME in a file says when it was written, and which others it holds already, so that a stop half way
// joins nothing twice. A file that can be read and holds no sense is put aside.
const LUME = "@lume", patient = f => { for (let i = 0; ; i++) try { return f(); } catch (e) { if (e.code === "ENOENT") return undefined; if (i === 4) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); } };
const pens = []; function pen(name, about, what, join, then = () => {}) {
  let timer = 0, bad = false, file = name, others = []; const at = f => path.join(store.own, f), beside = new RegExp(`^${name.slice(0, -5)}-\\d+\\.json$`), p = { about, bad: () => bad, soon() { timer ||= setTimeout(p.now, 200); }, last() { if (timer) p.now(); clearTimeout(timer); timer = 0; bad = false; },
    begin() {
      const found = [], shut = [], torn = [], aside = f => { try { patient(() => fs.renameSync(at(f), at(`${f}.ilegivel-${Date.now()}`))); torn.push(f); } catch { shut.push(f); } };
      let names = []; try { names = [name, ...patient(() => fs.readdirSync(store.own)).filter(f => beside.test(f))]; } catch (e) { console.error(`${name}:`, e.message); shut.push(name); }
      for (const f of names) {
        let text, v = null; try { text = patient(() => fs.readFileSync(at(f), "utf8")); } catch (e) { console.error(`${f}:`, e.message); shut.push(f); } if (text === undefined) continue;
        try { v = JSON.parse(text); } catch { /* no sense in it */ } if (!v || typeof v !== "object" || Array.isArray(v)) { aside(f); continue; }
        const { [LUME]: mine, ...rest } = v; found.push({ f, rest, at: Number(mine?.at) || 0, holds: [mine?.holds].flat(), mark: createHash("sha1").update(f + text).digest("hex") });
      }
      const held = new Set(found.flatMap(x => x.holds)); for (const x of found.sort((a, b) => a.at - b.at)) if (!held.has(x.mark)) try { join(x.rest); } catch (e) { console.error(`${x.f}:`, e.message); aside(x.f); }
      const good = found.filter(x => !shut.includes(x.f)); file = !shut.includes(name) ? name : good.at(-1)?.f || `${name.slice(0, -5)}-${Date.now()}.json`; others = good.filter(x => x.f !== file); if (others.length) p.now(); return { shut: !!shut.length, torn: !!torn.length };
    },
    now() {
      clearTimeout(timer); timer = 0; if (!store) return; const had = bad, f = at(file), holds = others.map(x => x.mark);
      try { fs.writeFileSync(`${f}.part`, JSON.stringify({ ...what(), [LUME]: { at: Date.now(), holds } }), { flush: !!holds.length }); fs.renameSync(`${f}.part`, f); bad = false; } catch (e) { if (!had) console.error(`${file}:`, e.message); bad = true; timer = setTimeout(p.now, 2000); }
      if (!bad) others = others.filter(x => { try { fs.rmSync(at(x.f), { force: true }); return false; } catch { return true; } }); if (had !== bad) then();
    } }; pens.push(p); return p;
}
const both = (a, b) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map(k => [k, typeof a[k] === "number" && typeof b[k] === "number" ? Math.max(a[k], b[k]) : [a[k], b[k]].every(x => x && typeof x === "object" && !Array.isArray(x)) ? both(a[k], b[k]) : b[k] ?? a[k]]));
const views = pen("visto.json", "o que você já tinha visto", () => seen, v => { seen = both(seen, v); }), remember = () => { views.now(); count(); };
function use(dir) {
  if (store && path.resolve(dir) === store.root && fs.existsSync(dir)) return true; // it is open already, and what waits in it is read only once
  leave(); for (const p of pens) p.last(); far?.other(); watcher?.close(); watcher = null; seen = {}; store = null; lost = "";
  try { store = new Store(dir); } catch (e) { lost = `${dir}: ${e.message}`; return false; }
  drafts = {}; halves = {}; jots.clear(); const l = pens.map(p => ({ about: p.about, ...p.begin() })); arrived(); const files = k => { const m = l.filter(x => x[k]).map(x => x.about); return m.length > 1 ? `os arquivos com ${m.slice(0, -1).join(", ")} e ${m.at(-1)}` : `o arquivo com ${m[0]}`; };
  if (l.some(x => x.shut)) untold.push(`Não consegui abrir ${files("shut")}. Nada foi apagado, e o que você escrever agora fica guardado. O que estava lá volta quando você fechar o Lume e abrir de novo. Para fechar, clique com o botão direito no ícone ao lado do relógio e escolha Sair.`);
  if (l.some(x => x.torn)) untold.push(`Não deu para entender ${files("torn")}: o conteúdo está estragado. O Lume guardou o que havia ao lado, na pasta .lume das entregas, e começou de novo.`);
  try {
    const gone = () => { watcher?.close(); watcher = null; if (store && !fs.existsSync(store.root)) { leave(); lost = store.root; store = null; } tell("changed"); };
    watcher = fs.watch(store.root, { recursive: true }, () => { clearTimeout(soon); soon = setTimeout(() => { if (store && !fs.existsSync(store.root)) return gone(); tell("changed"); drawCovers(); check(); }, 250); });
    watcher.on("error", gone); // of a folder that went away Windows says an error, and Linux only that something changed
  } catch { /* the list is still read when the window comes back */ }
  try { store.catchUp(); } catch (e) { console.error(e); } drawCovers(); check(); return true;
}
// A folder with other things in it stays as it is: the deliveries get one of their own inside.
const home = dir => (Store.is(dir) || !fs.existsSync(dir) || !fs.readdirSync(dir).length ? dir : path.join(dir, "Lume"));
const usual = () => { const [now, before] = ["Lume", "Vitrine"].map(n => path.join(app.getPath("documents"), n)); return Store.is(before) && !Store.is(now) ? before : now; };

const drawing = d => path.join(store.own, "capas", d.project, `${d.id}-${d.n}.jpg`);

let win, view, now, picked, ready;
// Said in the window, or as soon as there is one.
const untold = []; const trouble = t => { if (win && !win.isDestroyed() && !win.webContents.isLoading()) tell("trouble", t); else untold.push(t); };
const tell = (what, data) => { if (what === "changed") spread(); if (win && !win.isDestroyed()) win.webContents.send(what, data); };
// What a page still waits for: its questions without an answer, also those whose key exists only when the page runs (seen.asks), until the person says they will not answer (seen.passed).
function lacking(d, lines) {
  const a = store.asked(d.project, d.id, d.n), keys = [...new Set([...a.keys, ...(seen.asks?.[placeOf(d)] || [])])]; if (!a.some && !keys.length) return 0;
  const given = new Map(lines.filter(l => l.kind === "answer" && l.delivery === d.id && l.version <= d.n).map(l => [l.key, l.value])); for (const [k, x] of Object.entries(drafts[placeOf(d)]?.given || {})) given.set(k, x.value);
  return Store.unanswered({ some: a.some, keys }, [...given].filter(([, v]) => v !== null).map(([k]) => k));
}
// Marked as seen by the person, and with which choices still not saved.
const held = d => JSON.stringify(drafts[placeOf(d)]?.given || {}), passed = d => { const p = seen.passed?.[keyOf(d)], is = (p?.n ?? p) === d.n; return { passed: is, left: is && p.given === held(d) }; };
// What the person left in another version of a delivery: choices that wait, and words. In a main page, whose pages stand in no list, also in this version.
function elsewhere(d) {
  const l = new Map(), at = (n, page) => { const k = `${n}/${d.main ? page : ""}`; return l.get(k) || l.set(k, { n, waits: 0, words: false, ...(d.main && { page }) }).get(k); }, mine = `${keyOf(d)}/`, other = n => (d.main || n !== d.n) && d.versions.some(v => v.n === n);
  for (const [k, m] of Object.entries(drafts)) { const n = +k.slice(mine.length); if (!k.startsWith(mine) || !other(n)) continue; const given = Object.entries(m.given), words = spare({ ...d, n }, given); for (const [, x] of given) at(n, x.page || "").waits++; if (words.length) at(n, given[0]?.[1].page || "").words = true; }
  for (const k of Object.keys(halves.remarks || {})) { const [, n, page] = /^(\d+)\/(.*)$/s.exec(k.startsWith(mine) ? k.slice(mine.length) : "") || []; if (other(+n)) at(+n, page).words = true; }
  return [...l.values()].filter(x => !d.main || x.page).sort((a, b) => b.n - a.n);
}
const listed = () => { const talk = new Map(), lines = p => talk.get(p) || talk.set(p, store.feedback(p)).get(p); return store.list().map(d => (d.main ? { ...d, ...news(d), older: elsewhere(d), later: (seen[keyOf(d)] || 0) < d.n } : { ...d, older: elsewhere(d), waits: Object.keys(drafts[placeOf(d)]?.given || {}).length, isNew: (seen[`${d.project}/${d.id}`] || 0) < d.n, first: !seen[`${d.project}/${d.id}`], lacks: lacking(d, lines(d.project)), ...passed(d), drawn: fs.existsSync(drawing(d)) })); };
// What is new in a main page, piece by piece. The first time all of it is, so nothing is marked.
function news(d) {
  const b = store.book(d.project, d.id, d.n), was = seen.main?.[`${d.project}/${d.id}`]; if (!b) return { broken: true, marks: {}, questions: [] };
  return { isNew: !was, marks: was ? Object.fromEntries(Object.entries(b.marks).filter(([id, word]) => was[id] !== word).map(([id]) => [id, was[id] ? "changed" : "new"])) : {}, questions: asked(b.book) };
}
function saw(d, ids) {
  if (store.head(d.project, d.id, d.n)?.now) { if (sawNow(store, seen, d)) remember(); return; }
  const b = store.book(d.project, d.id, store.list().find(x => x.project === d.project && x.id === d.id)?.n); if (!b) return; const k = `${d.project}/${d.id}`, was = ((seen.main ||= {})[k] ||= {}); let some = false;
  for (const id of ids || Object.keys(b.marks)) if (Object.hasOwn(b.marks, id) && was[id] !== b.marks[id]) { was[id] = b.marks[id]; some = true; } if (some) remember();
}
const looked = l => { for (const d of l) seen[keyOf(d)] = Math.max(seen[keyOf(d)] || 0, d.n); remember(); tell("changed"); };
const visited = d => { const k = keyOf(d); if (store.head(d.project, d.id, d.n)?.main && (seen[k] || 0) < d.n) { seen[k] = d.n; remember(); } };
const bookOf = d => { const b = store.book(d.project, d.id, d.n); if (b && !seen.main?.[keyOf(d)] && !store.head(d.project, d.id, d.n).now) saw(d); return b?.book || null; };
const readNotices = list => { if (store && readWords(store, seen, list)) remember(); };
const pass = (d, on) => { seen.passed ||= {}; if (on) seen.passed[keyOf(d)] = { n: d.n, given: held(d) }; else delete seen.passed[keyOf(d)]; remember(); tell("changed"); };
const heardOf = () => notices(store, seen).filter((x, i) => x.unread || i < 30);
const said = () => Object.fromEntries([...new Set(store.list().map(d => d.project))].map(p => [p, store.feedback(p).map(l => asWritten(store, p, l))]));

// ---- access from afar ----
// The owner's own phone or laptop, let in at this PC (src/access.mjs), looks, comments and answers through a gate that listens on 127.0.0.1 only.
// It lives here, beside the window and not in it, so it goes on while only the icon beside the clock is there.
let far = null, leaving = false, spreading; const TEST = QUIET && !!process.env.LUME_DATA, spread = () => { if (far && !spreading) spreading = setTimeout(() => { spreading = 0; far.said(); }, 150); };
const sealed = () => safeStorage.isEncryptionAvailable() && (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text");
function openFar() {
  if (!sealed()) return; const view = client({ store: () => store, type }), problem = e => console.error("access from afar:", e.message), ports = TEST && process.env.LUME_GATE_PORTS?.split(",").map(Number);
  const calls = gate => answerCalls(gate, { store: () => store, list: listed, nows: () => nowsOf(store, seen), said, notices: heardOf, book: bookOf, drawing, type, looked, visited, saw, readNotices, pass, changed: () => tell("changed") }, view.addressOf);
  const run = QUIET ? (args, ms) => new Promise(y => { if (!app.emit("lume:tailscale", args, ms, y)) y({ none: true }); }) : program; // a test never starts the Tailscale of this PC: it answers itself, or there is none
  try { far = openConnect({ run, file: path.join(data(), "acesso"), mark: path.join(beside(), "acesso-retirados"), seal: t => safeStorage.encryptString(t), unseal: b => safeStorage.decryptString(b), ports: ports || undefined, localhost: TEST, files: view.files, serve: view.serve, calls, problem, changed: () => { ringer.mark(); tell("far"); } }); } catch (e) { problem(e); return; }
  far.resume().catch(problem); app.on("will-quit", e => { const last = far.quit(); if (last) { leaving = true; e.preventDefault(); last.finally(() => setTimeout(() => app.quit(), 20)); } }); // the windows are closed by then. Not in the same turn: Electron does not hear a quit while it is still at this one
}

// ---- telling the person ----
const play = () => { if (!win) open({ behind: true }); if (win.webContents.isLoading()) win.webContents.once("did-finish-load", () => tell("sound")); else tell("sound"); };
const ringer = bell({ open: show, settings: openSettings, window: () => (win && !win.isDestroyed() ? win : null), play, changed: () => tell("changed"), far: { sign: () => far?.sign(), shut: () => far?.shut(), off: () => far?.turnOff(), open: () => { show(); if (win.webContents.isLoading()) win.webContents.once("did-finish-load", () => tell("far", true)); else tell("far", true); } } }), count = () => ringer.mark(store ? notices(store, seen).filter(x => x.unread).length : 0);
// The list in front of the eyes tells by itself what was delivered; a delivery that is open covers it.
const looking = () => !!win && !win.isDestroyed() && win.isFocused() && !view;
function check() {
  if (!store) { count(); return; }
  if (!seen.told) { seen.told = {}; for (const x of notices(store, seen)) { if (seen.main?.[x.key]) seen[x.key] ||= x.n; if (Date.now() - Date.parse(x.at) > 3e5) seen.told[x.key] = Math.max(seen.told[x.key] || 0, x.n); } remember(); } // what was there before the notices were does not ring
  const l = notices(store, seen).filter(x => (seen.told[x.key] || 0) < x.n); if (!l.length) { count(); return; }
  for (const x of l) seen.told[x.key] = Math.max(seen.told[x.key] || 0, x.n); remember();
  // with the window closed, its button comes to the taskbar, to carry the number
  const fresh = l.filter(x => x.unread && !x.quiet), loud = fresh.filter(x => x.kind === "words" || !looking()); if (loud.length) { if (!win) open({ behind: true }); ringer.ring(loud); } count();
  // the card inside the window, also while the list is in front of the eyes
  const cards = fresh.filter(x => !hushed(x)).map(({ key, n }) => ({ key, n })); if (cards.length) tell("arrived", cards);
}
// From the icon beside the clock or the shortcut: the window in front.
function show() { if (prefs().left) setPrefs({ left: false }); if (!win) open(); else { if (win.isMinimized()) win.restore(); if (!QUIET) { win.show(); win.focus(); } } }

// Only the installed app is replaced by a newer one. In a test nothing is installed: the test hears which file would be.
const INSTALLED = app.isPackaged && !QUIET && !process.env.LUME_DATA, newer = updates({ version: app.getVersion(), dir: path.join(process.env.LUME_DATA || process.env.LOCALAPPDATA || process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"), "lume-update"),
  auto: () => prefs().update, fetch: (...a) => net.fetch(...a), tell: x => tell("update", x), quit: () => app.quit(), ...(QUIET && { start: f => { app.emit("lume:install", f); return app; } }) }); app.on("quit", newer.quitting);

// Not the internet: this computer, the network around it, and names that only mean something there. ts.net: the person's own computers in Tailscale, this one among them.
const HOME = /^(?:(?:0|10|127)(?:\.\d+){3}|(?:169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))(?:\.\d+){2}|\[.*\]|[^.]+|.*\.(?:localhost|local|lan|internal|intranet|corp|home|home\.arpa|ts\.net))$/, near = u => { try { return HOME.test(new URL(u).hostname.replace(/\.+$/, "")); } catch { return true; } };
// The same for what does not pass by a request, as a call between browsers does: these addresses are found nowhere, in the whole app.
const span = (a, b, f) => Array.from({ length: b - a + 1 }, (_x, i) => f(a + i)), HERE = ["localhost", "local", "lan", "internal", "intranet", "corp", "home", "home.arpa", "ts.net"],
  NOWHERE = [...["0", "10", "127"].flatMap(a => span(0, 9, n => `${a}.${n}*`)), "169.254.*", "192.168.*", ...span(16, 31, n => `172.${n}.*`), ...span(64, 127, n => `100.${n}.*`), "[*", ...["localhost", os.hostname().toLowerCase(), ...HERE.map(n => `*.${n}`)].flatMap(n => [n, `${n}.`])];
app.commandLine.appendSwitch("host-resolver-rules", NOWHERE.map(n => `MAP ${n} ~NOTFOUND`).join(", "));

// ---- choices made in a page ----
// They wait here, on the disk too, until the person saves them or puts them back. { "project/id/version": { given: { key: { value, question, choice, page, asks } },
// alone: { key: 1 }, what the page changed by itself, 0 when that has been in sight. was: what the page itself had stored before the first of them, words: { slot: { question, choice, text } } } }
// asks: the choice asks for words of the person ({ v: its option, hint }). slot: all that such words were written for. They stay with it, whatever the page does.
const placeOf = d => `${d.project}/${d.id}/${d.n}`; let drafts = {};
// Two texts for the same place are both kept, the old one first. Where they have no room together the old one stands apart. left, stood: words whose question or option
// went away without the person doing it. They stand in the comments until the person throws them away.
function put(words, s, w) {
  const old = words[s], text = `${old?.text}\n${w.text}`; if (!old?.text || old.text === w.text) words[s] = w; else if (w.text && text.length <= LIMITS.text) words[s] = { ...w, text }; else if (w.text) { words[s] = w; put(words, `${s}+`, { ...old, left: true }); }
}
// An answer that waited, as words of its own: what was given, and the name it had when that says something else.
const wordsOf = ({ value, choice }) => { const t = readable(value).trim(), c = flat(choice); return !t || !c || flat(t).startsWith(c) ? t : typeof value === "boolean" ? c : `${c} (${t})`; };
// What stood in a file, joined to what an older one held. A newer choice takes the place of an older one; that one stays apart, whatever kind it was, and so do the words for it.
function drafted(l) {
  for (const [k, m] of Object.entries(l)) {
    if (!m?.given || typeof m.given !== "object") continue; const had = drafts[k] || { given: {} }, words = { ...had.words };
    for (const [key, x] of Object.entries(m.given)) {
      const old = had.given[key]; if (old && !like(old, x) && wordsOf(old)) put(words, `${slotOf(key, old)}=`, { question: old.question || flat(key), text: wordsOf(old), stood: true });
      if (x.text !== undefined) { if (x.asks && x.text) put(words, slotOf(key, x), { question: x.question || flat(key), choice: x.choice, text: x.text }); delete x.text; } // the words of the person stood in the answer itself before
    }
    for (const [s, w] of Object.entries(m.words || {})) put(words, s, w); const alone = { ...Object.fromEntries(Object.entries(had.alone || {}).filter(([key]) => !Object.hasOwn(m.given, key))), ...(m.alone && typeof m.alone === "object" && m.alone) };
    drafts[k] = { given: { ...had.given, ...m.given }, was: { ...m.was, ...had.was }, words, ...(Object.keys(alone).length && { alone }) };
  }
}
// The app went away after a save, and before the drafts were written again: what stands saved just so does not wait any more.
function arrived() {
  for (const [k, m] of Object.entries(drafts)) {
    const [project, id, n] = k.split("/"), had = Object.keys(m.given).length ? store.answers(project, id, +n) : new Map();
    for (const [key, x] of Object.entries(m.given)) { const l = had.get(key), s = slotOf(key, x); if (l && same(l, x, +n) && (!x.asks || (m.words?.[s]?.text ?? l.text ?? "") === (l.text || ""))) { delete m.given[key]; if (m.words) delete m.words[s]; tidy(k); } }
  }
}
// Written while the person goes on typing too. What the disk refuses is told.
const choices = pen("escolhas.json", "as escolhas que você ainda não tinha salvado", () => drafts, drafted, () => strip()), keep = () => choices.soon();
// What the person began in the window itself: words for a question or a piece of the main page, picks, and comments beside a page. { kind: { key: text } }, with the keys of the window.
const HALVES = ["words", "picks", "remarks"]; let halves = {};
function halved(l) { for (const kind of HALVES) for (const [k, t] of Object.entries(l[kind] || {})) { const m = (halves[kind] ||= {}), old = m[k]; if (typeof t === "string") m[k] = kind !== "picks" && old?.trim() && old !== t ? `${old}\n${t}` : t; } }
const begun = pen("rascunhos.json", "os textos que você tinha começado", () => halves, halved, () => { if (begun.bad()) trouble("O disco não aceitou guardar o que você está escrevendo. O Lume continua tentando: não o feche antes de enviar."); });
function half(kind, key, text) { if (!store || !HALVES.includes(kind) || typeof key !== "string") return; const m = (halves[kind] ||= {}); if (typeof text === "string" && text.trim()) m[key] = text; else delete m[key]; begun.soon(); }
const waiting = () => Object.entries((now && drafts[placeOf(now)]?.given) || {}), slotOf = (key, x) => createHash("sha1").update(JSON.stringify([key, x.question, x.choice, x.value, x.asks?.v])).digest("hex");
// What the person wrote for a choice, for the tag at its option: the page shows its first letters, and what is saved is never read from there.
// The words in the tag at an option are drawn here, in the app's own window, and the page's process gets only the picture, with a number. Each words are drawn once in
// each scale (scale: that of the page), and kept, so nothing that a page does has them measured or drawn again. had: the pictures that this page has got since it began.
const inks = new Map(), had = new Set(); let scale = 1, lastInk = 0;
const scaled = s => { scale = Number.isFinite(s) ? Math.max(.25, Math.min(s, 6)) : 1; };
function lettered(text, scale) {
  const w = text ? 200 : 80, h = 25, most = w - (text ? 42 : 20), c = document.createElement("canvas"); c.width = Math.round(w * scale); c.height = Math.round(h * scale); const g = c.getContext("2d", { willReadFrequently: true }); g.setTransform(c.width / w, 0, 0, c.height / h, 0, 0);
  g.font = "600 13.5px system-ui, sans-serif"; g.fillStyle = "#fff"; let s = text || "Escrever";
  if (g.measureText(s).width > most) { const l = [...new Intl.Segmenter().segment(s)].map(x => x.segment); do l.pop(); while (l.length && g.measureText(`${l.join("").trimEnd()}…`).width > most); s = `${l.join("").trimEnd()}…`; }
  const m = g.measureText(s); g.fillText(s, text ? 10 : (w - m.width) / 2, (h + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2);
  if (text) { g.translate(w - 18, h / 2); g.rotate(Math.PI / 4); g.globalAlpha = .8; g.fill(new Path2D("M-2 -4.5h4v7l-2 3.5l-2 -3.5zM-2 -7h4v1.5h-4z")); } // a pencil: a press here changes them
  return { w: c.width, h: c.height, bits: g.getImageData(0, 0, c.width, c.height).data };
}
function inked(text) {
  const k = `${scale} ${text}`, i = inks.get(k) || { id: ++lastInk, scale }; inks.delete(k); inks.set(k, i); if (inks.size > 400) inks.delete(inks.keys().next().value);
  i.done ||= win.webContents.executeJavaScript(`(${lettered})(${JSON.stringify(text)}, ${scale})`).then(({ w, h, bits }) => ({ id: i.id, scale: i.scale, w, h, bits })).catch(() => { if (inks.get(k) === i) inks.delete(k); return null; });
  if (view && !had.has(i.id)) { const mine = view; had.add(i.id); i.done.then(p => { if (p && mine === view && had.has(i.id)) mine.webContents.send("ink", p); else if (!p) had.delete(i.id); }); } return i.id;
}
const notes = d => { if (had.size > 400) { had.clear(); view?.webContents.send("ink", null); } const given = drafts[placeOf(d)]?.given || {}, stored = store.answers(d.project, d.id, d.n); return [...Object.entries(given).filter(([, x]) => x.asks).map(([key, x]) => [key, x, textOf(d, key, x, stored.get(key))]), ...[...stored].filter(([k, l]) => l.text && !Object.hasOwn(given, k)).map(([k, l]) => [k, l, l.text])].slice(0, 300).map(([key, x, t]) => ({ key, question: x.question, some: !!flat(t.slice(0, 90)), ink: inked(flat(t.slice(0, 90))) })); };
const values = d => ({ ...Object.fromEntries([...store.answers(d.project, d.id, d.n)].map(([k, l]) => [k, l.value])), ...Object.fromEntries(Object.entries(drafts[placeOf(d)]?.given || {}).map(([k, x]) => [k, x.value])) });
const standing = d => ({ answers: values(d), notes: notes(d) }), like = (a, b) => !!a && a.question === b.question && a.choice === b.choice && JSON.stringify(a.value) === JSON.stringify(b.value);
// The words that go with an answer: those typed for it, or those saved with the very same one.
const textOf = (d, key, x, saved) => (x.asks ? drafts[placeOf(d)]?.words?.[slotOf(key, x)]?.text ?? (like(saved, x) ? saved.text || "" : "") : "");
const spare = (d, l) => { const here = new Set(l.map(([key, x]) => x.asks && slotOf(key, x))); return Object.entries(drafts[placeOf(d)]?.words || {}).filter(([s, w]) => w.text && (w.left || w.stood) && !here.has(s)); };
const tidy = k => { const m = drafts[k]; for (const key of Object.keys(m?.alone || {})) if (!Object.hasOwn(m.given, key)) delete m.alone[key]; if (m && !Object.keys(m.given).length && !Object.values(m.words || {}).some(w => w.text)) delete drafts[k]; keep(); };
let talking, aim = false; const told = () => { clearTimeout(talking); talking = setTimeout(() => { const f = aim; aim = false; strip("", f); tell("changed"); }, 60); }; // one drawing for many answers. aim: the balloon that opens takes the keyboard
// byItself: the answers that the page changed by itself. knew: the saved lines that the page in sight was told of. touched: since the strip was drawn something changed by the hand of the person, or
// under the balloon in which they write: that is drawn at once. seen: what of that has been in sight, { key: as it stood }. Both are kept for each delivery while the app runs, and with the drafts (alone).
let byItself = new Set(), seen_ = new Map(), knew = new Map(), touched = false; const strangers = new Map();
const other = i => i.saved?.id !== knew.get(i.key), stood = i => JSON.stringify([i.x, i.saved?.id]), strange = i => (byItself.has(i.key) || other(i)) && seen_.get(i.key) !== stood(i);
// lastOwn: the answer that the person gave last. It stands first. rowsIn: which answers stand among the comments, { key: whether it is in sight there }, as the window tells.
let lastOwn = null, rowsIn = new Map(); const hid = i => i.key === lastOwn && rowsIn.get(i.key) === false;
const lone = (k, key, v) => { const m = drafts[k]; if (!m) return; if (v === null) delete m.alone?.[key]; else (m.alone ||= {})[key] = v; };
// own: 1, the hand was on this very question; 2, the page has no place for the question, and gave it at the press: it is named, and holds nothing. What the same press gives besides is drawn at once too, and named.
function chose(key, x, was, own) {
  const k = placeOf(now), given = drafts[k]?.given || {}, before = JSON.stringify(given[key]); if (!room(Object.entries(given), key, x)) { full("Esta página já tem respostas demais por salvar. A última não está guardada."); return; }
  const mine = (drafts[k] ||= { given: {}, was: {} }), saved = store.answers(now.project, now.id, now.n).get(key), all = { ...was, ...mine.was }; if (JSON.stringify(all).length < 1e6) mine.was = all;
  // The words go along when the hand of the person changed the answer, the question is the same and the option that they were written for is still chosen in a set of several. One option under another name is not the one that they were written for.
  const byHand = Date.now() - hand.at < 1500, of = given[key] ?? saved, v = x.asks?.v; if (byHand && x.asks && Array.isArray(x.value) && of && !like(of, x) && of.question === x.question && (of.asks ? of.asks.v === v : [of.value].flat().map(String).includes(v))) {
    const text = of === saved ? saved.text : textOf(now, key, of, saved); if (text) (mine.words ||= {})[slotOf(key, x)] = { question: x.question || flat(key), choice: x.choice, text };
  }
  // the same as what is saved, or nothing where nothing was: there is nothing to save, unless the person comes back to write
  const write = x.asks && (byHand || textOf(now, key, x, saved) !== (saved?.text || ""));
  if (saved ? same(saved, x, now.n) && !write : x.value === null) delete mine.given[key]; else mine.given[key] = x;
  const is = JSON.stringify(mine.given[key]), from = before && JSON.parse(before), w = from?.asks && mine.words?.[slotOf(key, from)], here = is && x.asks && mine.words?.[slotOf(key, x)];
  if (here) { delete here.left; delete here.stood; } if (w?.text && w !== here && (!byHand || (from.asks.v === x.asks?.v && !Array.isArray(x.value)))) { w.left = true; full("A página mudou a pergunta para a qual você escreveu. O seu texto está guardado nos comentários."); }
  if (is !== before) { if (own) lastOwn = key; lone(k, key, !own ? 1 : own === 2 ? 0 : null); if (own === 2 && is) seen_.set(key, stood({ x, saved })); }
  tidy(k); if (is === before) return; if (byHand || key === writing) touched = true; if (own === 1) byItself.delete(key); else byItself.add(key);
  if (is && x.asks && byHand) { settle(); writing = key; reopened = null; aim = true; } told();
}

// ---- the strip ----
// It lies over the page, in the lower corner, as a view of the app's own: the page can not draw on it nor press it, and it does not push the page.
// One press saves what the strip was drawn for (shown), and nothing that came later: that waits for the next press. A button that has just come, or stands over
// another answer now, takes no press yet, nor does Ctrl+S: gate counts what has to be looked at anew, and the strip says when that has been in sight (opened). What the page changes by itself elsewhere is drawn at most every second and a half, so a page that never rests holds nobody, and it is named there.
let band = null, bandReady = false, size = { w: 320, h: 92 }, frame = null, closing, later, shown = null, turns = 0, gate = 0, gateIs = "", opened = false, covered = false; const changedAt = new Map(); // key: the turn in which it was drawn otherwise
const laid = () => { if (band && frame) band.setBounds(frame.width > 0 ? { x: frame.x + frame.width - size.w, y: frame.y + frame.height - size.h, width: size.w, height: size.h } : { x: 0, y: 0, width: 0, height: 0 }); };
const cut = (s, n) => flat(s.slice(0, n)) + (s.length > n ? `… (mais ${s.length - n} letras)` : ""), says = (key, x, n = 400) => { const e = entry({ key, ...x }, null, { flat, chosen }); return `${e.asked}${/[?!:.]$/.test(e.asked) ? "" : ":"} ${cut(e.given, n)}`; };
const over = page => { const v = new WebContentsView({ webPreferences: { preload: path.join(here, "strip.cjs"), focusOnNavigation: false, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: !QUIET } }); v.setBackgroundColor("#00000000"); v.webContents.loadURL(`lume://app/${page}`); saves(v.webContents); begins(v.webContents); return v; };
// One that stands there already is left alone: put again, it would lose the keyboard. The balloon lies over the strip.
// While the dropdown of the access from afar is open the views stand aside, or it would lie under them. stoodAside: those that come back when it closes.
let stoodAside = null; const standAside = v => { v.setVisible(false); if (!stoodAside.includes(v)) stoodAside.push(v); };
const lift = (v, on) => { if (!v || !win || win.isDestroyed()) return; const kids = win.contentView.children, is = kids.includes(v); if (!on) { if (is) win.contentView.removeChildView(v); } else if (!is) { win.contentView.addChildView(v, v === band && kids.includes(note) ? kids.indexOf(note) : undefined); if (stoodAside) standAside(v); } }; // one that comes while they stand aside stands aside too
function taken() {
  const had = store.answers(now.project, now.id, now.n), items = waiting().map(([key, x]) => ({ key, x, saved: had.get(key) })), is = JSON.stringify([placeOf(now), items.map(i => [i.key, i.x, i.saved?.id])]); if (shown?.is === is) return;
  const rest = shown && shown.place === placeOf(now) && !touched ? shown.at + 1500 - Date.now() : 0; clearTimeout(later); if (rest > 0) { later = setTimeout(() => strip(), rest); return; }
  const before = new Map(shown?.items.map(i => [i.key, JSON.stringify(i.x)])); touched = false; for (const i of items) if (before.get(i.key) !== JSON.stringify(i.x)) changedAt.set(i.key, turns + 1);
  shown = { is, place: placeOf(now), turn: ++turns, at: Date.now(), items: structuredClone(items), last: items.filter(i => before.get(i.key) !== JSON.stringify(i.x)).at(-1)?.key };
}
function strip(state = "", focus = false) {
  clearTimeout(closing); balloon(focus); if (view) view.webContents.send("notes", { notes: notes(now), open: writing, ...box });
  if (!view || (!waiting().length && !state)) { shown = null; opened = covered = false; gateIs = ""; changedAt.clear(); clearTimeout(later); lift(band, false); if (bandReady) band.webContents.send("strip", { count: 0 }); return; }
  if (state === "saved") { shown = null; opened = false; } else taken(); band ||= over("strip.html"); lift(band, true); laid(); if (!bandReady) return;
  // beside the page the comments say all that waits. With them hidden it stands here, and what the person did not do or could not know always does, and what they gave last when its row among the comments is out of sight; the one whose balloon is open has its words above it, while the balloon is in sight.
  // What the person gave last comes first, then the newest. The list grows for what the page did.
  const l = shown?.items || [], pen = penIn = inSight(), did = i => byItself.has(i.key) || other(i), here = l.filter(i => !(pen && i.key === writing) && (!frame?.round || did(i) || hid(i))), first = here.filter(did);
  here.sort((a, b) => (b.key === lastOwn) - (a.key === lastOwn) || changedAt.get(b.key) - changedAt.get(a.key) || did(b) - did(a));
  const must = here.filter(strange), penToo = pen && l.some(i => i.key === writing && strange(i)), is = JSON.stringify([shown?.turn, must.map(i => [i.key, stood(i)]), penToo && cameIn, covered]);
  if (is !== gateIs) { if (covered || must.length || penToo || !opened || JSON.parse(gateIs || "[]")[0] !== shown?.turn || JSON.parse(gateIs)[3]) { gate++; opened = false; } gateIs = is; }
  const all = here.map(i => ({ key: i.key, must: strange(i), says: says(i.key, i.x, first.length === 1 && did(i) ? 240 : 400), wrote: cut(textOf(now, i.key, i.x, i.saved), 200), was: other(i) && i.saved ? entry({ key: i.key, ...i.x }, i.saved, { flat, chosen: l => cut(chosen(l), 400) }).was : "", on: i.key === shown.last }));
  band.webContents.send("strip", { count: l.length, state, all, turn: shown?.turn, gate, open: opened, covered, most: first.length > 1 && frame ? Math.max(60, Math.round(Math.min(frame.height * .6, frame.height - 110 - (pen ? box.h + 24 : 0)))) : 132, unkept: choices.bad(), h: frame?.h, c: frame?.c }); if (state === "saved") closing = setTimeout(() => strip(), 1900);
}

// All that had to be looked at stood in the strip, or in the balloon, for half a second.
function looked_(n) { if (n !== gate || covered || !shown) return; for (const i of shown.items) if (i.key !== writing || inSight()) { seen_.set(i.key, stood(i)); const m = drafts[shown.place]; if (m?.alone?.[i.key] && JSON.stringify(m.given[i.key]) === JSON.stringify(i.x)) { m.alone[i.key] = 0; keep(); } } opened = true; }

// ---- the balloon ----
// A choice that asks for words opens one beside its option. It is a view of its own too: the page can not write in it, nor cover it, and only says where
// the option stands. What is typed there is a draft (words, by the slot of its question and option), and the press that saves the answer saves it too. writing: the choice whose balloon is open. reopened: the same, when it was saved before and is only looked at again.
// A view always moves a moment after the page does. So the page keeps a picture of the balloon under it, hung on the option, which the browser moves
// together with the page (see delivery.cjs), and while the page scrolls the view steps aside and the picture is what is seen.
// It counts as in sight while the page scrolls for a moment, but not when what stands above it was changed by the page meanwhile.
let awayAt = 0, penIn = false, cameIn = 0; const inSight = () => { if (awayAt && shown?.items.some(i => i.key === writing && strange(i))) awayAt = 1; return writing !== null && !!note && (!awayAt || Date.now() - awayAt < 800); };
let writing = null, reopened = null, note = null, noteReady = false, box = { w: 300, h: 112 }, spot = null, shownFor = null, gliding = false, rest, snap;
// The places that the balloon had: what is typed belongs to the one that stood above it, though the page changed its question, or was left, meanwhile.
const jots = new Map(), jotOf = (key, x) => `${placeOf(now)} ${slotOf(key, x)}`;
function balloon(focus) {
  const x = view && writing !== null ? drafts[placeOf(now)]?.given[writing] : null;
  if (!x?.asks) { writing = reopened = shownFor = null; lift(note, false); if (noteReady) note.webContents.send("strip", { slot: null, label: "", text: "" }); return; } // empty, so that it opens with what is waiting and not with what it had
  if (shownFor !== writing) { const mine = shownFor = writing; spot = undefined; awayAt = 0; cameIn++; setTimeout(() => { if (shownFor === mine && spot === undefined) { spot = null; stand(); } }, 400); } // a page that does not say where: then in the corner
  if (!note) { note = over("note.html"); note.setBorderRadius(8); } lift(note, true); stand(); if (focus && !QUIET) note.webContents.focus(); if (!noteReady) return;
  const slot = jotOf(writing, x);
  jots.delete(slot); jots.set(slot, { d: now, key: writing, x: structuredClone(x) }); if (jots.size > 50) jots.delete(jots.keys().next().value);
  note.webContents.send("strip", { slot, label: says(writing, x), hint: flat(x.asks.hint), text: textOf(now, writing, x, store.answers(now.project, now.id, now.n).get(writing)), focus, h: frame?.h, c: frame?.c });
}
// What the person types in it. From then on what the page changes is no longer by the hand that was in it. Letters that come when their answer was saved already wait anew, with it.
function jot(slot, t) {
  const m = jots.get(slot); if (!m || !store || typeof t !== "string") return; hand.at = 0; write(m.d, m.key, m.x, t);
  const mine = drafts[placeOf(m.d)], had = store.answers(m.d.project, m.d.id, m.d.n).get(m.key), s = slotOf(m.key, m.x); if (!mine.given[m.key] && like(had, m.x) && mine.words[s].text !== (had.text || "")) { mine.given[m.key] = m.x; touched = true; }
  if (mine.words[s].text && (!mine.given[m.key]?.asks || slotOf(m.key, mine.given[m.key]) !== s)) mine.words[s].left = true;
  told(); if (view && writing !== null && spot && !spot.seen) view.webContents.send("show", writing);
}
// What was saved before and was only looked at, or stands again as it was, leaves nothing to save.
function settle(key = reopened) {
  reopened = null; if (key === null || !now) return; const k = placeOf(now), m = drafts[k], x = m?.given[key], had = x && store.answers(now.project, now.id, now.n).get(key);
  if (had && like(had, x) && textOf(now, key, x, had) === (had.text || "")) { delete m.given[key]; delete m.words?.[slotOf(key, x)]; tidy(k); told(); }
}
// The balloon closes into its tag.
function fold(back) { if (writing === null) return; settle(); writing = null; strip(); if (back && view && !QUIET) view.webContents.focus(); }
const between = (v, a, b) => Math.round(Math.max(a, Math.min(v, b)));
function stand() {
  if (!note || !frame || writing === null || !win || win.isDestroyed()) return; const away = gliding || spot === undefined || (spot && !spot.seen) || !(frame.width > 0);
  if (spot !== undefined && away !== !!awayAt) { awayAt = away ? Date.now() : 0; if (!away) cameIn++; else setTimeout(sightless, 820); setImmediate(sightless); }
  let x = between(spot ? frame.x + spot.x : 1e6, frame.x + 8, frame.x + frame.width - box.w - (spot ? 8 : 22)), y = between(spot ? frame.y + spot.y : 1e6, frame.y + 8, frame.y + frame.height - box.h - (spot ? 8 : 84));
  // it keeps clear of the strip: beside it, or above it
  const s = band && win.contentView.children.includes(band) && band.getBounds(), on = () => !!s && s.width > 0 && x < s.x + s.width - 22 && x + box.w > s.x + 22 && y < s.y + s.height - 26 && y + box.h > s.y + 18;
  if (on()) { if (s.x + 14 - box.w >= frame.x + 8) x = s.x + 14 - box.w; else if (s.y + 10 - box.h >= frame.y + 8) y = s.y + 10 - box.h; } const lies = !away && on(); if (lies !== covered) { covered = lies; setImmediate(() => { if (view) strip(); }); }
  note.setBounds({ ...(away ? { x: 1 - box.w, y: win.getContentBounds().height - 1 } : { x, y }), width: box.w, height: box.h }); if (!away && spot && view) view.webContents.send("lain", writing, x - frame.x - spot.x, y - frame.y - spot.y); if (!away) pictured(); // aside is in the corner of the window by one dot, which its round corner leaves empty: a view that is hidden, or wholly outside, loses the keyboard, and the person may be writing
}
const sightless = () => { if (view && writing !== null && inSight() !== penIn) strip(); };
const pictured = () => { clearTimeout(snap); snap = setTimeout(async () => { const mine = view, key = writing; if (!mine || !note || key === null || gliding) return; const i = await note.webContents.capturePage().catch(() => null); if (mine === view && key === writing && i && !i.isEmpty()) mine.webContents.send("photo", key, i.toPNG()); }, 60); };
const glide = (on, ms = 0) => { clearTimeout(rest); if (on) rest = setTimeout(() => glide(false), ms); if (on !== gliding) { gliding = on; stand(); } };
const FROM_NOTE = { ready: () => { noteReady = true; if (view) strip("", true); }, text: (slot, t) => { jot(slot, t); pictured(); }, fold: () => fold(true), save: () => save(),
  size: (w, h) => { if (!(w > 0 && h > 0)) return; const to = { w: Math.min(900, Math.round(w)), h: Math.min(640, Math.round(h)) }, other = to.w !== box.w || to.h !== box.h; box = to; if (other && view) view.webContents.send("notes", { notes: notes(now), open: writing, ...box }); stand(); },
  wheel: (...a) => { if (!view || writing === null || a.length !== 4 || !a.every(Number.isFinite)) return; const b = note.getBounds(); glide(true, 160); view.webContents.sendInputEvent({ type: "mouseWheel", x: Math.round(b.x + a[0] - frame.x), y: Math.round(b.y + a[1] - frame.y), deltaX: -a[2], deltaY: -a[3], canScroll: true }); } };

// ---- saving ----
function write(d, key, x, text) { const m = (drafts[placeOf(d)] ||= { given: {}, was: {} }); (m.words ||= {})[slotOf(key, x)] = { question: x.question || flat(key), choice: x.choice, text: prose(text) }; keep(); }
// What the page in sight gets to know of what is saved.
const inform = (what, more) => { knew = new Map([...store.answers(now.project, now.id, now.n)].map(([k, l]) => [k, l.id])); if (view) view.webContents.send(what, { ...standing(now), ...more }); };
// turn: the drawing that the person pressed on. The words are those that stand in the app at this moment, for no page can write them.
function save(turn = shown?.turn) {
  if (!now || !shown || turn !== shown.turn || !opened) return; const d = now, k = placeOf(d), { items } = shown, had = store.answers(d.project, d.id, d.n);
  if (items.some(i => had.get(i.key)?.id !== i.saved?.id)) { shown = null; strip("moved"); return; }
  const l = items.map(i => ({ ...i, text: textOf(d, i.key, i.x, i.saved) }));
  try { sayAnswers(store, d, l.map(({ key, x: { asks, ...x }, text }) => [key, { ...x, ...(text && { text }) }])); } catch (e) { console.error(e); strip("failed"); return; }
  // what the page changed after the strip was drawn stays, for the next time
  const mine = drafts[k]; if (mine) { mine.was = {}; for (const { key, x } of l) { if (JSON.stringify(mine.given[key]) === JSON.stringify(x)) { delete mine.given[key]; byItself.delete(key); } if (x.asks && mine.words) delete mine.words[slotOf(key, x)]; } } tidy(k);
  writing = reopened = null; inform("answers"); strip("saved"); tell("changed");
}
// All that waits in this delivery goes, and the words that were written for it. Words that the page has parted from their question stay in the comments.
function discard(turn) {
  if (!now || !shown || turn !== shown.turn) return; const k = placeOf(now), mine = drafts[k], left = Object.fromEntries(spare(now, waiting())); delete drafts[k]; if (Object.keys(left).length) drafts[k] = { given: {}, was: {}, words: left }; keep();
  writing = reopened = null; byItself.clear(); inform("discard", { was: mine?.was || {}, keys: Object.keys(mine?.given || {}) }); strip(); tell("changed");
}
// A key that is held while the keyboard goes from one view to another was pressed in the first: in the second it counts when it is pressed anew.
function begins(wc) { const down = new Set(); wc.on("blur", () => down.clear()); wc.on("before-input-event", (e, k) => { const c = (k.code || k.key).toLowerCase(); if (k.type === "keyUp") down.delete(c); else if (k.type === "keyDown") { if (!k.isAutoRepeat) down.add(c); else if (!down.has(c)) e.preventDefault(); } }); }
const saves = wc => wc.on("before-input-event", (e, k) => { if (k.type !== "keyDown" || !k.control || k.alt || k.shift || k.key.toLowerCase() !== "s" || !waiting().length) return; e.preventDefault(); if (!k.isAutoRepeat) save(); });
const FROM_BAND = { ready: () => { bandReady = true; gateIs = ""; strip(); }, seen: looked_, save, discard, size: (w, h) => { if (w > 0 && h > 0) { size = { w: Math.min(900, Math.round(w)), h: Math.min(640, Math.round(h)) }; laid(); stand(); } } };
ipcMain.on("strip", (e, what, ...a) => { if (note && e.sender === note.webContents) { if (Object.hasOwn(FROM_NOTE, what)) FROM_NOTE[what](...a); return; } if (!band || e.sender !== band.webContents) return; const f = Object.hasOwn(FROM_BAND, what) && FROM_BAND[what]; if (f) f(...a); });

// A page of the network that stood in a frame may have left a worker behind, which would go on without it.
const quiet = () => session.fromPartition("persist:entregas").clearStorageData({ storages: ["serviceworkers"] }).catch(() => {});
function leave() { picked = null; if (view && store) settle(); const v = view; view = null; now = null; writing = reopened = shown = lastOwn = null; rowsIn = new Map(); aim = touched = false; byItself = new Set(); seen_ = new Map(); knew.clear(); glide(false); strip(); if (v) { win.contentView.removeChildView(v); v.webContents?.close(); quiet(); } }

// What the hand of the person did last in the page: one press opens one link, or saves one file, and a key that is held is one press.
let hand = { at: 0 }; const pressed = i => { if (/^(mouseDown|rawKeyDown|touchStart)$/i.test(i.type) && !i.modifiers?.some(m => /^isautorepeat$/i.test(m))) hand = { at: Date.now(), used: false }; else if (/^(mouseUp|touchEnd|gestureTap)$/i.test(i.type)) hand.at = Date.now(); };
const spend = ms => !hand.used && Date.now() - hand.at < ms && (hand.used = true);

function go(d) {
  const v = store.head(d.project, d.id, d.n), open = v?.main ? d.page : v?.open; if (!v || (v.main && !(typeof open === "string" && store.file(d.project, d.id, d.n, open.split(/[?#]/)[0])))) return false;
  leave(); if (!v.main) { seen[`${d.project}/${d.id}`] = Math.max(seen[`${d.project}/${d.id}`] || 0, d.n); remember(); }
  if (!open) return true;
  now = { project: d.project, id: d.id, n: d.n }; wide = ""; if (!strangers.has(placeOf(now))) { const m = drafts[placeOf(now)], had = store.answers(d.project, d.id, d.n), l = Object.entries(m?.alone || {}); strangers.set(placeOf(now), [new Set(l.map(([k]) => k)), new Map(l.filter(([k, v]) => !v && m.given[k]).map(([k]) => [k, stood({ x: m.given[k], saved: had.get(k) })]))]); } [byItself, seen_] = strangers.get(placeOf(now));
  const mine = view = new WebContentsView({ webPreferences: { partition: "persist:entregas", safeDialogs: true, disableBlinkFeatures: "SharedWorkerExtendedLifetime,WebTransport", focusOnNavigation: false, preload: path.join(here, "delivery.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: !QUIET } });
  const host = hostOf(now), wc = mine.webContents, same = u => { try { const x = new URL(u); return x.protocol === "entrega:" && x.hostname === host; } catch { return false; } };
  // a link opens in the browser of the person when they click it
  wc.on("input-event", (_e, i) => { pressed(i); if (writing !== null && !gliding && /^(mouseWheel|gestureScrollBegin)$/i.test(i.type)) glide(true, 160); }); // the wheel is known here before the page moves by it
  const out = u => { if (/^https?:\/\//i.test(u) && spend(1500)) shell.openExternal(u); };
  wc.on("will-navigate", e => { if (!same(e.url)) { e.preventDefault(); out(e.url); } });
  wc.on("will-frame-navigate", e => { if (!e.isMainFrame && /^(file|lume):/i.test(e.url)) e.preventDefault(); });
  wc.setWindowOpenHandler(({ url }) => { if (same(url)) setImmediate(() => { if (view === mine) wc.loadURL(url); }); else out(url); return { action: "deny" }; });
  const moved = () => { if (view === mine) tell("moved", { back: wc.navigationHistory.canGoBack(), page: pageOf(wc.getURL()) }); };
  wc.on("did-navigate", moved); wc.on("did-navigate-in-page", moved);
  wc.on("did-fail-load", (_e, code, why, _u, main) => { if (main && code !== -3 && view === mine) tell("broke", `A página não abriu: ${why}`); });
  wc.once("destroyed", () => { if (view === mine) { leave(); tell("broke", "A página se fechou."); } }); wc.on("will-prevent-unload", e => e.preventDefault());
  wc.on("render-process-gone", (_e, i) => { if (view === mine && i.reason !== "clean-exit") tell("broke", "A página parou de responder e foi encerrada."); });
  wc.on("before-input-event", (e, k) => { if (k.type === "keyDown" && k.key === "F12") wc.toggleDevTools(); }); saves(wc); begins(wc); wc.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
  win.contentView.addChildView(mine); mine.setBounds({ x: 0, y: 0, width: 0, height: 0 });
  // its cover stands in its place until the page has something to show
  mine.setVisible(false); ready = Promise.race([new Promise(y => wc.once("dom-ready", () => setTimeout(y, 80))), new Promise(y => setTimeout(y, 1500))]);
  wc.on("did-finish-load", () => { if (view === mine && now) wc.send("name", [...store.answers(now.project, now.id, now.n).values()].filter(l => !l.question).slice(0, 200).map(({ key, value }) => ({ key, value }))); });
  wc.loadURL(`entrega://${host}/${open}`); strip();
  return true;
}

// A delivery without a cover gets one: its page is opened once, unseen, without sound or network and with a memory of its own, and photographed.
// a computer that is busy can miss the time of a page, so a page has two tries before it stays without a picture
const tries = new Map(), failed = d => `${drawing(d)}.nao`; let drawingNow = false, shooting = null, ending = false;
// The quit closes the window of a cover, and its page then fails to load: the next cover would open a window in an app that is ending. That held the quit for seconds, and the last one came after its end and crashed it (0xffff7003).
app.on("before-quit", () => { ending = true; });
async function drawCovers() {
  if (drawingNow || ending || !store || !app.isReady()) return; const mine = store; drawingNow = true;
  try {
    for (let d; !ending && store === mine && (d = store.list().find(x => x.open && !x.cover && !(tries.get(hostOf(x)) > 1) && !fs.existsSync(drawing(x)) && !fs.existsSync(failed(x))));) {
      tries.set(hostOf(d), (tries.get(hostOf(d)) || 0) + 1); shooting = d;
      const w = new BrowserWindow({ width: 1280, height: 720, show: false, webPreferences: { offscreen: { deviceScaleFactor: 1.5 }, partition: "covers", disableDialogs: true, sandbox: true, contextIsolation: true, nodeIntegration: false } }), wc = w.webContents, host = hostOf(d);
      w.setContentSize(1280, 720); // Windows makes a new window no larger than the screen
      let last = null, there = false; const wait = ms => new Promise(y => setTimeout(y, ms)); wc.setAudioMuted(true); wc.setWebRTCIPHandlingPolicy("disable_non_proxied_udp"); wc.on("dom-ready", () => { there = true; wc.insertCSS("html { scrollbar-width: none !important; }").catch(() => {}); wc.invalidate(); }); wc.setFrameRate(10); wc.on("paint", (_e, _r, i) => { if (there && !i.isEmpty()) last = i; }); // before that it is the white of no page
      wc.setWindowOpenHandler(() => ({ action: "deny" }));
      wc.on("will-navigate", e => { if (new URL(e.url).hostname !== host) e.preventDefault(); });
      try {
        await Promise.race([wc.loadURL(`entrega://${host}/${d.open}`), wait(12000)]);
        // a page that stands still is painted once, and on a busy computer that picture can be an empty one. Asking for another does not always bring it; to stop the painting and start it again does
        for (let i = 0; there && !last && i < 10; i++) { await wait(500); if (!last) { wc.stopPainting(); wc.startPainting(); } } await wait(2500);
        if (store === mine) { fs.mkdirSync(path.dirname(drawing(d)), { recursive: true }); if (last) { fs.writeFileSync(drawing(d), last.toJPEG(86)); tell("changed"); } else if (tries.get(hostOf(d)) > 1) fs.writeFileSync(failed(d), ""); }
      } catch { /* it stays without a picture */ }
      if (!w.isDestroyed()) w.destroy();
    }
  } finally { drawingNow = false; shooting = null; }
}
// The file of a page and nothing else of its address: a page writes in there what it likes, without loading anything, and the agent would read it.
const pageOf = u => { try { return now ? pageIn(store, now, pathOf(new URL(u))) : ""; } catch { return ""; } };

// The three buttons of the window lie on the wall, whatever its paint is.
const controls = () => ({ color: "#00000000", symbolColor: nativeTheme.shouldUseDarkColors ? "#f2f4f3" : "#1c2221", height: 48 });
nativeTheme.on("updated", () => { if (win && !win.isDestroyed()) win.setTitleBarOverlay(controls()); });

// Only the shell may ask for these.
const ask = (name, f) => ipcMain.handle(name, (e, ...a) => { if (!win || e.sender !== win.webContents || !e.senderFrame?.url.startsWith("lume://app/")) throw new Error("not for you"); return f(...a); });
const known = d => { if (!d || !isName(d.project) || !isName(d.id) || !Number.isInteger(d.n)) throw new Error("no such delivery"); return d; };
const chosenHere = () => ({ bell: { sound: prefs().sound, boot: boot(), pause: prefs().pause, muted: prefs().muted }, theme: prefs().theme });
ask("all", () => (store ? { folder: store.root, list: listed(), nows: nowsOf(store, seen), said: said(), pending: waiting().map(([key, x]) => ({ key: flat(key), id: key, ...x, text: textOf(now, key, x, store.answers(now.project, now.id, now.n).get(key)) })), left: now ? spare(now, waiting()).map(([slot, w]) => ({ slot, text: w.text, about: w.stood ? `Estava antes em “${w.question}”` : `Escrito para “${w.question || ""}”${w.choice ? `, “${w.choice}”` : ""}` })) : [], notices: heardOf(), far: far?.sign(), farShut: far?.shut(), ...chosenHere() } : { folder: null, lost, usual: usual(), exists: Store.is(usual()), list: [], said: {}, far: far?.sign(), farShut: far?.shut(), ...chosenHere() }));
ask("start", async other => {
  let dir = usual();
  if (other) { const r = await dialog.showOpenDialog(win, { title: "Onde ficam as entregas", buttonLabel: "Usar esta pasta", defaultPath: store ? path.dirname(store.root) : app.getPath("documents"), properties: ["openDirectory", "createDirectory"] }); if (r.canceled) return ""; try { dir = home(r.filePaths[0]); } catch (e) { return `Não consegui ler esta pasta. ${e.message}`; } }
  if (!use(dir)) return `Não consegui usar esta pasta. ${lost}`;
  tell("changed"); drawCovers(); try { choose(store.root); } catch (e) { console.error(e); return `Pasta aberta, mas o disco não aceitou gravar essa escolha. Escolha a pasta de novo depois: ${store.root}`; } return `Pasta aberta: ${store.root}`;
});
ask("show", d => { if (store && !QUIET) shell.openPath(d ? store.dir(known(d).project, d.id, d.n) : store.root); });
ask("rules", () => clipboard.writeText(RULES));
ask("go", d => go(known(d)));
ask("leave", () => leave());
ask("halves", () => { const t = untold.splice(0).join(" "); if (t) setTimeout(() => tell("trouble", t), 300); return store ? halves : {}; }); ask("half", half);
ask("book", d => bookOf(known(d)));
ask("saw", (d, ids) => { saw(known(d), Array.isArray(ids) ? ids.map(String) : null); });
// Words about a piece of the main page, and the answer to one of its questions.
ask("comment-piece", (d, piece, text) => sayOnPiece(store, known(d), piece, text));
// was: the answer that stood on the card, or nothing. A card of an older version, or one that shows an older answer, says nothing: "changed".
ask("choose", (d, question, pick, text, was) => { const last = newest(store, known(d)); return !last || (choiceNow(store, d, question)?.id ?? null) !== (was ?? null) ? "changed" : sayChoice(store, d, question, pick, text); });
ask("visited", d => visited(known(d)));
// no list: all the words are read
ask("read-notices", l => { readNotices(Array.isArray(l) ? l.filter(x => isName(x?.project) && Number.isInteger(x.n)) : undefined); tell("changed"); });
// The panel of the access from afar. Only this window has these: no call of remote.mjs leads here.
const FAR = { on: o => far.turnOn({ host: o?.host, day: o?.day ?? null }), off: () => far.turnOff(), pair: o => far.pair({ say: o?.say, phrase: o?.phrase }), answer: (id, yes) => far.answer(id, yes === true), unpair: () => far.unpair(), allow: (id, say) => far.allow(id, say), remove: id => far.remove(id), unblock: id => far.unblock(id), reset: () => far.reset(), reopen: () => far.reopen(),
  ...Object.fromEntries(["begin", "again", "anyway", "another", "leave", "release", "calm", "take"].map(k => [k, o => far[k](o)])), here: how => far.here(QUIET && how === "behind" ? "front" : how), page: what => { if (!QUIET && Object.hasOwn(PAGES, what)) shell.openExternal(PAGES[what]); else if (!QUIET && what === "app" && APP) shell.openPath(APP); },
  copy: what => { const s = far.state(), t = { address: s.address, on: s.commands.on.join("\r\n"), off: s.commands.off.join("\r\n"), ...s.typed }[what]; if (t && !QUIET) clipboard.writeText(t); return !!t; } };
ask("far", () => (far ? { ...far.state(), boot: boot(), folder: data() } : null));
ask("far-do", (what, ...a) => { if (!far || !Object.hasOwn(FAR, what)) throw new Error("no such act"); return FAR[what](...a); });
// false: the disk refused one of them. It counts all the same until the app ends, and the window puts back what was there.
ask("prefs", p => { let kept = true; const write = some => { kept = setPrefs(some) && kept; }; if (typeof p?.boot === "boolean") boot(p.boot); if (typeof p?.sound === "boolean") write({ sound: p.sound });
  if (["system", "light", "dark"].includes(p?.theme)) { write({ theme: p.theme }); nativeTheme.themeSource = p.theme; } if (Number.isFinite(p?.pause) && p.pause >= 0) write({ pause: p.pause }); if (Array.isArray(p?.muted) && p.muted.every(isName)) write({ muted: [...new Set(p.muted)] });
  if (typeof p?.update === "boolean") { write({ update: p.update }); newer.turned(); } ringer.menu(); tell("changed"); return kept; });
// What else the settings ask for. The addresses are fixed here: the window gives only the name of one. In a test nothing leaves the app: it hears what would be opened.
const PLACES = { manual: "https://github.com/Casadororo/lume/blob/main/docs/manual.md", github: "https://github.com/Casadororo/lume" }, LICENSE = JSON.parse(fs.readFileSync(path.join(here, "../package.json"), "utf8")).license;
let section = "general"; // of the settings: the one that was open, until the app ends, also when the window is made anew
ask("section", name => (typeof name === "string" ? (section = word(name, 20)) : section));
ask("about", () => ({ version: app.getVersion(), license: LICENSE }));
ask("page", name => { if (!Object.hasOwn(PLACES, name)) return; if (QUIET) app.emit("lume:outside", PLACES[name]); else shell.openExternal(PLACES[name]); });
ask("logs", () => { if (QUIET) app.emit("lume:outside", data()); else shell.openPath(data()); }); // where erros.log is
ask("quit", () => { setPrefs({ left: true }); app.quit(); }); // as "Sair" beside the clock
function openSettings() { show(); const say = () => tell("settings"); if (win.webContents.isLoading()) win.webContents.once("did-finish-load", say); else { win.webContents.focus(); say(); } }
ask("try-sound", () => play());
ask("update", what => { if (what === "look") newer.look(); if (what === "go") newer.go(); return INSTALLED || QUIET ? newer.state() : null; });
ask("release", () => { if (!QUIET) shell.openExternal("https://github.com/Casadororo/lume/releases/latest"); });
ask("reveal", async () => { const mine = view; await ready; if (!mine || view !== mine) return; if (stoodAside) { stoodAside.push(mine); return; } mine.setVisible(true); mine.webContents?.focus(); });
// A view lies over all that the window draws, so what drops from a bar beside a page would lie under it. For that the views that are in sight give their pictures, and then step aside.
const inSightViews = () => win.contentView.children.filter(v => v.webContents && v.webContents !== win.webContents && v.getVisible());
// The picture of a view, as large as the view is now. One whose size has just changed may still give the picture of before, and a page that is stuck may give none, or
// never answer: it is asked again until the picture has the shape of the view, and after STILL_WAIT the last that came is taken, if one came.
const STILL_WAIT = 3000, inMs = ms => new Promise(y => setTimeout(y, Math.max(0, ms)));
async function still(v) {
  let last = null;
  for (const end = Date.now() + STILL_WAIT; v.webContents && !v.webContents.isDestroyed(); await inMs(40)) {
    const i = await Promise.race([v.webContents.capturePage().catch(() => null), inMs(end - Date.now())]), b = v.getBounds();
    if (i && !i.isEmpty()) { last = i; const s = i.getSize(); if (Math.abs(s.width * b.height / (s.height * b.width) - 1) < .01) break; }
    if (Date.now() >= end) break;
  }
  return last && { ...v.getBounds(), src: last.toDataURL() };
}
// of what there is something to see: the balloon that is put away has one dot of it in the window
ask("picture", async () => (await Promise.all(inSightViews().filter(v => (b => b.width > 0 && b.height > 0 && b.x + b.width > 1)(v.getBounds())).map(still))).filter(Boolean));
ask("aside", on => { if (on && !stoodAside) { stoodAside = inSightViews(); for (const v of stoodAside) v.setVisible(false); } else if (!on && stoodAside) { for (const v of stoodAside) if (v.webContents && !v.webContents.isDestroyed()) v.setVisible(true); stoodAside = null; } });
ask("write", key => { if (typeof key !== "string" || !view || !drafts[placeOf(now)]?.given[key]?.asks) return; if (key !== writing) settle(); writing = key; strip("", true); view.webContents.send("show", key); });
ask("beside", l => { if (!now || !Array.isArray(l)) return; const was = lastOwn !== null && rowsIn.get(lastOwn) === false; rowsIn = new Map(l.filter(Array.isArray).map(([k, on]) => [k, on === true])); if (frame?.round && waiting().length && was !== (lastOwn !== null && rowsIn.get(lastOwn) === false)) strip(); });
ask("drop", slot => { if (!now) return; const w = drafts[placeOf(now)]?.words; if (w && typeof slot === "string" && Object.hasOwn(w, slot)) delete w[slot]; tidy(placeOf(now)); tell("changed"); });
ask("back", () => { if (view?.webContents.navigationHistory.canGoBack()) view.webContents.navigationHistory.goBack(); });
ask("again", () => view?.webContents.reload());
ask("place", r => { const other = frame?.round !== r.round; frame = { ...r, ...Object.fromEntries(["x", "y", "width", "height"].map(k => [k, Math.max(0, Math.round(r[k]))])) }; laid(); stand(); if (other && waiting().length) strip(); if (view) view.setBorderRadius(r.round ? 6 : 0); if (view) view.setBounds({ x: Math.round(r.x), y: Math.round(r.y), width: Math.max(0, Math.round(r.width)), height: Math.max(0, Math.round(r.height)) }); });
ask("pass", (d, on) => pass(known(d), on));
ask("seen-all", l => looked(l.map(known)));
ask("run", async d => { const v = store.version(known(d).project, d.id, d.n); if (!v?.run) return "Esta entrega não tem o que executar."; const no = await agreed(v.run); if (no) return no; seen[`${d.project}/${d.id}`] = Math.max(seen[`${d.project}/${d.id}`] || 0, d.n); remember(); return QUIET ? "" : launch(v.run, shell.openPath); });
// A program runs outside of everything that holds a page, so the first time the person sees which one it is, whole, and says yes.
async function agreed(f) {
  if (!isHere(f)) return "O programa desta entrega não está neste computador, então o Lume não o abre."; if (!fs.existsSync(f)) return `O programa não está mais aqui: ${f}`; if (prefs().ran.includes(f)) return "";
  const { response } = await dialog.showMessageBox(win, { type: "warning", title: "Lume", message: "Executar este programa?", detail: `${f}\n\nEle roda fora do Lume, com acesso aos seus arquivos. O Lume só pergunta na primeira vez de cada programa.`, buttons: ["Executar", "Cancelar"], defaultId: 1, cancelId: 1, noLink: true });
  if (response !== 0) return "Nada foi executado."; setPrefs({ ran: [...prefs().ran, f] }); return "";
}
ask("pick", on => { picked = null; if (on) fold(); view?.webContents.send("pick", !!on); if (on) view?.webContents.focus(); });
const photo = () => { if (!picked?.png) return undefined; const shot = `${randomUUID()}.png`; fs.mkdirSync(store.talk(now.project), { recursive: true }); fs.writeFileSync(store.shot(now.project, shot), picked.png); return shot; };
// d: the delivery that the words stand beside. When another one is open by now, or none, nothing is said.
ask("comment", (text, d) => {
  if (!now || !view || (d && placeOf(d) !== placeOf(now)) || !sayComment(store, now, text, { page: pageOf(view.webContents.getURL()), where: picked?.where, shot: photo })) return false;
  picked = null; return true;
});
ask("remove", (project, id) => { const l = store.feedback(project).find(x => x.id === id && x.kind === "comment"); if (l) store.say(project, { kind: "removed", ref: id }); });
ask("copy", project => { const l = store.feedback(project).filter(x => !x.read); clipboard.writeText(store.words(project, l)); return l.length; });

// From the page of a delivery. It may only say where a click fell and give answers, and those are data, never the owner's words.
const fromPage = (e, f) => { if (view && e.sender === view.webContents && e.senderFrame === view.webContents.mainFrame && ofHost(new URL(e.senderFrame.url).hostname)?.id === now.id) f(); };
ipcMain.on("picked", (e, p) => fromPage(e, async () => {
  const mine = view; if (!p) { tell("picked", null); return; }
  let image = null; try { image = await mine.webContents.capturePage(); if (image.isEmpty()) image = null; } catch { /* the place is kept without its picture */ }
  if (view !== mine) return;
  mine.webContents.send("pick", false);
  const small = image && image.getSize().width > 1600 ? image.resize({ width: 1600 }) : image;
  picked = { png: small?.toPNG(), where: spotOf(p) };
  tell("picked", { image: small?.resize({ width: 560 }).toDataURL(), near: picked.where.near });
}));
let budget = 1000; setInterval(() => { budget = 1000; }, 60000).unref();
// the page waits for this one, so it is always answered, and once: Electron sends the first value that is set
ipcMain.on("answers", (e, s) => { let a = {}; if (view && e.sender === view.webContents && now) try { had.clear(); scaled(s); a = standing(now); knew = new Map([...store.answers(now.project, now.id, now.n)].map(([k, l]) => [k, l.id])); } catch { /* none yet */ } e.returnValue = a; });
ipcMain.on("named", (e, l) => fromPage(e, () => { if (Array.isArray(l)) tell("named", { place: placeOf(now), names: l.slice(0, 200).map(x => ({ key: word(x?.key, 120), question: word(x?.question, 160), choice: word(x?.choice, 160) })) }); }));
ipcMain.on("asks", (e, l) => fromPage(e, () => {
  const a = store.asked(now.project, now.id, now.n), k = placeOf(now), had = seen.asks?.[k] || [], more = a.some && Array.isArray(l) ? l.slice(0, 200).map(x => word(x, 120)).filter(x => x && !a.keys.includes(x) && !had.includes(x)) : []; if (!more.length) return;
  const mine = `${now.project}/${now.id}/`; seen.asks = Object.fromEntries(Object.entries(seen.asks || {}).filter(([x]) => !x.startsWith(mine) || x === k)); seen.asks[k] = [...had, ...more].slice(0, 200); remember(); tell("changed");
}));
// What is not kept is said, though not at every letter.
// A field that was too long and took a text again is told anew when it is too long once more.
let warned = 0, wide = ""; const full = t => { if (Date.now() - warned > 15000) { warned = Date.now(); trouble(t); } }, longIn = k => { if (wide !== k) warned = 0; wide = k; full("Cabem perto de 20 mil letras num campo. O que entrou por último não está guardado: encurte o texto."); };
ipcMain.on("answer", (e, key, value, said, was) => fromPage(e, () => {
  if (budget-- <= 0) { full("Esta página mandou respostas demais de uma vez. As últimas não estão guardadas."); return; }
  const x = answerOf(key, value, said); if (!x) { if (value?.length > LIMITS.value) longIn(`${placeOf(now)} ${key}`); return; }
  if (wide === `${placeOf(now)} ${key}`) wide = "";
  const { key: k, ...given } = x, a = said?.asks, old = Object.fromEntries(Object.entries(was && typeof was === "object" ? was : {}).filter(([, v]) => v === null || (typeof v === "string" && v.length < 20000)).slice(0, 200));
  chose(k, { ...given, page: pageOf(e.senderFrame.url), ...(a && typeof a === "object" && { asks: { v: word(a.v, 160), hint: flat(a.hint).slice(0, 160) } }) }, old, said?.own);
}));

// Where the option stands whose balloon is open: null when it is not to be seen in the page at all, and "moves" while the page scrolls.
const dot = x => (Number.isFinite(x) ? x : 0);
ipcMain.on("scale", (e, s) => fromPage(e, () => { scaled(s); view.webContents.send("notes", { notes: notes(now), open: writing, ...box }); }));
ipcMain.on("spot", (e, key, s) => fromPage(e, () => { if (key !== writing) return; if (s === "moves") { glide(true, 700); return; } spot = s && { x: dot(s.x), y: dot(s.y), seen: !!s.seen }; glide(false); stand(); }));
ipcMain.on("away", e => fromPage(e, () => fold()));
// A click on a tag. What was saved waits again while it is looked at, with the words it was saved with, and not those of the page.
ipcMain.on("open", (e, key, a) => fromPage(e, () => {
  if (Date.now() - hand.at > 1500 || typeof key !== "string") return; const k = placeOf(now), given = drafts[k]?.given || {}, l = Object.hasOwn(given, key) ? null : store.answers(now.project, now.id, now.n).get(key);
  if (key !== writing) settle(); if (l?.text && a && typeof a === "object") { (drafts[k] ||= { given: {}, was: {} }).given[key] = { ...Object.fromEntries(["value", "question", "choice", "page"].filter(n => l[n] !== undefined).map(n => [n, l[n]])), asks: { v: word(a.v, 160), hint: flat(a.hint).slice(0, 160) } }; keep(); told(); } else if (!given[key]?.asks) return;
  writing = key; reopened = l ? key : null; touched = true; strip("", true);
}));

// Written down where the settings are, and begun again when it has grown long.
function mishap(e) { const f = path.join(data(), "erros.log"), text = `${new Date().toISOString()} ${e?.stack || e}\n`; console.error(text); try { if ((fs.statSync(f, { throwIfNoEntry: false })?.size || 0) > 2e5) fs.rmSync(f); fs.appendFileSync(f, text); } catch { /* it was said above */ } }

// The window. It is made again each time it opens, so while only the icon is there the app takes little room. behind: only its button in the taskbar, with the number.
function open({ behind = false } = {}) {
  win = new BrowserWindow({ width: 1500, height: 940, minWidth: 860, minHeight: 560, show: false, title: "Lume", autoHideMenuBar: true, backgroundColor: nativeTheme.shouldUseDarkColors ? "#2b3130" : "#d8dddc", titleBarStyle: "hidden", titleBarOverlay: controls(), ...(QUIET && { x: process.platform === "win32" ? -8000 : 0, y: 0, skipTaskbar: true, focusable: false }),
    webPreferences: { preload: path.join(here, "shell.cjs"), autoplayPolicy: "no-user-gesture-required", sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: !QUIET } });
  win.removeMenu();
  win.webContents.on("will-navigate", e => e.preventDefault()); win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("before-input-event", (_e, k) => { if (k.type === "keyDown" && k.key === "F12") win.webContents.toggleDevTools(); });
  win.once("ready-to-show", () => { if (QUIET) win.showInactive(); else if (behind) { if (process.platform === "win32") { win.setOpacity(0); win.showInactive(); win.minimize(); win.setOpacity(1); } else win.minimize(); } else win.show(); count(); });
  win.on("close", () => leave());
  win.on("closed", () => { win = null; view = null; band?.webContents?.close(); note?.webContents?.close(); band = note = null; bandReady = noteReady = false; stoodAside = null; });
  win.on("focus", () => { tell("changed"); });
  win.loadURL("lume://app/index.html");
}

// The command starts the app. A program that is started so holds what its caller had open, and whoever waits for the output of the command
// would wait until the app is closed. So this one ends at once, and Electron starts the app again with nothing in its hands.
const CALLED = "--from-command", first = app.requestSingleInstanceLock();
if (!first) app.quit();
else if (process.argv.includes(CALLED)) { app.relaunch({ args: process.argv.slice(1).filter(a => a !== CALLED) }); app.quit(); }
else {
  // `--tray` is the command of the agent, or the system at its start: only the icon beside the clock, no window
  app.on("second-instance", (_e, argv) => { if (leaving) app.relaunch({ args: process.argv.slice(1).filter(a => a !== "--tray") }); else if (!argv.includes("--tray")) show(); else { const f = folder(); if (!store && f && fs.existsSync(f)) use(f); else { tell("changed"); drawCovers(); check(); } } });
  app.on("select-client-certificate", (e, _w, _u, _l, use) => { e.preventDefault(); use(); }); // a site that asks who the person is gets no certificate of theirs
  app.on("will-quit", () => { for (const p of pens) p.last(); });
  app.on("window-all-closed", () => { /* it stays beside the clock, and tells what arrives */ });
  // Ctrl+, opens the settings from anywhere, also from inside a delivered page, which has the keyboard then. A page makes no such key by itself.
  app.on("web-contents-created", (_e, wc) => wc.on("before-input-event", (e, k) => { if (k.type === "keyDown" && k.key === "," && k.control && !k.alt && !k.shift && win) { e.preventDefault(); openSettings(); } }));
  app.whenReady().then(() => {
    // The last net. Electron answers an error that nobody caught with a box of the system, which holds the app until somebody presses it, and there may be nobody.
    process.on("uncaughtException", e => { mishap(e); tell("trouble", "Algo falhou dentro do Lume, e ele continua aberto. O que houve está em erros.log, na pasta das configurações dele."); }); process.on("unhandledRejection", mishap);
    for (const s of [process.stdout, process.stderr]) s.on("error", () => { /* nobody listens there any more */ });
    protocol.handle("lume", own);
    for (const [name, allowed] of [["persist:entregas", ["fullscreen", "pointerLock"]], ["covers", []]]) {
      const pages = session.fromPartition(name); if (name === "covers") pages.setProxy({ mode: "fixed_servers", proxyRules: "http://127.0.0.1:9", proxyBypassRules: "<-loopback>" }); // a proxy that is not there: no way out at all
       // only the delivery that is open answers, or the one whose picture is taken: another one is no address at all
      pages.protocol.handle("entrega", q => { const d = name === "covers" ? shooting : now; const r = d && new URL(q.url).hostname === hostOf(d) ? delivered(q) : none(); if (name === "covers") r.headers.set("content-security-policy", "sandbox allow-scripts allow-same-origin allow-forms"); return r; }); // unseen it opens no window, no box and no printer
      pages.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"] }, (q, go) => go({ cancel: name === "covers" || near(q.url) }));
      const may = p => allowed.includes(p) || (name !== "covers" && p === "clipboard-sanitized-write" && Date.now() - hand.at < 1500); // a button that copies, just after it was pressed
      pages.setPermissionRequestHandler((_w, p, yes) => yes(may(p))); pages.setPermissionCheckHandler((_w, p) => may(p));
      pages.on("will-download", (e, i) => { if (name === "covers" || !i.hasUserGesture() || !spend(5000)) e.preventDefault(); });
    }
    session.defaultSession.setPermissionRequestHandler((_w, _p, yes) => yes(false)); quiet();
    if (!QUIET) nativeTheme.themeSource = prefs().theme; // in a test the theme is chosen by the test
    ringer.start(); openFar(); const last = folder(); if (last) { if (fs.existsSync(last)) use(last); else lost = last; }
    if (INSTALLED) { writeCommand(); newer.look(); setInterval(newer.look, 864e5).unref(); } if (QUIET) app.on("lume:latest", newer.heard);
    if (process.argv.includes("--tray")) count(); else show();
  });
}
