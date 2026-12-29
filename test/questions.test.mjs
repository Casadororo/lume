// The questions of a main page, answered from afar in a real browser: what is picked and written waits on the phone, and one press of the
// person saves what stood on the cards at that moment. It runs where BROWSER names a browser; LUME_TEST is a folder for its profile, SHOTS one for pictures.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { flat, Store } from "../src/store.mjs";
import { sayChoice } from "../src/say.mjs";
import { browse, ending, limit, signIn, until, wait } from "./browser.mjs";
import { start } from "./remote-mock.mjs";

const { BROWSER, LUME_TEST, SHOTS } = process.env, root = fs.mkdtempSync(path.join(os.tmpdir(), "lume-questions-")), store = new Store(path.join(root, "vault")), from = path.join(root, "main");
const AB = [{ id: "a", name: "Keep it", text: "Nothing goes." }, { id: "b", name: "Delete it", text: "All of it goes." }], Q = { id: "q", title: "What about the old data?", text: "It is two years old.", options: AB }, WHY = { id: "why", title: "And why?" };
// a new version of the main page, with these questions
let turn = 0; const give = (...questions) => { fs.mkdirSync(from, { recursive: true }); fs.writeFileSync(path.join(from, "main.json"), JSON.stringify({ title: "Main", line: `Round ${++turn}`, chapters: [{ id: "a", name: "Chapter", pieces: [{ id: "x", title: "Piece" }], pages: [{ name: "Sub", open: "sub.html" }] }], questions })); fs.writeFileSync(path.join(from, "sub.html"), "<!doctype html><title>sub</title><p>sub"); return store.deliver({ project: "p", main: true, from }).n; };
const last = () => store.versions("p", "main").at(-1), lines = () => store.lines("p").filter(l => l.kind === "choice"), now = (id = "q") => store.feedback("p").find(l => l.kind === "choice" && l.key === id), atPc = (pick, text = "", id = "q") => sayChoice(store, { project: "p", id: "main", n: last() }, id, pick, text);

