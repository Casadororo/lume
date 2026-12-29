#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { RULES } from "./agent.mjs";
import { GUIDE, NOW_GUIDE } from "./book.mjs";
import { Store, slug } from "./store.mjs";
import { prefs } from "./where.mjs";

const HELP = `lume: deliver something for the person to look at, and read what they said about it

  lume deliver <folder or page.html> --title "..." [options]
      --text "..."       one or two sentences: what it is and what to look at
      --open page.html   the page to open (default index.html; may carry #place or ?query)
      --cover pic.webp   the picture in the list, a file of the delivery or any other
      --id name          the same id again makes a new version (default: from the title)
      --run file         a button that opens this program; the folder may then be left out
      --weight 1         more weight stands higher among what is new
      --quiet            it is counted as new, without the sound (for a small repair)
  lume main <folder>     the main page of the project, which stays and grows: chapters, pieces, questions, decisions.
                         lume main --help shows what its main.json holds
  lume now <folder>      the page "Agora" of the project: where the product is, what is being made now and what comes next, for the person to
                         read. It changes many times a day, without a sound. lume now --help shows what its now.json holds
  lume notify "..."      a word to the person, with a sound and a number on the icon: when you need them, or something long has ended.
                         A delivery already gives one by itself. --id name opens that delivery
  lume feedback          the new comments and answers, then marks them read (--peek does not mark, --all shows every one)
  lume list              what was delivered
  lume open              open the app
  lume rules             the lines a project's CLAUDE.md needs about this, with all that a page can ask

  A page asks with plain HTML: <fieldset data-lume="cut"><legend>Which cut?</legend><button data-value="thin">Thin</button></fieldset>

  --project name         default: the name of the git repository or folder you are in`;

const project = given => {
  if (given) return given;
  // a worktree of a repository belongs to that repository
  const m = /^(.*?)[\\/]\.claude[\\/]worktrees[\\/]/.exec(process.cwd() + path.sep); if (m) return slug(path.basename(m[1]));
  for (let d = process.cwd(); ; d = path.dirname(d)) { if (fs.existsSync(path.join(d, ".git"))) return slug(path.basename(d)); if (d === path.dirname(d)) return slug(path.basename(process.cwd())); }
};

// Installed, this very program is the app; from the source, electron is.
function start(...args) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
  spawn(...(process.versions.electron ? [process.execPath, ["--from-command", ...args]] : [createRequire(import.meta.url)("electron"), [root, ...args]]), { detached: true, stdio: "ignore", env }).unref();
}
// Someone has to tell the person: the installed app, which starts beside the clock. If it runs already, this only makes it look at once.
// Over SSH, or from what runs by itself, there is no screen on Linux to start it on.
const blind = process.platform === "linux" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY;
function wake() { if (process.versions.electron && !blind && !process.env.LUME_QUIET && !prefs().left) start("--tray"); }

try {
  const { values: o, positionals: [what, from, ...more] } = parseArgs({ allowPositionals: true, options: {
    title: { type: "string" }, text: { type: "string" }, open: { type: "string" }, cover: { type: "string" }, id: { type: "string" }, run: { type: "string" },
    weight: { type: "string" }, project: { type: "string" }, peek: { type: "boolean" }, quiet: { type: "boolean" }, all: { type: "boolean" }, version: { type: "boolean", short: "v" }, help: { type: "boolean", short: "h" } } });
  if (o.version) console.log(JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
  else if (what === "main" && (o.help || !from)) console.log(GUIDE);
  else if (what === "now" && (o.help || !from)) console.log(NOW_GUIDE);
  else if (o.help || !what) console.log(HELP);
  else if (more.length) throw new Error(`one folder at a time, and words with spaces in quotes: ${more.join(" ")}`);
  else if (what === "now") { // read when the person looks, so it wakes nobody
    const d = new Store().deliver({ project: project(o.project), from, page: "now" }); console.log(d.same ? `Nothing changed: the page "Agora" of ${d.project} is still version ${d.n}` : `The page "Agora" of ${d.project} is now version ${d.n}`);
  } else if (what === "deliver" || what === "main") {
    const d = new Store().deliver({ ...o, project: project(o.project), from, main: what === "main" });
    console.log(d.same ? `Nothing changed: ${d.project}/${d.id} is still version ${d.n}` : `Delivered: ${d.project}/${d.id}, version ${d.n}`); if (!d.same) wake();
  } else if (what === "notify") {
    const p = project(o.project); new Store().note(p, from, o.id); console.log(blind ? `Kept for ${p}. There is no screen here to start Lume on: if it is not open, the person sees this only when they open it` : `The person is told, for ${p}${prefs().sound ? "" : ", without a sound: they turned it off"}`); wake();
  } else if (what === "feedback") {
    const s = new Store(), p = project(o.project), f = s.fresh(p), l = o.all ? s.feedback(p) : f.items;
    process.stdout.write(`${l.length ? s.words(p, l) : `Nothing ${o.all ? "" : "new "}was said about ${p}`}\n`, e => { if (!e && !o.all && !o.peek) f.mark(); }); // read only when it was told
  } else if (what === "list") {
    const s = new Store(), l = [...s.list(), ...s.nows()].sort((a, b) => b.at.localeCompare(a.at)).filter(d => !o.project || d.project === o.project);
    console.log(l.map(d => `${d.at.slice(0, 16)}  ${d.project}/${d.id} v${d.n}  ${d.title}`).join("\n") || "Nothing was delivered yet");
  } else if (what === "open") {
    start();
  } else if (what === "rules") {
    console.log(RULES);
  } else throw new Error(`there is no "${what}". See lume --help`);
} catch (e) { console.error(`lume: ${e.message}`); process.exitCode = 1; }
