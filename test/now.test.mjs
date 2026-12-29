// The page "Agora" of a project: what it may hold, that it makes no noise, what is marked in it, and how a phone shows it.
// BROWSER, LUME_TEST and SHOTS as in questions.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { notices, nowsOf, sawNow } from "../src/notices.mjs";
import { Store, sweep } from "../src/store.mjs";
import { browse, limit, signIn, until, wait } from "./browser.mjs";
import { start } from "./remote-mock.mjs";

const { BROWSER, LUME_TEST, SHOTS } = process.env, PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const tmp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "lume-now-")); t?.after(() => sweep(d)); return d; };
const page = more => ({ title: "It closes tomorrow", color: "#13614f", path: [{ name: "Today", at: "done" }, { name: "Tomorrow", at: "now" }, { name: "Then" }],
  parts: [{ name: "Being made", items: [{ id: "a", title: "Dome", text: "It was dark", picture: "a.png" }, { id: "b", title: "Sign" }] }, { name: "Next", items: [] }, { name: "Where to", text: "Far" }], ...more });
const put = (d, p, files = { "a.png": PNG }) => { fs.mkdirSync(d, { recursive: true }); for (const [f, b] of Object.entries({ "now.json": JSON.stringify(p), ...files })) fs.writeFileSync(path.join(d, f), b); return d; };
const give = (s, d, p, project = "p") => s.deliver({ project, from: put(d, p), page: "now" });

