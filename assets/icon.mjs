// npm run icon: assets/icon.png and icon.ico from the two drawings. Below 48 points the door is left out, so the L stays clear.
import { app, BrowserWindow } from "electron"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), svg = n => fs.readFileSync(path.join(here, n), "utf8"), SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];
app.commandLine.appendSwitch("force-device-scale-factor", "1");
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true } }); await w.loadURL("data:text/html,");
  const draw = async (name, z) => Buffer.from(await w.webContents.executeJavaScript(`(async () => { const i = new Image(); i.src = "data:image/svg+xml," + encodeURIComponent(${JSON.stringify(svg(name).replace("<svg ", '<svg width="1024" height="1024" '))}); await i.decode(); const c = document.createElement("canvas"); c.width = c.height = ${z}; const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(i, 0, 0, ${z}, ${z}); return c.toDataURL("image/png").split(",")[1]; })()`), "base64");
  fs.writeFileSync(path.join(here, "icon.png"), await draw("icon.svg", 512));
  const all = []; for (const z of SIZES) all.push([z, await draw(z < 48 ? "icon-small.svg" : "icon.svg", z)]);
  const head = Buffer.alloc(6 + 16 * all.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(all.length, 4); let at = head.length;
  all.forEach(([z, b], i) => { const o = 6 + 16 * i; head[o] = head[o + 1] = z % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(at, o + 12); at += b.length; });
  fs.writeFileSync(path.join(here, "icon.ico"), Buffer.concat([head, ...all.map(x => x[1])])); app.quit();
});
