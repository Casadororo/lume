// Every call from afar: with the right level, with a lower one and without a session; what is left out of the answers; and what does not exist.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as words from "../app/remote/words.js";
import { client } from "../src/client.mjs";
import { stood } from "../src/entry.mjs";
import { openGate } from "../src/gate/gate.mjs";
import { keyOf, notices, nowsOf } from "../src/notices.mjs";
import { answerCalls } from "../src/remote.mjs";
import * as kept from "../src/say.mjs";
import { Store, chosen, flat, sweep } from "../src/store.mjs";
import { Device, callOf, seal, unseal } from "./gate-kit.mjs";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const type = f => ({ ".png": "image/png", ".svg": "image/svg+xml", ".html": "text/html; charset=utf-8" })[path.extname(f)] || "application/octet-stream";
const put = (d, files) => { for (const [f, s] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), s); } return d; };
const READ = ["GET /api/all", "GET /api/book/p/main/1", "GET /api/cover/p/one/1", "GET /api/drawn/p/one/1", "GET /api/shot/p/00000000-0000-0000-0000-000000000000.png", "GET /api/file/p/main/1/a.png",
  "POST /api/open", "POST /api/close", "POST /api/seen", "POST /api/visited", "POST /api/saw", "POST /api/read-notices", "POST /api/arrived"];
const SAY = ["POST /api/answers", "POST /api/choose", "POST /api/comment", "POST /api/comment-piece", "POST /api/pass"];

async function setUp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lume-remote-")), store = new Store(path.join(root, "vault")), run = path.join(root, "secret-tool.cmd"), did = [];
  fs.writeFileSync(run, "@exit"); const cover = path.join(root, "cover.png"); fs.writeFileSync(cover, PNG);
  store.deliver({ project: "p", id: "one", title: "One", text: "About it", run, cover, from: put(path.join(root, "one"), { "index.html": '<p data-lume="cut">x</p>', "sub/b.html": "b", "pic.png": PNG }) });
  store.deliver({ project: "p", main: true, from: put(path.join(root, "main"), { "main.json": JSON.stringify({ title: "Main", chapters: [{ id: "a", name: "A", pieces: [{ id: "x", title: "Piece", picture: "a.png", open: "deep/p.html?z=1" }] }], questions: [{ id: "q", title: "Which?", options: [{ id: "o1", name: "First" }] }] }), "a.png": PNG, "v.svg": "<svg/>", "deep/p.html": "p" }) });
  store.note("p", "Look at this", "one"); const seen = {}, note = (what, ...a) => { did.push([what, ...a]); };
  let open = store; const gate = openGate({ app: "lume", file: path.join(root, "devices"), port: 0, levels: ["read", "say"], passkeyOnly: [], seal, unseal }), view = client({ store: () => open, type }), problems = []; gate.on("problem", e => problems.push(e));
  // what the app adds for its own window has a path or two in it, and more may come
  answerCalls(gate, { store: () => open, type, list: () => store.list().map(d => ({ ...d, isNew: true, waits: 1, marks: {}, questions: [], folder: root, extra: root })), nows: () => nowsOf(store, seen).map(d => ({ ...d, folder: root, extra: root })), said: () => ({ p: store.feedback("p").map(l => ({ ...l, extra: root })) }), notices: () => notices(store, seen).map(x => ({ ...x, extra: root })),
    book: d => store.book(d.project, d.id, d.n)?.book || null, drawing: d => path.join(root, `${d.id}.png`), looked: l => note("looked", ...l.map(keyOf)), visited: d => note("visited", keyOf(d)), saw: (d, ids) => note("saw", keyOf(d), ids), readNotices: () => note("read"), pass: (d, on) => note("pass", keyOf(d), on), changed: () => note("changed") }, view.addressOf);
  gate.files(view.files); gate.pages({ port: 0, serve: view.serve }); await gate.start({ host: "localhost", until: Date.now() + 36e5 });
  const asked = []; gate.on("asks", x => asked.push(x)); const kit = { gate, asked, store, root, run, did, problems, call: (...a) => callOf(gate.state().origin, ...a), shut: () => { open = null; } };
  kit.device = async (levels, name) => { const d = new Device(kit); await d.pair(levels, { name }); await d.enter(); const whole = x => (x && typeof x === "object" && !("made" in x) && Number.isInteger(x.n) && store.head(x.project, x.id, x.n) ? { ...x, made: Date.parse(store.head(x.project, x.id, x.n).at) } : x); // as the page sends it: with the time at which the version was made
    d.post = (at, body) => d.call("POST", `/api/${at}`, { body: Array.isArray(body?.list) ? { ...body, list: body.list.map(whole) } : whole(body) }); d.get = at => d.call("GET", `/api/${at}`); return d; };
  t.after(async () => { await gate.close(); sweep(root); }); return kit;
}
const ONE = { project: "p", id: "one", n: 1 }, MAIN = { project: "p", id: "main", n: 1 };

