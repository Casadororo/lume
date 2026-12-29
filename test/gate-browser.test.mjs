// The whole way in a real browser, with a passkey that the browser itself plays. It needs a Chromium and a folder
// for its profile: BROWSER=<chrome-headless-shell> GATE_PROFILE=<folder> node --test test/gate-browser.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { setUp, until } from "./gate-kit.mjs";

const { BROWSER, GATE_PROFILE } = process.env;
const PAGE = `<!doctype html><meta charset="utf-8"><script>
  const out = {};
  const tried = async (name, run) => { try { out[name] = await run(); } catch (e) { out[name] = "closed " + e.name; } };
  (async () => {
    await tried("parent", () => parent.document.title);
    await tried("storage", () => localStorage.length);
    await tried("api", async () => (await fetch(SHELL + "/gate/here")).status);
    await tried("own", async () => (await fetch("data.txt")).text());
    await tried("module", async () => (await import("./m.js")).default);
    await tried("rtc", async () => {
      const pc = new RTCPeerConnection({ iceServers: [] }), found = [];
      pc.onicecandidate = e => e.candidate && found.push(e.candidate.candidate);
      pc.createDataChannel("x");
      await pc.setLocalDescription();
      await new Promise(done => setTimeout(done, 1500));
      return "candidates " + found.length;
    });
    out.origin = origin;
    parent.postMessage(out, "*");
  })();
</script>`;

