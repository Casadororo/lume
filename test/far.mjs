// npm run far: the whole way from afar, once, in the real app: a phone and a laptop (a headless browser with a passkey that the browser
// plays) are let in through the real panel, look, choose, comment and answer, and are put out again. Exits 1 when something is wrong.
// BROWSER names a Chromium. SHOTS, if given, is a folder for pictures of what the phone and the laptop show, light and dark.
import { app, BrowserWindow } from "electron";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { browse, until, wait } from "./browser.mjs";

const { BROWSER, SHOTS } = process.env, here = path.dirname(fileURLToPath(import.meta.url));
if (!BROWSER) { console.error("far: BROWSER names no browser"); process.exit(1); }
const root = fs.mkdtempSync(path.join(os.tmpdir(), "lume-far-")), vault = path.join(root, "vault"), PORTS = [47694, 47695], PROJECT = "observatory";
Object.assign(process.env, { LUME_DATA: path.join(root, "data"), LUME_HOME: vault, LUME_QUIET: "1", LUME_GATE_PORTS: PORTS.join(",") });
const node = (file, ...args) => execFileSync(process.execPath, [path.join(here, "..", file), ...args], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, encoding: "utf8" });
node("demo/deliver.mjs", vault);
const { Store, sweep } = await import("../src/store.mjs"), store = new Store(vault), said = f => store.feedback(PROJECT).findLast(f);
const stop = setTimeout(() => { console.error("far: took too long"); app.exit(1); }, 400000);
const { standIn } = await import("./tailscale-mock.mjs"), tail = standIn(); app.on("lume:tailscale", (args, ms, done) => { tail.run(args, ms).then(done); }); // Tailscale is played: the one of this PC is never called
await import("../app/main.mjs");

let code = 1, browser;
const times = {}, timed = async (name, act, f, ms) => { const from = Date.now(); await act(); await until(f, name, ms); times[name] = Date.now() - from; };

// The window at the PC, pressed as a person would: by the words on its buttons.
function atPc(win) {
  const js = c => win.webContents.executeJavaScript(c), panel = "document.querySelector('#far')";
  const pc = {
    js, reads: t => until(() => js(`${panel}.textContent.includes(${JSON.stringify(t)})`), `the panel says ${t}`),
    press: t => until(() => js(`(b => !!b && (b.click(), true))([...${panel}.querySelectorAll("button, label")].find(b => b.textContent === ${JSON.stringify(t)}))`), `${t} in the panel`),
    open: () => js("farOpen()"),
    async on() {
      await pc.open(); if (await js(`!!document.querySelector("#far-go")`)) await pc.press("Ligar o acesso"); else { await js(`(i => { i.value = "localhost"; i.dispatchEvent(new Event("input")); })(document.querySelector("#far-host"))`); await pc.press("Ligar à mão"); }
      await pc.reads("Ligado só hoje"); return (await js("app.far()")).address;
    },
    allow: (name, say) => js(`(e => { e.value = ${JSON.stringify(say ? "say" : "read")}; e.dispatchEvent(new Event("change")); })([...${panel}.querySelectorAll(".devices li")].find(l => l.textContent.includes(${JSON.stringify(name)})).querySelector("select"))`),
    remove: name => js(`(async () => { const b = () => [...${panel}.querySelectorAll(".devices li")].find(l => l.textContent.includes(${JSON.stringify(name)})).querySelector("[id^=far-out]"); b().click(); b().click(); })()`),
  };
  return pc;
}