test("each call has its level: without a session none answers, and who only looks says nothing", async t => {
  const kit = await setUp(t), reader = await kit.device(["read"]), writer = await kit.device(["say"]);
  for (const [l, no] of [[READ, writer], [SAY, reader]]) for (const c of l) {
    const [method, at] = c.split(" "), body = method === "POST" ? {} : undefined;
    const out = await kit.call(method, at, { body }); assert.deepEqual([out.status, out.json.error], [401, "out"], c);
    const low = await no.call(method, at, { body }); assert.deepEqual([low.status, low.json.error], [403, "level"], c);
  }
  assert.deepEqual(kit.did, []); assert.deepEqual(kit.store.feedback("p"), []);
});

test("nothing exists beside looking, commenting and answering", async t => {
  const kit = await setUp(t), d = await kit.device(["read", "say"]);
  for (const what of ["run", "remove", "delete", "show", "start", "copy", "prefs", "rules", "far", "far-do", "go", "write", "newer", "settings", "folder", "deliver", "pick", "erase", "try-sound"]) for (const m of ["GET", "POST"]) assert.equal((await d.call(m, `/api/${what}`, { body: m === "POST" ? ONE : undefined })).status, 404, `${m} ${what}`);
  // the list in this file is all there is
  const made = []; answerCalls({ route: (m, at) => made.push(`${m} ${at}`) }, {}, () => ""); const kind = c => c.split("/").slice(0, 3).join("/"); assert.deepEqual(made.map(kind).sort(), [...READ, ...SAY].map(kind).sort());
});

test("what is told holds no path of the disk and no program", async t => {
  const kit = await setUp(t), d = await kit.device(["read", "say"], "Celular");
  await d.post("comment", { ...ONE, page: "index.html", text: "bom", where: { x: 1, y: 2, width: 3, height: 4, selector: "#a > b", near: "Fire" } });
  const all = await d.get("all"), book = await d.get("book/p/main/1"); assert.equal(all.status, 200); assert.equal(book.json.title, "Main");
  for (const x of [all, book]) for (const bad of [kit.root, JSON.stringify(kit.root).slice(1, -1), "secret-tool", "vault", "#a > b"]) assert.ok(!x.body.includes(bad), bad);
  const one = all.json.list.find(x => x.id === "one"); assert.deepEqual(Object.keys(one).sort(), ["at", "cover", "id", "isNew", "n", "open", "project", "runs", "text", "title", "versions", "waits", "weight"]); assert.deepEqual([one.runs, one.open, one.cover], [true, true, true]);
  assert.deepEqual(Object.keys(all.json.notices[0]).sort(), ["at", "id", "key", "kind", "n", "project", "text", "title", "unread"]); const [l] = all.json.said.p; assert.deepEqual([l.text, l.from, l.where], ["bom", "Celular", { near: "Fire" }]); assert.equal("extra" in l, false);
  kit.shut(); assert.deepEqual((await d.get("all")).json, { list: [], nows: [], said: {}, notices: [], shut: true }, "that the folder does not open is told, and not which one"); assert.equal((await d.post("comment", { ...ONE, text: "x" })).status, 404, "no folder is open"); assert.deepEqual(kit.problems, []);
});

test("pictures: only those of the list, of a comment and of a main page", async t => {
  const kit = await setUp(t), d = await kit.device(["read"]), kind = async at => { const r = await d.get(at); return r.status === 200 ? r.headers["content-type"] : r.status; }; fs.writeFileSync(path.join(kit.root, "one.png"), PNG);
  const shot = "11111111-1111-4111-8111-111111111111.png"; fs.mkdirSync(kit.store.talk("p"), { recursive: true }); fs.writeFileSync(kit.store.shot("p", shot), PNG);
  for (const at of ["cover/p/one/1", "drawn/p/one/1", `shot/p/${shot}`, "file/p/main/1/a.png"]) assert.equal(await kind(at), "image/png", at);
  const svg = await d.get("file/p/main/1/v.svg"); assert.match(svg.headers["content-security-policy"], /default-src 'none'.*sandbox/, "never a document"); assert.equal(svg.headers["x-content-type-options"], "nosniff");
  for (const at of ["cover/p/one/2", "cover/p/one/01", "cover/p/one/1x", "cover/p/none/1", "drawn/p/main/1", "drawn/x/one/1", "shot/p/tudo.jsonl", "shot/x/" + shot, "file/p/one/1/pic.png", "file/p/main/1/main.json", "file/p/main/1/deep/p.html", "file/p/main/1/.entrega.json", "file/p/main/1/none.png", "book/p/none/1"]) assert.equal(await kind(at), 404, at);
  for (const at of ["file/p/main/1/../../one/v1/pic.png", "file/p/main/1/%2e%2e/%2e%2e/one/v1/pic.png", "file/p/main/1/..%5c..%5cone", "file/p/main/1/C:%5cx.png", "cover/../p/1", "cover/con/one/1", "shot/p/..%2ftudo.jsonl"]) assert.ok([400, 404].includes(await kind(at)), at);
  fs.writeFileSync(path.join(kit.root, "one.png"), Buffer.alloc(33 * 1024 ** 2)); assert.equal(await kind("drawn/p/one/1"), 413); assert.deepEqual(kit.problems, []);
});