test("it has a place of its own: in no list, in no notice, and each change is a version", t => {
  const s = new Store(tmp(t)), d = tmp(t); assert.deepEqual(give(s, d, page()), { project: "p", id: "now", n: 1, same: false }); assert.equal(give(s, d, page()).same, true); assert.equal(give(s, d, page({ title: "It closed" })).n, 2);
  assert.deepEqual(s.list(), []); assert.deepEqual(notices(s, {}), []); const [x] = s.nows(); assert.deepEqual([x.project, x.id, x.n, x.title, x.now, x.open, x.versions.length], ["p", "now", 2, "It closed", true, null, 2]);
  const one = s.book("p", "now", 1).book; assert.equal(one.title, "It closes tomorrow"); assert.equal(one.parts[0].items[0].picture, "a.png"); assert.deepEqual(one.parts[2].items, []);
  for (let i = 0; i < 101; i++) give(s, d, page({ title: `Round ${i}` })); assert.equal(s.nows()[0].n, 103); assert.equal(s.nows()[0].versions.length, 100, "only the last ones are told of"); assert.ok(s.version("p", "now", 1), "and all of them are kept");
});
test("a page of a project and the page Agora never take the place of each other", t => {
  const s = new Store(tmp(t)), d = tmp(t), other = tmp(t); fs.writeFileSync(path.join(other, "index.html"), "x"); const plain = project => s.deliver({ project, id: "now", title: "Now", from: other });
  give(s, d, page()); assert.throws(() => plain("p"), /take another --id/); plain("q"); assert.throws(() => give(s, d, page(), "q"), /another delivery called "now"/); assert.deepEqual(s.list().map(x => x.project), ["q"]); assert.deepEqual(s.nows().map(x => x.project), ["p"]);
});
test("a mistake in now.json is answered with its place, and nothing is delivered", t => {
  const s = new Store(tmp(t)), d = tmp(t), no = (p, why) => assert.throws(() => give(s, d, p), why); no(page({ colour: "red" }), /now\.json has "colour", which nobody reads/); no(page({ color: "red" }), /color is "red": use #13614f/);
  no(page({ path: [{ name: "x", at: "soon" }] }), /path\[0\]\.at is "soon": use done, now or next/); no({ title: "x" }, /needs "parts"/); no(page({ parts: [{ name: "x", items: [{ id: "a", title: "A" }] }, { name: "y", items: [{ id: "a", title: "B" }] }] }), /two items are called a/);
  no(page({ parts: [{ name: "x", items: [{ id: "a", title: "A", picture: "none.png" }] }] }), /not in the folder: none\.png/); assert.throws(() => s.deliver({ project: "p", from: tmp(t), page: "now" }), /no now\.json/); assert.deepEqual(s.nows(), []);
});
test("what changed since the person last looked is marked: a new item, other words, another part", t => {
  const s = new Store(tmp(t)), d = tmp(t), seen = {}, now = () => nowsOf(s, seen)[0], at = n => ({ project: "p", id: "now", n }), [a, b] = page().parts[0].items; give(s, d, page()); assert.deepEqual([now().later, now().marks], [true, {}], "the first time nothing is marked");
  assert.equal(sawNow(s, seen, at(1)), true); assert.equal(sawNow(s, seen, at(1)), false); assert.equal(now().later, false);
  give(s, d, page({ parts: [{ name: "Being made", items: [a, { id: "constructor", title: "New" }] }, { name: "Next", items: [b] }] })); assert.deepEqual([now().later, now().marks], [true, { constructor: "new", b: "changed" }]);
  assert.equal(sawNow(s, seen, at(1)), false, "an old version says nothing of the last one"); sawNow(s, seen, at(2)); assert.deepEqual([now().later, now().marks], [false, {}]);
});
test("the command: it delivers in silence, lists it, and tells the format", t => {
  const root = tmp(t), cli = fileURLToPath(new URL("../src/cli.mjs", import.meta.url)), run = (...a) => spawnSync(process.execPath, [cli, ...a], { cwd: root, env: { ...process.env, LUME_HOME: path.join(root, "vault"), LUME_DATA: path.join(root, "data"), LUME_QUIET: "1" }, encoding: "utf8" });
  const d = put(path.join(root, "agora"), page()); assert.match(run("now", d, "--project", "p").stdout, /The page "Agora" of p is now version 1/); assert.match(run("now", d, "--project", "p").stdout, /Nothing changed: .* still version 1/); assert.match(run("list").stdout, /p\/now v1  It closes tomorrow/); assert.match(run("now").stdout, /now\.json/); assert.match(run("rules").stdout, /lume now <pasta>/);
});

limit(120000);
test("on a phone", { skip: !BROWSER && "BROWSER names no browser", timeout: 100000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lume-now-phone-")), s = new Store(path.join(root, "vault")), d = path.join(root, "agora"), one = path.join(root, "one"); fs.mkdirSync(one); fs.writeFileSync(path.join(one, "index.html"), "<p>one"); s.deliver({ project: "p", id: "one", title: "One", from: one }); give(s, d, page());
  const m = await start({ root, store: s, yes: 50 }), b = await browse(path.join(LUME_TEST || root, "now")); t.after(async () => { await b.close(); await m.gate.close(); sweep(root); });
  const p = await b.page({ scale: 1 }); await signIn(p, m); const text = q => p.eval(`document.querySelector(${JSON.stringify(q)})?.innerText || ""`), has = (q, x) => until(async () => (await text(q)).includes(x), `${q} with ${x}`);
  await has("#foot", "Agora"); assert.equal(await p.eval('!!document.querySelector("#foot .dot")'), true, "it was not looked at yet"); await p.tap("Agora"); await has("#home .state", "It closes tomorrow"); await has("#home .way", "Tomorrow"); await has("#home .cards", "Dome"); await has("#home .lines", "Sign"); await has("#home .word", "Far");
  assert.equal(await p.eval('document.querySelectorAll("#home .tag, #home textarea").length'), 0); await until(() => p.eval('!document.querySelector("#foot .dot")'), "seen"); assert.equal(m.seen.now["p/now"].n, 1); assert.equal(await p.eval("document.documentElement.scrollWidth <= innerWidth && document.querySelector('#home').scrollWidth <= innerWidth"), true, "nothing hangs over");
  // it changes under the eyes: the place stays, and what is new says so also after it was seen
  const [a, sign] = page().parts[0].items; give(s, d, page({ title: "It closed", parts: [{ name: "Being made", items: [a] }, { name: "It has", items: [sign, { id: "c", title: "Tickets" }] }] })); m.changed(); await has("#home .state", "It closed"); await until(() => m.seen.now["p/now"].n === 2, "seen again"); await wait(300);
  assert.deepEqual(await p.eval('[...document.querySelectorAll("#home h3")].map(h => h.innerText.replace(/\\s+/g, " ").trim())'), ["Dome", "Sign Mudou", "Tickets Novo"]); if (SHOTS) await p.shot(path.join(SHOTS, "now-phone.png"));
  // an earlier version, and back
  await p.eval('(s => { s.value = "1"; s.dispatchEvent(new Event("change")); })(document.querySelector("#home select"))'); await has("#home .state", "It closes tomorrow"); assert.equal(await p.eval('document.querySelectorAll("#home .tag").length'), 0); await p.tap("Voltar para a de agora"); await has("#home .state", "It closed");
  // two projects: each says where it is at the top of the list
  give(s, d, page({ title: "The other one" }), "q"); m.changed(); await until(() => p.eval('!!document.querySelector("#top .where")'), "the projects"); await p.tap("Todos"); if (await p.eval('document.querySelector("#sheet").open')) await p.tap("Todos os projetos"); await has("#home .nows", "The other one"); await has("#home .nows", "It closed"); if (SHOTS) await p.shot(path.join(SHOTS, "now-all.png"));
  // the buttons stand there with all the projects in sight too, and lead to the one that changed last
  assert.equal(await p.eval('document.querySelector("#foot .sides").innerText.replace(/\\s+/g, " ").trim()'), "Agora Páginas 1"); await p.tap("Agora"); await has("#home .state", "The other one"); assert.equal(await text("#top .where"), "q"); await p.tap("q"); await p.tap("Todos os projetos"); await has("#home .nows", "It closed");
  await p.eval('[...document.querySelectorAll("#home .nows button")].find(b => b.innerText.includes("The other one")).click()'); await has("#home .state", "The other one"); assert.deepEqual(p.errors, []);
});