// A device: one tab with a passkey of its own.
async function device(size) {
  const page = await browser.page(size); await page.send("WebAuthn.enable");
  await page.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  const shows = t => page.eval(`document.body?.innerText.replace(/\\s+/g, " ").toLowerCase().includes(${JSON.stringify(t.toLowerCase())})`), frame = "document.querySelector('#stage iframe')";
  return Object.assign(page, {
    shows, sees: (t, ms) => until(() => shows(t), `the device shows "${t}"`, ms),
    async picture(name) {
      if (!SHOTS) return; await until(() => page.eval("[...document.images].every(i => i.complete)"), "the pictures").catch(() => {});
      for (const dark of [false, true]) { await page.look(dark); await wait(700); await page.shot(path.join(SHOTS, `${size.width}-${name}-${dark ? "dark" : "light"}.png`)); } await page.look(false);
    },
    async put(what, text) { await page.eval(`(e => { e.focus(); e.select(); })(document.querySelector(${JSON.stringify(what)}))`); await page.type(text); },
    // a press on something inside the delivered page, where it stands on the screen
    async within(what) {
      const at = await until(async () => page.inside(`(e => { if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })(document.querySelector(${JSON.stringify(what)}))`, `!!document.querySelector(${JSON.stringify(what)})`), `${what} in the page`);
      const f = await page.eval(`(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / e.clientWidth }; })(${frame})`); await wait(150); await page.press(f.x + at.x * f.k, f.y + at.y * f.k);
    },
    signIn: async () => { await page.tap("Entrar"); await until(() => page.eval(`!document.querySelector("#app").hidden && document.querySelector("#home").childElementCount > 0`), "the list"); },
    // what is left on the screen and in the document of what was shown
    empty: () => page.eval(`document.querySelector("#app").hidden && document.querySelector("#room").hidden && !document.querySelector("iframe") && !/observatory|comet|telescope|poster/i.test(document.body.textContent) && ![...document.images].some(i => i.src.startsWith("blob:"))`),
  });
}

// Pairing, on both sides at once.
async function letIn(pc, page, address, name, say) {
  await page.go(address); await page.sees("Digite o código"); await page.picture("1-pair");
  await pc.open(); await pc.press(say ? "Olhar, comentar e responder" : "Só olhar"); await pc.press((await pc.js("app.far()")).devices.length ? "Conectar outro celular" : "Conectar um celular"); await pc.reads("Digite lá este código");
  await page.tap("Mudar o nome"); await page.put("#door [name=name]", name); await page.put("#door [name=code]", (await pc.js("app.far()")).pairing.code); await page.tap("Continuar");
  await pc.reads(`É este aparelho? “${name}”`); await page.sees("Confira no PC"); await page.picture("2-words");
  assert.equal((await page.eval("document.querySelector('.six').innerText")).replace(/\D/g, ""), (await pc.js("app.far()")).pairing.words, "the same six digits on both");
  await wait(500); await pc.press("Sim, é este"); await page.sees("Quase pronto"); await page.picture("3-passkey"); await page.tap("Usar digital ou rosto"); await until(() => page.eval(`!document.querySelector("#app").hidden && document.querySelector("#home").childElementCount > 0`), "the list, with no other press"); await pc.reads(`“${name}” está pronto`); await pc.press("Concluir"); assert.equal(await pc.js("document.querySelector('#far').open"), false, "done is done"); await pc.open(); await pc.reads("Aparelhos autorizados"); assert.equal(await pc.js("document.querySelector('#far').textContent.includes('Ele já pode entrar')"), false, "and it is not told again");
}