test("in the browser: pair, passkey, sign in, call, bound proof, removal", {
  skip: BROWSER && GATE_PROFILE ? false : "BROWSER and GATE_PROFILE are not given", timeout: 200_000,
}, async t => {
  const kit = await setUp(t, {}, gate => {
    gate.files({
      "/": { type: "text/html; charset=utf-8", body: "<!doctype html><title>shell</title><script type=module src=/app.js></script>" },
      "/app.js": { body: "import * as gate from '/gate.js'; globalThis.gate = gate; globalThis.seen = []; globalThis.asked = [];"
        + "gate.onState((s, i) => seen.push([s, i]));"
        + "globalThis.err = p => p.then(() => 'fine', e => e.code);"
        + "globalThis.ready = gate.start({ app: 'lume', ask: a => { asked.push(a); return globalThis.yes !== false; } });" },
    });
    gate.pages({ port: 0, serve: ({ path: at }) => ({
      "": { type: "text/html", body: PAGE.replace("SHELL", JSON.stringify(gate.state().origin)) },
      "data.txt": { type: "text/plain", body: "mine" }, "m.js": { type: "text/javascript", body: "export default 'module'" },
    })[at] ?? null });
    gate.route("POST", "/api/open", { level: "read" }, ctx => ctx.openPage({}));
  });
  const { gate } = kit, { origin } = gate.state(), browser = await openBrowser(t), { run, send } = browser;
  await send("WebAuthn.enable");
  const { authenticatorId } = await send("WebAuthn.addVirtualAuthenticator", { options: {
    protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true,
    isUserVerified: true, automaticPresenceSimulation: true,
  } });
  const visit = async () => {
    await send("Page.navigate", { url: `${origin}/` });
    await until(() => run("Boolean(globalThis.ready)").catch(() => false), 10_000);
    await run("ready");
  };
  await visit();
  assert.equal(await run("gate.state"), "new");

  // Pairing: the words on both screens are the same, and nothing happens before the click.
  assert.equal(await run("err(gate.pair('00000000', 'Phone'))"), "no");
  const { code } = gate.pair({ levels: ["read", "say", "decide"] });
  await run(`globalThis.pairing = err(gate.pair('${code}', 'Phone')); null`);
  await until(() => kit.asked.length);
  await until(async () => await run("gate.state") === "waiting");
  assert.equal(await run("seen.at(-1)[1].words"), kit.asked[0].words);
  assert.equal(await run("err(gate.enrol())"), "no");
  gate.answer(kit.asked[0].id, true);
  assert.equal(await run("pairing"), "fine");
  assert.equal(await run("gate.state"), "enrol");
  assert.equal(await run("err(gate.enrol())"), "fine");
  assert.equal(await run("gate.state"), "out");
  assert.equal((await send("WebAuthn.getCredentials", { authenticatorId })).credentials.length, 1);

  // Signing in, and what the app asks.
  assert.equal(await run("err(gate.api('GET', '/api/all'))"), "out");
  assert.equal(await run("err(gate.signIn())"), "fine");
  assert.deepEqual(await run("seen.at(-1)"), ["in", { levels: ["read", "say", "decide"], name: "Phone" }]);
  assert.deepEqual(await run("gate.api('GET', '/api/all')"), { all: true });
  assert.deepEqual(await run("gate.api('POST', '/api/say', { text: 'olá' })"), { said: "olá", by: "Phone" });
  assert.equal(await run("gate.blob('/api/picture').then(b => b.text())"), "abc");
  assert.equal(await run("err(gate.api('GET', '/api/none'))"), "missing");
  await run("globalThis.got = []; globalThis.halt = gate.stream((what, data) => got.push([what, data])); null");
  await until(() => run("got.length"));
  gate.push("changed", { n: 1 }, { level: "read" });
  await until(async () => await run("got.length") === 2);
  assert.deepEqual(await run("got"), [["open", null], ["changed", { n: 1 }]]);

  // The fresh proof: shown first, refused by the person, refused without a finger, then given.
  const decide = "gate.api('POST', '/api/decide', { card: 'é 7' })";
  assert.deepEqual(await run(decide), { done: true });
  assert.deepEqual(await run("asked"), [{ method: "POST", path: "/api/decide", what: "card é 7" }]);
  assert.equal(await run(`yes = false; err(${decide}).finally(() => { yes = true; })`), "cancelled");
  await send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: false });
  assert.equal(await run(`err(${decide})`), "cancelled");
  await send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: true });
  assert.deepEqual(await run(decide), { done: true });

  // A page of a stranger inside the shell.
  const { src } = await run("gate.api('POST', '/api/open', {})");
  const told = await run(`new Promise(done => {
    addEventListener("message", e => done({ from: e.origin, ...e.data }));
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts allow-forms allow-pointer-lock");
    frame.src = ${JSON.stringify(src)};
    document.body.append(frame);
  })`);
  t.diagnostic(`WebRTC inside a page: ${told.rtc}`);
  assert.equal(told.from, "null");
  assert.equal(told.origin, "null");
  for (const what of ["parent", "storage", "api"]) assert.match(told[what], /^closed /, what);
  assert.equal(told.own, "mine");
  assert.equal(told.module, "module");

  // Nothing stays that opens anything, and the key cannot be taken out.
  const kept = await run(`new Promise(done => {
    const opening = indexedDB.open("gate");
    opening.onsuccess = () => {
      const ask = opening.result.transaction("kept").objectStore("kept").get("device");
      ask.onsuccess = async () => {
        const { key, ...rest } = ask.result;
        const out = await crypto.subtle.exportKey("pkcs8", key).then(() => "out", e => e.name);
        opening.result.close();
        done({ out, extractable: key.extractable, names: Object.keys(rest).sort(), cookie: document.cookie, local: localStorage.length });
      };
    };
  })`);
  assert.deepEqual(kept, {
    out: "InvalidAccessError", extractable: false, names: ["device", "how", "name", "passkey"], cookie: "", local: 0,
  });
  assert.equal(await run("(() => { try { document.body.innerHTML = '<b>'; return 'open'; } catch { return 'closed'; } })()"), "closed");

  // Loaded again it is out, and in with the same passkey.
  await visit();
  assert.equal(await run("gate.state"), "out");
  assert.equal(await run("err(gate.signIn())"), "fine");
  await run("globalThis.halt = gate.stream(() => {}); null");
  await until(() => gate.sessions().length === 2);

  // Left alone: hidden for a while it stays, hidden for more than five minutes it is out before the app hears of it.
  await run(`globalThis.shift = 0; const real = Date.now; Date.now = () => real() + shift;
    globalThis.cover = false; Object.defineProperty(document, "hidden", { get: () => cover });
    globalThis.at = []; document.addEventListener("visibilitychange", () => at.push(gate.state));
    globalThis.look = (h, minutes = 0) => { shift += minutes * 60000; cover = h; document.dispatchEvent(new Event("visibilitychange")); };
    // the timer sleeps with the device: all of it happens in one go
    globalThis.away = minutes => { look(true); look(false, minutes); return at.at(-1); }; null`);
  assert.equal(await run("away(4)"), "in");
  assert.equal(await run("away(5)"), "out");
  await until(() => gate.sessions().length === 1); // and the PC knows
  assert.equal(await run("err(gate.signIn())"), "fine");
  // The timer alone, while nobody looks; and a clock that is put back changes nothing.
  await run("look(true); shift += 5 * 60000; null");
  await until(async () => await run("gate.state") === "out", 8000);
  await run("look(false); null");
  assert.equal(await run("err(gate.signIn())"), "fine");
  await run("shift -= 3600000; null");
  assert.equal(await run("err(gate.api('GET', '/api/all'))"), "fine");
  // A lid that was closed says nothing of being hidden: the hole between two looks at the clock tells it.
  await run("shift += 3600000 + 6 * 60000; null");
  assert.equal(await run("err(gate.api('GET', '/api/all'))"), "out");
  assert.equal(await run("err(gate.signIn())"), "fine");

  // The PC does not answer, and nobody says so: after a minute the page is out.
  await run("globalThis.halt(); globalThis.fetched = fetch; globalThis.knocks = 0; globalThis.fetch = () => { knocks++; return new Promise(() => {}); }; null");
  const from = Date.now();
  await until(async () => await run("gate.state") === "out", 75_000);
  assert.ok(Date.now() - from > 50_000, `${Date.now() - from} ms`);
  assert.ok(await run("knocks") >= 1);
  await run("globalThis.fetch = fetched; null");
  assert.equal(await run("err(gate.signIn())"), "fine");
  await run("globalThis.halt = gate.stream(() => {}); null");

  // Removed at the PC: the page notices by itself, and the way back is closed.
  gate.remove(gate.devices()[0].id);
  await until(async () => await run("gate.state") === "out", 5000);
  assert.equal(await run("err(gate.api('GET', '/api/all'))"), "out");
  assert.equal(await run("err(gate.signIn())"), "no");
  await run("gate.forget()");
  assert.equal(await run("gate.state"), "new");

  // With a phrase, for a device without a passkey.
  const second = gate.pair({ levels: ["read"], phrase: true });
  await run(`globalThis.pairing = err(gate.pair('${second.code}', 'Laptop')); null`);
  await until(() => kit.asked.length === 2);
  gate.answer(kit.asked[1].id, true);
  assert.equal(await run("pairing"), "fine");
  assert.equal(await run("err(gate.enrol('short'))"), "short");
  assert.equal(await run("err(gate.enrol('correct horse battery'))"), "fine");
  assert.equal(await run("gate.state"), "in");

  // Off at the PC.
  await gate.stop();
  assert.equal(await run("gate.look()"), false);
  assert.equal(await run("gate.state"), "off");
  assert.deepEqual(kit.problems, []);
  assert.deepEqual(browser.unexpected, []);
});

