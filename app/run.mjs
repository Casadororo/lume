// The program of a delivery. No Electron here, so that it can be tested by itself.
import fs from "node:fs"; import path from "node:path"; import { spawn } from "node:child_process";

// The whole path of a file of this computer, with no sign in it that would show the person another path than the one that runs.
export const isHere = (f, windows = process.platform === "win32") => (windows ? /^[a-z]:[\\/][^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]*$/iu : /^\/(?!\/)[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]*$/u).test(f);

// Windows starts what it is given. Linux would show a script in an editor, so what may be executed is started here, and the rest is
// opened by the program the person has for it. Gives the reason when it did not work, or nothing, as shell.openPath does.
export function launch(f, openPath) {
  if (process.platform === "win32") return openPath(f);
  try { if (!fs.statSync(f).isFile()) return openPath(f); fs.accessSync(f, fs.constants.X_OK); } catch { return openPath(f); }
  const { CHROME_DESKTOP: _, ...env } = process.env; // Electron sets it for itself, and another browser would take the name of this one
  return new Promise(y => { const p = spawn(f, { cwd: path.dirname(f), detached: true, stdio: "ignore", env }); p.once("spawn", () => { p.unref(); y(""); }); p.once("error", e => y(e.message)); });
}