(async () => { try {
  await app.whenReady(); const win = await until(() => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith("lume:")), "the window"), pc = atPc(win);
  await until(() => pc.js("all.length === 7 && all.every(d => d.main || d.cover || d.drawn)"), "the pictures of the list", 60000);
  browser = await browse(path.join(root, "profile"), "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1");
  const address = await pc.on(), phone = await device({ width: 390, height: 844 });
  await letIn(pc, phone, address, "Celular", true); await phone.sees("Three posters"); await phone.picture("5-list");

  // a page with a choice: it waits outside the page, and only what is saved is said
  await phone.tap("Abrir"); await phone.within("[data-value=tail]"); await phone.sees("1 por salvar"); assert.equal(said(l => l.from), undefined, "nothing is said yet");
  await phone.within("[data-value=change]"); await phone.tap("Fechar"); await wait(300); await phone.within("[data-value=matte]"); /* while they write the page is not pressed */ await phone.sees("2 por salvar"); await phone.picture("6-choice");
  await phone.sees("Almost, but change something"); assert.ok(await phone.shows("Which poster goes up?")); await phone.tap("Escrever"); await phone.put("#pen textarea", "The comet a little lower"); await phone.picture("6-field"); assert.equal(said(l => l.from), undefined, "nothing is saved by itself");
  await until(() => phone.eval("!document.querySelector('#save .act').disabled"), "it can be pressed"); await phone.tap("Salvar");
  const poster = await until(() => said(l => l.key === "poster"), "the answers"); assert.deepEqual([poster.value, poster.text, poster.from], ["change", "The comet a little lower", "Celular"]); assert.equal(said(l => l.key === "paper").choice, "Matte, 200 g");

  // a comment on the whole, and one at a point
  await until(() => phone.eval("document.querySelector('#save').hidden"), "the strip goes"); await phone.tap("Comentários"); await phone.put("#talk textarea", "Gostei de todos, mas o primeiro grita"); await phone.tap("Comentar"); await until(() => said(l => l.kind === "comment" && l.text.startsWith("Gostei")), "the comment");
  await phone.tap("Apontar"); await phone.sees("Toque no ponto da página"); const spot = await phone.eval("(r => ({ x: r.x + r.width / 2, y: r.y + 60 }))(document.querySelector('#stage').getBoundingClientRect())"); await phone.press(spot.x, spot.y);
  await until(() => phone.eval("!!document.querySelector('#talk .spot')"), "the point"); await phone.put("#talk textarea", "Este título está grande"); await phone.picture("7-point"); await phone.tap("Comentar"); const at = await until(() => said(l => l.where), "the comment at a point"); assert.equal(at.from, "Celular"); assert.ok(at.where.width > 390 && at.where.near, "a place in the page, and the words about it");
  await phone.tap("Comentários"); await phone.sees("Este título está grande"); await phone.picture("8-comments"); await phone.tap("Fechar os comentários"); await phone.tap("Voltar"); await until(() => phone.eval("!document.querySelector('#app').hidden"), "the list again");

  // what the agent delivers and says meanwhile comes by itself
  const from = path.join(root, "fresh"); fs.mkdirSync(from); fs.writeFileSync(path.join(from, "index.html"), "<!doctype html><title>x</title><body style='background:#7a2f1d;color:#fff;font:700 60px sans-serif;padding:60px'>The lamp by the stairs");
  await timed("a delivery appears", () => store.deliver({ project: PROJECT, id: "lamp", title: "The lamp by the stairs", text: "It arrived while you were looking.", from }), () => phone.shows("The lamp by the stairs"));
  const bell = () => phone.eval("+(document.querySelector('.bell .count')?.textContent || 0)"), before = await bell(); store.note(PROJECT, "The printer closes at six today", "posters"); await until(async () => await bell() === before + 1, "one notice more"); await phone.tap(".bell"); await phone.sees("The printer closes at six today"); await wait(300); await phone.picture("9-notices"); await phone.tap("Fechar");

  // the main page: a question is answered there, and a word is said on a piece
  await phone.tap("Principal"); await phone.sees("What does a child pay?"); await phone.picture("10-main"); await phone.eval("document.querySelector('.question').scrollIntoView()"); await phone.picture("11-question");
  await phone.tap("Nothing until twelve"); await phone.sees("1 por salvar"); await phone.put(".question textarea", "Vamos tentar um mês"); await wait(200); await phone.picture("11-waits"); assert.ok(!said(l => l.kind === "choice"), "nothing is said yet");
  await until(() => phone.eval("!document.querySelector('#save .act').disabled"), "it can be pressed"); await phone.tap("Salvar"); const price = await until(() => said(l => l.kind === "choice"), "the answer"); assert.deepEqual([price.key, price.value, price.text, price.from], ["price", { pick: "free", name: "Nothing until twelve" }, "Vamos tentar um mês", "Celular"]); await phone.sees("ainda não lida");
  await until(() => pc.js(`JSON.stringify(said).includes("Vamos tentar um mês")`), "the window at the PC has it");
  await phone.tap("The house"); await phone.sees("The front door"); await phone.picture("12-chapter");
  // the page is drawn once more when the PC heard that it was seen: a press in that moment would meet no button
  await until(() => phone.eval(`import("/state.js").then(s => s.now.list.every(d => !d.main || !d.later))`), "it was seen"); await phone.tap("Comentar"); await until(() => phone.eval("!!document.querySelector('.item textarea')"), "a field"); await phone.put(".item textarea", "A luz ficou ótima"); await phone.tap(".item .talk .act"); await until(() => said(l => l.piece), "the word on a piece");
  // all of it, as the agent reads it
  const words = node("src/cli.mjs", "feedback", "--project", PROJECT); for (const t of ["The comet a little lower", "Matte, 200 g", "Gostei de todos", "Este título está grande", "Vamos tentar um mês", "A luz ficou ótima"]) assert.ok(words.includes(t), `lume feedback tells ${t}`); assert.equal(words.match(/sent from the device "Celular"/g).length, 6);

  // a laptop that may only look has nothing to write with
  const laptop = await device({ width: 1280, height: 800, scale: 1 }); await letIn(pc, laptop, address, "Notebook", false); await laptop.sees("The lamp by the stairs"); await laptop.picture("5-list");
  const writes = () => laptop.eval("[...document.querySelectorAll('textarea, button')].filter(e => e.checkVisibility() && (e.matches('textarea') || /^(Comentar|Apontar|Responder|Salvar|Mudar)/.test(e.innerText))).length"), count = store.lines(PROJECT).length;
  await laptop.tap("Three posters"); await laptop.within("[data-value=tail]"); await laptop.sees("Este aparelho só pode olhar"); assert.equal(await laptop.eval("document.querySelector('#save').hidden"), true); assert.equal(await writes(), 0, "beside a page"); await laptop.picture("6-only-looks"); await laptop.tap("Voltar");
  await laptop.tap("Principal"); await laptop.sees("What does a child pay?"); assert.equal(await writes(), 0, "in the main page"); await laptop.picture("10-main"); await laptop.tap("The house"); await laptop.sees("The front door"); assert.equal(await writes(), 0, "in a chapter"); assert.equal(store.lines(PROJECT).length, count, "it said nothing");
  // allowed more at the PC, it has it after signing in again
  await pc.allow("Notebook", true); await laptop.tap("Páginas"); await laptop.tap("Este aparelho"); await laptop.tap("Sair"); await laptop.sees("Entrar no Lume"); await laptop.signIn(); await laptop.tap("Three posters"); await laptop.within("[data-value=dome]"); await laptop.sees("por salvar"); await laptop.picture("7-choice");

  // left alone for days, with the timer asleep: everything stands there as it was. Closed and opened again it comes back by itself, without a finger, and what was typed with it
  const typed = what => phone.eval(`document.querySelector(${JSON.stringify(what)})?.value || ""`);
  await phone.tap("Comentar"); await until(() => phone.eval("!!document.querySelector('.item textarea')"), "a field"); await phone.put(".item textarea", "Pela metade");
  await phone.eval(`(() => { const real = Date.now; let shift = 0, cover = false; Date.now = () => real() + shift; Object.defineProperty(document, "hidden", { get: () => cover });
    window.away = minutes => { cover = true; document.dispatchEvent(new Event("visibilitychange")); shift += minutes * 60000; cover = false; document.dispatchEvent(new Event("visibilitychange")); }; })()`);
  await phone.eval("away(4)"); assert.equal(await phone.empty(), false); assert.equal(await typed(".item textarea"), "Pela metade");
  await phone.eval("away(3 * 24 * 60)"); assert.equal(await phone.empty(), false, "still there after three days"); assert.equal(await typed(".item textarea"), "Pela metade"); await wait(6000); assert.equal(await phone.empty(), false, "also after the timer looked");
  await phone.send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const real = fetch; window.dead = false; window.fetch = async (at, how) => { if (dead) return new Promise(() => {}); const r = await real(at, how);
    return at === "/gate/stream" && r.ok ? new Response(r.body.pipeThrough(new TransformStream({ transform(c, to) { if (!dead) to.enqueue(c); } }))) : r; }; })()` });
  await phone.eval("location.reload()").catch(() => {}); await until(async () => !(await phone.empty()), "there again without a press"); await phone.tap("Principal"); await phone.tap("The house"); await phone.sees("The front door"); await until(async () => await typed(".item textarea") === "Pela metade", "the words too");
  // the network goes without a word: nothing fails and nothing comes, also not on the stream that is open. Empty after a minute, and the choice and the words come back with the person
  await phone.tap("Páginas"); await phone.tap("Three posters"); await phone.within("[data-value=orbit]"); await phone.sees("1 por salvar"); await phone.tap("Comentários"); await phone.put("#talk textarea", "Ainda por dizer");
  await timed("a dead network empties the phone", () => phone.eval("dead = true"), () => phone.empty(), 80000); assert.equal(await phone.shows("Ainda por dizer"), false); await phone.eval("dead = false");
  await phone.sees("1 por salvar", 30000).catch(async e => { console.error(await phone.eval("import('/gate.js').then(g => g.state + ' | ' + document.body.className + ' | ' + document.body.innerText.slice(0, 600))")); throw e; }); assert.equal(await typed("#talk textarea"), "Ainda por dizer"); assert.equal(said(l => l.text === "Ainda por dizer" || l.text === "Pela metade"), undefined);
  await until(() => phone.eval("!document.querySelector('#save .act').disabled"), "it can be pressed"); await phone.tap("Descartar"); await phone.tap("Voltar"); await until(() => phone.eval("!document.querySelector('#app').hidden"), "the list");

  // off at the PC: both are empty at once, and nothing answers any more
  await phone.tap("Páginas"); await phone.tap("The lamp by the stairs"); await until(() => phone.eval("!!document.querySelector('#stage iframe')"), "a page is open"); assert.equal(await phone.empty(), false);
  await timed("off empties the phone", () => pc.press("Desligar agora"), () => phone.empty()); await until(() => laptop.empty(), "the laptop is empty"); await phone.sees("O PC não responde"); await phone.picture("13-off"); await laptop.sees("O PC não responde");
  // on again: the same devices, without pairing; then one is removed, and the other stays
  assert.equal(await pc.on(), address); for (const d of [phone, laptop]) { await d.sees("A sessão terminou", 20000); if (d === phone) await phone.picture("14-over"); await d.signIn().catch(async e => { if (!(await d.eval("document.body.classList.contains('in')"))) throw e; }); }
  await pc.reads("aberto agora"); await timed("removal empties the phone", () => pc.remove("Celular"), () => phone.empty()); await phone.sees("Entrar"); await phone.tap("Entrar"); await phone.sees("O PC não aceitou este aparelho"); await phone.sees("Conectar de novo"); await phone.picture("15-removed"); await phone.tap("Conectar de novo"); await phone.sees("Digite o código"); assert.equal(await laptop.empty(), false, "the laptop stays in");
  assert.deepEqual((await pc.js("app.far()")).devices.map(d => d.name), ["Notebook"]); assert.deepEqual([phone.errors, laptop.errors, phone.windows, laptop.windows], [[], [], [], []]);
  code = 0; console.log(`far: ok (${Object.entries(times).map(([k, v]) => `${k}: ${v} ms`).join(", ")})`);
} catch (e) {
  console.error("far:", e);
} finally {
  clearTimeout(stop); await browser?.close().catch(() => {}); process.on("exit", () => sweep(root)); app.exit(code);
} })();
