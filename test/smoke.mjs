// npm run smoke: the real app in a window outside the screen, with a store of its own. Exits 1 when something is wrong.
import { app, BrowserWindow, dialog } from "electron"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import assert from "node:assert/strict";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "lume-smoke-")); process.env.LUME_DATA = path.join(root, "data"); delete process.env.LUME_HOME; process.env.LUME_QUIET = "1";
const { Store } = await import("../src/store.mjs"), s = new Store(path.join(root, "vault")), d = path.join(root, "page"); fs.mkdirSync(path.join(d, "js"), { recursive: true });
fs.writeFileSync(path.join(d, "index.html"), `<!doctype html><link rel="stylesheet" href="a.css"><button id="big" style="position:fixed;left:100px;top:100px;width:200px;height:80px" onclick="document.title='clicked'">Fire the gun</button><script type="module" src="js/a.js"></script>`);
fs.writeFileSync(path.join(d, "a.css"), "body{background:rgb(1,2,3)}"); fs.writeFileSync(path.join(d, "data.json"), '{"n":7}');
fs.writeFileSync(path.join(d, "js/a.js"), `import { b } from "./b.js"; const no = async f => { try { await f(); return "open"; } catch { return "shut"; } };
window.out = { b, n: (await (await fetch("data.json")).json()).n, part: (await (await fetch("data.json", { headers: { range: "bytes=1-3" } })).text()), was: localStorage.x || null, node: typeof require + typeof process,
  disk: await no(() => fetch("file:///C:/Windows/win.ini")), shell: await no(() => fetch("lume://app/index.html")), other: await no(async () => { const r = await fetch("entrega://v1.other.p.vitrine/index.html"); await r.text(); }), up: (await fetch("/../../state.json")).status, gl: !!document.createElement("canvas").getContext("webgl2") };
localStorage.x = "kept"; lume.answer("cor", { pick: 2 }); vitrine.answer("antes", 1);`); fs.writeFileSync(path.join(d, "js/b.js"), "export const b = 5;");
s.deliver({ project: "p", title: "First <img src=x onerror=alert(1)>", id: "one", from: d }); s.deliver({ project: "p", title: "Other", from: d });
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, what) => { for (let i = 0; i < 100; i++) { try { const x = await f(); if (x) return x; } catch { /* not yet */ } await wait(100); } throw new Error("never: " + what); };
const stop = setTimeout(() => { console.error("smoke: took too long"); app.exit(1); }, 58000);
// Electron says "ready" only when this file has run to its end, so nothing below may be awaited here.
const rings = []; let count = 0; app.on("lume:ring", r => rings.push(r)); app.on("lume:count", n => { count = n; });
await import("../app/main.mjs");
let code = 1;
(async () => { try {
  await app.whenReady();
  const win = await until(() => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith("lume:")), "a window"), js = c => win.webContents.executeJavaScript(c), view = () => win.contentView.children.find(c => c.webContents && c.webContents !== win.webContents)?.webContents;
  // the first time there is no folder; then the person chooses one
  await until(() => js("!!document.querySelector('.empty .act')"), "the question where"); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [s.root] });
  await js("document.querySelectorAll('.empty button')[1].click()");
  await until(() => js("document.querySelectorAll('.piece').length === 2"), "two pieces"); assert.equal(await js("document.querySelectorAll('.piece img[src=x]').length"), 0, "a title is text");
  await until(() => js("document.querySelectorAll('.piece img[src^=drawn]').length === 2"), "both got a cover"); assert.equal(s.feedback("p").length, 0, "drawing a cover answers nothing");
  // one stands large in the window, the arrows put the next one there, and its paint is on the wall
  const inWindow = () => js("document.querySelector('.show .sign').textContent"), before = await inWindow(); assert.ok(await js("document.querySelector('.glass img').naturalWidth > 1800"), "the picture is sharp");
  assert.equal(await js("[...document.querySelectorAll('.sign span')].some(s => s.offsetWidth > s.parentElement.clientWidth)"), false, "the title stays on its board");
  await js("dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))"); await until(async () => await inWindow() !== before, "the next one"); assert.equal(await js("document.querySelectorAll('.piece[aria-current=true]').length"), 1); assert.ok(await js("document.documentElement.style.getPropertyValue('--h') !== ''"), "a paint");
  const open = async t => { await js(`[...document.querySelectorAll('.piece')].find(p => p.textContent.includes(${JSON.stringify(t)})).querySelector('.pic').click()`); return until(() => view()?.executeJavaScript("window.out"), "the page ran"); };
  const out = await open("First"); assert.deepEqual(out, { b: 5, n: 7, part: '"n"', was: null, node: "undefinedundefined", disk: "shut", shell: "shut", other: "shut", up: 404, gl: true });
  await until(() => s.feedback("p").some(l => l.kind === "answer" && l.value.pick === 2 && l.delivery === "one"), "the answer"); await until(() => s.feedback("p").some(l => l.key === "antes" && l.value === 1), "the answer by the name of before");
  const size = await until(async () => { const w = await view().executeJavaScript("innerWidth"); return w > 400 && w; }, "a size"); assert.ok(size < 1300, "room for the comments");
  assert.ok(!(await js("document.body.textContent")).includes("null"));
  // point at the button, with the page not noticing, and say something
  await js("[...document.querySelectorAll('#talk button')].find(b => b.textContent === 'Apontar na página').click()"); await until(() => view().executeJavaScript("document.documentElement.lastElementChild.popover === 'manual'"), "the glass");
  for (const type of ["mouseDown", "mouseUp"]) view().sendInputEvent({ type, x: 200, y: 140, button: "left", clickCount: 1 });
  await until(() => js("!!document.querySelector('#talk .write img')"), "the picture"); assert.equal(await view().executeJavaScript("document.title"), "", "the page did not react");
  await js("document.querySelector('#talk textarea').value = 'isso está feio'; document.querySelector('#talk .act').click()");
  const c = await until(() => s.feedback("p").find(l => l.kind === "comment"), "the comment"); assert.equal(c.where.selector, "#big"); assert.equal(c.where.near, "Fire the gun"); assert.ok(fs.statSync(s.shot("p", c.shot)).size > 1000);
  await until(async () => !(await view().executeJavaScript("[...document.documentElement.children].some(e => e.popover)")), "the glass is gone");
  assert.ok(win.contentView.children.at(-1).getVisible(), "the page took the place of its cover");
  // the words you write stay when a delivery arrives
  await js("document.querySelector('#talk textarea').value = 'meio escrito'"); s.deliver({ project: "p", title: "Third", from: d }); await wait(900); assert.equal(await js("document.querySelector('#talk textarea').value"), "meio escrito");
  await view().executeJavaScript("location.href = 'file:///C:/Windows/win.ini'").catch(() => {}); await wait(300); assert.match(view().getURL(), /^entrega:/, "no way to the disk");
  await js("document.querySelector('#bar button').click()"); await until(() => js("document.querySelectorAll('.fresh .piece').length === 2 && document.querySelectorAll('.piece').length === 3"), "one is seen, two are new"); assert.equal(view(), undefined, "the page is closed");
  // the main page of the project: pieces that change, a comment, an answer, a page of its own
  const m = path.join(root, "main"), book = text => { fs.mkdirSync(m, { recursive: true }); fs.cpSync(d, m, { recursive: true }); fs.writeFileSync(path.join(m, "main.json"), JSON.stringify({ title: "Main <b>", chapters: [{ id: "a", name: "First", pieces: [{ id: "x", title: "Piece", text, open: "index.html?z=1", before: [{ name: "Old", text: "It was bad" }] }] }, { id: "b", name: "Second", pages: [{ name: "Page", open: "index.html" }] }], questions: [{ id: "q", title: "Which?", options: [{ id: "o1", name: "One" }, { id: "o2", name: "Two" }] }], decisions: [{ on: "2026-12-26", what: "Done", in: "a" }] })); s.deliver({ project: "p", from: m, main: true }); };
  const press = t => js(`[...document.querySelectorAll('#top button, #home button')].find(b => b.textContent.startsWith(${JSON.stringify(t)})).click()`), has = (q, t) => until(() => js(`[...document.querySelectorAll(${JSON.stringify(q)})].some(e => e.textContent.includes(${JSON.stringify(t)}))`), `${q} with ${t}`);
  book("now"); await has("#top .sides", "Principal"); await press("Principal"); await has("#chapter .sign", "Main <b>"); assert.equal(await js("document.querySelectorAll('#chapter .tag').length"), 0, "the first time nothing is marked");
  await press("Two"); await js("document.querySelector('.question .act').click()"); await until(() => s.feedback("p").some(l => l.kind === "choice" && l.value.pick === "o2"), "the answer to the question"); await has(".question .given", "Two");
  await press("First"); await has(".item h2", "Piece"); await press("Comentar"); await js("{ const t = document.querySelector('.item textarea'); t.value = 'gostei'; t.dispatchEvent(new Event('input')); }"); await js("document.querySelector('.item .talk .act').click()"); await has(".said", "gostei"); assert.equal(s.feedback("p").find(l => l.piece)?.text, "gostei");
  await js("document.querySelector('.was:last-child').click()"); await has(".words", "It was bad"); book("then"); await has(".item .tag", "Mudou"); await until(() => js("!!document.querySelector('.item .tag.out')"), "it was seen after two seconds"); await has(".words", "then");
  await js("document.querySelector('.item .say .act').click()"); assert.equal(await until(() => view()?.executeJavaScript("location.search"), "the page of the piece"), "?z=1"); await js("document.querySelector('#bar button').click()"); await until(() => js("document.querySelector('#chapter')?.checkVisibility()"), "back in the chapter"); await has(".item h2", "Piece");
  await js("dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))"); await has("#chapter .sign", "Second"); await press("Decisões"); await has(".day h3", "Done"); await press("Páginas"); await until(() => js("document.querySelectorAll('.show .glass').length === 1 && document.querySelectorAll('.piece').length === 3 && !document.querySelector('#chapter')"), "the pages again");
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "data", "pasta.json"), "utf8")).folder, s.root, "the command finds the folder");
  // the person is told: once for what came together, and also with the window closed, when only the icon beside the clock is there
  assert.equal(rings[0].title, "2 novidades em p"); assert.ok(rings.some(r => r.title === "Third" && r.key === "p/third" && r.picture), "a page that arrives rings, with its picture"); assert.ok(rings.some(r => r.key === "p/main" && r.text === "1 peça mudou."), "the main page says what changed");
  await js("document.hasFocus = () => true; view = 'main'; draw()"); await until(() => count === 2, "the main page was looked at, and two pages were not"); win.close(); await until(() => win.isDestroyed(), "the window closed"); rings.length = 0;
  s.deliver({ project: "p", title: "Small repair", id: "one", from: d, quiet: true }); await until(() => count === 3, "it is counted"); s.note("p", "Preciso de você", "third"); await until(() => rings.length, "the notice"); assert.deepEqual(rings.map(r => [r.title, r.text, r.key]), [["Recado de p", "Preciso de você", "p/third"]]); assert.equal(count, 4);
  const w2 = await until(() => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith("lume:")), "its button in the taskbar"), js2 = c => w2.webContents.executeJavaScript(c); await until(() => js2("document.querySelectorAll('.piece').length === 3"), "the list again");
  w2.webContents.setAudioMuted(true); const played = new Promise(y => w2.webContents.once("media-started-playing", y)); w2.webContents.send("sound"); await Promise.race([played, wait(4000).then(() => { throw new Error("no sound"); })]);
  app.emit("lume:click", "p/third"); await until(() => js2("at?.id === 'third'"), "the notice leads to its page"); await until(() => count === 3, "it was seen"); await js2("document.querySelector('#bar button').click()"); await until(() => js2("!at && document.querySelector('[popovertarget=news] .count')?.textContent === '3'"), "the number in the window");
  await js2("document.querySelector('[popovertarget=news]').click()"); await until(() => count === 2, "the words were read"); assert.equal(await js2("document.querySelector('#news li b').parentElement.textContent.startsWith('Novo, recado de p')"), true); assert.equal(await js2("document.querySelector('#news').matches(':popover-open')"), true, "the list stays open");
  code = 0; console.log("smoke: ok");
} catch (e) { console.error("smoke:", e); }
clearTimeout(stop); process.on("exit", () => { try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* still open */ } }); app.exit(code); })();
