// The app. The window (the shell) shows lists and comments; a delivery runs in a view of its own, in another session,
// sandboxed, on an origin of its own: entrega://v<n>.<delivery>.<project>.vitrine/ (vitrine was the
// name of the app, and what a page kept in its storage hangs on this address). It reaches its own files and the
// internet, never the disk, the shell, another delivery or what listens on this computer and the network around it.
import { app, BrowserWindow, WebContentsView, clipboard, dialog, ipcMain, nativeTheme, net, protocol, session, shell } from "electron";
import fs from "node:fs";
import os from "node:os"; import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { RULES } from "../src/agent.mjs";
import { keyOf, notices } from "../src/notices.mjs";
import { Store, chosen, flat, isName } from "../src/store.mjs";
import { choose, data, folder, prefs, setPrefs } from "../src/where.mjs";
import { bell, boot } from "./bell.mjs";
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
const SHELL = new Set(["index.html", "shell.js", "shell.css", "main-view.js", "main-view.css", "archivo.woff2", "strip.html", "strip.js", "strip.css", "note.html", "note.js", "sound.wav"]);
function own(request) {
  const url = new URL(request.url), p = pathOf(url), [kind, name, ext, n, ...rest] = p.split("/");
  if (SHELL.has(p)) return send(path.join(here, p), type(p), request, { "cache-control": "no-store" });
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
// seen.words how many of the notices of each project were read; seen.told the last version that rang.
let store = null, seen = {}, watcher = null, soon, lost = "";
const STATE = () => path.join(store.own, "visto.json");
const remember = () => { fs.writeFileSync(`${STATE()}.part`, JSON.stringify(seen)); fs.renameSync(`${STATE()}.part`, STATE()); count(); };
function use(dir) {
  leave(); watcher?.close(); watcher = null; seen = {}; store = null; lost = "";
  try { store = new Store(dir); } catch (e) { lost = `${dir}: ${e.message}`; return false; }
  try { seen = JSON.parse(fs.readFileSync(STATE(), "utf8")) || {}; } catch { /* the first time */ }
  try { drafts = JSON.parse(fs.readFileSync(DRAFTS(), "utf8")) || {}; } catch { drafts = {}; } for (const k of Object.keys(drafts)) { const [p, i, n] = k.split("/"); if (!store.head(p, i, +n) || typeof drafts[k]?.given !== "object" || !drafts[k].given) delete drafts[k]; }
  try {
    const gone = () => { watcher?.close(); watcher = null; if (store && !fs.existsSync(store.root)) { leave(); lost = store.root; store = null; } tell("changed"); };
    watcher = fs.watch(store.root, { recursive: true }, () => { clearTimeout(soon); soon = setTimeout(() => { if (store && !fs.existsSync(store.root)) return gone(); tell("changed"); drawCovers(); check(); }, 250); });
    watcher.on("error", gone); // of a folder that went away Windows says an error, and Linux only that something changed
  } catch { /* the list is still read when the window comes back */ }
  drawCovers(); check(); return true;
}
// A folder with other things in it stays as it is: the deliveries get one of their own inside.
const home = dir => (Store.is(dir) || !fs.existsSync(dir) || !fs.readdirSync(dir).length ? dir : path.join(dir, "Lume"));
const usual = () => { const [now, before] = ["Lume", "Vitrine"].map(n => path.join(app.getPath("documents"), n)); return Store.is(before) && !Store.is(now) ? before : now; };

const drawing = d => path.join(store.own, "capas", d.project, `${d.id}-${d.n}.jpg`);

let win, view, now, picked, ready;
const tell = (what, data) => { if (win && !win.isDestroyed()) win.webContents.send(what, data); };
// What a page still waits for: its questions without an answer, also those whose key exists only when the page runs (seen.asks), until the person says they will not answer (seen.passed).
function lacking(d, lines) {
  const a = store.asked(d.project, d.id, d.n), keys = [...new Set([...a.keys, ...(seen.asks?.[placeOf(d)] || [])])]; if (!a.some && !keys.length) return 0;
  const given = new Map(lines.filter(l => l.kind === "answer" && l.delivery === d.id && l.version <= d.n).map(l => [l.key, l.value])); for (const [k, x] of Object.entries(drafts[placeOf(d)]?.given || {})) given.set(k, x.value);
  return Store.unanswered({ some: a.some, keys }, [...given].filter(([, v]) => v !== null).map(([k]) => k));
}
// Marked as seen by the person, and with which choices still not saved.
const held = d => JSON.stringify(drafts[placeOf(d)]?.given || {}), passed = d => { const p = seen.passed?.[keyOf(d)], is = (p?.n ?? p) === d.n; return { passed: is, left: is && p.given === held(d) }; };
const listed = () => { const talk = new Map(), lines = p => talk.get(p) || talk.set(p, store.feedback(p)).get(p); return store.list().map(d => (d.main ? { ...d, ...news(d), later: (seen[keyOf(d)] || 0) < d.n } : { ...d, waits: Object.keys(drafts[placeOf(d)]?.given || {}).length, isNew: (seen[`${d.project}/${d.id}`] || 0) < d.n, first: !seen[`${d.project}/${d.id}`], lacks: lacking(d, lines(d.project)), ...passed(d), drawn: fs.existsSync(drawing(d)) })); };
// What is new in a main page, piece by piece. The first time all of it is, so nothing is marked.
function news(d) {
  const b = store.book(d.project, d.id, d.n), was = seen.main?.[`${d.project}/${d.id}`]; if (!b) return { broken: true, marks: {}, questions: [] };
  return { isNew: !was, marks: was ? Object.fromEntries(Object.entries(b.marks).filter(([id, word]) => was[id] !== word).map(([id]) => [id, was[id] ? "changed" : "new"])) : {}, questions: b.book.questions.map(q => q.id) };
}
function saw(d, ids) {
  const b = store.book(d.project, d.id, store.list().find(x => x.project === d.project && x.id === d.id)?.n); if (!b) return; const k = `${d.project}/${d.id}`, was = ((seen.main ||= {})[k] ||= {}); let some = false;
  for (const id of ids || Object.keys(b.marks)) if (Object.hasOwn(b.marks, id) && was[id] !== b.marks[id]) { was[id] = b.marks[id]; some = true; } if (some) remember();
}
const said = () => Object.fromEntries([...new Set(store.list().map(d => d.project))].map(p => [p, store.feedback(p)]));

// ---- telling the person ----
const play = () => { if (!win) open({ behind: true }); if (win.webContents.isLoading()) win.webContents.once("did-finish-load", () => tell("sound")); else tell("sound"); };
const ringer = bell({ open: show, window: () => (win && !win.isDestroyed() ? win : null), play }), count = () => ringer.mark(store ? notices(store, seen).filter(x => x.unread).length : 0);
// The list in front of the eyes tells by itself what was delivered; a delivery that is open covers it.
const looking = () => !!win && !win.isDestroyed() && win.isFocused() && !view;
function check() {
  if (!store) { count(); return; }
  if (!seen.told) { seen.told = {}; for (const x of notices(store, seen)) { if (seen.main?.[x.key]) seen[x.key] ||= x.n; if (Date.now() - Date.parse(x.at) > 3e5) seen.told[x.key] = Math.max(seen.told[x.key] || 0, x.n); } remember(); } // what was there before the notices were does not ring
  const l = notices(store, seen).filter(x => (seen.told[x.key] || 0) < x.n); if (!l.length) { count(); return; }
  for (const x of l) seen.told[x.key] = Math.max(seen.told[x.key] || 0, x.n); remember();
  // with the window closed, its button comes to the taskbar, to carry the number
  const loud = l.filter(x => x.unread && !x.quiet && (x.kind === "words" || !looking())); if (loud.length) { if (!win) open({ behind: true }); ringer.ring(loud.map(x => x.key)); } count();
}
// From the icon beside the clock or the shortcut: the window in front.
function show() { if (prefs().left) setPrefs({ left: false }); if (!win) open(); else { if (win.isMinimized()) win.restore(); if (!QUIET) { win.show(); win.focus(); } } }

// Only the installed app is replaced by a newer one. In a test nothing is installed: the test hears which file would be.
const INSTALLED = app.isPackaged && !QUIET && !process.env.LUME_DATA, newer = updates({ version: app.getVersion(), dir: path.join(process.env.LUME_DATA || process.env.LOCALAPPDATA || process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"), "lume-update"),
  auto: () => prefs().update, fetch: (...a) => net.fetch(...a), tell: x => tell("update", x), quit: () => app.quit(), ...(QUIET && { start: f => { app.emit("lume:install", f); return app; } }) }); app.on("quit", newer.quitting);

// Not the internet: this computer, the network around it, and names that only mean something there.
const HOME = /^(?:(?:0|10|127)(?:\.\d+){3}|(?:169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))(?:\.\d+){2}|\[.*\]|[^.]+|.*\.(?:localhost|local|lan|internal|intranet|corp|home|home\.arpa))$/, near = u => { try { return HOME.test(new URL(u).hostname.replace(/\.+$/, "")); } catch { return true; } };
// The same for what does not pass by a request, as a call between browsers does: these addresses are found nowhere, in the whole app.
const span = (a, b, f) => Array.from({ length: b - a + 1 }, (_x, i) => f(a + i)), HERE = ["localhost", "local", "lan", "internal", "intranet", "corp", "home", "home.arpa"],
  NOWHERE = [...["0", "10", "127"].flatMap(a => span(0, 9, n => `${a}.${n}*`)), "169.254.*", "192.168.*", ...span(16, 31, n => `172.${n}.*`), ...span(64, 127, n => `100.${n}.*`), "[*", ...["localhost", os.hostname().toLowerCase(), ...HERE.map(n => `*.${n}`)].flatMap(n => [n, `${n}.`])];
app.commandLine.appendSwitch("host-resolver-rules", NOWHERE.map(n => `MAP ${n} ~NOTFOUND`).join(", "));

// ---- choices made in a page ----
// They wait here, on the disk too, until the person saves them or puts them back. { "project/id/version": { given: { key: { value, question, choice, text, page } },
// was: what the page itself had stored before the first of them } }
const DRAFTS = () => path.join(store.own, "escolhas.json"), placeOf = d => `${d.project}/${d.id}/${d.n}`; let drafts = {}, keeping;
const keep = () => { clearTimeout(keeping); const f = DRAFTS(), mine = drafts; keeping = setTimeout(() => { fs.writeFileSync(`${f}.part`, JSON.stringify(mine)); fs.renameSync(`${f}.part`, f); }, 200); };
const waiting = () => Object.entries((now && drafts[placeOf(now)]?.given) || {});
const values = d => ({ ...Object.fromEntries([...store.answers(d.project, d.id, d.n)].map(([k, l]) => [k, l.value])), ...Object.fromEntries(Object.entries(drafts[placeOf(d)]?.given || {}).map(([k, x]) => [k, x.value])) });
// What the person wrote for a choice, for the tag at its option. What is saved is read from the disk when a page opens and when it is saved, and not at each drawing.
let wrote = []; const reread = d => { wrote = [...store.answers(d.project, d.id, d.n)].filter(([, l]) => l.text); };
const notes = d => { const given = drafts[placeOf(d)]?.given || {}; return [...Object.entries(given).filter(([, x]) => x.asks), ...wrote.filter(([k]) => !Object.hasOwn(given, k))].slice(0, 300).map(([key, x]) => ({ key, text: flat((x.text || "").slice(0, 90)) })); };
const standing = d => ({ answers: values(d), notes: notes(d) });
// A choice that asks for words has a balloon for them: asks is what the page said about it, its option (v) and the hint. What was typed for an option is remembered.
// writing is the choice whose balloon is open, and reopened the same when it was saved before and is only looked at again.
let settled = 0, newest = "", writing = null, reopened = null, talking; const typed = new Map(), slotOf = (key, x) => createHash("sha1").update(JSON.stringify([placeOf(now), key, x.question, x.choice, x.value, x.asks?.v])).digest("hex"), told = () => { clearTimeout(talking); talking = setTimeout(() => tell("changed"), 120); };
const cut = (s, n) => flat(s.slice(0, n)) + (s.length > n ? `… (mais ${s.length - n} letras)` : ""), label = (key, x) => { const q = flat(x.question || key); return `${q}${/[?!:.]$/.test(q) ? "" : ":"} ${cut(String(chosen(x)), 400)}`; }, same = (l, x) => l?.version === now.n && JSON.stringify(l.value) === JSON.stringify(x.value) && (l.text || "") === (x.text || "");
const weights = new WeakMap(), weight = x => { if (!weights.has(x)) weights.set(x, JSON.stringify(x.value).length); return weights.get(x); };
function chose(key, x, was) {
  const k = placeOf(now), given = drafts[k]?.given || {}, before = JSON.stringify(given[key]); if (!before && Object.keys(given).length >= 300) return; if (Object.entries(given).reduce((n, [k, g]) => n + (k === key ? 0 : weight(g)), weight(x)) > 5e5) return;
  const mine = (drafts[k] ||= { given: {}, was: {} }), saved = store.answers(now.project, now.id, now.n).get(key), all = { ...was, ...mine.was }; if (JSON.stringify(all).length < 1e6) mine.was = all;
  // What the person wrote goes along only when the hand of the person changed the answer, the question is the same and the option it was written for is still chosen.
  // Else it waits for the same words to come back.
  const byHand = Date.now() - hand.at < 1500; if (x.asks) {
    const from = given[key] ?? saved, alike = l => l && l.question === x.question && l.choice === x.choice && JSON.stringify(l.value) === JSON.stringify(x.value), goes = from && from.question === x.question && (alike(from) || (byHand && (from.asks ? from.asks.v === x.asks.v : [from.value].flat().map(String).includes(x.asks.v))));
    const slot = slotOf(key, x), text = goes ? from.text : typed.get(slot) ?? (alike(saved) ? saved.text : ""); if (text) { x.text = text; typed.set(slot, text); }
  }
  // the same as what is saved, or nothing where nothing was: there is nothing to save, unless the person comes back to write
  if (saved ? same(saved, x) && !(x.asks && byHand) : x.value === null) delete mine.given[key]; else mine.given[key] = x;
  if (!Object.keys(mine.given).length) delete drafts[k]; keep(); const is = JSON.stringify(drafts[k]?.given[key]); if (is === before) return;
  // the comments say all that waits, and the strip does when they are hidden, so what is saved was seen. A button that has just come, or stands over other words now, takes no click yet
  settled = Date.now(); newest = is ? key : ""; if (is && x.asks && byHand) { writing = key; reopened = null; } aim ||= !!is && !!x.asks && byHand; redraw ||= setTimeout(() => { const f = aim; redraw = 0; aim = false; strip("", f); }, 16); told();
}
let redraw = 0, aim = false; // one drawing for many answers
// What the person types in the balloon. From then on what the page changes is no longer by the hand that was in it.
function write(slot, t) { const x = waiting().find(([k, x]) => x.asks && slotOf(k, x) === slot)?.[1]; if (!x) return; const text = prose(t); typed.set(slot, text); hand.at = 0; if (text) x.text = text; else delete x.text; keep(); told(); if (spot && !spot.seen) view.webContents.send("show", writing); }
function save() {
  if (Date.now() - settled < 450 || !waiting().length) return; const d = now, had = store.answers(d.project, d.id, d.n), l = waiting().filter(([key, x]) => !same(had.get(key), x));
  try { if (l.length) store.say(d.project, ...l.map(([key, { asks, ...x }]) => ({ kind: "answer", delivery: d.id, version: d.n, key, ...x }))); } catch (e) { console.error(e); strip("failed"); return; }
  delete drafts[placeOf(d)]; writing = null; keep(); reread(d); view.webContents.send("answers", standing(d)); strip("saved"); tell("changed");
}
function discard() {
  const l = waiting(); if (!l.length) return; const { was } = drafts[placeOf(now)]; delete drafts[placeOf(now)]; writing = null; typed.clear(); keep();
  view.webContents.send("discard", { ...standing(now), was, keys: l.map(([k]) => k) }); strip(); tell("changed");
}
// The balloon closes into its tag. What was saved before and did not change leaves nothing to save.
function fold(back) {
  if (writing === null) return; const k = placeOf(now), x = drafts[k]?.given[writing];
  if (reopened === writing && x && (x.text || "") === (store.answers(now.project, now.id, now.n).get(writing)?.text || "")) { delete drafts[k].given[writing]; if (!Object.keys(drafts[k].given).length) delete drafts[k]; keep(); told(); }
  writing = reopened = null; strip(); if (back && !QUIET) view.webContents.focus();
}
// The strip lies over the page, in the lower corner, as a view of its own: the page cannot touch it, and it does not push the page.
let band = null, bandReady = false, size = { w: 320, h: 92 }, frame = null, closing;
const over = page => { const v = new WebContentsView({ webPreferences: { preload: path.join(here, "strip.cjs"), focusOnNavigation: false, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: !QUIET } }); v.setBackgroundColor("#00000000"); v.webContents.loadURL(`lume://app/${page}`); saves(v.webContents); return v; };
const lift = (v, on) => { if (!v || !win || win.isDestroyed()) return; const kids = win.contentView.children, is = kids.includes(v); if (!on) { if (is) win.contentView.removeChildView(v); } else if (!is) win.contentView.addChildView(v, v === band && kids.includes(note) ? kids.indexOf(note) : undefined); }; // one that stands there already is left alone: put again, it would lose the keyboard
function strip(state = "", focus = false) {
  clearTimeout(closing); const l = waiting(), count = l.length; balloon(focus); if (view) view.webContents.send("notes", { notes: notes(now), open: writing, ...box });
  if (!view || (!count && !state)) { lift(band, false); if (bandReady) band.webContents.send("strip", { count: 0 }); return; }
  band ||= over("strip.html"); lift(band, true); laid();
  if (bandReady) band.webContents.send("strip", { count, state, all: frame && !frame.round ? l.filter(([k]) => state || k !== writing).map(([k, x]) => ({ says: label(k, x), wrote: cut(x.text || "", 200), on: k === newest })) : [], fresh: Date.now() - settled < 500, h: frame?.h, c: frame?.c }); if (state === "saved") closing = setTimeout(() => strip(), 1900);
}
const saves = wc => wc.on("before-input-event", (e, k) => { if (k.type === "keyDown" && k.control && !k.alt && !k.shift && k.key.toLowerCase() === "s" && waiting().length) { e.preventDefault(); save(); } });
const laid = () => { if (band && frame) band.setBounds(frame.width > 0 ? { x: Math.round(frame.x + frame.width - size.w), y: Math.round(frame.y + frame.height - size.h), width: size.w, height: size.h } : { x: 0, y: 0, width: 0, height: 0 }); };

// What a choice asks for is written in a balloon beside its option. It is a view of its own too: the page can not write in it, nor cover it, and only says
// where the option stands. A view always moves a moment after the page does. So the page keeps a picture of the balloon under it, hung on the option, which the
// browser moves together with the page (see delivery.cjs), and while the page scrolls the view steps aside and the picture is what is seen.
let note = null, noteReady = false, box = { w: 300, h: 112 }, spot = null, beside = null, gliding = false, rest, photo;
function balloon(focus) {
  const x = view && writing !== null ? drafts[placeOf(now)]?.given[writing] : null;
  if (!x?.asks) { writing = beside = null; lift(note, false); if (noteReady) note.webContents.send("strip", { slot: null, label: "", text: "" }); return; } // empty, so that it opens with what is waiting and not with what it had
  if (beside !== writing) { const mine = beside = writing; spot = undefined; setTimeout(() => { if (beside === mine && spot === undefined) { spot = null; stand(); } }, 400); } // a page that does not say where: then in the corner
  if (!note) { note = over("note.html"); note.setBorderRadius(8); } lift(note, true); stand(); if (focus && !QUIET) note.webContents.focus();
  if (noteReady) note.webContents.send("strip", { slot: slotOf(writing, x), label: label(writing, x), hint: flat(x.asks.hint), text: x.text || "", focus, h: frame?.h, c: frame?.c });
}
const between = (v, a, b) => Math.round(Math.max(a, Math.min(v, b)));
function stand() {
  if (!note || !frame || writing === null) return; const away = gliding || spot === undefined || (spot && !spot.seen) || !(frame.width > 0);
  const x = between(spot ? frame.x + spot.x : 1e6, frame.x + 8, frame.x + frame.width - box.w - (spot ? 8 : 22)), y = between(spot ? frame.y + spot.y : 1e6, frame.y + 8, frame.y + frame.height - box.h - (spot ? 8 : 84));
  note.setBounds({ ...(away ? { x: 1 - box.w, y: win.getContentBounds().height - 1 } : { x, y }), width: box.w, height: box.h }); if (!away) pictured(); // aside is in the corner of the window by one dot, which its round corner leaves empty: a view that is hidden, or wholly outside, loses the keyboard, and the person may be writing
}
const pictured = () => { clearTimeout(photo); photo = setTimeout(async () => { const mine = view, key = writing; if (!mine || key === null || gliding) return; const i = await note.webContents.capturePage().catch(() => null); if (mine === view && key === writing && i && !i.isEmpty()) mine.webContents.send("photo", key, i.toPNG()); }, 60); };
const glide = (on, ms = 0) => { clearTimeout(rest); if (on) rest = setTimeout(() => glide(false), ms); if (on !== gliding) { gliding = on; stand(); } };
ipcMain.on("strip", (e, what, ...a) => {
  const mine = band && e.sender === band.webContents, own = note && e.sender === note.webContents; if (!mine && !own) return;
  if (what === "ready") { if (mine) bandReady = true; else noteReady = true; if (view) strip("", own); } else if (what === "save") save();
  else if (what === "size" && a[0] > 0 && a[1] > 0) { const to = { w: Math.min(900, Math.round(a[0])), h: Math.min(640, Math.round(a[1])) }; if (mine) { size = to; laid(); } else { const other = to.w !== box.w || to.h !== box.h; box = to; if (other && view) view.webContents.send("notes", { notes: notes(now), open: writing, ...box }); stand(); } }
  else if (mine) { if (what === "discard") discard(); }
  else if (what === "text" && typeof a[0] === "string") { write(a[0], a[1]); pictured(); } else if (what === "fold") fold(true);
  else if (what === "wheel" && view && a.every(Number.isFinite)) { const b = note.getBounds(); glide(true, 160); view.webContents.sendInputEvent({ type: "mouseWheel", x: Math.round(b.x + a[0] - frame.x), y: Math.round(b.y + a[1] - frame.y), deltaX: -a[2], deltaY: -a[3], canScroll: true }); }
});

// A page of the network that stood in a frame may have left a worker behind, which would go on without it.
const quiet = () => session.fromPartition("persist:entregas").clearStorageData({ storages: ["serviceworkers"] }).catch(() => {});
function leave() { picked = null; if (view) { const v = view; view = null; now = null; newest = ""; writing = reopened = null; glide(false); clearTimeout(redraw); redraw = 0; aim = false; strip(); win.contentView.removeChildView(v); v.webContents?.close(); quiet(); } }

// What the hand of the person did last in the page: one press opens one link, or saves one file, and a key that is held is one press.
let hand = { at: 0 }; const pressed = i => { if (/^(mouseDown|rawKeyDown|touchStart)$/i.test(i.type) && !i.modifiers?.some(m => /^isautorepeat$/i.test(m))) hand = { at: Date.now(), used: false }; else if (/^(mouseUp|touchEnd|gestureTap)$/i.test(i.type)) hand.at = Date.now(); };
const spend = ms => !hand.used && Date.now() - hand.at < ms && (hand.used = true);

function go(d) {
  const v = store.head(d.project, d.id, d.n), open = v?.main ? d.page : v?.open; if (!v || (v.main && !(typeof open === "string" && store.file(d.project, d.id, d.n, open.split(/[?#]/)[0])))) return false;
  leave(); if (!v.main) { seen[`${d.project}/${d.id}`] = Math.max(seen[`${d.project}/${d.id}`] || 0, d.n); remember(); }
  if (!open) return true;
  now = { project: d.project, id: d.id, n: d.n }; reread(now);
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
  wc.on("before-input-event", (e, k) => { if (k.type === "keyDown" && k.key === "F12") wc.toggleDevTools(); }); saves(wc); wc.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
  win.contentView.addChildView(mine); mine.setBounds({ x: 0, y: 0, width: 0, height: 0 });
  // its cover stands in its place until the page has something to show
  mine.setVisible(false); ready = Promise.race([new Promise(y => wc.once("dom-ready", () => setTimeout(y, 80))), new Promise(y => setTimeout(y, 1500))]);
  wc.on("did-finish-load", () => { if (view === mine && now) wc.send("name", [...store.answers(now.project, now.id, now.n).values()].filter(l => !l.question).slice(0, 200).map(({ key, value }) => ({ key, value }))); });
  wc.loadURL(`entrega://${host}/${open}`); strip();
  return true;
}

// A delivery without a cover gets one: its page is opened once, unseen, without sound or network and with a memory of its own, and photographed.
// a computer that is busy can miss the time of a page, so a page has two tries before it stays without a picture
const tries = new Map(), failed = d => `${drawing(d)}.nao`; let drawingNow = false, shooting = null;
async function drawCovers() {
  if (drawingNow || !store || !app.isReady()) return; const mine = store; drawingNow = true;
  try {
    for (let d; store === mine && (d = store.list().find(x => x.open && !x.cover && !(tries.get(hostOf(x)) > 1) && !fs.existsSync(drawing(x)) && !fs.existsSync(failed(x))));) {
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
const pageOf = u => { try { const x = new URL(u); return flat(pathOf(x) + x.search + x.hash).slice(0, 300); } catch { return ""; } };

// The three buttons of the window lie on the wall, whatever its paint is.
const controls = () => ({ color: "#00000000", symbolColor: nativeTheme.shouldUseDarkColors ? "#f2f4f3" : "#1c2221", height: 48 });
nativeTheme.on("updated", () => { if (win && !win.isDestroyed()) win.setTitleBarOverlay(controls()); });

// Only the shell may ask for these.
const ask = (name, f) => ipcMain.handle(name, (e, ...a) => { if (!win || e.sender !== win.webContents || !e.senderFrame?.url.startsWith("lume://app/")) throw new Error("not for you"); return f(...a); });
const known = d => { if (!d || !isName(d.project) || !isName(d.id) || !Number.isInteger(d.n)) throw new Error("no such delivery"); return d; };
ask("all", () => (store ? { folder: store.root, list: listed(), said: said(), pending: waiting().map(([key, x]) => ({ key: flat(key), id: key, ...x })), notices: notices(store, seen).filter((x, i) => x.unread || i < 30), bell: { sound: prefs().sound, boot: boot() } } : { folder: null, lost, usual: usual(), exists: Store.is(usual()), list: [], said: {} }));
ask("start", async other => {
  let dir = usual();
  if (other) { const r = await dialog.showOpenDialog(win, { title: "Onde ficam as entregas", buttonLabel: "Usar esta pasta", defaultPath: store ? path.dirname(store.root) : app.getPath("documents"), properties: ["openDirectory", "createDirectory"] }); if (r.canceled) return ""; dir = home(r.filePaths[0]); }
  if (!use(dir)) return `Não consegui usar esta pasta. ${lost}`;
  choose(store.root); tell("changed"); drawCovers(); return `Pasta aberta: ${store.root}`;
});
ask("show", d => { if (store && !QUIET) shell.openPath(d ? store.dir(known(d).project, d.id, d.n) : store.root); });
ask("rules", () => clipboard.writeText(RULES));
ask("go", d => go(known(d)));
ask("leave", () => leave());
ask("book", d => { const b = store.book(known(d).project, d.id, d.n); if (b && !seen.main?.[`${d.project}/${d.id}`]) saw(d); return b?.book || null; });
ask("saw", (d, ids) => { saw(known(d), Array.isArray(ids) ? ids.map(String) : null); });
// Words about a piece of the main page, and the answer to one of its questions.
ask("comment-piece", (d, piece, text) => {
  text = String(text).trim().slice(0, 8000); if (!text || !Object.hasOwn(store.book(known(d).project, d.id, d.n)?.marks || {}, piece)) return false;
  store.say(d.project, { kind: "comment", delivery: d.id, version: d.n, piece, text }); return true;
});
ask("choose", (d, question, pick, text) => {
  const q = store.book(known(d).project, d.id, d.n)?.book.questions.find(x => x.id === question), o = q?.options.find(x => x.id === pick); text = String(text || "").trim().slice(0, 8000); if (!q || (!o && !text)) return false;
  store.say(d.project, { kind: "choice", delivery: d.id, version: d.n, key: q.id, value: o ? { pick: o.id, name: o.name } : null, text }); return true;
});
ask("visited", d => { const k = keyOf(known(d)); if (store.head(d.project, d.id, d.n)?.main && (seen[k] || 0) < d.n) { seen[k] = d.n; remember(); } });
ask("read-notices", () => { let some = false; for (const p of store.projects()) { const n = store.notes(p).length; if (n > (seen.words?.[p] || 0)) { (seen.words ||= {})[p] = n; some = true; } } if (some) remember(); });
ask("prefs", p => { if (typeof p?.boot === "boolean") boot(p.boot); if (typeof p?.sound === "boolean") setPrefs({ sound: p.sound }); if (typeof p?.update === "boolean") { setPrefs({ update: p.update }); newer.turned(); } ringer.menu(); tell("changed"); });
ask("try-sound", () => play());
ask("update", what => { if (what === "look") newer.look(); if (what === "go") newer.go(); return INSTALLED || QUIET ? newer.state() : null; });
ask("release", () => { if (!QUIET) shell.openExternal("https://github.com/Casadororo/lume/releases/latest"); });
ask("reveal", async () => { const mine = view; await ready; if (mine && view === mine) { mine.setVisible(true); mine.webContents?.focus(); } });
ask("write", key => { if (typeof key === "string" && drafts[now && placeOf(now)]?.given[key]?.asks) { writing = key; settled = Date.now(); strip("", true); view.webContents.send("show", key); } });
ask("back", () => { if (view?.webContents.navigationHistory.canGoBack()) view.webContents.navigationHistory.goBack(); });
ask("again", () => view?.webContents.reload());
ask("place", r => { const other = frame?.round !== r.round; frame = r; laid(); stand(); if (other && waiting().length) strip(); if (view) view.setBorderRadius(r.round ? 6 : 0); if (view) view.setBounds({ x: Math.round(r.x), y: Math.round(r.y), width: Math.max(0, Math.round(r.width)), height: Math.max(0, Math.round(r.height)) }); });
ask("pass", (d, on) => { known(d); seen.passed ||= {}; if (on) seen.passed[keyOf(d)] = { n: d.n, given: held(d) }; else delete seen.passed[keyOf(d)]; remember(); tell("changed"); });
ask("seen-all", l => { for (const d of l) { known(d); seen[`${d.project}/${d.id}`] = Math.max(seen[`${d.project}/${d.id}`] || 0, d.n); } remember(); tell("changed"); });
ask("run", async d => { const v = store.version(known(d).project, d.id, d.n); if (!v?.run) return "Esta entrega não tem o que executar."; const no = await agreed(v.run); if (no) return no; seen[`${d.project}/${d.id}`] = Math.max(seen[`${d.project}/${d.id}`] || 0, d.n); remember(); return QUIET ? "" : launch(v.run, shell.openPath); });
// A program runs outside of everything that holds a page, so the first time the person sees which one it is, whole, and says yes.
async function agreed(f) {
  if (!isHere(f)) return "O programa desta entrega não está neste computador, então o Lume não o abre."; if (!fs.existsSync(f)) return `O programa não está mais aqui: ${f}`; if (prefs().ran.includes(f)) return "";
  const { response } = await dialog.showMessageBox(win, { type: "warning", title: "Lume", message: "Executar este programa?", detail: `${f}\n\nEle roda fora do Lume, com acesso aos seus arquivos. O Lume só pergunta na primeira vez de cada programa.`, buttons: ["Executar", "Cancelar"], defaultId: 1, cancelId: 1, noLink: true });
  if (response !== 0) return "Nada foi executado."; setPrefs({ ran: [...prefs().ran, f] }); return "";
}
ask("pick", on => { picked = null; if (on) fold(); view?.webContents.send("pick", !!on); if (on) view?.webContents.focus(); });
ask("comment", text => {
  text = String(text).trim().slice(0, 8000); if (!text || !now) return false;
  let shot; if (picked?.png) { shot = `${randomUUID()}.png`; fs.mkdirSync(store.talk(now.project), { recursive: true }); fs.writeFileSync(store.shot(now.project, shot), picked.png); }
  store.say(now.project, { kind: "comment", delivery: now.id, version: now.n, page: pageOf(view.webContents.getURL()), text, ...(picked && { where: picked.where, shot }) });
  picked = null; return true;
});
ask("remove", (project, id) => { const l = store.feedback(project).find(x => x.id === id && x.kind === "comment"); if (l) store.say(project, { kind: "removed", ref: id }); });
ask("copy", project => { const l = store.feedback(project).filter(x => !x.read); clipboard.writeText(store.words(project, l)); return l.length; });

// From the page of a delivery. It may only say where a click fell and give answers, and those are data, never the owner's words.
const prose = s => String(s ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f]+/g, " ").trim().slice(0, 4000);
const word = (s, n) => String(s ?? "").replace(/[\u0000-\u001f]+/g, " ").slice(0, n), num = x => (Number.isFinite(x) ? x : 0);
const fromPage = (e, f) => { if (view && e.sender === view.webContents && e.senderFrame === view.webContents.mainFrame && ofHost(new URL(e.senderFrame.url).hostname)?.id === now.id) f(); };
ipcMain.on("picked", (e, p) => fromPage(e, async () => {
  const mine = view; if (!p) { tell("picked", null); return; }
  let image = null; try { image = await mine.webContents.capturePage(); if (image.isEmpty()) image = null; } catch { /* the place is kept without its picture */ }
  if (view !== mine) return;
  mine.webContents.send("pick", false);
  const small = image && image.getSize().width > 1600 ? image.resize({ width: 1600 }) : image;
  picked = { png: small?.toPNG(), where: { x: num(p.x), y: num(p.y), width: num(p.width), height: num(p.height), selector: flat(p.selector).slice(0, 300), near: flat(p.near).slice(0, 120) } };
  tell("picked", { image: small?.resize({ width: 560 }).toDataURL(), near: picked.where.near });
}));
let budget = 1000; setInterval(() => { budget = 1000; }, 60000).unref();
// the page waits for this one, so it is always answered, and once: Electron sends the first value that is set
ipcMain.on("answers", e => { let a = {}; if (view && e.sender === view.webContents && now) try { a = standing(now); } catch { /* none yet */ } e.returnValue = a; });
ipcMain.on("named", (e, l) => fromPage(e, () => { if (Array.isArray(l)) tell("named", { place: placeOf(now), names: l.slice(0, 200).map(x => ({ key: word(x?.key, 120), question: word(x?.question, 160), choice: word(x?.choice, 160) })) }); }));
ipcMain.on("asks", (e, l) => fromPage(e, () => {
  const a = store.asked(now.project, now.id, now.n), k = placeOf(now), had = seen.asks?.[k] || [], more = a.some && Array.isArray(l) ? l.slice(0, 200).map(x => word(x, 120)).filter(x => x && !a.keys.includes(x) && !had.includes(x)) : []; if (!more.length) return;
  const mine = `${now.project}/${now.id}/`; seen.asks = Object.fromEntries(Object.entries(seen.asks || {}).filter(([x]) => !x.startsWith(mine) || x === k)); seen.asks[k] = [...had, ...more].slice(0, 200); remember(); tell("changed");
}));
ipcMain.on("answer", (e, key, value, said, was) => fromPage(e, () => {
  if (budget-- <= 0) return; let text; try { text = JSON.stringify(value ?? null); } catch { return; }
  if (typeof key !== "string" || !key.trim() || text.length > 20000) return;
  const words = Object.fromEntries(["question", "choice"].map(k => [k, flat(said?.[k]).slice(0, 160)]).filter(([, v]) => v)), a = said?.asks, old = Object.fromEntries(Object.entries(was && typeof was === "object" ? was : {}).filter(([, v]) => v === null || (typeof v === "string" && v.length < 20000)).slice(0, 200));
  chose(word(key, 120), { value: JSON.parse(text), ...words, page: pageOf(e.senderFrame.url), ...(a && typeof a === "object" && { asks: { v: word(a.v, 160), hint: flat(a.hint).slice(0, 160) } }) }, old);
}));

// Where the option stands whose balloon is open: null when it is not to be seen in the page at all, and "moves" while the page scrolls.
ipcMain.on("spot", (e, key, s) => fromPage(e, () => { if (key !== writing) return; if (s === "moves") { glide(true, 700); return; } spot = s && { x: num(s.x), y: num(s.y), seen: !!s.seen }; glide(false); stand(); }));
ipcMain.on("away", e => fromPage(e, () => fold()));
// A click on a tag. What was saved waits again while it is looked at, with the words it was saved with, and not those of the page.
ipcMain.on("open", (e, key, a) => fromPage(e, () => {
  if (Date.now() - hand.at > 1500 || typeof key !== "string") return; const k = placeOf(now), given = drafts[k]?.given || {}, l = Object.hasOwn(given, key) ? null : store.answers(now.project, now.id, now.n).get(key);
  if (l?.text && a && typeof a === "object") { (drafts[k] ||= { given: {}, was: {} }).given[key] = { ...Object.fromEntries(["value", "question", "choice", "text", "page"].filter(n => l[n] !== undefined).map(n => [n, l[n]])), asks: { v: word(a.v, 160), hint: flat(a.hint).slice(0, 160) } }; keep(); told(); } else if (!given[key]?.asks) return;
  settled = Date.now(); writing = key; reopened = l ? key : null; strip("", true);
}));

// The window. It is made again each time it opens, so while only the icon is there the app takes little room. behind: only its button in the taskbar, with the number.
function open({ behind = false } = {}) {
  win = new BrowserWindow({ width: 1500, height: 940, minWidth: 860, minHeight: 560, show: false, title: "Lume", autoHideMenuBar: true, backgroundColor: nativeTheme.shouldUseDarkColors ? "#2b3130" : "#d8dddc", titleBarStyle: "hidden", titleBarOverlay: controls(), ...(QUIET && { x: process.platform === "win32" ? -8000 : 0, y: 0, skipTaskbar: true, focusable: false }),
    webPreferences: { preload: path.join(here, "shell.cjs"), autoplayPolicy: "no-user-gesture-required", sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: !QUIET } });
  win.removeMenu();
  win.webContents.on("will-navigate", e => e.preventDefault()); win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("before-input-event", (_e, k) => { if (k.type === "keyDown" && k.key === "F12") win.webContents.toggleDevTools(); });
  win.once("ready-to-show", () => { if (QUIET) win.showInactive(); else if (behind) { if (process.platform === "win32") { win.setOpacity(0); win.showInactive(); win.minimize(); win.setOpacity(1); } else win.minimize(); } else win.show(); count(); });
  win.on("close", () => leave());
  win.on("closed", () => { win = null; view = null; band?.webContents?.close(); note?.webContents?.close(); band = note = null; bandReady = noteReady = false; });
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
  app.on("second-instance", (_e, argv) => { if (!argv.includes("--tray")) show(); else { const f = folder(); if (!store && f && fs.existsSync(f)) use(f); else { tell("changed"); drawCovers(); check(); } } });
  app.on("select-client-certificate", (e, _w, _u, _l, use) => { e.preventDefault(); use(); }); // a site that asks who the person is gets no certificate of theirs
  app.on("window-all-closed", () => { /* it stays beside the clock, and tells what arrives */ });
  app.whenReady().then(() => {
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
    ringer.start(); const last = folder(); if (last) { if (fs.existsSync(last)) use(last); else lost = last; }
    if (INSTALLED) { writeCommand(); newer.look(); setInterval(newer.look, 864e5).unref(); } if (QUIET) app.on("lume:latest", newer.heard);
    if (process.argv.includes("--tray")) count(); else show();
  });
}
