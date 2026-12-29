// Which folder is open. The app writes it down here, and the command of the agent reads it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Beside the folder of the installed apps, not in `data()`: who puts an old copy of that folder back does not put this one back with it.
export const beside = () => (process.env.LUME_DATA ? `${process.env.LUME_DATA}-local` : path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), ".local", "state"), "lume"));
// "vitrine" was the name of the app: who has that folder keeps it.
export const data = () => { if (process.env.LUME_DATA) return process.env.LUME_DATA; const [now, before] = ["lume", "vitrine"].map(n => path.join(process.env.APPDATA || path.join(os.homedir(), ".config"), n)); return fs.existsSync(before) ? before : now; };
const file = () => path.join(data(), "pasta.json");
export const folder = () => { if (process.env.LUME_HOME) return process.env.LUME_HOME; try { return JSON.parse(fs.readFileSync(file(), "utf8")).folder || null; } catch { return null; } };
const keep = (f, what) => { fs.mkdirSync(data(), { recursive: true }); fs.writeFileSync(`${f}.part`, JSON.stringify(what) + "\n"); fs.renameSync(`${f}.part`, f); };
export const choose = dir => keep(file(), { folder: dir });

// Whether the app makes a sound. A file of before may say on: false, which was no notice at all. left: the person chose "Sair", so a delivery does not start the app again.
// update: whether the app fetches a newer version by itself.
// ran: the programs the person already said yes to. They stand here and not in the folder of the deliveries, which may come from elsewhere.
// What the disk refuses counts all the same, until the app ends.
let held = null; const bells = () => path.join(data(), "avisar.json");
export const prefs = () => { let p = held; if (!p) try { p = JSON.parse(fs.readFileSync(bells(), "utf8")); } catch { /* as it comes */ } return { sound: p?.on !== false && p?.sound !== false, left: !!p?.left, update: p?.update !== false, ran: Array.isArray(p?.ran) ? p.ran : [] }; };
export const setPrefs = some => { const p = { ...prefs(), ...some }; try { keep(bells(), p); held = null; } catch (e) { held = p; console.error("the choices about the app:", e.message); } };
