// How the person is told without opening the app: a notice of Windows with its sound, a number on the icon beside the clock and on
// the button of the taskbar. The sound is the one Windows has for messages, and it comes with the notice, so "do not disturb" counts. Where
// the notices of Windows are turned off there is no notice to carry it, and the app plays it by itself.
import { app, Menu, Notification, Tray, nativeImage, nativeTheme, screen } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { data, prefs, setPrefs } from "../src/where.mjs";

// An app with data of its own is a test: it leaves Windows alone, because to show a notice Electron writes the shortcut in the Start menu.
const here = path.dirname(fileURLToPath(import.meta.url)), QUIET = !!process.env.LUME_QUIET, TEST = !!process.env.LUME_DATA, PICTURES = path.join(data(), "avisos");
const signs = JSON.parse(fs.readFileSync(path.join(here, "signs.json"), "utf8"));
const sign = drawn => { const z = signs.sizes.find(s => s >= 16 * screen.getPrimaryDisplay().scaleFactor) || signs.sizes.at(-1); return nativeImage.createFromBuffer(Buffer.from(drawn[z], "base64")); };
const xml = s => String(s).toWellFormed().replace(/[\u0000-\u001f\ufffe\uffff]/g, " ").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// With the same name in the registry each time, the box in the menu says what is so.
const START = { name: "Lume", args: ["--tray"] };
export const boot = on => { if (on !== undefined && app.isPackaged && !QUIET) app.setLoginItemSettings({ ...START, openAtLogin: !!on }); return app.isPackaged && app.getLoginItemSettings(START).openAtLogin; };

// open(key) shows the app, at that delivery if there is one. window() is the window, if there is one. play() makes the sound. off(is) hears if Windows refuses the notices.
export function bell({ open, window, play, off }) {
  let tray = null, count = 0, rang = 0; const up = new Map();
  const menu = () => tray?.setContextMenu(Menu.buildFromTemplate([
    { label: count ? `Abrir o Lume (${count} ${count === 1 ? "novidade" : "novidades"})` : "Abrir o Lume", click: () => open() }, { type: "separator" },
    { label: "Avisar quando chegar algo", type: "checkbox", checked: prefs().on, click: i => { setPrefs({ on: i.checked }); menu(); } },
    { label: "Com som", type: "checkbox", enabled: prefs().on, checked: prefs().sound, click: i => setPrefs({ sound: i.checked }) },
    { label: "Abrir junto com o Windows", type: "checkbox", checked: boot(), click: i => boot(i.checked) }, { type: "separator" },
    { label: "Sair", click: () => { setPrefs({ left: true }); app.quit(); } } ]));
  function mark(n = count) {
    count = n; const w = window(), text = n ? `Lume: ${n} ${n === 1 ? "novidade" : "novidades"}` : "Lume";
    if (w) w.setOverlayIcon(n ? sign(signs[nativeTheme.shouldUseDarkColorsForSystemIntegratedUI ? "dark" : "light"][Math.min(n, 10) - 1]) : null, n ? text : "");
    if (tray) { tray.setImage(sign(signs.clock[n ? 1 : 0])); tray.setToolTip(text); menu(); }
    if (QUIET) app.emit("lume:count", n);
  }
  // { title, text, from }, the key of what it opens, a picture. A newer notice of the same thing takes the place of the older one.
  function ring({ title, text, from }, key = "", picture = null, mute = false) {
    const sound = !mute && prefs().sound && Date.now() - rang > 8000; if (sound) rang = Date.now(); // several in a row make one sound
    if (QUIET) { app.emit("lume:ring", { title, text, from, key, sound, picture: !!picture }); return; }
    if (TEST) { off(true); if (sound) play(); return; }
    let hero = ""; if (picture) try { fs.mkdirSync(PICTURES, { recursive: true }); const f = path.join(PICTURES, `${Date.now()}.jpg`); fs.writeFileSync(f, picture.toJPEG(88)); hero = `<image placement="hero" src="${xml(pathToFileURL(f).href)}"/>`; } catch { /* without it */ }
    drop(key);
    const n = new Notification({ toastXml: `<toast launch="${xml(`abrir=${key}`)}"><visual><binding template="ToastGeneric"><text hint-maxLines="2">${xml(title)}</text><text>${xml(text)}</text>${hero}${from ? `<text placement="attribution">${xml(from)}</text>` : ""}</binding></visual><audio ${sound ? 'src="ms-winsoundevent:Notification.IM"' : 'silent="true"'}/></toast>` });
    let bad = false; n.on("failed", (_e, why) => { console.error("the notice was not shown:", why); up.delete(key); bad = true; off(true); if (sound) play(); }); n.on("show", () => setTimeout(() => off(bad), 1000)); // it says "show" before it fails up.set(key, n); n.show();
  }
  function drop(key) { up.get(key)?.close(); up.delete(key); }
  // when Electron is ready
  function start() {
    if (QUIET) { app.on("lume:click", open); return; } fs.rmSync(PICTURES, { recursive: true, force: true });
    // a click on a notice, also on one that stayed from before the app was closed
    if (!TEST) Notification.handleActivation(a => { if (a.type === "click") open(/^abrir=([a-z0-9/#-]*)$/.exec(a.arguments || "")?.[1] || ""); });
    tray = new Tray(sign(signs.clock[0])); tray.on("click", () => open()); screen.on("display-metrics-changed", () => mark()); nativeTheme.on("updated", () => mark());
  }
  return { start, mark, ring, drop, keys: () => [...up.keys()], menu };
}
