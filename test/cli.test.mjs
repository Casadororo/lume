import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawnSync } from "node:child_process"; import { fileURLToPath } from "node:url";
import { sweep } from "../src/store.mjs";
process.env.LUME_QUIET = "1"; process.env.DISPLAY ||= ":0"; // the command opens no app from here, and says what it says where there is a screen
const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/cli.mjs");
test("deliver from a worktree goes to its repository, and feedback comes back", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lume-")); t.after(() => sweep(root));
  const cwd = path.join(root, "Meu Jogo", ".claude", "worktrees", "x"); fs.mkdirSync(cwd, { recursive: true }); fs.writeFileSync(path.join(cwd, "a.html"), "<p>oi");
  const run = (...a) => spawnSync(process.execPath, [cli, ...a], { cwd, env: { ...process.env, LUME_HOME: "", LUME_DATA: path.join(root, "data") }, encoding: "utf8" });
  assert.match(run("deliver", "a.html", "--title", "Oi").stderr, /open the Lume app once/);
  fs.mkdirSync(path.join(root, "data")); fs.writeFileSync(path.join(root, "data", "pasta.json"), JSON.stringify({ folder: path.join(root, "home") }));
  assert.match(run("deliver", "a.html", "--title", "Oi").stdout, /Delivered: meu-jogo\/oi, version 1/);
  assert.match(run("deliver", "a.html", "--title", "Oi").stdout, /Nothing changed: meu-jogo\/oi is still version 1/); assert.deepEqual(fs.readdirSync(path.join(root, "home", ".lume", "chegando")), []);
  assert.match(run("feedback").stdout, /Nothing new/); assert.match(run("list").stdout, /meu-jogo\/oi v1/);
  const bad = run("deliver", "b.html", "--title", "x"); assert.equal(bad.status, 1); assert.match(bad.stderr, /there is no b\.html/);
});
test("the command of the installed app", async () => {
  const { scripts } = await import("../app/command.mjs"), l = "C:\\Users\\Zé\\AppData\\Local", s = scripts(l + "\\Programs\\lume\\Lume.exe", l + "\\x\\cli.mjs", l);
  assert.match(s["lume.cmd"], /"%LOCALAPPDATA%\\Programs\\lume\\Lume\.exe" "%LOCALAPPDATA%\\x\\cli\.mjs" %\*/); assert.match(s.lume, /exec "\$LOCALAPPDATA\/Programs\/lume\/Lume\.exe"/);
});
test("what was made when the app was called Vitrine still holds", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lume-")); t.after(() => sweep(root));
  const { scripts } = await import("../app/command.mjs"), s = scripts("C:\\a.exe", "C:\\b.mjs", "C:\\l"); assert.equal(s["vitrine.cmd"], s["lume.cmd"]); assert.equal(s.vitrine, s.lume);
  const { Store } = await import("../src/store.mjs"), old = path.join(root, "old"); fs.mkdirSync(path.join(old, ".vitrine"), { recursive: true }); fs.writeFileSync(path.join(old, ".vitrine", "config.json"), "{}");
  assert.ok(Store.is(old)); assert.equal(new Store(old).own, path.join(old, ".vitrine")); assert.equal(fs.existsSync(path.join(old, ".lume")), false); const s2 = new Store(path.join(root, "new")); assert.equal(path.basename(s2.own), ".lume"); assert.ok(Store.is(s2.root));
  const { data } = await import("../src/where.mjs"), was = { ...process.env }; t.after(() => { for (const k of ["APPDATA", "LUME_DATA"]) if (was[k] === undefined) delete process.env[k]; else process.env[k] = was[k]; });
  delete process.env.LUME_DATA; process.env.APPDATA = root; assert.equal(data(), path.join(root, "lume")); fs.mkdirSync(path.join(root, "vitrine")); assert.equal(data(), path.join(root, "vitrine"));
});
test("the agent sends a notice, and knows when the person turned the sound off", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lume-")); t.after(() => sweep(root)); const env = { ...process.env, LUME_HOME: path.join(root, "vault"), LUME_DATA: path.join(root, "data") };
  const run = (...a) => spawnSync(process.execPath, [cli, ...a], { cwd: root, env, encoding: "utf8" }); assert.match(run("notify", "Preciso de você", "--project", "p").stdout, /The person is told, for p/); assert.match(run("notify", "a", "b", "--project", "p").stderr, /words with spaces in quotes/); assert.match(run("notify", "--project", "p").stderr, /say something/);
  fs.mkdirSync(env.LUME_DATA); fs.writeFileSync(path.join(env.LUME_DATA, "avisar.json"), '{"on":false}'); assert.match(run("notify", "Acabei", "--project", "p").stdout, /without a sound/); assert.equal(fs.readFileSync(path.join(root, "vault", "p", ".avisos.jsonl"), "utf8").trim().split("\n").length, 2);
});
test("the program of a delivery is a whole path of this computer, and starts by itself", async t => {
  const { isHere, launch } = await import("../app/run.mjs"); for (const f of ["C:\\a b\\x.exe", "c:/x.exe"]) { assert.ok(isHere(f, true), f); assert.equal(isHere(f, false), false, f); }
  for (const f of ["/opt/a b/x", "/x"]) { assert.ok(isHere(f, false), f); assert.equal(isHere(f, true), false, f); } for (const f of ["\\\\server\\x", "//server/x", "https://a.example", "x", "", "/a\u202Eb", "/a\nb", "C:\\a\u202Eb"]) for (const w of [true, false]) assert.equal(isHere(f, w), false, f);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lume-")); t.after(() => sweep(root)); const f = path.join(root, "x y.sh"), opened = [], open = async f => { opened.push(f); return "opened"; }; fs.writeFileSync(f, "#!/bin/sh\npwd > ran.part; mv ran.part ran\n");
  assert.equal(await launch(f, open), "opened", "what may not be executed is opened, and so is everything on Windows"); assert.deepEqual(opened, [f]); if (process.platform === "win32") return;
  fs.chmodSync(f, 0o755); assert.equal(await launch(f, open), ""); for (let i = 0; i < 100 && !fs.existsSync(path.join(root, "ran")); i++) await new Promise(y => setTimeout(y, 50)); assert.equal(fs.readFileSync(path.join(root, "ran"), "utf8").trim(), fs.realpathSync(root), "it starts in its own folder"); assert.equal(opened.length, 1);
  fs.writeFileSync(f, "%PDF-1.7\n"); assert.equal(await launch(f, open), "opened", "a document that may be executed is still a document");
  fs.writeFileSync(f, "#!/not/here\n"); assert.match(await launch(f, open), /ENOENT/, "and says why when it does not");
});
