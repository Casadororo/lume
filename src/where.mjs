// Which folder is open. The app writes it down here, and the command of the agent reads it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// "vitrine" was the name of the app: who has that folder keeps it.
export const data = () => { if (process.env.LUME_DATA) return process.env.LUME_DATA; const [now, before] = ["lume", "vitrine"].map(n => path.join(process.env.APPDATA || path.join(os.homedir(), ".config"), n)); return fs.existsSync(before) ? before : now; };
const file = () => path.join(data(), "pasta.json");
export const folder = () => { if (process.env.LUME_HOME) return process.env.LUME_HOME; try { return JSON.parse(fs.readFileSync(file(), "utf8")).folder || null; } catch { return null; } };
const keep = (f, what) => { fs.mkdirSync(data(), { recursive: true }); fs.writeFileSync(`${f}.part`, JSON.stringify(what) + "\n"); fs.renameSync(`${f}.part`, f); };
export const choose = dir => keep(file(), { folder: dir });

// How the person wants to be told. left: the person chose "Sair", so a delivery does not start the app again.
const bells = () => path.join(data(), "avisar.json");
export const prefs = () => { let p; try { p = JSON.parse(fs.readFileSync(bells(), "utf8")); } catch { /* as it comes */ } return { on: true, sound: true, left: false, knows: false, ...p }; };
export const setPrefs = some => { const p = { ...prefs(), ...some }; if (JSON.stringify(p) !== JSON.stringify(prefs())) keep(bells(), p); };
