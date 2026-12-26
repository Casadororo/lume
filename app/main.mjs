// The app. The window (the shell) shows lists and comments; a delivery runs in a view of its own, in another session,
// sandboxed, on an origin of its own: entrega://v<n>.<delivery>.<project>.vitrine/ (vitrine was the
// name of the app, and what a page kept in its storage hangs on this address). It reaches its own files and the
// network, never the disk, the shell or another delivery.
import { app, BrowserWindow, WebContentsView, clipboard, dialog, ipcMain, nativeTheme, protocol, session, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { RULES } from "../src/agent.mjs";
import { Store, isName } from "../src/store.mjs";
import { choose, data, folder } from "../src/where.mjs";
import { writeCommand } from "./command.mjs";

const here = path.dirname(fileURLToPath(import.meta.url)), QUIET = !!process.env.LUME_QUIET;
const privileges = { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true };
protocol.registerSchemesAsPrivileged([{ scheme: "lume", privileges }, { scheme: "entrega", privileges }]);
fs.mkdirSync(data(), { recursive: true }); app.setPath("userData", data());
app.setAppUserModelId("vitrine"); // the appId of package.json: with another one Windows would hold two apps
if (QUIET) app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion"); // a window outside the screen is still drawn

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
const SHELL = new Set(["index.html", "shell.js", "shell.css", "main-view.js", "main-view.css", "archivo.woff2"]);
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

// The open folder, and in it the last version of each delivery that was opened. seen.main has, for each main page, the word of each piece that was seen (see marksOf).
let store = null, seen = {}, watcher = null, soon, lost = "";
const STATE = () => path.join(store.own, "visto.json");
const remember = () => { fs.writeFileSync(`${STATE()}.part`, JSON.stringify(seen)); fs.renameSync(`${STATE()}.part`, STATE()); };
function use(dir) {
  leave(); watcher?.close(); watcher = null; seen = {}; store = null; lost = "";
  try { store = new Store(dir); } catch (e) { lost = `${dir}: ${e.message}`; return false; }
  try { seen = JSON.parse(fs.readFileSync(STATE(), "utf8")) || {}; } catch { /* the first time */ }
  try {
    watcher = fs.watch(store.root, { recursive: true }, () => { clearTimeout(soon); soon = setTimeout(() => { tell("changed"); drawCovers(); }, 250); });
    watcher.on("error", () => { watcher?.close(); watcher = null; if (store && !fs.existsSync(store.root)) { leave(); lost = store.root; store = null; } tell("changed"); });
  } catch { /* the list is still read when the window comes back */ }
  return true;
}
// A folder with other things in it stays as it is: the deliveries get one of their own inside.
const home = dir => (Store.is(dir) || !fs.existsSync(dir) || !fs.readdirSync(dir).length ? dir : path.join(dir, "Lume"));
const usual = () => { const [now, before] = ["Lume", "Vitrine"].map(n => path.join(app.getPath("documents"), n)); return Store.is(before) && !Store.is(now) ? before : now; };

const drawing = d => path.join(store.own, "capas", d.project, `${d.id}-${d.n}.jpg`);

let win, view, now, picked, ready;
const tell = (what, data) => { if (win && !win.isDestroyed()) win.webContents.send(what, data); };
const listed = () => store.list().map(d => (d.main ? { ...d, ...news(d) } : { ...d, isNew: (seen[`${d.project}/${d.id}`] || 0) < d.n, first: !seen[`${d.project}/${d.id}`], drawn: fs.existsSync(drawing(d)) }));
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

function leave() { picked = null; if (view) { const v = view; view = null; now = null; win.contentView.removeChildView(v); v.webContents.close(); } }

function go(d) {
  const v = store.head(d.project, d.id, d.n), open = v?.main ? d.page : v?.open; if (!v || (v.main && !(typeof open === "string" && store.file(d.project, d.id, d.n, open.split(/[?#]/)[0])))) return false;
  leave(); if (!v.main) { seen[`${d.project}/${d.id}`] = Math.max(seen[`${d.project}/${d.id}`] || 0, d.n); remember(); }
  if (!open) return true;
  now = { project: d.project, id: d.id, n: d.n };
  const mine = view = new WebContentsView({ webPreferences: { partition: "persist:entregas", preload: path.join(here, "delivery.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: !QUIET } });
  const host = hostOf(now), wc = mine.webContents, same = u => { try { const x = new URL(u); return x.protocol === "entrega:" && x.hostname === host; } catch { return false; } };
  const out = u => { if (/^https?:\/\//i.test(u)) shell.openExternal(u); };
  wc.on("will-navigate", e => { if (!same(e.url)) { e.preventDefault(); out(e.url); } });
  wc.on("will-frame-navigate", e => { if (!e.isMainFrame && /^(file|lume):/i.test(e.url)) e.preventDefault(); });
  wc.setWindowOpenHandler(({ url }) => { if (same(url)) setImmediate(() => { if (view === mine) wc.loadURL(url); }); else out(url); return { action: "deny" }; });
  const moved = () => { if (view === mine) tell("moved", { back: wc.navigationHistory.canGoBack(), page: pageOf(wc.getURL()) }); };
  wc.on("did-navigate", moved); wc.on("did-navigate-in-page", moved);
  wc.on("did-fail-load", (_e, code, why, _u, main) => { if (main && code !== -3 && view === mine) tell("broke", why); });
  wc.on("render-process-gone", (_e, i) => { if (view === mine && i.reason !== "clean-exit") tell("broke", "A página parou de responder e foi encerrada."); });
  wc.on("before-input-event", (_e, k) => { if (k.type === "keyDown" && k.key === "F12") wc.toggleDevTools(); });
  win.contentView.addChildView(mine); mine.setBounds({ x: 0, y: 0, width: 0, height: 0 });
  // its cover stands in its place until the page has something to show
  mine.setVisible(false); ready = Promise.race([new Promise(y => wc.once("dom-ready", () => setTimeout(y, 80))), new Promise(y => setTimeout(y, 1500))]);
  wc.loadURL(`entrega://${host}/${open}`);
  return true;
}

// A delivery without a cover gets one: its page is opened once, unseen, without sound and with a memory of its own, and photographed.
const tried = new Set(); let drawingNow = false;
async function drawCovers() {
  if (drawingNow || !win || !store) return; const mine = store; drawingNow = true;
  try {
    for (let d; win && store === mine && (d = store.list().find(x => x.open && !x.cover && !tried.has(hostOf(x)) && !fs.existsSync(drawing(x))));) {
      tried.add(hostOf(d));
      const w = new BrowserWindow({ width: 1280, height: 720, show: false, webPreferences: { offscreen: { deviceScaleFactor: 1.5 }, partition: "covers", sandbox: true, contextIsolation: true, nodeIntegration: false } }), wc = w.webContents, host = hostOf(d);
      let last = null; wc.setAudioMuted(true); wc.on("dom-ready", () => { wc.insertCSS("html { scrollbar-width: none !important; }").catch(() => {}); }); wc.setFrameRate(10); wc.on("paint", (_e, _r, i) => { last = i; }); wc.setWindowOpenHandler(() => ({ action: "deny" }));
      wc.on("will-navigate", e => { if (new URL(e.url).hostname !== host) e.preventDefault(); });
      try {
        await Promise.race([wc.loadURL(`entrega://${host}/${d.open}`), new Promise(y => setTimeout(y, 12000))]); await new Promise(y => setTimeout(y, 2500));
        if (store === mine && last && !last.isEmpty()) { fs.mkdirSync(path.dirname(drawing(d)), { recursive: true }); fs.writeFileSync(drawing(d), last.toJPEG(86)); tell("changed"); }
      } catch { /* it stays without a picture */ }
      if (!w.isDestroyed()) w.destroy();
    }
  } finally { drawingNow = false; }
}
const pageOf = u => { try { const x = new URL(u); return pathOf(x) + x.search + x.hash; } catch { return ""; } };

// The three buttons of the window lie on the wall, whatever its paint is.
const controls = () => ({ color: "#00000000", symbolColor: nativeTheme.shouldUseDarkColors ? "#f2f4f3" : "#1c2221", height: 48 });
nativeTheme.on("updated", () => { if (win && !win.isDestroyed()) win.setTitleBarOverlay(controls()); });

// Only the shell may ask for these.
const ask = (name, f) => ipcMain.handle(name, (e, ...a) => { if (!win || e.sender !== win.webContents || !e.senderFrame?.url.startsWith("lume://app/")) throw new Error("not for you"); return f(...a); });
const known = d => { if (!d || !isName(d.project) || !isName(d.id) || !Number.isInteger(d.n)) throw new Error("no such delivery"); return d; };
ask("all", () => (store ? { folder: store.root, list: listed(), said: said() } : { folder: null, lost, usual: usual(), exists: Store.is(usual()), list: [], said: {} }));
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
ask("reveal", async () => { const mine = view; await ready; if (mine && view === mine) mine.setVisible(true); });
ask("back", () => { if (view?.webContents.navigationHistory.canGoBack()) view.webContents.navigationHistory.goBack(); });
ask("again", () => view?.webContents.reload());
ask("place", r => { if (view) view.setBorderRadius(r.round ? 6 : 0); if (view) view.setBounds({ x: Math.round(r.x), y: Math.round(r.y), width: Math.max(0, Math.round(r.width)), height: Math.max(0, Math.round(r.height)) }); });
ask("seen-all", l => { for (const d of l) { known(d); seen[`${d.project}/${d.id}`] = Math.max(seen[`${d.project}/${d.id}`] || 0, d.n); } remember(); tell("changed"); });
ask("run", async d => { const v = store.version(known(d).project, d.id, d.n); if (!v?.run) return "Esta entrega não tem o que executar."; seen[`${d.project}/${d.id}`] = Math.max(seen[`${d.project}/${d.id}`] || 0, d.n); remember(); return QUIET ? "" : shell.openPath(v.run); });
ask("pick", on => { picked = null; view?.webContents.send("pick", !!on); if (on) view?.webContents.focus(); });
ask("comment", text => {
  text = String(text).trim().slice(0, 8000); if (!text || !now) return false;
  let shot; if (picked?.png) { shot = `${randomUUID()}.png`; fs.mkdirSync(store.talk(now.project), { recursive: true }); fs.writeFileSync(store.shot(now.project, shot), picked.png); }
  store.say(now.project, { kind: "comment", delivery: now.id, version: now.n, page: pageOf(view.webContents.getURL()), text, ...(picked && { where: picked.where, shot }) });
  picked = null; return true;
});
ask("remove", (project, id) => { const l = store.feedback(project).find(x => x.id === id && x.kind === "comment"); if (l) store.say(project, { kind: "removed", ref: id }); });
ask("copy", project => { const l = store.feedback(project).filter(x => !x.read); clipboard.writeText(store.words(project, l)); return l.length; });

// From the page of a delivery. It may only say where a click fell and give answers, and those are data, never the owner's words.
const word = (s, n) => String(s ?? "").replace(/[\u0000-\u001f]+/g, " ").slice(0, n), num = x => (Number.isFinite(x) ? x : 0);
const fromPage = (e, f) => { if (view && e.sender === view.webContents && e.senderFrame === view.webContents.mainFrame && ofHost(new URL(e.senderFrame.url).hostname)?.id === now.id) f(); };
ipcMain.on("picked", (e, p) => fromPage(e, async () => {
  const mine = view; if (!p) { tell("picked", null); return; }
  let image = null; try { image = await mine.webContents.capturePage(); if (image.isEmpty()) image = null; } catch { /* the place is kept without its picture */ }
  if (view !== mine) return;
  mine.webContents.send("pick", false);
  const small = image && image.getSize().width > 1600 ? image.resize({ width: 1600 }) : image;
  picked = { png: small?.toPNG(), where: { x: num(p.x), y: num(p.y), width: num(p.width), height: num(p.height), selector: word(p.selector, 300), near: word(p.near, 120) } };
  tell("picked", { image: small?.resize({ width: 560 }).toDataURL(), near: picked.where.near });
}));
let budget = 200; setInterval(() => { budget = 200; }, 60000).unref();
ipcMain.on("answer", (e, key, value) => fromPage(e, () => {
  let text; try { text = JSON.stringify(value ?? null); } catch { return; }
  if (typeof key !== "string" || !key.trim() || text.length > 20000 || budget-- <= 0) return;
  store.say(now.project, { kind: "answer", delivery: now.id, version: now.n, page: pageOf(e.senderFrame.url), key: word(key, 120), value: JSON.parse(text) });
}));

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(() => {
    protocol.handle("lume", own);
    for (const [name, allowed] of [["persist:entregas", ["fullscreen", "pointerLock"]], ["covers", []]]) {
      const pages = session.fromPartition(name); pages.protocol.handle("entrega", delivered);
      pages.setPermissionRequestHandler((_w, p, yes) => yes(allowed.includes(p))); pages.setPermissionCheckHandler((_w, p) => allowed.includes(p));
      if (name === "covers") pages.on("will-download", e => e.preventDefault());
    }
    session.defaultSession.setPermissionRequestHandler((_w, _p, yes) => yes(false));
    win = new BrowserWindow({ width: 1500, height: 940, minWidth: 860, minHeight: 560, show: false, title: "Lume", autoHideMenuBar: true, backgroundColor: nativeTheme.shouldUseDarkColors ? "#2b3130" : "#d8dddc", titleBarStyle: "hidden", titleBarOverlay: controls(), ...(QUIET && { x: -8000, y: 0, skipTaskbar: true, focusable: false }),
      webPreferences: { preload: path.join(here, "shell.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: !QUIET } });
    win.removeMenu();
    win.webContents.on("will-navigate", e => e.preventDefault()); win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("before-input-event", (_e, k) => { if (k.type === "keyDown" && k.key === "F12") win.webContents.toggleDevTools(); });
    win.once("ready-to-show", () => { if (QUIET) win.showInactive(); else win.show(); drawCovers(); });
    win.on("closed", () => { win = null; view = null; });
    win.on("focus", () => tell("changed"));
    const last = folder(); if (last) { if (fs.existsSync(last)) use(last); else lost = last; }
    if (app.isPackaged && !QUIET) writeCommand();
    win.loadURL("lume://app/index.html");
  });
}
