#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { RULES } from "./agent.mjs";
import { GUIDE } from "./book.mjs";
import { Store, slug } from "./store.mjs";

const HELP = `vitrine: deliver something for the person to look at, and read what they said about it

  vitrine deliver <folder or page.html> --title "..." [options]
      --text "..."       one or two sentences: what it is and what to look at
      --open page.html   the page to open (default index.html; may carry #place or ?query)
      --cover pic.webp   the picture in the list, a file of the delivery or any other
      --id name          the same id again makes a new version (default: from the title)
      --run file         a button that opens this program; the folder may then be left out
      --weight 1         more weight stands higher among what is new
  vitrine main <folder>  the main page of the project, which stays and grows: chapters, pieces, questions, decisions.
                         vitrine main --help shows what its main.json holds
  vitrine feedback       the new comments and answers, then marks them read (--peek does not mark, --all shows every one)
  vitrine list           what was delivered
  vitrine open           open the app
  vitrine rules          the lines a project's CLAUDE.md needs about this

  --project name         default: the name of the git repository or folder you are in`;

const project = given => {
  if (given) return given;
  // a worktree of a repository belongs to that repository
  const m = /^(.*?)[\\/]\.claude[\\/]worktrees[\\/]/.exec(process.cwd() + path.sep); if (m) return slug(path.basename(m[1]));
  for (let d = process.cwd(); ; d = path.dirname(d)) { if (fs.existsSync(path.join(d, ".git"))) return slug(path.basename(d)); if (d === path.dirname(d)) return slug(path.basename(process.cwd())); }
};

try {
  const { values: o, positionals: [what, from, ...more] } = parseArgs({ allowPositionals: true, options: {
    title: { type: "string" }, text: { type: "string" }, open: { type: "string" }, cover: { type: "string" }, id: { type: "string" }, run: { type: "string" },
    weight: { type: "string" }, project: { type: "string" }, peek: { type: "boolean" }, all: { type: "boolean" }, help: { type: "boolean", short: "h" } } });
  if (what === "main" && (o.help || !from)) console.log(GUIDE);
  else if (o.help || !what) console.log(HELP);
  else if (more.length) throw new Error(`one folder at a time, and words with spaces in quotes: ${more.join(" ")}`);
  else if (what === "deliver" || what === "main") {
    const d = new Store().deliver({ ...o, project: project(o.project), from, main: what === "main" });
    console.log(d.same ? `Nothing changed: ${d.project}/${d.id} is still version ${d.n}` : `Delivered: ${d.project}/${d.id}, version ${d.n}`);
  } else if (what === "feedback") {
    const s = new Store(), p = project(o.project), l = o.all ? s.feedback(p) : s.take(p, { peek: o.peek });
    console.log(l.length ? s.words(p, l) : `Nothing ${o.all ? "" : "new "}was said about ${p}`);
  } else if (what === "list") {
    const l = new Store().list().filter(d => !o.project || d.project === o.project);
    console.log(l.map(d => `${d.at.slice(0, 16)}  ${d.project}/${d.id} v${d.n}  ${d.title}`).join("\n") || "Nothing was delivered yet");
  } else if (what === "open") {
    // installed, this very program is the app; from the source, electron is
    const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
    spawn(...(process.versions.electron ? [process.execPath, []] : [createRequire(import.meta.url)("electron"), [root]]), { detached: true, stdio: "ignore", env }).unref();
  } else if (what === "rules") {
    console.log(RULES);
  } else throw new Error(`there is no "${what}". See vitrine --help`);
} catch (e) { console.error(`vitrine: ${e.message}`); process.exitCode = 1; }
