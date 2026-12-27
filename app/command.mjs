// The `lume` command of an installed app, and `vitrine`, its name of before, which does the same. Windows has a folder for commands that is already on every PATH, so the agent finds
// it at once, in terminals that are open too, and the PATH is not touched. The uninstaller takes the files away.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const scripts = (exe, cli, local) => {
  const win = f => (local && f.toLowerCase().startsWith(local.toLowerCase() + "\\") ? `%LOCALAPPDATA%${f.slice(local.length)}` : f), sh = f => (win(f).startsWith("%") ? `$LOCALAPPDATA${f.slice(local.length)}` : f).replaceAll("\\", "/");
  const cmd = `@echo off\r\nsetlocal\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${win(exe)}" "${win(cli)}" %*\r\n`, bash = `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec "${sh(exe)}" "${sh(cli)}" "$@"\n`;
  return { "lume.cmd": cmd, lume: bash, "vitrine.cmd": cmd, vitrine: bash };
};
// Beside lume.cmd stands lume.exe, which PowerShell and cmd take first (see assets/command.cs). `vitrine` is kept only where it was. A command of
// the same name that is not of this app is left alone.
export function writeCommand(local = process.env.LOCALAPPDATA, exe = process.execPath, own = path.dirname(fileURLToPath(import.meta.url))) {
  if (process.platform !== "win32" || !local) return;
  const dir = path.join(local, "Microsoft", "WindowsApps"), read = f => { try { return fs.readFileSync(path.join(dir, f)); } catch { return null; } }, put = (f, bytes) => { if (!read(f)?.equals(bytes)) fs.writeFileSync(path.join(dir, f), bytes); }, launcher = path.join(own, "lume.exe");
  for (const [name, text] of Object.entries(scripts(exe, path.join(own, "..", "src", "cli.mjs"), local))) try {
    const was = read(name); if (was ? !was.includes("ELECTRON_RUN_AS_NODE") : name.startsWith("vitrine") || (name.endsWith(".cmd") && read(name.replace(".cmd", ".exe")))) continue;
    put(name, Buffer.from(text)); if (name.endsWith(".cmd") && fs.existsSync(launcher)) put(name.replace(".cmd", ".exe"), fs.readFileSync(launcher));
  } catch (e) { console.error("the command was not written:", e.message); }
}
