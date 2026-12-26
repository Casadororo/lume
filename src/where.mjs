// Which folder is open. The app writes it down here, and the command of the agent reads it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const data = () => process.env.VITRINE_DATA || path.join(process.env.APPDATA || path.join(os.homedir(), ".config"), "vitrine");
const file = () => path.join(data(), "pasta.json");
export const folder = () => { if (process.env.VITRINE_HOME) return process.env.VITRINE_HOME; try { return JSON.parse(fs.readFileSync(file(), "utf8")).folder || null; } catch { return null; } };
export const choose = dir => { fs.mkdirSync(data(), { recursive: true }); fs.writeFileSync(`${file()}.part`, JSON.stringify({ folder: dir }) + "\n"); fs.renameSync(`${file()}.part`, file()); };
