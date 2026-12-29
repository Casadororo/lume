// "Avisos" on the phone, in a real browser with a phone screen: the two sides, what is read there and when. BROWSER names it; LUME_TEST is a folder for its profile.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Store, sweep } from "../src/store.mjs";
import { browse, limit, signIn, until, wait } from "./browser.mjs";
import { start } from "./remote-mock.mjs";

const { BROWSER, LUME_TEST } = process.env, root = fs.mkdtempSync(path.join(os.tmpdir(), "lume-told-")), store = new Store(path.join(root, "vault")), from = path.join(root, "one");
const give = (id, title) => { fs.mkdirSync(from, { recursive: true }); fs.writeFileSync(path.join(from, "index.html"), `<!doctype html><title>${title}</title><p>${title}`); return store.deliver({ project: "p", id, title, from }); };
const LONG = "A long word from the agent, which takes more than two lines on a phone and so is cut short until the person asks to read the whole of it here.";
test.after(() => sweep(root));

limit(200000);
test("the notices on a phone", { skip: !BROWSER && "BROWSER names no browser", timeout: 120000 }, async t => {
  give("one", "First <b>"); give("two", "Second"); store.note("p", LONG, "one");
  const m = await start({ root, store, yes: 50 }), b = await browse(path.join(LUME_TEST || root, "told")); t.after(async () => { await b.close(); await m.gate.close(); });
  const p = await b.page({ width: 390, height: 844, scale: 1 }); await signIn(p, m);
  const js = c => p.eval(c), has = (c, what) => until(() => js(c), what), press = q => js(`document.querySelector(${JSON.stringify(q)}).click()`), rows = () => js("document.querySelectorAll('.told li').length");
  const sides = () => js("[...document.querySelectorAll('.told .sides button')].map(b => b.firstChild.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join()");
  const count = () => js("document.querySelector('.told .sides .count')?.textContent.replace(/\\D/g, '') || '0'");

  await t.test("what is new is in front, by day, and a title is only text", async () => {
    await press("#foot .bell"); await has("!!document.querySelector('.told li')", "the sheet");
    assert.equal(await sides(), "Não lidos*,Todos"); assert.equal(await count(), "3"); assert.equal(await rows(), 3); assert.equal(await js("document.querySelector('.told h3').textContent"), "Hoje");
    assert.equal(await js("document.querySelectorAll('.told b:not(.whole), .told img[src=x]').length"), 0); assert.ok(await js("document.querySelector('.told').textContent.includes('First <b>')"));
  });

  await t.test("long words of the agent open where they stand, and nothing is read by opening", async () => {
    assert.equal(await js("document.querySelector('.told .whole:not(:empty)').textContent"), "Ler tudo"); await press(".told li.spoken .notice");
    await has("document.querySelector('.told li.spoken.open .whole')?.textContent === 'Recolher'", "the whole of them"); assert.equal(m.seen.words, undefined);
    assert.equal(await js("[...document.querySelectorAll('.told li.spoken .does button')].map(b => b.textContent).join()"), "Recolher,Abrir a página", "both on one line");
  });

  await t.test("all marked as read: the pages are seen and the words read", async () => {
    await press(".told .turn > .bare"); await has("document.querySelector('.told .none h3')?.textContent === 'Tudo lido'", "nothing left");
    assert.deepEqual([m.seen["p/one"], m.seen["p/two"], m.seen.words.p], [1, 1, 1]); assert.equal(await js("document.querySelector('.told .turn > .bare').disabled"), true);
  });

  await t.test("what arrives with the sheet open enters it, and is read when it closes", async () => {
    store.note("p", "Short word"); m.changed(); await has("document.querySelector('.told li.unread')?.textContent.includes('Short word')", "it entered"); await wait(200); assert.equal(m.seen.words.p, 1);
    await press("#sheet .close, #sheet button[aria-label=Fechar]"); await until(() => m.seen.words.p === 2, "read on closing");
    await press("#foot .bell"); await has("!!document.querySelector('.told li')", "the sheet again"); assert.equal(await sides(), "Não lidos,Todos*", "with nothing unread it opens on all"); assert.equal(await rows(), 4);
  });
  assert.deepEqual(p.errors, []);
});
