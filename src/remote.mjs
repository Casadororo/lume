// What the owner's phone or laptop may ask of Lume, once the gate (gate/README.md) has let it in: look, comment and answer.
// There is no call here that runs, deletes, copies, opens something on the PC or changes a setting, and none may come.
// Every answer is put together field by field, so what the app learns later does not go out by itself. Never told:
// a path of the disk, the folder of the deliveries, or which program a delivery runs (only that there is one).
import fs from "node:fs";
import { createHash } from "node:crypto";
import { refuse } from "./gate/gate.mjs";
import { answering } from "./remote-answers.mjs";
import { pageIn as pageOf, placeOf, fits, sayComment, sayOnPiece, wrote } from "./say.mjs";
import { isName, sender } from "./store.mjs";

const PICTURE = 32 * 1024 ** 2, SEEN = 500, PIECES = 2000;
const pick = (o, ...keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));

const deliveryOf = d => {
  const all = { ...pick(d, "project", "id", "n", "at", "title", "text", "weight", "isNew"), versions: d.versions.map(v => pick(v, "n", "at", "title")), open: !!d.open, runs: !!d.run, cover: !!d.cover };
  return d.main ? { ...all, main: true, ...pick(d, "marks", "questions", "later", "broken") } : { ...all, ...pick(d, "first", "waits", "lacks", "passed", "left", "drawn") };
};
// The page "Agora" of a project, which is only read. later: this version was not looked at yet.
const nowOf = d => ({ ...pick(d, "project", "id", "n", "at", "title", "marks", "later"), versions: d.versions.map(v => pick(v, "n", "at")) });
const lineOf = l => ({ ...pick(l, "id", "at", "kind", "delivery", "version", "key", "value", "question", "choice", "text", "page", "piece", "shot", "read"),
  ...(sender(l) && { from: sender(l) }), ...(l.where && { where: pick(l.where, "near") }) });
const noticeOf = x => pick(x, "key", "n", "kind", "project", "id", "at", "title", "text", "unread");

