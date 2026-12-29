// A headless browser for the tests, spoken to over its own protocol with the WebSocket of node: no packages.
// BROWSER names the program. It gets a new profile in a folder that the caller gives, and is closed by close().
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

export const wait = ms => new Promise(r => setTimeout(r, ms));
export async function until(f, what, ms = 10000) {
  const end = Date.now() + ms; let last;
  while (Date.now() < end) { try { const x = await f(); if (x) return x; } catch (e) { last = e; } await wait(60); }
  throw new Error(`never: ${what}${last ? ` (${last.message})` : ""}`);
}

// Called when the last test is over. Once node ran round and round while it took itself down (FreeEnvironment, uv_run), for 26 minutes: by then no
// script runs, so no timer in here can end it. So the process leaves before that, when nothing is left to do and all is written; and a small process
// beside it ends it, with an error, when it is still there after `ms`. That one goes by itself as soon as this one is gone.
export function ending(ms = 60000) {
  const guard = spawn(process.execPath, ["-e", `process.stdin.on("end", () => process.exit()).on("error", () => process.exit()).resume(); setTimeout(() => { process.kill(${process.pid}); process.exit(); }, ${ms})`], { stdio: ["pipe", "ignore", "ignore"], windowsHide: true });
  guard.on("error", () => {}); guard.stdin.on("error", () => {}); guard.unref(); guard.stdin.unref();
  let empty = false; process.on("beforeExit", () => { if (empty) process.exit(); empty = true; setImmediate(() => {}); });
}

// Called when a file begins: a step that waits for something which never comes keeps node from ever ending the file, and then ending() is not reached.
// After `ms` a small process beside it ends it, with an error. It goes by itself with this one.
export function limit(ms) {
  const guard = spawn(process.execPath, ["-e", `process.stdin.on("end", () => process.exit()).on("error", () => process.exit()).resume(); setTimeout(() => { process.kill(${process.pid}); process.exit(); }, ${ms})`], { stdio: ["pipe", "ignore", "ignore"], windowsHide: true });
  guard.on("error", () => {}); guard.stdin.on("error", () => {}); guard.unref(); guard.stdin.unref();
}

