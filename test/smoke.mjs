// npm run smoke: the real app in a window outside the screen, with a store of its own. Exits 1 when something is wrong.
import { app, BrowserWindow, dialog } from "electron"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import assert from "node:assert/strict";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-smoke-")); process.env.VITRINE_DATA = path.join(root, "data"); delete process.env.VITRINE_HOME; process.env.VITRINE_QUIET = "1";
const { Store } = await import("../src/store.mjs"), s = new Store(path.join(root, "vault")), d = path.join(root, "page"); fs.mkdirSync(path.join(d, "js"), { recursive: true });
fs.writeFileSync(path.join(d, "index.html"), `<!doctype html><link rel="stylesheet" href="a.css"><button id="big" style="position:fixed;left:100px;top:100px;width:200px;height:80px" onclick="document.title='clicked'">Fire the gun</button><script type="module" src="js/a.js"></script>`);
fs.writeFileSync(path.join(d, "a.css"), "body{background:rgb(1,2,3)}"); fs.writeFileSync(path.join(d, "data.json"), '{"n":7}');
fs.writeFileSync(path.join(d, "js/a.js"), `import { b } from "./b.js"; const no = async f => { try { await f(); return "open"; } catch { return "shut"; } };
window.out = { b, n: (await (await fetch("data.json")).json()).n, part: (await (await fetch("data.json", { headers: { range: "bytes=1-3" } })).text()), was: localStorage.x || null, node: typeof require + typeof process,
  disk: await no(() => fetch("file:///C:/Windows/win.ini")), shell: await no(() => fetch("vitrine://app/index.html")), other: await no(async () => { const r = await fetch("entrega://v1.other.p.vitrine/index.html"); await r.text(); }), up: (await fetch("/../../state.json")).status, gl: !!document.createElement("canvas").getContext("webgl2") };
localStorage.x = "kept"; vitrine.answer("cor", { pick: 2 });`); fs.writeFileSync(path.join(d, "js/b.js"), "export const b = 5;");
s.deliver({ project: "p", title: "First <img src=x onerror=alert(1)>", id: "one", from: d }); s.deliver({ project: "p", title: "Other", from: d });
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, what) => { for (let i = 0; i < 100; i++) { try { const x = await f(); if (x) return x; } catch { /* not yet */ } await wait(100); } throw new Error("never: " + what); };
const stop = setTimeout(() => { console.error("smoke: took too long"); app.exit(1); }, 40000);
// Electron says "ready" only when this file has run to its end, so nothing below may be awaited here.
await import("../app/main.mjs");
let code = 1;
(async () => { try {
  await app.whenReady();
  const win = await until(() => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith("vitrine:")), "a window"), js = c => win.webContents.executeJavaScript(c), view = () => win.contentView.children.find(c => c.webContents && c.webContents !== win.webContents)?.webContents;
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
  await until(() => s.feedback("p").some(l => l.kind === "answer" && l.value.pick === 2 && l.delivery === "one"), "the answer");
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
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "data", "pasta.json"), "utf8")).folder, s.root, "the command finds the folder");
  code = 0; console.log("smoke: ok");
} catch (e) { console.error("smoke:", e); }
clearTimeout(stop); process.on("exit", () => { try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* still open */ } }); app.exit(code); })();