test("in the browser: a device that stays is there again by itself, and leaving is leaving", {
  skip: BROWSER && GATE_PROFILE ? false : "BROWSER and GATE_PROFILE are not given", timeout: 200_000,
}, async t => {
  const kit = await setUp(t, { stay: true }, gate => { gate.route("POST", "/api/nothing", { level: "say" }, () => {}); gate.files({
    "/": { type: "text/html; charset=utf-8", body: "<!doctype html><title>shell</title><script type=module src=/app.js></script>" },
    "/app.js": { body: "import * as gate from '/gate.js'; globalThis.gate = gate; globalThis.seen = []; gate.onState(s => seen.push(s));"
      + "globalThis.err = p => p.then(() => 'fine', e => e.code); globalThis.ready = gate.start({ app: 'lume' });" },
  }); });
  await kit.gate.stop();
  await kit.gate.start({ host: "localhost", until: kit.clock.at + 24 * 3_600_000, wait: true });
  const { origin } = kit.gate.state(), { run, send } = await openBrowser(t), is = (what, ms = 10_000) => until(async () => await run("gate.state").catch(() => "") === what, ms);
  await send("WebAuthn.enable");
  const { authenticatorId } = await send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  const visit = async () => {
    await send("Page.navigate", { url: `${origin}/` });
    await until(() => run("Boolean(globalThis.ready)").catch(() => false), 10_000);
  };
  await visit();
  const { code } = kit.gate.pair({ levels: ["read", "say"] });
  await run(`globalThis.pairing = err(gate.pair("${code}", "Phone")); null`);
  await until(() => kit.asked.length);
  kit.gate.answer(kit.asked[0].id, true);
  assert.equal(await run("pairing"), "fine");
  assert.equal(await run("err(gate.enrol())"), "fine");
  assert.equal(await run("err(gate.signIn())"), "fine");
  // From here on no finger is there: whatever brings it back is not the person.
  await send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: false });
  await visit();
  await is("in");
  assert.equal(await run("gate.api('POST', '/api/nothing', {}).then(x => String(x), e => e.code)"), "null", "an answer with nothing in it is an answer");
  assert.ok(!(await run("seen")).includes("out"), "never asked");
  // Hidden and asleep for 50 minutes: it is there. After an hour the PC says whether the person is wanted.
  await run(`globalThis.shift = 0; const real = Date.now; Date.now = () => real() + shift; globalThis.cover = false; Object.defineProperty(document, "hidden", { get: () => cover });
    globalThis.look = (h, hours = 0) => { shift += hours * 3600000; cover = h; document.dispatchEvent(new Event("visibilitychange")); }; look(true); look(false, 50 / 60); null`);
  assert.equal(await run("gate.state"), "in");
  assert.equal(await run("err(gate.api('GET', '/api/all'))"), "fine");
  // The PC begins anew: gone for a moment, and there again without a press.
  const port = Number(new URL(origin).port);
  await run("globalThis.halt = gate.stream(() => {}); null");
  await kit.gate.close();
  await run("err(gate.api('GET', '/api/all'))");
  await is("off");
  kit.gate = kit.make({ port });
  await kit.gate.resume();
  await is("in", 15_000);
  assert.equal(await run("err(gate.api('GET', '/api/all'))"), "fine");
  assert.ok(!(await run("seen")).includes("out"), "never asked");
  await run("globalThis.halt = gate.stream(() => {}); null");
  await until(() => kit.gate.sessions().some(x => x.there));
  kit.clock.at += 61 * 60000;
  await is("out");
  await send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: true });
  assert.equal(await run("err(gate.signIn())"), "fine", "from where the person is, with the finger alone");
  // The person leaves: then the finger is wanted again, also after a new visit.
  await run("gate.leave()");
  assert.equal(await run("gate.state"), "out");
  await visit();
  await is("out");
  await new Promise(resolve => setTimeout(resolve, 1000));
  assert.equal(await run("gate.state"), "out");
});