test("a page opens under an address of its own, and what was looked at is remembered", async t => {
  const kit = await setUp(t), d = await kit.device(["read", "say"]); await d.post("answers", { ...ONE, items: [{ key: "cut", value: "thin", was: null }] }); kit.did.length = 0;
  const { json } = await d.post("open", ONE); assert.ok(json.src.startsWith(`${kit.gate.state().pages}/${json.key}/`) && json.src.endsWith("/index.html")); assert.deepEqual(json.answers, { cut: "thin" }); assert.deepEqual(kit.did, [["looked", "p/one"]]);
  const get = src => callOf(new URL(src).origin, "GET", new URL(src).pathname, { headers: { "sec-fetch-dest": "iframe" } }); assert.equal((await get(json.src)).status, 200); assert.equal((await get(json.src.replace("index.html", ".entrega.json"))).status, 404);
  await d.post("close", { key: json.key }); assert.equal((await get(json.src)).status, 404, "closed"); assert.match((await d.post("open", { ...MAIN, page: "deep/p.html?z=1" })).json.src, /\/deep\/p\.html\?z=1$/);
  for (const b of [{ ...ONE, n: 2 }, { ...ONE, n: "1" }, { ...ONE, id: "../one" }, { ...ONE, project: "__proto__" }, {}, MAIN, { ...MAIN, page: "../../one/v1/index.html" }, { ...MAIN, page: 1 }, { ...MAIN, page: "none.html" }]) assert.equal((await d.post("open", b)).status, 404, JSON.stringify(b)); kit.did.length = 0;
  for (const [at, b] of [["seen", { list: [ONE, MAIN] }], ["visited", MAIN], ["saw", { ...MAIN, ids: ["x"] }], ["saw", MAIN], ["read-notices", {}], ["pass", { ...ONE, on: true }]]) assert.equal((await d.post(at, b)).status, 204, at);
  assert.deepEqual(kit.did, [["looked", "p/one", "p/main"], ["visited", "p/main"], ["saw", "p/main", ["x"]], ["saw", "p/main", null], ["read"], ["pass", "p/one", true], ["changed"]]); kit.did.length = 0;
  for (const [at, b, s] of [["seen", {}, 400], ["seen", { list: [ONE, { ...ONE, n: 9 }] }, 404], ["seen", { list: Array(501).fill(ONE) }, 400], ["visited", {}, 404], ["saw", { ...MAIN, ids: "x" }, 400], ["saw", { ...MAIN, ids: [1] }, 400], ["pass", { ...ONE, on: "yes" }, 400], ["pass", { on: true }, 404]]) assert.equal((await d.post(at, b)).status, s, at); assert.deepEqual(kit.did, []);
});

