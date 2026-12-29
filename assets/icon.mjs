// npm run icon: assets/icon.png and icon.ico from the two drawings, and app/signs.json: the number on the button of the taskbar (1 to 9
// and "9+", with a rim of the colour of the bar, dark or light, that parts it from the icon) and the icon beside the clock, plain or with
// a dot, at each size Windows asks for. Below 48 points the door is left out, so the L stays clear.
import { app, BrowserWindow } from "electron"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), svg = n => fs.readFileSync(path.join(here, n), "utf8"), SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256], SMALL = [16, 20, 24, 28, 32];
app.commandLine.appendSwitch("force-device-scale-factor", "1");
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true } }); await w.loadURL("data:text/html,");
  const LIGHT = "#ffc94d", INK = "#3a1208", RIM = { dark: "#1c1c1c", light: "#e9eef5" };
  const draw = async (name, z, more = "") => Buffer.from(await w.webContents.executeJavaScript(`(async () => {
    const c = document.createElement("canvas"), z = c.width = c.height = ${z}, g = c.getContext("2d"), disc = (x, y, r, how) => { g.globalCompositeOperation = how ? "source-over" : "destination-out"; g.fillStyle = how || "#000"; g.beginPath(); g.arc(x * z, y * z, r * z, 0, 7); g.fill(); }; g.imageSmoothingQuality = "high";
    const src = ${JSON.stringify(name ? svg(name).replace("<svg ", '<svg width="1024" height="1024" ') : "")}; if (src) { const i = new Image(); i.src = "data:image/svg+xml," + encodeURIComponent(src); await i.decode(); g.drawImage(i, 0, 0, z, z); }
    ${more}; return c.toDataURL("image/png").split(",")[1]; })()`), "base64");
  const number = (text, rim) => `disc(.5, .5, .5, "${rim}"); disc(.5, .5, .4375, "${LIGHT}"); g.fillStyle = "${INK}"; g.textAlign = "center"; g.font = "700 " + z * ${text.length > 1 ? .5 : .69} + "px 'Segoe UI'"; { const t = g.measureText("${text}"), h = Math.round(t.actualBoundingBoxAscent); g.fillText("${text}", z / 2, Math.round((z + h) / 2)); }`;
  const dot = `disc(.81, .19, .27, ""); disc(.81, .19, .19, "${LIGHT}")`;
  fs.writeFileSync(path.join(here, "icon.png"), await draw("icon.svg", 512));
  for (const z of [180, 192, 512]) fs.writeFileSync(path.join(here, `../app/remote/home-${z}.png`), await draw("icon-home.svg", z)); // for the home screen of a phone, which rounds the corners by itself
  const all = []; for (const z of SIZES) all.push([z, await draw(z < 48 ? "icon-small.svg" : "icon.svg", z)]);
  const head = Buffer.alloc(6 + 16 * all.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(all.length, 4); let at = head.length;
  all.forEach(([z, b], i) => { const o = 6 + 16 * i; head[o] = head[o + 1] = z % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(at, o + 12); at += b.length; });
  fs.writeFileSync(path.join(here, "icon.ico"), Buffer.concat([head, ...all.map(x => x[1])]));
  const of = async (name, more) => Object.fromEntries(await Promise.all(SMALL.map(async z => [z, (await draw(name, z, more)).toString("base64")]))), signs = { sizes: SMALL, clock: [await of("icon-small.svg"), await of("icon-small.svg", dot)], dark: [], light: [] };
  for (const bar of ["dark", "light"]) for (let n = 1; n <= 10; n++) signs[bar].push(await of("", number(n > 9 ? "9+" : String(n), RIM[bar])));
  fs.writeFileSync(path.join(here, "../app/signs.json"), JSON.stringify(signs)); app.quit();
});