/** A headless browser with one page, spoken to over CDP. It finds no other computer. */
async function openBrowser(t) {
  const portFile = path.join(GATE_PROFILE, "DevToolsActivePort");
  fs.rmSync(portFile, { force: true });
  const child = spawn(BROWSER, [
    "--headless", "--remote-debugging-port=0", `--user-data-dir=${GATE_PROFILE}`, "--no-first-run", "--mute-audio",
    "--disable-gpu", "--disable-background-networking", "--disable-component-update", "--disable-sync",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1", "about:blank",
  ], { stdio: "ignore" });
  const gone = new Promise(resolve => child.once("exit", resolve));
  t.after(async () => {
    try { say("Browser.close", {}, null); } catch { child.kill(); }
    const late = setTimeout(() => child.kill(), 5000);
    await gone;
    clearTimeout(late);
  });

  await until(() => fs.existsSync(portFile) && fs.readFileSync(portFile, "utf8").includes("\n"), 20_000);
  const [port, at] = fs.readFileSync(portFile, "utf8").trim().split("\n");
  const socket = new WebSocket(`ws://127.0.0.1:${port}${at}`), waiting = new Map(), unexpected = [];
  let count = 0;
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  socket.onmessage = ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (method === "Runtime.exceptionThrown") unexpected.push(params.exceptionDetails.exception?.description);
    if (!waiting.has(id)) return;
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error) reject(new Error(error.message));
    else resolve(result);
  };
  function say(method, params, sessionId) {
    const id = ++count;
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((resolve, reject) => waiting.set(id, { resolve, reject }));
  }
  const { targetId } = await say("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await say("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params = {}) => say(method, params, sessionId);
  await send("Page.enable");
  await send("Runtime.enable");
  return {
    send, unexpected,
    async run(expression) {
      const { result, exceptionDetails } = await send("Runtime.evaluate", {
        expression, awaitPromise: true, returnByValue: true, userGesture: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
  };
}
