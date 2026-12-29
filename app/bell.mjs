// How the person is told without opening the app: a sound of its own, and a number on the icon beside the clock and on the button of the
// taskbar or dock. Nothing here goes through the notices of the system, so it is the same whether the person has them on or off.
import { app, Menu, Tray, nativeImage, nativeTheme, screen } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prefs, setPrefs } from "../src/where.mjs";

const here = path.dirname(fileURLToPath(import.meta.url)), QUIET = !!process.env.LUME_QUIET;
const signs = JSON.parse(fs.readFileSync(path.join(here, "signs.json"), "utf8"));
const WINDOWS = process.platform === "win32"; // the bar of Ubuntu draws its icons larger
const sign = drawn => { const z = signs.sizes.find(s => s >= (WINDOWS ? 16 : 24) * screen.getPrimaryDisplay().scaleFactor) || signs.sizes.at(-1); return nativeImage.createFromBuffer(Buffer.from(drawn[z], "base64")); };

// With the same name in the registry each time, the box in the menu says what is so.
const START = { name: "Lume", args: ["--tray"] };
// Linux has no such call, but a folder of what starts with the session. TryExec: once the app is removed, the session passes over the file that stayed.
const FILE = () => path.join(app.getPath("appData"), "autostart", "lume.desktop");
function session(on) {
  const f = FILE(); if (on && app.isPackaged && !QUIET) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `[Desktop Entry]\nType=Application\nName=Lume\nExec="${process.execPath}" --tray\nTryExec=${process.execPath}\n`); }
  if (on === false && app.isPackaged && !QUIET) fs.rmSync(f, { force: true });
  try { return app.isPackaged && !/^(Hidden=true|X-GNOME-Autostart-enabled=false)\s*$/im.test(fs.readFileSync(f, "utf8")); } catch { return false; }
}
export const boot = on => { if (!WINDOWS) return session(on); if (on !== undefined && app.isPackaged && !QUIET) app.setLoginItemSettings({ ...START, openAtLogin: !!on }); return app.isPackaged && app.getLoginItemSettings(START).openAtLogin; };

const CUT = "Acesso de fora: o celular não chega", SHUT = { funnel: "O Lume desligou o acesso de fora", waits: "Acesso de fora fechado por enquanto" };
// open() shows the app, and settings() its settings. window() is the window, if there is one. play() makes the sound. far: the access from afar, which has a sign here while it is on.
export function bell({ open, settings, window, play, far }) {
  let tray = null, count = 0, rang = 0, said = "", afar = ""; const day = t => new Date(t).toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
  const items = (on = far.sign()) => [ ...(on ? [{ label: on.cut ? CUT : on.again ? `Acesso de fora ligado até ${day(on.until)}` : "Acesso de fora ligado, só hoje", click: () => far.open() }, { label: "Desligar agora", click: () => far.off() }, { type: "separator" }] : SHUT[far.shut?.()] ? [{ label: `${SHUT[far.shut()]}: veja por quê`, click: () => far.open() }, { type: "separator" }] : []),
    { label: count ? `Abrir o Lume (${count} ${count === 1 ? "novidade" : "novidades"})` : "Abrir o Lume", click: () => open() }, { label: "Configurações", click: () => settings() }, { type: "separator" },
    { label: "Tocar um som quando chegar algo", type: "checkbox", checked: prefs().sound, click: i => { setPrefs({ sound: i.checked }); said = ""; menu(); } },
    { label: `Abrir junto com o ${WINDOWS ? "Windows" : "computador"}`, type: "checkbox", checked: boot(), click: i => { boot(i.checked); said = ""; menu(); } }, { type: "separator" },
    { label: "Sair", click: () => { setPrefs({ left: true }); app.quit(); } } ];
  // Linux shows a change in the menu, also a tick, only when it is given again. Ubuntu then takes the menu down and builds it anew, even under the pointer, so it is given only when it says something else
  const menu = () => { const l = items(), now = JSON.stringify(l); if (QUIET) app.emit("lume:menu", l); if (!tray || now === said) return; said = now; tray.setContextMenu(Menu.buildFromTemplate(l)); };
  function mark(n = count, anew = false) {
    const on = far.sign() ? `\n${far.sign().cut ? CUT : "Acesso de fora ligado"}` : SHUT[far.shut?.()] ? `\n${SHUT[far.shut()]}` : ""; anew ||= n !== count || on !== afar; count = n; afar = on; const w = window(), text = n ? `Lume: ${n} ${n === 1 ? "novidade" : "novidades"}` : "Lume";
    if (!WINDOWS) { if (!QUIET) app.setBadgeCount(n); } else if (w) w.setOverlayIcon(n ? sign(signs[nativeTheme.shouldUseDarkColorsForSystemIntegratedUI ? "dark" : "light"][Math.min(n, 10) - 1]) : null, n ? text : "");
    if (tray && anew) { tray.setImage(sign(signs.clock[n ? 1 : 0])); tray.setToolTip(text + on); } menu();
    if (QUIET) app.emit("lume:count", n);
  }
  // several in a row make one sound
  function ring(keys) {
    const sound = prefs().sound && Date.now() - rang > 8000; if (sound) rang = Date.now(); if (QUIET) app.emit("lume:ring", { keys, sound }); else if (sound) play();
  }
  const put = () => { tray?.destroy(); tray = new Tray(sign(signs.clock[0])); tray.on("click", () => open()); said = ""; mark(count, true); };
  // when Electron is ready
  function start() {
    if (QUIET) return; put(); screen.on("display-metrics-changed", () => mark(count, true)); nativeTheme.on("updated", () => mark(count, true));
    // Ubuntu waits 25 seconds for the menu, asks once more, and never again: an app that stood still for long, on a busy disk, would keep an icon that opens nothing. So its icon is put there anew.
    if (!WINDOWS) { let last = Date.now(); setInterval(() => { const late = Date.now() - last; last = Date.now(); if (late > 25000) put(); }, 5000); }
  }
  return { start, mark, ring, menu };
}
