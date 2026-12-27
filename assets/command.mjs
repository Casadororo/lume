// node assets/command.mjs: makes build/lume.exe from command.cs, with the compiler that every Windows has.
import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), to = path.join(here, "../build"); fs.mkdirSync(to, { recursive: true });
execFileSync(path.join(process.env.SystemRoot, "Microsoft.NET/Framework64/v4.0.30319/csc.exe"), ["/nologo", "/optimize", "/warnaserror", "/target:exe", "/platform:anycpu", `/win32icon:${path.join(here, "icon.ico")}`, `/out:${path.join(to, "lume.exe")}`, path.join(here, "command.cs")], { stdio: "inherit" });
