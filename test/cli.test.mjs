import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawnSync } from "node:child_process"; import { fileURLToPath } from "node:url";
const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/cli.mjs");
test("deliver from a worktree goes to its repository, and feedback comes back", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-")); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, "Meu Jogo", ".claude", "worktrees", "x"); fs.mkdirSync(cwd, { recursive: true }); fs.writeFileSync(path.join(cwd, "a.html"), "<p>oi");
  const run = (...a) => spawnSync(process.execPath, [cli, ...a], { cwd, env: { ...process.env, VITRINE_HOME: "", VITRINE_DATA: path.join(root, "data") }, encoding: "utf8" });
  assert.match(run("deliver", "a.html", "--title", "Oi").stderr, /open the Vitrine app once/);
  fs.mkdirSync(path.join(root, "data")); fs.writeFileSync(path.join(root, "data", "pasta.json"), JSON.stringify({ folder: path.join(root, "home") }));
  assert.match(run("deliver", "a.html", "--title", "Oi").stdout, /Delivered: meu-jogo\/oi, version 1/);
  assert.match(run("feedback").stdout, /Nothing new/); assert.match(run("list").stdout, /meu-jogo\/oi v1/);
  const bad = run("deliver", "b.html", "--title", "x"); assert.equal(bad.status, 1); assert.match(bad.stderr, /there is no b\.html/);
});
test("the command of the installed app", async () => {
  const { scripts } = await import("../app/command.mjs"), l = "C:\\Users\\Zé\\AppData\\Local", s = scripts(l + "\\Programs\\vitrine\\Vitrine.exe", l + "\\x\\cli.mjs", l);
  assert.match(s["vitrine.cmd"], /"%LOCALAPPDATA%\\Programs\\vitrine\\Vitrine\.exe" "%LOCALAPPDATA%\\x\\cli\.mjs" %\*/); assert.match(s.vitrine, /exec "\$LOCALAPPDATA\/Programs\/vitrine\/Vitrine\.exe"/);
});