export async function browse(profile, ...more) {
  fs.mkdirSync(profile, { recursive: true }); const port = path.join(profile, "DevToolsActivePort"); fs.rmSync(port, { force: true });
  const child = spawn(process.env.BROWSER, ["--headless", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--mute-audio",
    "--no-first-run", "--disable-extensions", "--disable-background-networking", "--force-color-profile=srgb", "--enable-unsafe-swiftshader",
    "--hide-scrollbars", ...more, "about:blank"], { stdio: "ignore" });
  const [at, way] = await until(() => { const l = fs.readFileSync(port, "utf8").split("\n"); return l.length > 1 && l; }, "the browser");
  const ws = new WebSocket(`ws://127.0.0.1:${at}${way}`), asked = new Map(), heard = new Set(); let id = 0;
  await new Promise((y, n) => { ws.onopen = y; ws.onerror = n; });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    // a frame that went takes its answers with it: what was asked there is told so, and is not waited for
    if (m.method === "Target.detachedFromTarget") for (const [k, a] of asked) if (a.at === m.params.sessionId) { asked.delete(k); a.no(new Error(`${a.method}: the session is gone`)); }
    if (!m.id) { for (const f of heard) f(m); return; }
    const a = asked.get(m.id); asked.delete(m.id); if (!a) return; if (m.error) a.no(new Error(`${a.method}: ${m.error.message}`)); else a.yes(m.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((yes, no) => {
    // no call may wait for ever: a page that went while it was asked may never answer
    const mine = ++id, late = setTimeout(() => { asked.delete(mine); no(new Error(`${method}: no answer after 45 seconds: ${String(params.expression || params.type || "").slice(0, 160)}`)); }, 45000), end = f => x => { clearTimeout(late); f(x); };
    asked.set(mine, { yes: end(yes), no: end(no), method, at: sessionId }); ws.send(JSON.stringify({ id: mine, method, params, ...(sessionId && { sessionId }) }));
  });
  const on = f => { heard.add(f); return () => heard.delete(f); };
  const gone = new Promise(y => child.once("exit", y));
  return {
    send, on, page: how => open({ send, on }, how),
    async close() { await Promise.race([send("Browser.close").catch(() => {}), wait(2000)]); await Promise.race([gone, wait(5000).then(() => child.kill())]); ws.close(); },
  };
}

// context: that of a tab which is open, to have a second one beside it with the same memory.
// One tab, with the frames in it: each frame that runs in a process of its own is a session of its own.
async function open({ send, on }, { url = "about:blank", width = 390, height = 844, dark = false, scale = 2, touch = width < 700, context } = {}) {
  const { browserContextId } = context ? { browserContextId: context } : await send("Target.createBrowserContext"), windows = [], errors = [];
  const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true }), worlds = new Map(), sessions = new Set([sessionId]);
  const mine = (m, p) => send(m, p, sessionId), off = on(m => {
    if (m.method === "Target.targetCreated" && m.params.targetInfo.browserContextId === browserContextId && m.params.targetInfo.type === "page"
      && m.params.targetInfo.targetId !== targetId) windows.push(m.params.targetInfo.url);
    if (!sessions.has(m.sessionId)) return;
    if (m.method === "Target.attachedToTarget") {
      const s = m.params.sessionId; if (m.params.targetInfo.type !== "iframe") return; sessions.add(s); begin(s);
    }
    if (m.method === "Target.detachedFromTarget") { sessions.delete(m.params.sessionId); for (const [k, w] of worlds) if (w.session === m.params.sessionId) worlds.delete(k); }
    if (m.method === "Runtime.executionContextCreated") {
      const c = m.params.context; if (c.auxData?.isDefault) worlds.set(`${m.sessionId}/${c.id}`, { session: m.sessionId, id: c.id, frame: c.auxData.frameId });
    }
    if (m.method === "Runtime.executionContextDestroyed") worlds.delete(`${m.sessionId}/${m.params.executionContextId}`);
    if (m.method === "Runtime.executionContextsCleared") for (const [k, w] of worlds) if (w.session === m.sessionId) worlds.delete(k);
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  });
  const begin = async s => {
    await send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, s).catch(() => {});
    await send("Runtime.enable", {}, s).catch(() => {});
  };
  await send("Target.setDiscoverTargets", { discover: true }); await begin(sessionId); await mine("Page.enable"); await mine("Network.enable");
  await mine("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: touch });
  if (touch) await mine("Emulation.setTouchEmulationEnabled", { enabled: true });
  const look = d => mine("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: d ? "dark" : "light" }] });
  await look(dark);
  async function run(code, w) {
    const r = await send("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true, userGesture: false, ...(w && { contextId: w.id }) }, w?.session || sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value;
  }
  const page = {
    send: mine, errors, windows, look, eval: code => run(code),
    // runs in each frame but the outer one, and gives what the frame says for which `is` holds
    async inside(code, is = "true") {
      const top = (await mine("Page.getFrameTree")).frameTree.frame.id;
      for (const w of [...worlds.values()].reverse()) { if (w.frame === top) continue; try { if (await Promise.race([run(is, w), wait(3000).then(() => { throw new Error("the context does not answer"); })])) return await run(code, w); } catch (e) { if (!/context|session/i.test(e.message)) throw e; } }
      throw new Error("no such frame");
    },
    go: u => mine("Page.navigate", { url: u }),
    async press(x, y) {
      if (touch) { await mine("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }); await mine("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); return; }
      for (const type of ["mousePressed", "mouseReleased"]) await mine("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    },
    // the middle of what a selector or a text of a button names
    where: what => run(`(() => { const e = document.querySelector(${JSON.stringify(what)}) ; if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`),
    // the sheet that lies on top comes first, and the button that says just this
    button: text => run(`(() => { const t = ${JSON.stringify(text)}, of = b => [b.ariaLabel, b.innerText.trim(), b.querySelector("b, span")?.innerText].filter(Boolean);
      const l = [...(document.querySelector("dialog[open]") || document).querySelectorAll("button")].filter(b => b.checkVisibility({ visibilityProperty: true }));
      const e = l.find(b => of(b).includes(t)) || l.find(b => of(b).some(x => x.includes(t))); if (!e) return null; e.scrollIntoView({ block: "nearest" });
      const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`),
    // A person presses what they see: when something that arrived moved it meanwhile, they look again.
    async tap(what) {
      const find = async () => (await page.button(what)) || (/^[#.\[\w][^ ]*/.test(what) && await page.where(what).catch(() => null)); let was = null;
      const p = await until(async () => { const at = await find(), still = at && was && Math.abs(at.x - was.x) < 1 && Math.abs(at.y - was.y) < 1; was = at; return still && at; }, `"${what}" to press`); await page.press(p.x, p.y);
    },
    type: text => mine("Input.insertText", { text }),
    async shot(file) { const { data } = await mine("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(file, Buffer.from(data, "base64")); return file; },
    async close() { off(); if (context) { await send("Target.closeTarget", { targetId }).catch(() => {}); return; } await send("Target.disposeBrowserContext", { browserContextId }).catch(() => {}); },
  };
  if (url !== "about:blank") await page.go(url); return page;
}

// Through the door, as a person would: the code, the name, and a phrase.
export async function signIn(page, m, { levels, name = "Celular de teste", phrase = "uma frase de teste" } = {}) {
  await page.go(m.origin); await until(() => page.eval(`!!document.querySelector("#door [name=code]")`), "the field of the code");
  const put = (field, text) => page.eval(`(() => { const e = document.querySelector('#door [name="${field}"]'); e.focus(); e.value = ""; e.dispatchEvent(new Event("input", { bubbles: true })); })()`).then(() => page.type(text));
  await page.tap("Mudar o nome"); await put("name", name); await put("code", m.code(levels)); await page.tap("Continuar");
  await until(() => page.eval(`!!document.querySelector("#door [name=phrase]")`), "the phrase"); await put("phrase", phrase); await page.tap("Usar a frase");
  await until(() => page.eval(`!document.querySelector("#app").hidden && document.querySelector("#home").childElementCount > 0`), "the list");
}