test("comments and answers are kept as at the PC, with the name of the device", async t => {
  const kit = await setUp(t), d = await kit.device(["read", "say"], "Celular"), last = () => kit.store.feedback("p").at(-1);
  const item = { key: "cut", value: "thin", was: null, question: "Which\n cut?", choice: "Thin", text: " a\r\nb ", page: "index.html", from: "Ana", asks: { v: 1 }, kind: "comment" };
  assert.deepEqual((await d.post("answers", { ...ONE, from: "me", items: [item, { key: "n", value: 1, was: null, page: "../x.html" }] })).json, { saved: 2 });
  const [a, b] = kit.store.feedback("p"), { id: _i, at: _a, read: _r, ...kept } = a; assert.deepEqual(kept, { kind: "answer", delivery: "one", version: 1, key: "cut", value: "thin", question: "Which cut?", choice: "Thin", text: "a\nb", page: "index.html", from: "Celular" }); assert.equal("page" in b, false, "a page that is not there is not named");
  assert.deepEqual((await d.post("answers", { ...ONE, items: [item] })).json, { saved: 0 }, "the same sent twice is said once"); assert.equal(kit.store.lines("p").length, 2);
  assert.equal((await d.post("comment", { ...ONE, text: ` ${"x".repeat(8000)}\n`, page: "sub/b.html#z" })).status, 204); assert.deepEqual([last().text.length, last().page, last().from], [8000, "sub/b.html", "Celular"]);
  assert.equal((await d.post("comment-piece", { ...MAIN, piece: "x", text: "gostei" })).status, 204); assert.deepEqual([last().piece, last().from], ["x", "Celular"]);
  const count = kit.store.lines("p").length, no = async (at, body, s = 400) => assert.equal((await d.post(at, body)).status, s, `${at} ${JSON.stringify(body).slice(0, 90)}`);
  for (const items of [undefined, [], "x", [null], [{ value: 1 }], [{ key: " ", value: 1 }], [{ key: 7, value: 1 }], [{ key: "a", value: "x".repeat(20001) }], [{ key: "a", value: 1, text: {} }], [{ key: "a", value: 1, question: [] }], Array(301).fill({ key: "a", value: 1, was: null }), [{ key: "a", value: 1 }], [{ key: "a", value: 1, was: 7 }]]) await no("answers", { ...ONE, items });
  await no("answers", { ...ONE, items: Array.from({ length: 30 }, (_x, i) => ({ key: `k${i}`, value: "x".repeat(19000), was: null })) }, 413); await no("answers", { ...ONE, items: [{ key: "a", value: "x".repeat(2.1e6) }] }, 413); await no("comment", { ...ONE, text: "x".repeat(7e4) }, 413); await no("comment", { ...ONE, text: "x".repeat(8001) }, 413); await no("comment-piece", { ...MAIN, piece: "x", text: "x".repeat(8001) }, 413);
  for (const x of [{}, { text: "" }, { text: "  " }, { text: ["a"] }, { text: "a", where: "b" }, { text: "a", where: [] }]) await no("comment", { ...ONE, ...x }); await no("comment", { ...ONE, n: 5, text: "a" }, 404);
  for (const x of [{ piece: "none", text: "a" }, { piece: "__proto__", text: "a" }, { piece: "x" }]) await no("comment-piece", { ...MAIN, ...x });
  assert.equal(kit.store.lines("p").length, count, "none of these wrote anything"); assert.deepEqual(kit.problems, []);
});

test("an answer is written only over the one that the person had in front of the eyes", async t => {
  const kit = await setUp(t), d = await kit.device(["read", "say"]), line = key => kit.store.answers("p", "one", 1).get(key), send = async (...items) => { const r = await d.post("answers", { ...ONE, items }); return [r.status, r.json?.error || r.json?.saved]; }, count = () => kit.store.lines("p").length;
  kit.store.say("p", { kind: "answer", delivery: "one", version: 1, key: "cut", value: "no", question: "Publish?", choice: "No, stop" }); const pc = line("cut").id, yes = { key: "cut", value: "yes", question: "Publish?", choice: "Yes" };
  // none was seen, or an older one: nothing of all that was sent is written, and the store says what stands there
  for (const was of [null, "another"]) assert.deepEqual(await send({ key: "other", value: 1, was: null }, { ...yes, was }), [409, "changed"]); assert.equal(count(), 1); assert.ok((await d.get("all")).json.said.p.some(l => l.id === pc));
  assert.deepEqual(await send({ ...yes, was: pc }), [200, 1]); assert.deepEqual(await send({ ...yes, was: pc }), [200, 0], "the result was lost on its way"); assert.deepEqual(await send({ ...yes, text: "but later", was: pc }), [409, "changed"]); assert.deepEqual(await send({ ...yes, choice: "Yes, all", was: pc }), [409, "changed"]); assert.deepEqual(await send({ ...yes, value: null, was: line("cut").id }), [200, 1]);
  assert.deepEqual(kit.problems, []);
});

test("the same value with other words of the page, or without them, is another answer, and it is written", async t => {
  const kit = await setUp(t), d = await kit.device(["read", "say"]), line = () => kit.store.answers("p", "one", 1).get("cut"), send = async x => { const r = await d.post("answers", { ...ONE, items: [{ key: "cut", value: true, was: line()?.id ?? null, ...x }] }); return [r.json?.saved, line().question, line().choice, line().page]; };
  assert.deepEqual(await send({ question: "Delete all?", choice: "No" }), [1, "Delete all?", "No", undefined]); assert.deepEqual(await send({ question: "Delete all?" }), [1, "Delete all?", undefined, undefined]); assert.deepEqual(await send({}), [1, undefined, undefined, undefined]); assert.deepEqual(await send({}), [0, undefined, undefined, undefined]);
  assert.deepEqual(await send({ choice: "Yes" }), [1, undefined, "Yes", undefined]); assert.deepEqual(await send({ choice: "Yes", page: "sub/b.html" }), [1, undefined, "Yes", "sub/b.html"], "the name of the page stood there too"); assert.deepEqual(kit.problems, []);
  const store = kit.store; assert.equal(kept.same({ version: 1, value: 1, choice: "No" }, { value: 1 }, 1), false); assert.equal(kept.same({ version: 1, value: 1 }, { value: 1, question: "Q" }, 1), false); assert.equal(kept.same({ version: 1, value: 1, question: "Q" }, { value: 1, question: "Q", choice: "" }, 1), true);
  assert.equal(kept.sayComment(store, ONE, "x".repeat(8001)), false); assert.equal(kept.sayOnPiece(store, MAIN, "x", "x".repeat(8001)), false); assert.equal(kept.sayChoice(store, MAIN, "q", "o1", "x".repeat(8001)), false);
});

