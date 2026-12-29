import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { createHash } from "node:crypto"; import { EventEmitter } from "node:events";
import { FILE, updates } from "../app/update.mjs";
const WINDOWS = process.platform === "win32", BYTES = Buffer.alloc(300000, "lume"), sha = b => createHash("sha256").update(b).digest("hex");

// a GitHub of its own: `is` holds what it answers
function world(t, { auto = true, version = "1.0.0" } = {}) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "lume-update-")), "in"), is = { asked: 0, looked: 0, bytes: BYTES, status: 200, auto }, steps = [], ran = []; t.after(() => fs.rmSync(path.dirname(dir), { recursive: true, force: true }));
  const release = (tag, more) => ({ tag_name: tag, body: "## What's Changed\n* One thing by @someone in https://github.com/x/y/pull/1\n* Another <b>thing</b>\n\n**Full Changelog**: https://x", assets: [{ name: "other.zip" }, { name: FILE, size: BYTES.length, digest: `sha256:${sha(BYTES)}`, browser_download_url: "https://file/", ...more }] });
  is.last = release("v1.2.0"); let quit = 0;
  const fetch = async url => { if (url !== "https://file/") { is.looked++; if (is.down) throw new Error("no network"); return Response.json(is.last); } is.asked++; await is.hold; return new Response(is.bytes, { status: is.status }); };
  const make = () => updates({ version, dir, auto: () => is.auto, fetch, tell: s => { if (steps.at(-1) !== s.step) steps.push(s.step); }, quit: () => { quit++; }, start: (file, again = true) => { if (is.refused) throw new Error("spawn UNKNOWN"); const p = new EventEmitter(); ran.push({ bytes: fs.readFileSync(file), again, p }); return p; } });
  const u = make(), at = async (step, x = u) => { for (let i = 0; i < 500 && x.state().step !== step; i++) await new Promise(r => setTimeout(r, 10)); assert.equal(x.state().step, step, x.state().why); };
  return { u, is, dir, steps, ran, release, make, at, quits: () => quit };
}

test("a newer version is fetched, checked, and goes in only when the person says so", async t => {
  const w = world(t); await w.u.look(); await w.at("ready"); assert.deepEqual(w.steps, ["looking", "there", "fetching", "ready"]); assert.equal(w.ran.length, 0);
  assert.deepEqual(w.u.state(), { step: "ready", version: "1.2.0", news: ["One thing", "Another <b>thing</b>"], have: "1.0.0", auto: true });
  await w.u.look(); await w.at("ready"); assert.equal(w.is.asked, 1, "it is not fetched again");
  w.is.refused = true; await w.u.go(); await w.at("wrong"); w.is.refused = false; await w.u.go(); await w.at("ready"); assert.equal(w.is.asked, 1, "the file is still here");
  await w.u.go(); await w.at("installing"); assert.ok(w.ran[0].bytes.equals(BYTES)); assert.equal(w.ran[0].again, true); const { looked } = w.is; await w.u.go(); await w.u.look(); w.u.heard(w.release("v3.0.0")); await w.at("installing"); assert.deepEqual([w.ran.length, w.is.looked], [1, looked], "nothing comes in between");
  if (WINDOWS) { assert.equal(w.quits(), 0); w.ran[0].p.emit("spawn"); assert.equal(w.quits(), 1); return; }
  w.ran[0].p.emit("exit", 126); await w.at("ready"); assert.equal(w.ran.length, 1, "the person closed the box of the password, and it does not come back by itself"); await w.u.go(); w.ran[1].p.emit("exit", 0); await w.at("wrong"); await w.u.go(); await w.at("ready"); assert.equal(w.is.asked, 1);
});

test("a file that is not the one of the release is never used", async t => {
  const w = world(t), endless = () => new ReadableStream({ pull: c => c.enqueue(new Uint8Array(100000)) });
  for (const bytes of [Buffer.from("x"), Buffer.alloc(BYTES.length, "evil"), Buffer.alloc(BYTES.length * 2, "lume"), endless()]) { w.is.bytes = bytes; await w.u.look(); await w.at("wrong"); assert.match(w.u.state().why, /não é o que foi publicado/); assert.ok(!fs.existsSync(w.dir)); }
  w.is.bytes = BYTES; await w.u.go(); await w.at("ready");
  // nor one that was changed after it was checked: it is fetched again
  const f = path.join(w.dir, fs.readdirSync(w.dir)[0]); fs.writeFileSync(f, "evil"); w.u.quitting(); await w.u.go(); assert.equal(w.ran.length, 0); await w.at("ready"); assert.ok(fs.readFileSync(f).equals(BYTES));
});

test("while it is being fetched, what else is heard changes nothing", async t => {
  const w = world(t); let go; w.is.hold = new Promise(y => { go = y; }); await w.u.look(); await w.at("fetching"); const { looked } = w.is; await w.u.look(); assert.equal(w.is.looked, looked); w.u.heard(w.release("v1.3.0")); w.u.heard({}); await w.u.go(); assert.equal(w.u.state().version, "1.2.0"); go(); await w.at("ready"); assert.equal(w.is.asked, 1);
});

test("only a newer version counts, and what is of no use any more goes away", async t => {
  const w = world(t, { version: "1.10.0" }); fs.mkdirSync(w.dir); fs.writeFileSync(path.join(w.dir, "lume-1.10.0.exe"), "old");
  for (const r of [w.release("v1.9.0"), w.release("v1.10.0"), w.release("latest; rm"), w.release("v9.0.0", { digest: undefined }), w.release("v9.0.0", { name: "other" }), {}, null]) { w.is.last = r; await w.u.look(); assert.equal(w.u.state().step, "none"); assert.equal(w.u.state().version, undefined); }
  assert.ok(!fs.existsSync(w.dir)); assert.equal(w.is.asked, 0); w.is.last = w.release("v1.10.1"); await w.u.look(); await w.at("ready");
  // the app starts again: the file is still here
  const again = w.make(); await again.look(); await w.at("ready", again); assert.equal(w.is.asked, 1);
});

test("turned off, it only tells; and with no network it says so only to who asked", async t => {
  const w = world(t, { auto: false }); w.is.down = true; await w.u.look(); await w.at("wrong"); w.is.down = false; await w.u.go(); await w.at("there"); assert.equal(w.is.asked, 0);
  w.is.down = true; await w.u.look(); await w.at("there"); w.is.status = 500; await w.u.go(); await w.at("wrong"); assert.equal(w.u.state().version, "1.2.0"); w.is.status = 200; await w.u.go(); await w.at("ready");
  w.u.quitting(); assert.equal(w.ran.length, 0); w.is.auto = true; w.u.quitting(); assert.deepEqual(w.ran.map(r => r.again), WINDOWS ? [false] : []);
});
