// How the person is told without opening the app: a sound of its own, and a number on the icon beside the clock and on the button of the
// taskbar. Nothing here goes through the notices of Windows, so it is the same whether the person has them on or off.
import { app, Menu, Tray, nativeImage, nativeTheme, screen } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prefs, setPrefs } from "../src/where.mjs";

const here = path.dirname(fileURLToPath(import.meta.url)), QUIET = !!process.env.LUME_QUIET;
const signs = JSON.parse(fs.readFileSync(path.join(here, "signs.json"), "utf8"));
const sign = drawn => { const z = signs.sizes.find(s => s >= 16 * screen.getPrimaryDisplay().scaleFactor) || signs.sizes.at(-1); return nativeImage.createFromBuffer(Buffer.from(drawn[z], "base64")); };

// With the same name in the registry each time, the box in the menu says what is so.
const START = { name: "Lume", args: ["--tray"] };
export const boot = on => { if (on !== undefined && app.isPackaged && !QUIET) app.setLoginItemSettings({ ...START, openAtLogin: !!on }); return app.isPackaged && app.getLoginItemSettings(START).openAtLogin; };

// open() shows the app. window() is the window, if there is one. play() makes the sound.
export function bell({ open, window, play }) {
  let tray = null, count = 0, rang = 0;
  const menu = () => tray?.setContextMenu(Menu.buildFromTemplate([
    { label: count ? `Abrir o Lume (${count} ${count === 1 ? "novidade" : "novidades"})` : "Abrir o Lume", click: () => open() }, { type: "separator" },
    { label: "Tocar um som quando chegar algo", type: "checkbox", checked: prefs().sound, click: i => setPrefs({ sound: i.checked }) },
    { label: "Abrir junto com o Windows", type: "checkbox", checked: boot(), click: i => boot(i.checked) }, { type: "separator" },
    { label: "Sair", click: () => { setPrefs({ left: true }); app.quit(); } } ]));
  function mark(n = count) {
    count = n; const w = window(), text = n ? `Lume: ${n} ${n === 1 ? "novidade" : "novidades"}` : "Lume";
    if (w) w.setOverlayIcon(n ? sign(signs[nativeTheme.shouldUseDarkColorsForSystemIntegratedUI ? "dark" : "light"][Math.min(n, 10) - 1]) : null, n ? text : "");
    if (tray) { tray.setImage(sign(signs.clock[n ? 1 : 0])); tray.setToolTip(text); menu(); }
    if (QUIET) app.emit("lume:count", n);
  }
  // several in a row make one sound
  function ring(keys) {
    const sound = prefs().sound && Date.now() - rang > 8000; if (sound) rang = Date.now(); if (QUIET) app.emit("lume:ring", { keys, sound }); else if (sound) play();
  }
  // when Electron is ready
  function start() { if (QUIET) return; tray = new Tray(sign(signs.clock[0])); tray.on("click", () => open()); screen.on("display-metrics-changed", () => mark()); nativeTheme.on("updated", () => mark()); }
  return { start, mark, ring, menu };
}