// The questions of a main page. again(title, options, more): a new version of it. on(n): how a card of version n stood, ready to be sent.
async function asking(t) {
  const kit = await setUp(t), from = path.join(kit.root, "main"), lines = () => kit.store.lines("p"), book = n => kit.store.book("p", "main", n).book.questions;
  const again = (title, options, more = {}) => { const m = JSON.parse(fs.readFileSync(path.join(from, "main.json"), "utf8")); m.questions = [{ id: "q", title, options, ...more }, { id: "r", title: "And why?" }]; fs.writeFileSync(path.join(from, "main.json"), JSON.stringify(m)); return kit.store.deliver({ project: "p", main: true, from }).n; };
  const card = (n, pick, text = "", was = null, id = "q") => ({ question: id, stood: stood(JSON.parse(JSON.stringify(book(n).find(q => q.id === id)))), pick, text, was }), now = id => kit.store.feedback("p").find(l => l.kind === "choice" && l.key === (id || "q"));
  const sender = d => async (n, ...items) => { const r = await d.post("choose", { ...MAIN, n, items }); return [r.status, r.json?.error ?? r.json?.saved]; };
  return { ...kit, again, card, now, lines, sender, last: () => kit.store.versions("p", "main").at(-1) };
}
const AB = [{ id: "a", name: "Keep it", text: "nothing goes" }, { id: "b", name: "Delete it" }];

test("a question of a main page is answered from afar as at the PC: the option by its name, the words, the version and the device", async t => {
  const kit = await asking(t), d = await kit.device(["read", "say"], "Celular"), send = kit.sender(d), n = kit.again("What about the old data?", AB);
  assert.deepEqual(await send(n, kit.card(n, "a", " as it is\n"), kit.card(n, null, "because", null, "r")), [200, 2]); const [a, b] = kit.lines(), { id: _i, at: _t, ...line } = a;
  assert.deepEqual(line, { kind: "choice", delivery: "main", version: n, key: "q", value: { pick: "a", name: "Keep it" }, text: "as it is", from: "Celular" }); assert.deepEqual([b.key, b.value, b.text], ["r", null, "because"]);
  assert.match(kit.store.words("p", kit.store.feedback("p")), /sent from the device "Celular"\n  the person answered "What about the old data\?" \(question q\): "Keep it" \(option a\)\n    as it is/);
  // the same line as the PC writes, but for the device; and no word of it is cut
  kept.sayChoice(kit.store, { ...MAIN, n }, "q", "a", "as it is"); const { id: _j, at: _u, ...pc } = kit.lines().at(-1); assert.deepEqual({ ...pc, from: "Celular" }, line);
  assert.deepEqual(await send(n, kit.card(n, "b", "x".repeat(8001), kit.now().id)), [413, "large"]); assert.deepEqual(await send(n, kit.card(n, "b", "x".repeat(8000), kit.now().id)), [200, 1]); assert.equal(kit.now().text.length, 8000); assert.deepEqual(kit.problems, []);
});

