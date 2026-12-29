// Lume on the home screen of a phone: what a browser asks for to put it there, what an iPhone is told before it is let in, and that nothing moves under a
// finger or passes for new when it is old. What only a real phone shows is not in here. BROWSER, LUME_TEST and SHOTS as in questions.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Store } from "../src/store.mjs";
import { browse, ending, limit, signIn, until, wait } from "./browser.mjs";
import { start } from "./remote-mock.mjs";

const { BROWSER, LUME_TEST, SHOTS } = process.env, root = fs.mkdtempSync(path.join(os.tmpdir(), "lume-home-")), store = new Store(path.join(root, "vault")), from = path.join(root, "one");
const give = (id, title) => { fs.mkdirSync(from, { recursive: true }); fs.writeFileSync(path.join(from, "index.html"), `<!doctype html><title>${title}</title><p>${title}`); return store.deliver({ project: "p", id, title, from }); };

limit(240000);
test("on the home screen", { skip: !BROWSER && "BROWSER names no browser", timeout: 120000 }, async t => {
  give("one", "First"); const m = await start({ root, store, yes: 50 }), b = await browse(path.join(LUME_TEST || root, "home")); t.after(async () => { await b.close(); await m.gate.close(); }); const { origin, pages: pagesOrigin } = m;

  await t.test("the manifest and the icons are public, whole, and say nothing of the PC, the person or what is delivered; the port of the pages has none", async () => {
    const p = await b.page(); await p.go(origin); await until(() => p.eval('!!document.querySelector("#door form")'), "the door"); const got = await p.send("Page.getAppManifest"); assert.deepEqual(got.errors, []); assert.equal(got.url, `${origin}/app.webmanifest`);
    const all = JSON.parse(got.data); assert.deepEqual([all.name, all.short_name, all.start_url, all.scope, all.display], ["Lume", "Lume", "/", "/", "standalone"]); assert.doesNotMatch(got.data, /localhost|ts\.net|https?:|\?/); assert.ok(!got.data.toLowerCase().includes(os.hostname().toLowerCase()));
    const sizes = await p.eval(`Promise.all(${JSON.stringify([...all.icons.map(i => i.src), "/home-180.png"])}.map(async s => { const i = new Image(); i.src = s; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext("2d"); g.drawImage(i, 0, 0); return [s, i.width, i.height, g.getImageData(0, 0, 1, 1).data[3]]; }))`); assert.deepEqual(sizes, [["/home-192.png", 192, 192, 255], ["/home-512.png", 512, 512, 255], ["/home-180.png", 180, 180, 255]], "whole to the corner: a phone rounds them itself");
    assert.equal(await p.eval('document.querySelector("link[rel=apple-touch-icon]").href'), `${origin}/home-180.png`); assert.equal(await p.eval("navigator.serviceWorker?.getRegistrations().then(l => l.length)"), 0, "nothing keeps the pages on the phone"); assert.equal(await p.eval("caches.keys().then(l => l.length)"), 0);
    assert.ok(pagesOrigin && pagesOrigin !== origin); for (const f of ["/app.webmanifest", "/home-192.png", "/"]) { const r = await fetch(pagesOrigin + f); assert.notEqual(r.status, 200, f); assert.doesNotMatch(await r.text(), /manifest|Lume/i); } assert.deepEqual(p.errors, []); await p.close();
  });

  await t.test("a phone in its browser is sent to the icon first and may go on without; from the icon, and on a computer, the code is asked at once", async () => {
    const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1", ANDROID = "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36";
    const seen = async (standalone, agent, icon = false) => { const p = await b.page({ width: 320, height: 568, scale: 1 }); await p.send("Emulation.setUserAgentOverride", { userAgent: agent }); await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `${standalone === undefined ? "" : `Object.defineProperty(Navigator.prototype, "standalone", { get: () => ${standalone} });`} ${icon ? "const real = matchMedia; window.matchMedia = q => (/standalone/.test(q) ? { matches: true } : real(q));" : ""}` }); await p.go(origin);
      await until(() => p.eval('!!document.querySelector("#door .sign")'), "the door"); await wait(400); const text = await p.eval('document.querySelector("#door").innerText'), field = 'document.querySelector("#door [name=code]")', code = await p.eval(`!!${field}`); if (SHOTS && standalone === false && !/CriOS/.test(agent)) await p.shot(path.join(SHOTS, "safari-320.png")); assert.equal(await p.eval('document.querySelector("#door").scrollWidth <= innerWidth'), true);
      if (!code) { await p.tap("Continuar sem instalar"); await until(() => p.eval(`!!${field}`), "the code"); } assert.deepEqual(p.errors, []); await p.close(); return code ? "code" : /Adicionar à Tela de Início/.test(text) ? "iphone" : /Instale o Lume/.test(text) ? "android" : text; };
    assert.equal(await seen(false, IOS), "iphone"); assert.equal(await seen(true, IOS), "code", "in the app"); assert.equal(await seen(false, IOS.replace("Version/18.5", "CriOS/140.0")), "code"); assert.equal(await seen(undefined, ANDROID), "android"); assert.equal(await seen(undefined, ANDROID, true), "code", "in the app"); assert.equal(await seen(undefined, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36"), "code");
  });

  await t.test("eight digits go on by themselves, also pasted with other signs; a refused code leaves the field empty for the next one", async () => {
    const p = await b.page({ scale: 1 }); await p.go(origin); const field = 'document.querySelector("#door [name=code]")', type = async x => { await p.eval(`${field}.focus()`); await p.type(x); }; await until(() => p.eval(`!!${field} && document.activeElement === ${field}`), "the field has the focus"); const real = m.code(), wrong = real === "00000000" ? "00000001" : "00000000";
    await type("0000 00"); await wait(200); assert.equal(await p.eval(`${field}.value`), "0000 00", "six stay where they are"); await p.eval(`${field}.select()`); await p.type(wrong); await until(() => p.eval('/está agora no PC/.test(document.querySelector("#door .wrong").textContent)'), "refused"); assert.equal(await p.eval(`${field}.value`), "");
    await type(` ${real.slice(0, 4)}-${real.slice(4)} `); await until(() => p.eval('/Quase pronto/.test(document.querySelector("#door").textContent)'), "it went on, with no button"); assert.deepEqual(p.errors, []); await p.close();
  });

  await t.test("nothing moves under a finger, and what stands there after a sleep is not called new until the PC has answered", async () => {
    const p = await b.page({ scale: 1 }); await signIn(p, m); const has = t => p.eval(`document.querySelector("#home").innerText.includes(${JSON.stringify(t)})`), at = { x: 200, y: 500 }, touch = (type, touchPoints) => p.send("Input.dispatchTouchEvent", { type, touchPoints });
    await touch("touchStart", [at]); give("two", "Second"); m.changed(); await wait(1200); assert.equal(await has("Second"), false, "the finger lies there"); await touch("touchEnd", []); await until(() => has("Second"), "and then it is drawn"); give("three", "Third"); m.changed(); await until(() => has("Third"), "with no finger at once");
    const note = () => p.eval('document.querySelector("#note").hidden ? "" : document.querySelector("#note").textContent'), sleep = ms => p.eval(`(async () => { const say = h => { Object.defineProperty(document, "hidden", { configurable: true, get: () => h }); document.dispatchEvent(new Event("visibilitychange")); }, real = Date.now; say(true); Date.now = () => real() + ${ms}; say(false); Date.now = real; })()`);
    await p.eval("window.real ||= fetch; window.fetch = async (...x) => { await new Promise(y => { window.go = y; }); return real(...x); }"); await sleep(60000); await until(async () => /O que está na tela pode estar desatualizado/.test(await note()), "it is told"); await p.eval("window.fetch = real; go()"); await until(async () => await note() === "", "and goes when the PC has answered"); assert.deepEqual(p.errors, []); await p.close();
  });

  await t.test("the field in which a comment is written stays the same one when something arrives, and when it was sent", async () => {
    const p = await b.page({ scale: 1 }); await signIn(p, m); await p.eval('Promise.all([import("/room.js"), import("/state.js")]).then(([r, s]) => r.enter(s.now.list.find(d => d.id === "one")))'); await p.tap("Comentários"); await wait(300); await p.tap("#talk textarea"); await p.type("half"); await p.eval('window.field = document.querySelector("#talk textarea"); 0');
    store.say("p", { kind: "comment", delivery: "one", version: 1, text: "from the desk" }); m.changed(); await until(() => p.eval('/from the desk/.test(document.querySelector("#talk").innerText)'), "it arrives"); assert.equal(await p.eval("field.isConnected && document.activeElement === field"), true, "the field and the keyboard stay"); await p.type(" and whole"); assert.equal(await p.eval("field.value"), "half and whole");
    await p.tap("Comentar"); await until(() => store.lines("p").some(l => l.text === "half and whole"), "said"); await until(() => p.eval('document.querySelector("#talk textarea")?.value === ""'), "an empty field"); await until(() => p.eval('/half and whole/.test(document.querySelector("#talk ol")?.textContent)'), "it stands in the list"); assert.deepEqual(p.errors, []); await p.close();
  });

  await t.test("a delivery that is left while the network goes takes the person to the list, not out of Lume, and one opened right after stays open", async () => {
    const p = await b.page({ scale: 1 }); await signIn(p, m); const enter = 'r.enter(s.now.list.find(d => d.id === "one"))', both = c => p.eval(`Promise.all([import("/room.js"), import("/state.js")]).then(async ([r, s]) => { ${c} })`), open = () => p.eval('document.body.classList.contains("in")');
    await both(`await ${enter}`); await wait(300); await both('r.leave(); await 0; document.body.classList.add("away"); await 0; document.body.classList.remove("away"); await 0;'); await wait(500); assert.equal(await p.eval("location.origin"), origin, "still Lume"); assert.equal(await open(), false); await until(() => p.eval('!document.querySelector("#app").hidden'), "the list");
    await both(`await ${enter}`); await wait(300); await both(`r.leave(); await 0; ${enter};`); await wait(900); assert.equal(await open(), true, "it stays open"); await p.eval("history.back()"); await until(async () => !await open(), "the way back of the phone"); assert.equal(await p.eval("location.origin"), origin); assert.deepEqual(p.errors, []); await p.close();
  });

  await t.test("another version opened while the field keeps the focus: each has its own words, and what is sent is what stands there", async () => {
    const p = await b.page({ scale: 1 }); await signIn(p, m); assert.equal(give("one", "First, once more").n, 2); await p.eval('import("/state.js").then(s => s.load())'); const open = n => p.eval(`Promise.all([import("/room.js"), import("/state.js")]).then(([r, s]) => r.enter(s.now.list.find(d => d.id === "one"), ${n}))`), field = () => p.eval('document.querySelector("#talk textarea").value'), focus = () => p.eval('document.querySelector("#talk").classList.add("up"); document.querySelector("#talk textarea").focus()');
    await open(1); await wait(500); await focus(); await p.type("ONE"); await open(2); await wait(500); assert.equal(await field(), "", "the other version begins empty"); await focus(); await p.type("TWO"); await p.eval('document.querySelector("#bar .older button").click()'); await wait(700); assert.equal(await field(), "ONE", "the words of this one"); await focus(); await p.tap("Comentar"); await until(() => store.lines("p").some(l => l.text === "ONE" && l.version === 1), "sent"); assert.ok(!store.lines("p").some(l => l.text === "TWO"));
    // a field that says something else than what is remembered: what the person sees goes
    await open(2); await wait(500); assert.equal(await field(), "TWO"); await p.eval('document.querySelector("#talk textarea").value = "SEEN"; document.querySelector("#talk .write .act").click()'); await until(() => store.lines("p").some(l => l.text === "SEEN" && l.version === 2), "what stood there"); assert.deepEqual(p.errors, []); await p.close();
  });

  await t.test("after a sleep a PC that refuses the list does not take away that the screen may be old; only the list does", async () => {
    const p = await b.page({ scale: 1 }); await signIn(p, m); await wait(500); const note = () => p.eval('document.querySelector("#note").hidden ? "" : document.querySelector("#note").textContent');
    await p.eval('window.real = fetch; window.fetch = async (u, o) => (/api.all/.test(u) ? new Response(JSON.stringify({ error: "wait" }), { status: 429, headers: { "content-type": "application/json" } }) : real(u, o)); 0'); await p.eval('(async () => { const say = h => { Object.defineProperty(document, "hidden", { configurable: true, get: () => h }); document.dispatchEvent(new Event("visibilitychange")); }, now = Date.now; say(true); Date.now = () => now() + 60000; say(false); Date.now = now; })()');
    await wait(1500); assert.match(await note(), /pode estar desatualizado/); await p.eval("window.fetch = real; 0"); await until(async () => await note() === "", "asked again, and it came", 12000); assert.deepEqual(p.errors, []); await p.close();
  });
});
test.after(() => { ending(); return fs.promises.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {}); });
