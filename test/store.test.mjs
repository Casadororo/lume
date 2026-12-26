import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { Store, slug } from "../src/store.mjs";
const tmp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-")); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const page = (d, files) => { for (const [f, s] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), s); } return d; };
const node = f => fs.statSync(f, { bigint: true }).ino;

test("a version is frozen, the same content is kept once, and nothing new makes no version", t => {
  const s = new Store(tmp(t)), d = page(tmp(t), { "index.html": '<script src="js/a.js"></script>', "js/a.js": "1", "js/b.js": "1", ".env": "secret", "node_modules/x/y.js": "2" });
  const give = () => s.deliver({ project: "jogo", title: "Página da Arma", from: d });
  assert.deepEqual(give(), { project: "jogo", id: "pagina-da-arma", n: 1, same: false });
  assert.deepEqual(Object.keys(s.version("jogo", "pagina-da-arma", 1).files).sort(), ["index.html", "js/a.js", "js/b.js"]);
  const a = s.dir("jogo", "pagina-da-arma", 1), b = s.dir("jogo", "pagina-da-arma", 2);
  assert.equal(node(path.join(a, "js/a.js")), node(path.join(a, "js/b.js"))); assert.equal(give().same, true); assert.deepEqual(fs.readdirSync(path.join(s.own, "chegando")), []);
  fs.writeFileSync(path.join(d, "js/a.js"), "3"); assert.equal(give().n, 2); assert.equal(node(path.join(a, "index.html")), node(path.join(b, "index.html"))); assert.equal(fs.readFileSync(path.join(b, "js/a.js"), "utf8"), "3");
  assert.equal(fs.readFileSync(path.join(a, "js/a.js"), "utf8"), "1");
  assert.deepEqual(s.list()[0].versions.map(v => v.n), [1, 2]);
});
test("a delivery that would not open is refused", t => {
  const s = new Store(tmp(t)), d = page(tmp(t), { "index.html": '<img src="gone.png"><a href="https://x.y">x</a><script>a = `<img src="no.png">`</script>' });
  assert.throws(() => s.deliver({ project: "p", title: "x", from: d }), /gone\.png/);
  assert.throws(() => s.deliver({ project: "p", title: "x", from: d, open: "other.html" }), /no other\.html/);
  assert.throws(() => s.deliver({ project: "../p", title: "x", from: d }), /no name/);
  assert.throws(() => s.deliver({ project: "p", title: "x" }), /nothing to deliver/);
  assert.deepEqual(s.list(), []);
});
test("words are read once; a removed one and an older answer do not count", t => {
  const s = new Store(tmp(t)), say = o => s.say("p", { delivery: "a", version: 1, ...o });
  say({ kind: "comment", text: "feio" }); const gone = say({ kind: "comment", text: "engano" }); s.say("p", { kind: "removed", ref: gone.id });
  say({ kind: "answer", key: "cor", value: 1 }); say({ kind: "answer", key: "cor", value: 2 });
  assert.deepEqual(s.take("p", { peek: true }).map(l => l.text ?? l.value), ["feio", 2]);
  assert.equal(s.take("p").length, 2); assert.equal(s.take("p").length, 0); say({ kind: "comment", text: "novo" }); assert.equal(s.take("p").length, 1); assert.equal(s.feedback("p").length, 3);
  const md = fs.readFileSync(path.join(s.root, "p", "comentarios.md"), "utf8"); assert.match(md, /feio/); assert.doesNotMatch(md, /engano/);
});
test("names", () => { assert.equal(slug("Ação: a Página 2!"), "acao-a-pagina-2"); });
test("a page reaches the files of its version and nothing else", t => {
  const s = new Store(tmp(t)); s.deliver({ project: "p", id: "a", title: "A", from: page(tmp(t), { "index.html": "x", "d/é b.txt": "y" }) });
  const f = p => s.file("p", "a", 1, p); assert.ok(f("index.html")); assert.ok(f("d/é b.txt"));
  for (const p of [".entrega.json", "../../../.vitrine/config.json", "d/../index.html", "d\\é b.txt", "index.html::$DATA", "index.html.", "d", "", "C:/Windows/win.ini"]) assert.equal(f(p), null, p);
});
test("the folder can be copied to another place", t => {
  const s = new Store(tmp(t)); s.deliver({ project: "p", id: "a", title: "A", from: page(tmp(t), { "index.html": "x" }) }); s.say("p", { kind: "comment", delivery: "a", version: 1, text: "oi" });
  const to = path.join(tmp(t), "copy"); fs.cpSync(s.root, to, { recursive: true }); const c = new Store(to); assert.equal(c.list()[0].title, "A"); assert.equal(c.take("p").length, 1); assert.equal(s.take("p").length, 1);
});