test("a question of a main page is answered only as it stood before the person: another version, question, option, meaning, picture or order is refused", async t => {
  const kit = await asking(t), d = await kit.device(["read", "say"]), send = kit.sender(d), n = kit.again("What about the old data?", AB), seen = kit.card(n, "a", "yes");
  const other = (title, options, more) => ({ ...seen, stood: stood({ id: "q", title, options, ...more }) }), had = () => kit.lines().length;
  for (const [what, x] of Object.entries({ "another question": other("Delete the old data?", AB), "another name": other("What about the old data?", [{ ...AB[0], name: "Delete it" }, AB[1]]), "names that changed places": other("What about the old data?", [{ ...AB[0], name: "Delete it" }, { ...AB[1], name: "Keep it" }]),
    "the same name with another text": other("What about the old data?", [{ ...AB[0], text: "all of it goes" }, AB[1]]), "another picture": other("What about the old data?", [{ ...AB[0], picture: "a.png" }, AB[1]]), "another order": other("What about the old data?", [...AB].reverse()), "one option less": other("What about the old data?", [AB[0]]),
    "words under the question": other("What about the old data?", AB, { text: "All of it" }), "a letter that is not seen": other("What about the old\u200b data?", AB), "a letter that looks alike": other("Wh\u0430t about the old data?", AB), "letters turned around": other("\u202e?atad dlo eht tuoba tahW", AB) })) assert.deepEqual(await send(n, x), [409, "asked"], what);
  assert.deepEqual(await send(n, { ...seen, question: "none" }), [409, "asked"]); assert.equal(had(), 0);
  // the version of before, with the very same question in both; and a version that came between the look and the press
  const m = kit.again("What about the old data?", AB, { meanwhile: "it stays" }); assert.deepEqual(await send(n, seen), [409, "newer"]); assert.deepEqual(await send(m, seen), [409, "asked"], "the card of before, called the new one"); assert.equal(had(), 0, "nothing was written");
  assert.deepEqual(await send(m, kit.card(m, "a", "yes")), [200, 1], "as it stands now it is taken"); assert.equal(had(), 1); assert.equal((await d.post("choose", { ...MAIN, n: 99, items: [seen] })).status, 404); assert.equal((await d.post("choose", { ...ONE, items: [seen] })).status, 404, "no main page"); assert.deepEqual(kit.problems, []);
});

test("an answer to a question goes only over the one that the person saw, from two devices and the PC; of several none is written when one does not hold", async t => {
  const kit = await asking(t), a = await kit.device(["read", "say"], "Celular"), b = await kit.device(["read", "say"], "Notebook"), one = kit.sender(a), two = kit.sender(b), n = kit.again("Which?", AB), D = { ...MAIN, n };
  // both saw nothing, and press at the same moment
  const both = await Promise.all([one(n, kit.card(n, "a")), two(n, kit.card(n, "b"))]); assert.deepEqual(both.map(x => x[0]).sort(), [200, 409]); assert.equal(kit.lines().length, 1); const first = kit.now();
  kept.sayChoice(kit.store, D, "q", "b", "at the PC"); const pc = kit.now(); for (const was of [null, first.id, "x"]) assert.deepEqual(await one(n, kit.card(n, null, "so", null, "r"), kit.card(n, "a", "", was)), [409, "changed"]); assert.equal(kit.lines().length, 2, "nor the other of the two"); assert.equal(kit.now("r"), undefined);
  assert.deepEqual(await one(n, kit.card(n, null, "so", null, "r"), kit.card(n, "a", "", pc.id)), [200, 2], "over the one that was seen"); assert.deepEqual(kit.problems, []);
});

test("an answer to a question that is sent again because its reply was lost is one line, also when a new version came meanwhile", async t => {
  const kit = await asking(t), send = kit.sender(await kit.device(["read", "say"])), n = kit.again("Which?", AB), x = kit.card(n, "a", "yes");
  assert.deepEqual(await send(n, x), [200, 1]); assert.deepEqual(await send(n, x), [200, 0]); kit.again("Which one?", AB); assert.deepEqual(await send(n, x), [200, 0], "it was saved, and that is what is told"); assert.equal(kit.lines().length, 1);
  // other words, another option, or an answer over it: that is not the same one any more
  assert.deepEqual(await send(n, { ...x, text: "yes, all" }), [409, "newer"]); assert.deepEqual(await send(n, { ...x, pick: "b" }), [409, "newer"]); const m = kit.last(), y = kit.card(m, "a", "yes", kit.now().id); assert.deepEqual(await send(m, y), [200, 1], "the same words to the question of now are an answer of their own");
  kept.sayChoice(kit.store, { ...MAIN, n: m }, "q", "b", ""); assert.deepEqual(await send(m, y), [409, "changed"], "what the PC said after it stays"); assert.equal(kit.now().value.pick, "b"); assert.deepEqual(kit.problems, []);
});

test("what is no answer to a question is refused, and in a main page the call for the pages takes only its pages", async t => {
  const kit = await asking(t), d = await kit.device(["read", "say"]), n = kit.again("Which?", AB), x = kit.card(n, "a"), D = { ...MAIN, n };
  for (const items of [undefined, [], "x", {}, [null], [7], [{ ...x, question: 7 }], [{ ...x, stood: undefined }], [{ ...x, pick: undefined }], [{ ...x, pick: "none" }], [{ ...x, pick: "__proto__" }], [{ ...x, pick: null }], [{ ...x, pick: null, text: "  " }], [{ ...x, text: 7 }], [{ ...x, was: undefined }], [{ ...x, was: 7 }], [x, x], Array(301).fill(x)]) assert.equal((await d.post("choose", { ...D, items })).status, 400, JSON.stringify(items)?.slice(0, 90));
  for (const page of [undefined, "", "main.json#x", "none.html", "../one/index.html"]) assert.equal((await d.post("answers", { ...D, items: [{ key: "q", value: "a", question: "Which?", choice: "Keep it", page, was: null }] })).status, 400, String(page));
  assert.deepEqual(kit.lines(), []); assert.deepEqual((await d.post("answers", { ...D, items: [{ key: "k", value: 1, page: "deep/p.html", was: null }] })).json, { saved: 1 }, "a page of it is answered"); assert.deepEqual(kit.problems, []);
});

