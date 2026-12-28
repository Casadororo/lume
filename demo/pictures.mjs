// npm run pictures: the pictures of the README and of the site, in docs/, from the made-up project of this folder and the real app.
import { app, BrowserWindow, nativeTheme } from "electron"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";
import { Store, sweep } from "../src/store.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)), docs = path.join(here, "../docs"), root = fs.mkdtempSync(path.join(os.tmpdir(), "lume-pictures-")), vault = path.join(root, "vault"), W = 1480, H = 920, SCALE = 1.5;
execFileSync(process.execPath, [path.join(here, "deliver.mjs"), vault], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, stdio: "inherit" });
fs.writeFileSync(path.join(vault, ".lume/visto.json"), JSON.stringify(Object.fromEntries(["programme", "sign", "dome", "hours"].map(i => [`observatory/${i}`, 1]))));
Object.assign(process.env, { LUME_DATA: path.join(root, "data"), LUME_HOME: vault, LUME_QUIET: "1" }); fs.mkdirSync(docs, { recursive: true }); app.commandLine.appendSwitch("force-device-scale-factor", String(SCALE)); nativeTheme.themeSource = "light";
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, what) => { for (let i = 0; i < 600; i++) { try { const x = await f(); if (x) return x; } catch { /* not yet */ } await wait(100); } throw new Error("never: " + what); };
const stop = setTimeout(() => { console.error("pictures: took too long"); app.exit(1); }, 110000);
await import("../app/main.mjs");
let code = 1; (async () => { try {
  await app.whenReady(); const win = await until(() => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith("lume:")), "a window"), js = c => win.webContents.executeJavaScript(c); win.setContentSize(W, H);
  const views = () => win.contentView.children.map(v => v.webContents).filter(w => w && w !== win.webContents), page = () => views().find(w => w.getURL().startsWith("entrega:"));
  // the window and what lies over it are pictures of their own, put together as they stand on the screen
  const glue = new BrowserWindow({ show: false }); await glue.loadURL("data:text/html,");
  const take = async name => {
    const layers = [[{ x: 0, y: 0, width: W, height: H }, (await win.webContents.capturePage()).toDataURL()]]; for (const v of win.contentView.children) if (v.webContents && v.webContents !== win.webContents && v.getVisible() && v.getBounds().width) layers.push([v.getBounds(), (await v.webContents.capturePage()).toDataURL()]);
    const out = await glue.webContents.executeJavaScript(`(async () => { const c = Object.assign(document.createElement("canvas"), { width: ${W * SCALE}, height: ${H * SCALE} }), g = c.getContext("2d"); g.scale(${SCALE}, ${SCALE}); for (const [b, u] of ${JSON.stringify(layers)}) { const i = new Image(); i.src = u; await i.decode(); g.drawImage(i, b.x, b.y, b.width, b.height); } return c.toDataURL("image/webp", .9).split(",")[1]; })()`);
    fs.writeFileSync(path.join(docs, `${name}.webp`), Buffer.from(out, "base64")); console.log(name);
  };
  const click = async (...what) => { for (const q of what) { const [x, y] = await page().executeJavaScript(`(r => [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)])((e => { e.scrollIntoView({ block: "center" }); return e.getBoundingClientRect(); })(document.querySelector(${JSON.stringify(q)})))`); await wait(200); for (const type of ["mouseDown", "mouseUp"]) page().sendInputEvent({ type, x, y, button: "left", clickCount: 1 }); await wait(300); } };
  const open = async id => { await js(`goTo("observatory/${id}")`); await until(() => page()?.executeJavaScript("document.readyState === 'complete'"), id); await wait(1500); };
  await until(() => ["posters", "ticket", "hours", "dome", "sign", "programme"].every(i => fs.existsSync(path.join(vault, `.lume/capas/observatory/${i}-1.jpg`))), "the covers");
  await js("view = 'pages'; draw()"); await wait(1200); await take("pages"); await js("document.querySelector('#home').scrollTop = 1e4"); await wait(900); await take("shelves");
  await js("document.querySelector('#home').scrollTop = 0");
  await js("view = 'main'; draw()"); await wait(1200);
  await js("[...document.querySelectorAll('nav button, #home button')].find(b => b.textContent.startsWith('Night of the comet'))?.click()"); await wait(1200); await js("[...document.querySelectorAll('#home h3, #home h2')].find(h => h.textContent === 'The poster')?.scrollIntoView({ block: 'center' })"); await wait(900); await take("chapter");
  await open("posters"); await click("[data-value=matte]", "[data-value=change]"); await until(() => views().find(w => w.getURL().endsWith("note.html"))?.executeJavaScript(`(a => document.querySelector("#what").textContent && (a.value = "The first one, with the date twice as big", a.dispatchEvent(new Event("input")), true))(document.querySelector("textarea"))`), "the balloon"); await wait(1200); await take("choices"); await views().find(w => w.getURL().endsWith("strip.html")).executeJavaScript("document.querySelector('.act').click()"); await wait(500);
  await js("leave()"); await wait(900); await open("ticket"); await js("app.pick(true)"); await click(".stub p"); await until(() => js("!!document.querySelector('#talk img')"), "the point"); await js("document.querySelector('#talk textarea').value = 'I love that the ticket fills itself up. Make the date bigger.'"); await wait(500); await take("comment");
  // what the agent reads then, as the README and the site show it
  await js("document.querySelector('#talk .act').click()"); await wait(500); console.log(new Store(vault).words("observatory", new Store(vault).feedback("observatory").reverse()));
  // the card that a link to the site shows, 1200 by 630 in every screen
  const card = new BrowserWindow({ show: false, frame: false, width: 1200, height: 630, useContentSize: true, webPreferences: { offscreen: { deviceScaleFactor: 1 } } }); await card.loadFile(path.join(here, "social.html")); await wait(700); fs.writeFileSync(path.join(docs, "social.png"), (await card.webContents.capturePage()).resize({ width: 1200, height: 630 }).toPNG()); console.log("social");
  code = 0;
} catch (e) { console.error("pictures:", e); }
clearTimeout(stop); process.on("exit", () => { sweep(root); }); app.exit(code); })();
