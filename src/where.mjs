// Which folder is open. The app writes it down here, and the command of the agent reads it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// "vitrine" was the name of the app: who has that folder keeps it.
export const data = () => { if (process.env.LUME_DATA) return process.env.LUME_DATA; const [now, before] = ["lume", "vitrine"].map(n => path.join(process.env.APPDATA || path.join(os.homedir(), ".config"), n)); return fs.existsSync(before) ? before : now; };
const file = () => path.join(data(), "pasta.json");
export const folder = () => { if (process.env.LUME_HOME) return process.env.LUME_HOME; try { return JSON.parse(fs.readFileSync(file(), "utf8")).folder || null; } catch { return null; } };
export const choose = dir => { fs.mkdirSync(data(), { recursive: true }); fs.writeFileSync(`${file()}.part`, JSON.stringify({ folder: dir }) + "\n"); fs.renameSync(`${file()}.part`, file()); };