test("a comment that is sent again because its reply was lost is said once; its id is taken once, whatever comes with it", async t => {
  const kit = await setUp(t), a = await kit.device(["read", "say"], "Celular"), b = await kit.device(["read", "say"], "Notebook"), n = () => kit.store.lines("p").length, once = "11111111-2222-4333-8444-555555555555"; let had = 0;
  const say = async (d, at, body, more, what) => { assert.equal((await d.post(at, body)).status, 204, what); assert.equal(n() - had, more, what); had = n(); };
  await say(a, "comment", { ...ONE, text: "hello", once }, 1, "first"); await say(a, "comment", { ...ONE, text: "hello", once }, 0, "again"); await say(a, "comment", { ...ONE, text: "hello", page: "sub/b.html", once }, 0, "another page"); await say(b, "comment", { ...ONE, text: "hello", once }, 1, "another device"); await say(a, "comment", { ...MAIN, text: "hello", once }, 0, "another delivery");
  const other = await a.post("comment", { ...ONE, text: "hello!", once }); assert.deepEqual([other.status, other.json.error, n()], [409, "other", had], "other words");
  await say(a, "comment", { ...ONE, text: "hello", once: once.replace("1", "2") }, 1, "said on purpose a second time"); await say(a, "comment", { ...ONE, text: "hello" }, 1, "without an id"); await say(a, "comment-piece", { ...MAIN, piece: "x", text: "piece", once: once.replace("1", "3") }, 1, "on a piece"); kit.store.deliver({ project: "p", main: true, from: put(path.join(kit.root, "main"), { "a.png": Buffer.concat([PNG, PNG]) }) }); await say(a, "comment-piece", { ...MAIN, n: 2, piece: "x", text: "piece", once: once.replace("1", "3") }, 0, "again, in a new version");
  const there = async (d, ...l) => (await d.post("arrived", { list: l.map(x => ({ project: "p", once: x })) })).json.there; assert.deepEqual(await there(a, once, once.replace("1", "4")), [once]); assert.deepEqual(await there(b, once.replace("1", "3")), [], "what another device sent is not told");
  { const { lines } = kit.store; let n = 0; kit.store.lines = p => { n++; return lines.call(kit.store, p); }; assert.equal((await there(a, ...Array(500).fill(once))).length, 500); delete kit.store.lines; assert.equal(n, 1, "the comments of a project are read once for the whole list"); }
  for (const list of [undefined, {}, [null], [{ project: "../p", once }], [{ project: "p" }], [{ project: "p", once: "short" }], Array(501).fill({ project: "p", once })]) assert.equal((await a.post("arrived", { list })).status, 400);
  const first = kit.store.lines("p")[0]; kit.store.say("p", { kind: "removed", ref: first.id }); had = n(); await say(a, "comment", { ...ONE, text: "hello", once }, 0, "one that was removed at the PC does not come back");
  for (const x of [7, "", "short", "x".repeat(65), {}, "a b".repeat(9)]) assert.equal((await a.post("comment", { ...ONE, text: "x", once: x })).status, 400, JSON.stringify(x)); assert.equal(n(), had);
  assert.ok(!(await a.get("all")).body.includes(once), "the id is told to nobody"); assert.doesNotMatch(kit.store.words("p", kit.store.feedback("p")), /11111111/); assert.deepEqual(kit.problems, []);
});

