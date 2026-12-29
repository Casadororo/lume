// A newer version of the app. The pages are shown by a browser that came with this one, and it gets old. Once a day the app asks GitHub for the
// last release, with no word about this computer, and fetches the file of this system, unless the person turned that off. It goes in when the
// person says so, and on Windows also when they quit. It is used only when it is, byte for byte, the file that GitHub says is in the release.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const WINDOWS = process.platform === "win32"; export const FILE = WINDOWS ? "Lume-Setup.exe" : "lume-amd64.deb";
const older = (a, b) => { const [x, y] = [a, b].map(v => v.split(".").map(Number)), i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] < y[i]; };
const hashOf = async file => { const h = createHash("sha256"); try { for await (const b of fs.createReadStream(file)) h.update(b); return h.digest("hex"); } catch { return ""; } };

// On Windows the installer waits for the app to end, and opens the new one when `again`. On Ubuntu the system asks for the password, the package
// ends the app (see assets/leave.sh), and the shell, which goes on without it, opens the new one, or the one of before when apt failed. 126: the person
// closed the box of the password. Another program may be holding the packages: apt waits for it.
export function put(file, again = true, exe = process.execPath) {
  const [name, args] = WINDOWS ? [file, ["--updated", "/S", ...(again ? ["--force-run"] : [])]] : ["/bin/sh", ["-c", 'pkexec /usr/bin/apt-get install -y -o DPkg::Lock::Timeout=60 "$1"; [ $? = 126 ] && exit 126; exec "$2"', "lume", file, exe]];
  const p = spawn(name, args, { detached: true, stdio: "ignore" }); p.unref(); return p;
}

// version: of this app. dir: where the file is kept, which is only for this. auto(): whether to fetch by itself. tell(state): each time something changes. quit(): ends the app.
export function updates({ version, dir, auto, fetch, tell, quit, start = put }) {
  let now = { step: "none" }, last = null; // none, looking, there, fetching, ready, installing, wrong
  const state = () => ({ ...now, version: last?.version, news: last?.news, have: version, auto: auto() }), set = x => { now = x; tell(state()); }, wrong = why => set({ step: "wrong", why });
  const file = () => path.join(dir, `lume-${last.version}${path.extname(FILE)}`), clear = () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* the installer that put this version here may still be ending: another day */ } };

  async function look() {
    if (["looking", "fetching", "installing"].includes(now.step)) return; if (!last) set({ step: "looking" }); // what was found stays in sight
    try { const r = await fetch("https://api.github.com/repos/Casadororo/lume/releases/latest", { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(r.status); heard(await r.json()); } catch { if (now.step === "looking") wrong("O GitHub não respondeu. Confira a internet e tente de novo."); }
  }
  function heard(r) {
    if (["fetching", "installing"].includes(now.step)) return; const v = /^v(\d+\.\d+\.\d+)$/.exec(r?.tag_name)?.[1], a = r?.assets?.find(x => x.name === FILE), hash = /^sha256:([0-9a-f]{64})$/.exec(a?.digest)?.[1];
    if (!v || !hash || !older(version, v)) { last = null; clear(); set({ step: "none" }); return; } if (now.step === "ready" && last.hash === hash) return;
    // the notes GitHub writes: one line for each change, with who made it and where
    last = { version: v, hash, url: a.browser_download_url, size: a.size, news: String(r.body ?? "").split("\n").map(l => /^[*-] (.+?)(?: by @\S+ in https:\S+)?$/.exec(l.trim())?.[1].slice(0, 200)).filter(Boolean).slice(0, 8) };
    set({ step: "there" }); if (auto()) bring();
  }
  async function bring() {
    set({ step: "fetching", percent: 0 }); const { hash, url, size } = last, f = file(), end = new AbortController(); let got = 0, timer; const alive = () => { clearTimeout(timer); timer = setTimeout(() => end.abort(), 60000); };
    try {
      if (await hashOf(f) !== hash) {
        clear(); fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); alive(); const r = await fetch(url, { signal: end.signal }), h = createHash("sha256"); if (!r.ok) throw new Error(r.status);
        await pipeline(Readable.fromWeb(r.body), async function* (from) { for await (const b of from) { alive(); h.update(b); if ((got += b.length) > size) break; const percent = Math.floor(got / size * 100); if (percent !== now.percent) set({ step: "fetching", percent }); yield b; } }, fs.createWriteStream(`${f}.part`));
        if (h.digest("hex") !== hash) throw Object.assign(new Error("another file"), { code: "OTHER" }); fs.renameSync(`${f}.part`, f);
      }
      set({ step: "ready" });
    } catch (e) { clear(); wrong({ OTHER: "O arquivo que chegou não é o que foi publicado, então o Lume o apagou.", ENOSPC: "O disco está cheio." }[e.code] || "Não consegui baixar a versão nova. Confira a internet e tente de novo."); } finally { clearTimeout(timer); }
  }
  // The one button: it does what is missing, and the last step only when the file is here.
  async function go() {
    if (["none", "wrong"].includes(now.step) && !last) return look(); if (["there", "wrong"].includes(now.step)) return bring(); if (now.step !== "ready") return;
    set({ step: "installing" }); if (await hashOf(file()) !== last.hash) return bring();
    const shut = () => wrong("Não consegui abrir o instalador da versão nova."); let p; try { p = start(file()); } catch { shut(); return; } // what the system refuses is thrown, or comes as an error
    p.once("error", shut); if (WINDOWS) p.once("spawn", quit); else p.once("exit", n => (n === 126 ? set({ step: "ready" }) : wrong("O Ubuntu não instalou a versão nova.")));
  }
  // The app is ending, so nothing here may wait.
  function quitting() { if (WINDOWS && now.step === "ready" && auto()) try { if (createHash("sha256").update(fs.readFileSync(file())).digest("hex") === last.hash) start(file(), false).once("error", () => {}); } catch { /* the next time */ } }
  return { look, heard, go, state, quitting, turned: () => { if (auto() && now.step === "there") bring(); else tell(state()); } };
}