// app: what app/main.mjs does already for its own window, given as functions, so both do the same:
//   store()              the Store that is open now, or null
//   list() nows() said() notices()   what its window shows
//   book(d)              the main page of a version, or its page "Agora", or null
//   drawing(d)           the file with the picture the app took of a page
//   type(file)           its kind
//   looked([d]) visited(d) saw(d, ids | null) readNotices() pass(d, on)   what the person has seen
//   changed()            something was said: the window draws it again
// addressOf: see client.mjs
export function answerCalls(gate, app, addressOf) {
  const must = (x, status = 400, word = "bad") => { if (!x) throw refuse(status, word); return x; }, gone = x => must(x, 404, "gone");
  const known = d => {
    gone(isName(d?.project) && isName(d.id) && Number.isInteger(d.n) && d.n > 0 && app.store()?.head(d.project, d.id, d.n)); return pick(d, "project", "id", "n");
  };
  // made: when the version was made that the person had in front of the eyes. Another one may stand under its name and number by now, and gets nothing that was meant for it.
  const exact = d => { const x = known(d); must(Number.isFinite(d.made), 409, "old"); must(Date.parse(app.store().head(x.project, x.id, x.n).at) === d.made, 409, "another"); return x; };
  const inPath = p => known({ project: p.project, id: p.id, n: /^[1-9]\d{0,5}$/.test(p.n) ? +p.n : 0 });
  const text = x => { must(typeof x === "string" && x.trim()); return must(fits(x) && x, 413, "large"); }, some = x => { must(x == null || typeof x === "string"); return x || ""; };
  // the name of a page comes from the page: it is kept only when this version has such a file
  const pageIn = (d, p) => (typeof p === "string" ? pageOf(app.store(), d, p.split(/[?#]/)[0]) : "");
  async function picture(ctx, file) {
    const kind = file ? app.type(file) : ""; gone(kind.startsWith("image/")); let bytes, open;
    // size and bytes from one open file; the length that is announced is the one of the bytes that were read
    try { open = await fs.promises.open(file); must((await open.stat()).size <= PICTURE, 413, "large"); bytes = await open.readFile(); } catch (e) { throw e.status ? e : refuse(404, "gone"); } finally { await open?.close(); }
    return ctx.bytes(bytes, kind);
  }

  // ---- look ----
  const read = (method, at, run, more) => gate.route(method, `/api/${at}`, { level: "read", ...more }, run);
  read("GET", "all", () => {
    if (!app.store() || !fs.existsSync(app.store().root)) return { list: [], nows: [], said: {}, notices: [], shut: true }; // the folder is not there, or none was chosen
    return { list: app.list().map(deliveryOf), nows: app.nows().map(nowOf), said: Object.fromEntries(Object.entries(app.said()).map(([p, l]) => [p, l.map(lineOf)])), notices: app.notices().map(noticeOf) };
  });
  read("GET", "book/:project/:id/:n", ctx => app.book(inPath(ctx.params)));
  read("GET", "cover/:project/:id/:n", ctx => { const d = inPath(ctx.params); return picture(ctx, app.store().cover(d.project, d.id, d.n)); });
  read("GET", "drawn/:project/:id/:n", ctx => picture(ctx, app.drawing(inPath(ctx.params))));
  read("GET", "shot/:project/:file", ctx => picture(ctx, app.store()?.shot(ctx.params.project, ctx.params.file)));
  read("GET", "file/:project/:id/:n/*path", ctx => { // the pictures of a main page, and of the page "Agora"
    const d = inPath(ctx.params), h = app.store().head(d.project, d.id, d.n); gone(h.main || h.now); return picture(ctx, app.store().file(d.project, d.id, d.n, ctx.params.path));
  });
  read("POST", "open", ctx => {
    const d = exact(ctx.body), store = app.store(), v = store.head(d.project, d.id, d.n), open = v.main ? ctx.body.page : v.open;
    gone(typeof open === "string" && open.length <= 1000 && store.file(d.project, d.id, d.n, open.split(/[?#]/)[0]));
    const { src, key } = ctx.openPage(d); if (!v.main) app.looked([d]);
    return { src: src + addressOf(open), key, answers: Object.fromEntries([...store.answers(d.project, d.id, d.n)].map(([k, l]) => [k, l.value])) };
  });
  read("POST", "close", ctx => { ctx.closePage(String(ctx.body.key)); }, { log: false });
  read("POST", "seen", ({ body }) => { must(Array.isArray(body.list) && body.list.length <= SEEN); app.looked(body.list.map(exact)); });
  read("POST", "visited", ({ body }) => { app.visited(exact(body)); }, { log: false });
  read("POST", "saw", ({ body }) => { const { ids = null } = body; must(ids === null || (Array.isArray(ids) && ids.length <= PIECES && ids.every(x => typeof x === "string"))); app.saw(exact(body), ids); }, { log: false });
  read("POST", "read-notices", () => { app.readNotices(); });

  // ---- comment, and answer ----
  // Each line carries the name of the device, which the gate knows: what the request says about it is not read.
  const say = (at, run, max) => gate.route("POST", `/api/${at}`, { level: "say", max }, ({ body, device }) => {
    const out = run(exact(body), body, device.name, app.store(), device); app.changed(); return out;
  });
  answering(say, { must, some, pageIn, isPage: (d, p) => !!p && app.type(app.store().file(d.project, d.id, d.n, p)).startsWith("text/html") });
  // once: an id that the device made for this comment. It sends the same one again when it does not know whether the first arrived. An id is taken
  // once in a project, whatever version, page or place comes with it, and never for other words.
  const sentAs = (body, device) => { if (body.once === undefined) return undefined; must(typeof body.once === "string" && /^[\w-]{16,64}$/.test(body.once)); return createHash("sha256").update(`${device.id}\n${body.once}`).digest("hex").slice(0, 32); };
  const lineOfSent = (store, project, sent) => sent && store.lines(project).find(l => l.sent === sent), again = (store, d, said, sent) => { const l = lineOfSent(store, d.project, sent); must(!l || l.text === wrote(said), 409, "other"); return !!l; };
  // Which of its own comments have arrived: a device hears nothing about those of another.
  read("POST", "arrived", ({ body, device }) => {
    const { list } = body, store = gone(app.store()); must(Array.isArray(list) && list.length <= SEEN && list.every(x => isName(x?.project) && x.once !== undefined));
    const has = new Map([...new Set(list.map(x => x.project))].map(p => [p, new Set(store.lines(p).map(l => l.sent))])); // each project is read once
    return { there: list.filter(x => has.get(x.project).has(sentAs(x, device))).map(x => x.once) };
  }, { log: false });
  say("comment", (d, body, from, store, device) => {
    const { where } = body; must(where == null || (typeof where === "object" && !Array.isArray(where)));
    const said = text(body.text), sent = sentAs(body, device); if (again(store, d, said, sent)) return;
    sayComment(store, d, said, { page: pageIn(d, body.page), where: where && placeOf(where), sent }, from);
  });
  say("comment-piece", (d, body, from, store, device) => {
    must(typeof body.piece === "string"); const said = text(body.text), sent = sentAs(body, device); if (!again(store, d, said, sent)) must(sayOnPiece(store, d, body.piece, said, from, sent));
  });
  say("pass", (d, body) => { must(typeof body.on === "boolean"); app.pass(d, body.on); });
}