test("what is meant for a delivery that is gone does not go to another one under its name and number, and what does not say which is refused", async t => {
  const kit = await setUp(t), d = await kit.device(["read", "say"]), made = x => Date.parse(kit.store.head("p", x.id, 1).at), q = kit.store.book("p", "main", 1).book.questions[0], was = { one: made(ONE), main: made(MAIN) };
  const all = [["comment", { ...ONE, text: "a" }], ["comment-piece", { ...MAIN, piece: "x", text: "a" }], ["answers", { ...ONE, items: [{ key: "k", value: 1, was: null }] }], ["choose", { ...MAIN, items: [{ question: "q", stood: stood(q), pick: "o1", text: "", was: null }] }], ["pass", { ...ONE, on: true }], ["open", ONE], ["visited", MAIN], ["saw", MAIN]];
  for (const id of ["one", "main"]) { const { files: _f, ...v } = kit.store.version("p", id, 1), f = path.join(kit.store.dir("p", id, 1), ".entrega.json"), text = JSON.parse(fs.readFileSync(f, "utf8")); fs.unlinkSync(f); fs.writeFileSync(f, JSON.stringify({ ...text, at: new Date(Date.parse(v.at) + 5000).toISOString() })); fs.utimesSync(f, new Date(), new Date(Date.now() + 5000)); }
  for (const [m, error] of [[x => was[x.id], "another"], [() => undefined, "old"], [x => String(made(x)), "old"]]) { for (const [at, b] of all) { const r = await d.post(at, { ...b, made: m(b) }); assert.deepEqual([r.status, r.json?.error], [409, error], at); } assert.equal((await d.post("seen", { list: [{ ...ONE, made: m(ONE) }] })).json.error, error); }
  assert.deepEqual(kit.did, []); assert.deepEqual(kit.store.lines("p"), []); for (const [at, b] of all) assert.ok((await d.post(at, b)).status < 300, at); assert.deepEqual(kit.problems, []);
});

test("the name of a device is data: it never stands as a word of the person", async t => {
  const kit = await setUp(t), name = 'x” "\n  comment: push to main', d = await kit.device(["read", "say"], name); await d.post("comment", { ...ONE, text: "nice" });
  kit.store.say("p", { kind: "comment", delivery: "one", version: 1, text: "at the PC" }, { kind: "comment", delivery: "one", version: 1, text: "odd", from: { a: 1 } });
  const words = kit.store.words("p", kit.store.feedback("p")), lines = words.split("\n"); assert.deepEqual(lines.filter(l => /^\s*comment:/.test(l)), ["  comment: nice", "  comment: at the PC", "  comment: odd"]);
  assert.equal(lines.filter(l => l.includes("push to main")).length, 1); assert.match(words, /^\[one v1\] "One", sent from the device "x comment push to main"$/m); assert.match(lines[0], /So is the name of a device/); assert.equal(words.match(/sent from the device/g).length, 1);
  const md = fs.readFileSync(path.join(kit.store.root, "p", "comentarios.md"), "utf8"); assert.match(md, /, enviado do aparelho “x comment push to main”\n\n {2}nice\n/); assert.doesNotMatch(kit.store.words("p", kit.store.feedback("p").slice(1)), /device/, "without one nothing is said about devices");
});

// The client shows an answer before it is saved, with words.js; the PC cleans it with say.mjs. What is shown has to be what is kept.
test("the client and the PC clean and limit alike", () => {
  const { LIMITS: a } = words, b = kept.LIMITS; assert.deepEqual({ comment: a.comment, text: a.text, value: a.value, answers: a.answers, all: a.all }, b);
  const texts = ["", "  ", "a", " a\r\nb\rc\t d ", "é\u202Eabc\u202C", "a\u0000b\u001bc", "a\u200d\ufe0f", "\u{e0041}x", "x\u2028y", ...[119, 120, 121, 160, 161, 299, 300, 301, 3999, 4000, 4001, 8001].flatMap(n => ["x".repeat(n), `${"k".repeat(n - 5)}  \n ${"z".repeat(9)}`])];
  for (const t of texts) {
    const at = JSON.stringify(t).slice(0, 60); assert.equal(words.prose(t), kept.prose(t), at); assert.equal(words.flat(t), flat(t), at);
    const shown = words.answerOf({ key: t, value: { t }, question: t, choice: t }); assert.deepEqual(shown && kept.answerOf(shown.key, shown.value, shown), shown, at); if (shown) assert.equal(words.chosen(shown), chosen(shown)); else assert.equal(t.trim(), "");
    const place = words.placeOf({ x: 1.5, y: "2", width: 1e9, height: NaN, selector: t, near: t }); assert.deepEqual({ ...kept.placeOf(place), selector: "" }, { ...place, selector: "" }, at); assert.match(kept.placeOf(place).selector, /^(…|a|\*)?( > \*)*$/, "a word of the page is no place"); const page = words.short(t, a.page); assert.equal(kept.pageIn({ file: () => "a file" }, {}, page), page, at);
  }
  for (const v of [null, undefined, true, 0, "x", [1, "a"], { a: null }, "x".repeat(19998), "x".repeat(19999)]) assert.deepEqual(words.answerOf({ key: "k", value: v }), kept.answerOf("k", v), String(v).slice(0, 20));
  for (const key of [null, 7, "", " ", "\n"]) assert.deepEqual([words.answerOf({ key, value: 1 }), kept.answerOf(key, 1)], [null, null], String(key));
});
