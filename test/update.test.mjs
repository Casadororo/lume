import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import http from "node:http"; import os from "node:os"; import path from "node:path"; import { createHash } from "node:crypto"; import { EventEmitter } from "node:events";
import { FILE, updates } from "../app/update.mjs";
const WINDOWS = process.platform === "win32", BYTES = Buffer.alloc(300000, "lume"), sha = b => createHash("sha256").update(b).digest("hex");

// a GitHub of its own: `is` holds what it answers
async function world(t, { auto = true, version = "1.0.0" } = {}) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "lume-update-")), "in"), is = { asked: 0, bytes: BYTES, status: 200, auto }, steps = [], ran = [];
  const server = http.createServer((_q, a) => { is.asked++; a.writeHead(is.status); a.end(is.bytes); }).listen(0, "127.0.0.1"); await new Promise(y => server.once("listening", y)); t.after(() => { server.close(); fs.rmSync(path.dirname(dir), { recursive: true, force: true }); });
  const release = (tag, more) => ({ tag_name: tag, body: "## What's Changed\n* One thing by @someone in https://github.com/x/y/pull/1\n* Another <b>thing</b>\n\n**Full Changelog**: https://x", assets: [{ name: "other.zip" }, { name: FILE, size: BYTES.length, digest: `sha256:${sha(BYTES)}`, browser_download_url: `http://127.0.0.1:${server.address().port}/f`, ...more }] });
  is.last = release("v1.2.0"); let quit = 0; const fetch_ = (url, o) => (url.startsWith("https://api.github.com/") ? (is.down ? Promise.reject(new Error("no network")) : Promise.resolve(Response.json(is.last))) : fetch(url, o));
  const make = () => updates({ version, dir, auto: () => is.auto, fetch: fetch_, tell: s => { if (steps.at(-1) !== s.step) steps.push(s.step); }, quit: () => { quit++; }, start: (file, again = true) => { const p = new EventEmitter(); ran.push({ bytes: fs.readFileSync(file), again, p }); return p; } });
  const u = make(), at = async step => { for (let i = 0; i < 500 && u.state().step !== step; i++) await new Promise(r => setTimeout(r, 10)); assert.equal(u.state().step, step); };
  return { u, is, dir, steps, ran, release, make, at, quits: () => quit };
}

test("a newer version is fetched, checked, and goes in only when the person says so", async t => {
  const w = await world(t); await w.u.look(); await w.at("ready"); assert.deepEqual(w.steps, ["looking", "there", "fetching", "ready"]); assert.equal(w.ran.length, 0);
  assert.deepEqual(w.u.state(), { step: "ready", version: "1.2.0", news: ["One thing", "Another <b>thing</b>"], have: "1.0.0", auto: true });
  await w.u.look(); assert.equal(w.u.state().step, "ready"); assert.equal(w.is.asked, 1, "it is not fetched again");
  await w.u.go(); assert.equal(w.u.state().step, "installing"); assert.ok(w.ran[0].bytes.equals(BYTES)); assert.equal(w.ran[0].again, true); await w.u.go(); assert.equal(w.ran.length, 1, "once");
  if (WINDOWS) { assert.equal(w.quits(), 0); w.ran[0].p.emit("spawn"); assert.equal(w.quits(), 1); return; }
  w.ran[0].p.emit("exit", 126); assert.equal(w.u.state().step, "ready", "the person closed the box of the password"); await w.u.go(); w.ran[1].p.emit("exit", 100); assert.equal(w.u.state().step, "wrong"); await w.u.go(); assert.equal(w.u.state().step, "ready"); assert.equal(w.is.asked, 1);
});

test("a file that is not the one of the release is never used", async t => {
  const w = await world(t); for (const bytes of [Buffer.from("x"), Buffer.alloc(BYTES.length, "evil"), Buffer.alloc(BYTES.length * 2, "lume")]) { w.is.bytes = bytes; await w.u.look(); await w.at("wrong"); assert.match(w.u.state().why, /não é o que foi publicado/); assert.ok(!fs.existsSync(w.dir)); }
  w.is.bytes = BYTES; await w.u.go(); assert.equal(w.u.state().step, "ready");
  // nor one that was changed after it was checked: it is fetched again
  const f = path.join(w.dir, fs.readdirSync(w.dir)[0]); fs.writeFileSync(f, "evil"); await w.u.go(); assert.equal(w.ran.length, 0); assert.equal(w.u.state().step, "ready"); assert.ok(fs.readFileSync(f).equals(BYTES));
});

test("only a newer version counts, and what is of no use any more goes away", async t => {
  const w = await world(t, { version: "1.10.0" }); fs.mkdirSync(w.dir); fs.writeFileSync(path.join(w.dir, "lume-1.10.0.exe"), "old");
  for (const r of [w.release("v1.9.0"), w.release("v1.10.0"), w.release("latest; rm"), w.release("v9.0.0", { digest: undefined }), w.release("v9.0.0", { name: "other" }), {}, null]) { w.is.last = r; await w.u.look(); assert.equal(w.u.state().step, "none"); assert.equal(w.u.state().version, undefined); }
  assert.ok(!fs.existsSync(w.dir)); assert.equal(w.is.asked, 0); w.is.last = w.release("v1.10.1"); await w.u.look(); await w.at("ready");
  // the app starts again: the file is still here
  const again = w.make(); await again.look(); for (let i = 0; i < 200 && again.state().step !== "ready"; i++) await new Promise(r => setTimeout(r, 10)); assert.equal(again.state().step, "ready"); assert.equal(w.is.asked, 1);
});

test("turned off, it only tells; and with no network it says so only to who asked", async t => {
  const w = await world(t, { auto: false }); w.is.down = true; await w.u.look(); assert.equal(w.u.state().step, "wrong"); w.is.down = false; await w.u.go(); assert.equal(w.u.state().step, "there"); assert.equal(w.is.asked, 0);
  w.is.down = true; await w.u.look(); assert.equal(w.u.state().step, "there"); w.is.status = 500; await w.u.go(); assert.equal(w.u.state().step, "wrong"); assert.equal(w.u.state().version, "1.2.0"); w.is.status = 200; await w.u.go(); assert.equal(w.u.state().step, "ready");
  w.u.quitting(); assert.equal(w.ran.length, 0); w.is.auto = true; w.u.quitting(); assert.deepEqual(w.ran.map(r => r.again), WINDOWS ? [false] : []);
});