limit(540000);
test("the questions of a main page, from afar", { skip: !BROWSER && "BROWSER names no browser", timeout: 420000 }, async t => {
  give(Q); const m = await start({ root, store, yes: 50 }), b = await browse(path.join(LUME_TEST || root, "questions")); t.after(async () => { await b.close(); await m.gate.close(); });
  // what a person does with a device, and what it shows
  async function hand(size, how) {
    const p = await b.page({ width: 390, height: 844, scale: 1, ...size }); await signIn(p, m, how); const js = c => p.eval(c), $ = q => `document.querySelector(${JSON.stringify(q)})`;
    const h = { p, js, text: q => js(`${$(q)}?.innerText.replace(/\\s+/g, " ") || ""`), load: () => js('import("/state.js").then(s => s.load())'), value: q => js(`${$(q)}?.value ?? null`), note: () => js(`${$("#note")}.hidden ? "" : ${$("#note")}.textContent`),
      strip: () => js(`${$("#save")}.hidden ? "" : ${$("#save")}.innerText.replace(/\\s+/g, " ")`), picked: () => js(`[...document.querySelectorAll('.option[aria-pressed="true"] .name')].map(e => e.innerText)`), waits: () => js('import("/questions.js").then(q => q.any())'),
      size: async (width, height, letters = "") => { await p.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true }); await js(`document.documentElement.style.fontSize = "${letters}"`); await wait(250); },
      // the network of the device: how is a function (address, how) that stands in the place of fetch
      net: how => js(`(() => { window.real ||= window.fetch; window.fetch = ${how || "real"}; })()`),
      // forgets all of it and stands before the first page of now
      async fresh() { await h.net(); await js('import("/questions.js").then(q => q.clear())'); await h.load(); await js('import("/home.js").then(h => { h.reset(); h.draw(); document.querySelector("#note").hidden = true; })'); await until(async () => (await h.text("#questions, #chapters")) && await js(`${$("#save")}.hidden || true`), "the main page"); await wait(150); },
      async pick(name) { const at = await until(() => js(`(e => { if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })([...document.querySelectorAll(".option .name")].find(e => e.firstChild.textContent === ${JSON.stringify(name)}))`), `the option ${name}`); await wait(60); await p.press(at.x, at.y); await wait(120); },
      async write(text, i = 0) { const at = await until(() => js(`(e => { if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })(document.querySelectorAll("article.question textarea")[${i}])`), "a field"); await wait(60); await p.press(at.x, at.y); await wait(80); await js("document.activeElement.setSelectionRange?.(1e6, 1e6)"); await p.type(text); await wait(80); },
      ready: () => until(() => js(`(b => b.checkVisibility() && !b.disabled)(${$("#save .act")})`), "it can be pressed"), async go() { await h.ready(); await p.tap("#save .act"); }, async throwAway() { await h.ready(); await p.tap("#save .row button"); await until(async () => await h.strip() === "", "thrown away"); },
      async save() { const had = lines().length; await h.go(); await until(async () => /Salvo para o agente/.test(await h.strip()), "saved"); return lines().slice(had); },
      async enter() { await until(() => js(`!!${$("#door [name=phrase]")}`), "the door"); await js(`${$("#door [name=phrase]")}.focus()`); await p.type("uma frase de teste"); await p.tap("Entrar"); await until(() => js(`!${$("#app")}.hidden && ${$("#home")}.childElementCount > 0`), "in again"); },
      picture: name => SHOTS && p.shot(path.join(SHOTS, `${name}.png`)) }; return h;
  }
  const h = await hand({}, { name: "Celular" }), { p, js } = h, none = async (had, what) => { await wait(250); assert.equal(lines().length, had, what); };

  await t.test("a pick and words wait on the phone, and one press of the person saves them", async () => {
    await h.fresh(); assert.match(await h.text("#home"), /Responder 1 pergunta/); assert.equal(await h.strip(), ""); await h.pick("Keep it"); assert.equal(await h.strip(), "1 por salvar Descartar Salvar"); await h.write("for one more year"); assert.deepEqual(await h.picked(), ["Keep it"]); await none(0, "nothing is said yet"); await h.picture("card-390");
    await h.ready(); await js('document.querySelectorAll("#save button").forEach(b => b.click())'); await none(0, "a press by a script"); assert.match(await h.strip(), /^1 por salvar/);
    const [l, ...more] = await h.save(); assert.equal(more.length, 0); assert.deepEqual([l.key, l.version, l.value, l.text, l.from], ["q", 1, { pick: "a", name: "Keep it" }, "for one more year", "Celular"]); await until(async () => /Keep it: for one more year Respondida hoje, [\d:]+, ainda não lida/.test(await h.text("#questions")), "it stands as answered");
    await until(async () => await h.strip() === "", "nothing waits"); store.take("p"); await h.load(); await until(async () => /, lida pelo agente/.test(await h.text("#questions")), "that the agent read it is told");
  });

  await t.test("a saved answer is changed, and one that is not changed does not wait; what stands today is told before it is replaced", async () => {
    await h.fresh(); await p.tap("Mudar a resposta"); await until(async () => await h.value(".question textarea") === "for one more year", "as it was given"); assert.deepEqual(await h.picked(), ["Keep it"]); assert.equal(await h.strip(), "", "the same answer does not wait"); assert.equal(await h.waits(), false); await p.tap("Deixar a resposta como está"); await until(async () => /Respondida/.test(await h.text("#questions")), "closed again");
    await p.tap("Mudar a resposta"); await h.pick("Delete it"); assert.match(await h.strip(), /1 por salvar/); await h.pick("Keep it"); assert.equal(await h.strip(), "", "back to what is saved"); await h.pick("Keep it"); assert.deepEqual(await h.picked(), [], "taken back"); assert.match(await h.text("#questions"), /Hoje está salvo: “Keep it: for one more year”/);
    const [l] = await h.save(); assert.deepEqual([l.value, l.text], [null, "for one more year"]); await until(async () => /Respondida/.test(await h.text("#questions")), "answered"); await p.tap("Mudar a resposta"); await js('(e => { e.value = ""; e.dispatchEvent(new Event("input", { bubbles: true })); })(document.querySelector(".question textarea"))'); await wait(100); assert.equal(await h.strip(), "", "nothing at all is no answer");
  });

  await t.test("a new version while a pick and words wait: they stay with the version they were for, apart, and go to no question by themselves", async () => {
    let had = lines().length; const n = give({ ...Q, title: "Which one?" }); await h.fresh(); await h.pick("Delete it"); await h.write("but not mine"); await js("document.activeElement.blur()");
    // the same ids ask the opposite; then the very question of before comes back
    for (const q of [{ ...Q, title: "Which one stays?" }, { ...Q, title: "Which one?", options: [{ ...AB[0], name: "Delete it" }, { ...AB[1], name: "Keep it" }] }, { ...Q, title: "Which one?" }]) {
      give(q); await h.load(); await until(async () => (await h.text("#questions")).includes(q.title) && (await h.text(".strays")).includes("but not mine"), q.title); assert.deepEqual(await h.picked(), [], q.title); assert.equal(await h.value("#questions textarea"), "", q.title); assert.equal(await h.strip(), "", q.title);
      assert.match(await h.text(".strays"), new RegExp(`Da versão ${n}, para a pergunta “Which one\\?”\\. A página mudou, e isto não foi enviado\\. Você tinha marcado: “Delete it” but not mine`)); } assert.match(await h.text("#questions"), /Chegou uma versão nova desta página: responda de novo/); assert.match(await h.note(), /Chegou uma versão nova/);
    await p.tap("Usar o texto em “Which one?”"); await until(async () => await h.value("#questions textarea") === "but not mine", "moved by the person"); assert.deepEqual(await h.picked(), [], "the pick is not"); assert.match(await h.note(), /A opção que você tinha marcado, “Delete it”, não veio junto/); assert.equal(await h.text(".strays"), ""); await none(had); await h.pick("Keep it"); assert.deepEqual((await h.save()).map(l => [l.version, l.value.name, l.text]), [[last(), "Keep it", "but not mine"]]);
    // a pick alone is told too, and goes only when the person says so
    give({ ...Q, title: "Again?" }); await h.fresh(); await h.pick("Delete it"); give(WHY); await h.load(); await until(async () => /Você tinha marcado: “Delete it”/.test(await h.text(".strays")), "it is told"); had = lines().length; assert.equal(await h.waits(), true); await p.tap("Descartar"); await until(async () => await h.text(".strays") === "", "thrown away"); assert.equal(await h.waits(), false); await none(had);
  });

  await t.test("a new version just before the press, and one between the press and the answer of the PC: nothing is saved, it is told, and the words stay", async () => {
    for (const late of [false, true]) {
      give({ ...Q, title: "Delete the copy?" }); await h.fresh(); await h.pick("Delete it"); await h.write("the copy only"); await h.ready(); const had = lines().length, next = () => give({ ...Q, title: "Delete the original?" });
      if (late) { await h.net('async (u, o) => { if (/choose/.test(u)) { window.gone = true; await new Promise(y => { window.go = y; }); } return real(u, o); }'); await p.tap("#save .act"); await until(() => js("window.gone"), "it is on its way"); next(); await js("window.gone = false; window.go()"); } else { next(); await p.tap("#save .act"); }
      await until(async () => /Chegou uma versão nova desta página enquanto isso\. Nada foi salvo agora/.test(`${await h.strip()} ${await h.note()}`), "refused, and told"); await none(had); if (late) await h.picture("newer-390"); await h.net();
      await until(async () => /Delete it” the copy only/.test(await h.text(".strays")), "the words are there"); assert.match(await h.text("#questions"), /Delete the original\?/); assert.equal(await h.value("#questions textarea"), ""); assert.deepEqual(await h.picked(), []); await none(had);
    }
    // the other side: without a new version the same way writes
    give({ ...Q, title: "Delete the copy?" }); await h.fresh(); await h.pick("Delete it"); assert.equal((await h.save()).length, 1);
  });

  await t.test("the PC answers meanwhile: what stands there now is shown, and it is replaced only after that was seen", async () => {
    give({ ...Q, title: "Publish?" }); await h.fresh(); await h.pick("Delete it"); await h.write("mine"); assert.doesNotMatch(await h.text("#questions"), /Hoje está salvo/); await h.ready(); atPc("a", "from the desk"); const had = lines().length; await p.tap("#save .act"); await until(async () => /Outra resposta foi salva enquanto isso\. Nada foi salvo agora/.test(await h.strip()), "refused"); await none(had); assert.equal(now().text, "from the desk");
    // it stands on the card, and what was written stays
    await until(async () => /Hoje está salvo: “Keep it: from the desk”/.test(await h.text("#questions")), "it is shown"); assert.equal(await h.value("#questions textarea"), "mine"); assert.deepEqual((await h.save()).map(l => [l.value.name, l.text]), [["Delete it", "mine"]]);
    // an answer that was given to another question under the same id is told as that
    give({ ...Q, title: "Print?" }); await h.fresh(); assert.match(await h.text("#questions"), /Esta pergunta é outra\. Antes, para “Publish\?”, você respondeu: “Delete it: mine”/); await h.pick("Keep it"); assert.equal((await h.save()).length, 1);
  });

  await t.test("two devices: the second one is told of the first, and neither covers the other up", async () => {
    give({ ...Q, title: "Who says?" }); await h.fresh(); const two = await hand({ width: 1280, height: 800 }, { name: "Notebook" }); await two.pick("Keep it"); await two.ready(); /* its list comes late */ await two.net('async (u, o) => { if (!/choose/.test(u)) await new Promise(y => setTimeout(y, 2500)); return real(u, o); }'); await h.pick("Delete it"); const [l] = await h.save(), had = lines().length; await two.p.tap("#save .act"); await until(async () => /Outra resposta foi salva/.test(await two.strip()), "refused"); await none(had); assert.equal(now().id, l.id); await until(async () => /Hoje está salvo: “Delete it”/.test(await two.text("#questions")), "it is shown"); await two.net();
    const [x] = await two.save(); assert.deepEqual([x.value.name, x.from], ["Keep it", "Notebook"]); await h.load(); await until(async () => /Keep it Respondida/.test(await h.text("#questions")), "and the first sees it"); if (SHOTS) await two.picture("laptop"); assert.deepEqual(two.p.errors, []); await two.p.close();
  });

  await t.test("two quick taps on a slow network, and a reply that is lost: one line, and what is not known is told as that", async () => {
    give({ ...Q, title: "Twice?" }); await h.fresh(); await h.pick("Keep it"); await h.write("once"); await h.ready(); let had = lines().length; await h.net('async (u, o) => { if (/choose/.test(u)) { window.sent = (window.sent || 0) + 1; await new Promise(y => setTimeout(y, 900)); } return real(u, o); }'); const yes = await p.where("#save .act"); for (let i = 0; i < 4; i++) { await p.press(yes.x, yes.y); await wait(40); } await until(async () => /Salvo para o agente/.test(await h.strip()), "saved"); assert.equal(await js("window.sent"), 1); assert.equal(lines().length, had + 1);
    // written at the PC, and the reply does not come: the same press again, after the network is back, is no second line
    give({ ...Q, title: "Lost?" }); await h.fresh(); await h.pick("Delete it"); await h.write("only once"); await h.ready(); had = lines().length; await h.net('async (u, o) => { const r = await real(u, o); if (/choose/.test(u)) throw new TypeError("off"); return r; }'); await p.tap("#save .act"); await until(() => lines().length === had + 1, "it arrived"); await until(async () => /não sei se foi salvo/.test(await js('document.querySelector("#save").textContent')), "told as it is"); await h.net(); await wait(200);
    if (await js('!document.querySelector("#door").hidden')) await p.tap("Tentar de novo"); await wait(500); if (await h.strip() !== "") { assert.equal(await h.value("#questions textarea"), "only once", "it stands there again"); await h.go(); } await wait(600); assert.equal(lines().length, had + 1); await until(async () => /Delete it: only once Respondida/.test(await h.text("#questions")), "answered");
    // the same words on purpose after another answer stands there: refused at first, as anything else is
    await until(async () => await h.strip() === "", "nothing waits"); await p.tap("Mudar a resposta"); await h.pick("Keep it"); await h.ready(); atPc("b", "again from the desk"); const now_ = lines().length; await p.tap("#save .act"); await until(async () => /Outra resposta foi salva/.test(await h.strip()), "refused"); await none(now_);
  });

  await t.test("letters that turn or hide are drawn nowhere, and what is saved and told to the agent is what stood there", async () => {
    const odd = { id: "q", title: "Do \u202eti eteled\u202c?", text: "a\u200bb\u2066c", options: [{ id: "a", name: "\u202eon\u202c" }, { id: "b", name: "\u2800" }, { id: "c", name: "N\u0430o" }] }; give(odd); await h.fresh(); assert.doesNotMatch(await js('document.querySelector("#home").textContent'), /\p{Cf}/u); await h.pick("on"); const seen = await js('[document.querySelector("#questions article h3").textContent, document.querySelector(".option[aria-pressed=true] .name").firstChild.textContent]'); assert.deepEqual(seen, [flat(odd.title), "on"]);
    const [l] = await h.save(), words = store.words("p", [l]); assert.equal(l.value.name, seen[1]); assert.ok(words.includes(JSON.stringify(seen[0])) && words.includes('"on" (option a)')); assert.doesNotMatch(words, /\p{Cf}/u);
  });

  await t.test("several answers are counted in every chapter, and go together or not at all", async () => {
    give({ ...Q, title: "Several?", options: AB }, { ...WHY, in: "a" }); await h.fresh(); await h.pick("Keep it"); await p.tap("#chapters button:nth-child(2)"); await until(async () => /And why/.test(await h.text("#chapter")), "the chapter"); assert.match(await h.strip(), /1 por salvar/, "it is counted in every chapter"); await h.write("so be it"); assert.match(await h.strip(), /2 por salvar/); await h.ready();
    const had = lines().length; atPc(null, "the desk knows why", "why"); await p.tap("#save .act"); await until(async () => /Outra resposta foi salva/.test(await h.strip()), "refused"); await none(had + 1, "nor the one that would do"); assert.equal(now().version === last(), false); await until(async () => /the desk knows why/.test(await h.text("#chapter")), "it is shown"); assert.deepEqual((await h.save()).map(l => [l.key, l.value?.name, l.text]), [["q", "Keep it", ""], ["why", undefined, "so be it"]]);
  });

  await t.test("a device with the right only to look has nothing to answer with, and a request of its own is refused", async () => {
    give({ ...Q, title: "Only look?" }); const r = await hand({}, { name: "Tablet", levels: ["read"] }), had = lines().length; assert.match(await r.text("#home"), /Ver 1 pergunta/); assert.match(await r.text("#questions"), /Only look\? It is two years old\. Keep it Nothing goes\..*Este aparelho só pode olhar/); assert.equal(await r.js('document.querySelectorAll("#questions textarea, #questions button, #questions [aria-pressed]").length'), 0);
    const send = x => x.js(`Promise.all([import("/gate.js"), import("/entry.js"), import("/state.js")]).then(([g, e, s]) => { const d = s.now.list.find(d => d.main); return g.api("GET", "/api/book/p/main/" + d.n).then(b => g.api("POST", "/api/choose", { ...s.ref(d), items: [{ question: "q", stood: e.stood(b.questions[0]), pick: "a", text: "", was: s.lastTo(d, "q")?.id ?? null }] })).then(() => "saved", e => e.code); })`);
    assert.equal(await send(r), "level"); await none(had); await h.fresh(); assert.equal(await send(h), "saved", "the same request from one that may"); assert.equal(lines().length, had + 1); await r.p.close();
  });

  await t.test("the session ends in the middle: nothing stays on the screen, nothing is saved, and the pick and the words come back with the person", async () => {
    for (const late of [false, true]) {
      give({ ...Q, title: `Secret plan ${late}?` }); await h.fresh(); await h.pick("Delete it"); await h.write("my secret words"); await h.ready(); const had = lines().length; if (late) { await h.net('async (u, o) => { if (/choose/.test(u)) { window.gone = true; await new Promise(y => { window.go = y; }); } return real(u, o); }'); await p.tap("#save .act"); await until(() => js("window.gone"), "on its way"); }
      m.gate.endAll(); if (late) await js("window.gone = false; window.go()"); await js('import("/state.js").then(s => s.load()).catch(() => {})'); await until(() => js('!document.querySelector("#door").hidden'), "the door"); assert.equal(await js("/Secret plan|secret words|Delete it/.test(document.body.textContent)"), false); await none(had); await h.net(); await until(async () => /O que você escolheu e não salvou continua aqui/.test(await h.text("#door")), "told");
      await h.enter(); await until(async () => /1 por salvar/.test(await h.strip()), "it waits still"); assert.deepEqual(await h.picked(), ["Delete it"]); assert.equal(await h.value("#questions textarea"), "my secret words"); assert.deepEqual((await h.save()).map(l => l.text), ["my secret words"]);
    }
  });

  await t.test("what arrives while the person writes takes neither the field nor a letter", async () => {
    give({ ...Q, title: "Typing?" }); await h.fresh(); await h.write("one two"); await js('window.field = document.activeElement; field.setSelectionRange(3, 3)'); store.note("p", "a word"); store.say("p", { kind: "comment", delivery: "main", version: last(), piece: "x", text: "from the desk" }); await h.load(); assert.equal(await js("document.activeElement === field"), true, "the same field"); for (const x of " and") await p.type(x); assert.equal(await h.value("#questions textarea"), "one and two");
    // when the fingers rest the page is drawn, and the place in the text is kept
    await until(() => js("!field.isConnected"), "drawn"); assert.deepEqual(await js("[document.activeElement.value, document.activeElement.selectionStart]"), ["one and two", 7]); await p.type("!"); assert.equal(await h.value("#questions textarea"), "one and! two"); assert.match(await h.strip(), /1 por salvar/); await h.throwAway(); assert.equal(await h.value("#questions textarea"), "", "and from the card");
  });

  await t.test("at 320 and 390, with the keyboard open and letters at 200 percent: card and strip are within reach, and nothing overlaps or slides", async () => {
    const box = q => js(`[...document.querySelectorAll(${JSON.stringify(q)})].filter(e => e.checkVisibility({ visibilityProperty: true })).map(e => { const r = e.getBoundingClientRect(), on = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, tall: r.height, hit: e.contains(on), y: r.top, wide: e.scrollWidth - e.clientWidth }; })`);
    for (const [w, tall, short] of [[320, 568, 250], [390, 844, 440]]) for (const letters of ["", "32px"]) {
      const at = `${w} ${letters}`; give({ ...Q, title: `Uma pergunta comprida sobre a responsabilidade ${w}${letters}?`, options: [{ ...AB[0], ours: true }, AB[1]] }); await h.size(w, tall, letters); await h.fresh(); await h.write("azul"); await h.size(w, short, letters); await js('document.activeElement.scrollIntoView({ block: "nearest" })'); await wait(100); await h.picture(`keyboard-${w}${letters}`);
      assert.equal(await js('document.activeElement.matches("#questions textarea")'), true, `${at}: still in the field`); assert.ok(await js('document.querySelector("#home").clientHeight') >= 90, `${at}: room to write, ${await js('document.querySelector("#home").clientHeight')}`); const [f] = await box("#questions textarea"); assert.ok(f.hit && f.wide <= 1, `${at}: the field ${JSON.stringify(f)}`); const l = await box("#save .row button"); assert.ok(l.length === 2 && l.every(a => a.in && a.hit && a.tall >= 40), `${at}: the strip ${JSON.stringify(l)}`);
      // an option under the open keyboard, and then the strip, each with one tap
      await h.pick("Keep it"); assert.deepEqual(await h.picked().then(l => l.map(x => x.split("\n")[0])), ["Keep it"], at); assert.equal(await js('document.querySelector("#home").scrollWidth <= document.querySelector("#home").clientWidth'), true, at); 
      assert.deepEqual((await h.save()).map(l => l.text), ["azul"], at); await h.size(w, tall, letters); await until(async () => /Respondida/.test(await h.text("#questions")), "answered"); const [c] = await box("#questions button"); assert.ok(c.tall >= 40, `${at}: Mudar`);
    } await h.size(390, 844);
  });

  await t.test("an answer that is too long is told with the limit, and the others are saved", async () => {
    give({ ...Q, title: "Long words?" }, { id: "brief", title: "And in short?" }); await h.fresh(); await h.write("y".repeat(8001)); await h.write("short", 1); const l = await h.save(); assert.deepEqual(l.map(x => [x.key, x.text]), [["brief", "short"]]); await until(async () => /O seu texto em “Long words\?” tem 8001 letras, e cabem 8000\. Ele não foi salvo/.test(await h.strip()), "it is told");
    await h.go(); await none(lines().length); assert.match(await h.strip(), /8001 letras.*1 por salvar/); assert.equal((await h.value("#questions textarea")).length, 8001, "whole"); await js('(e => { e.value = e.value.slice(1); e.dispatchEvent(new Event("input", { bubbles: true })); })(document.querySelector("#questions textarea"))'); assert.doesNotMatch(await h.strip(), /letras/); assert.deepEqual((await h.save()).map(x => x.text.length), [8000]);
  });

  await t.test("a page that comes while a finger is down waits until it is up", async () => {
    give({ ...Q, title: "Under a finger?" }); await h.fresh(); await h.net('async (u, o) => { if (/api.book/.test(u)) { window.asked = 1; await new Promise(y => { window.go = y; }); } return real(u, o); }'); await wait(400); give({ ...Q, title: "Drawn later?" }); m.changed(); await until(() => js("window.asked"), "the page is asked for");
    const touch = (type, touchPoints) => p.send("Input.dispatchTouchEvent", { type, touchPoints }); await touch("touchStart", [{ x: 5, y: 300 }]); await js("go()"); await wait(700); assert.match(await h.text("#questions"), /Under a finger/); await touch("touchEnd", []); await until(async () => /Drawn later/.test(await h.text("#questions")), "and then it is drawn"); await h.net();
  });

  await t.test("a page that is waited for comes also while the person taps again and again", async () => {
    give({ ...Q, title: "Impatient?" }); await h.fresh(); await h.net('async (u, o) => { if (/api.book/.test(u)) { window.asked = 1; await new Promise(y => { window.go = y; }); } return real(u, o); }'); await js("window.asked = 0"); await wait(400); give({ ...Q, title: "Come at last?" }); m.changed(); await until(() => js("window.asked"), "the page is asked for"); await js("go()");
    let seen = false; for (let i = 0; i < 25 && !seen; i++) { await p.press(5, 300); await wait(100); seen = /Come at last/.test(await h.text("#questions")); } assert.equal(seen, true); await h.net();
  });

  await t.test("a second project that arrives does not take the person away from what waits", async () => {
    give({ ...Q, title: "Still open?" }); await h.fresh(); await h.pick("Delete it"); await h.write("my words"); const at = path.join(root, "zeta"); fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(path.join(at, "index.html"), "<!doctype html><p>zeta"); store.deliver({ project: "zeta", id: "z", title: "Zeta", from: at }); m.changed(); try { await until(() => js('import("/state.js").then(s => s.now.list.some(d => d.project === "zeta"))'), "it is here"); await wait(500); assert.match(await h.strip(), /1 por salvar/); assert.equal(await h.value("#questions textarea"), "my words"); assert.deepEqual((await h.save()).map(l => l.text), ["my words"]); } finally { fs.rmSync(path.join(root, "vault", "zeta"), { recursive: true }); await h.load(); await js('import("/home.js").then(h => h.reset())'); }
  });

  await t.test("a card that is opened and not touched follows the answer that is given at the PC, and the one of before can be picked again", async () => {
    give({ ...Q, title: "Follow?" }); atPc("a"); await h.fresh(); await p.tap("Mudar a resposta"); await until(async () => (await h.picked())[0] === "Keep it", "open"); atPc("b"); await h.load(); await until(async () => (await h.picked())[0] === "Delete it", "what stands today"); assert.equal(await h.strip(), ""); await h.pick("Keep it"); assert.match(await h.strip(), /1 por salvar/); assert.equal((await h.save())[0].value.name, "Keep it");
  });

  await t.test("whatever arrives and whenever, what is saved is what stood on the cards, asked in those words by that version", async () => {
    // the client is only watched from outside: what stood on the cards when a press on the strip began
    give(Q, WHY); await h.fresh(); await js(`(() => { window.presses = []; addEventListener("pointerdown", e => { const b = e.target.closest?.("#save .act"); if (b) presses.push([...document.querySelectorAll("#questions article.question")].map(c => ({ asked: c.querySelector("h2, h3").textContent, given: c.querySelector('.option[aria-pressed="true"] .name')?.firstChild.textContent, text: (c.querySelector("textarea")?.value || "").trim() }))); }, true); })()`);
    const seed = Number(process.env.LUME_SEED) || 20261228; let r = seed, count = 0; const roll = n => { r = (Math.imul(r, 69069) + 1) >>> 0; return (r >>> 8) % n; }, end = Date.now() + (Number(process.env.LUME_SECONDS) || 25) * 1000, wrote = [], begun = lines().length, gone = new Set(), dropped = []; await h.net(`async (u, o) => { if (!/choose/.test(u)) return real(u, o); const k = Math.random(); await new Promise(y => setTimeout(y, k * 600)); const a = await real(u, o); if (k > .8) return new Response('{"error":"failed"}', { status: 500 }); return a; }`);
    const names = [["Keep it", "Delete it"], ["Delete it", "Keep it"], ["Yes", "No"]], there = async q => { const at = await p.where(q).catch(() => null); if (at) await p.press(at.x, at.y); return !!at; }, kept = () => js('import("/questions.js").then(() => [...document.querySelectorAll("#home textarea, #home .words")].map(e => e.value ?? e.textContent).join(" "))');
    while (Date.now() < end) {
      await wait(30 + roll(160)); const what = roll(20);
      if (what === 0) { give({ ...Q, title: ["What about the old data?", "Delete the old data?"][roll(2)], options: names[roll(3)].map((name, i) => ({ id: "ab"[i], name })) }, WHY); if (roll(2)) m.changed(); continue; } if (what === 1) { atPc(["a", "b"][roll(2)], `desk ${count++}`); if (roll(2)) m.changed(); continue; }
      if (what < 8) { if (await js('!!document.querySelector("#questions textarea")')) { const w = `w${count++}.`; await h.write(w, roll(2) && await js('document.querySelectorAll("#questions textarea").length') > 1 ? 1 : 0).catch(() => {}); if ((await kept()).includes(w)) wrote.push(w); } } else if (what < 13) await there(`#questions .option:nth-child(${1 + roll(2)})`); else if (what === 13) { if (await js('[...document.querySelectorAll("#questions button")].some(b => b.innerText === "Mudar a resposta")')) await p.tap("Mudar a resposta").catch(() => {}); } else if (what === 14 && !roll(3)) { gone.clear(); for (const w of wrote.splice(0)) if ((await kept()).includes(w)) dropped.push(w); else wrote.push(w); await there("#save .row button"); } else await there("#save .act");
    }
    await h.net(); await wait(1500); const mine = lines().slice(begun).filter(l => l.from), presses = await js("presses");
    for (const l of mine) { const q = store.book("p", "main", l.version).book.questions.find(q => q.id === l.key), o = q.options.find(o => o.id === l.value?.pick); assert.equal(o?.name, l.value?.name, `seed ${seed}`); assert.ok(presses.some(x => x.some(c => c.asked === q.title && c.text === l.text && c.given === o?.name)), `seed ${seed}: ${JSON.stringify([l, q.title, presses.slice(-3)])}`); }
    // the check itself sees a line that stood nowhere
    assert.equal(presses.some(x => x.some(c => c.text === "never written")), false); assert.ok(mine.length > 0, "it was saved now and then");
    await h.load(); await wait(300); const all = `${await kept()} ${lines().map(l => l.text).join(" ")}`; for (const w of wrote) if (!all.includes(w)) gone.add(w); t.diagnostic(`seed ${seed}: ${presses.length} presses, ${mine.length} lines, ${wrote.length} words`); assert.deepEqual([...gone], [], `seed ${seed}: no word is lost`);
  });

  await t.test("the main page goes away while words wait: they are told among the deliveries and can be copied", async () => {
    give({ ...Q, title: "Going?" }); await h.fresh(); await h.pick("Delete it"); await h.write("copy me"); fs.renameSync(path.join(root, "vault", "p", "main"), path.join(root, "gone")); m.changed(); await until(async () => /A página principal saiu da lista\. Nada foi salvo/.test(await h.note()), "it is told"); assert.equal(await h.strip(), ""); const t = await h.text(".strays"); assert.match(t, /para a pergunta “Going\?”\. Essa página não está mais na lista.*Você tinha marcado: “Delete it” copy me/); assert.equal(await js('getComputedStyle(document.querySelector(".strays .words")).userSelect'), "text"); await p.tap("Descartar"); await until(async () => !await h.text(".strays"), "thrown away"); assert.equal(await h.waits(), false);
  });

  assert.deepEqual(m.problems.map(String), []); assert.deepEqual(p.errors, []);
});
test.after(() => { ending(); return fs.promises.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {}); });
