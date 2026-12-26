// The `lume` command of an installed app, and `vitrine`, its name of before, which does the same. Windows has a folder for commands that is already on every PATH, so the agent finds
// it at once, in terminals that are open too, and the PATH is not touched. The uninstaller takes the files away.
import fs from "node:fs";
import path from "node:path";

export const scripts = (exe, cli, local) => {
  const win = f => (local && f.toLowerCase().startsWith(local.toLowerCase() + "\\") ? `%LOCALAPPDATA%${f.slice(local.length)}` : f), sh = f => (win(f).startsWith("%") ? `$LOCALAPPDATA${f.slice(local.length)}` : f).replaceAll("\\", "/");
  const cmd = `@echo off\r\nsetlocal\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${win(exe)}" "${win(cli)}" %*\r\n`, bash = `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec "${sh(exe)}" "${sh(cli)}" "$@"\n`;
  return { "lume.cmd": cmd, lume: bash, "vitrine.cmd": cmd, vitrine: bash };
};
export function writeCommand() {
  const local = process.env.LOCALAPPDATA; if (process.platform !== "win32" || !local) return;
  const dir = path.join(local, "Microsoft", "WindowsApps");
  try { for (const [name, text] of Object.entries(scripts(process.execPath, path.join(process.resourcesPath, "app", "src", "cli.mjs"), local))) { const f = path.join(dir, name); if (!fs.existsSync(f) || fs.readFileSync(f, "utf8") !== text) fs.writeFileSync(f, text); } } catch (e) { console.error("the command was not written:", e.message); }
}
