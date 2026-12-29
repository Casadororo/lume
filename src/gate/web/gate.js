// The browser's side of the gate. It draws nothing: the app does. The contract is in ../README.md.
// The key of this device lives in IndexedDB and cannot be read out, not even here. The token of a session lives
// in this variable only: a page that is loaded again signs in again, by itself where the device stays in (`comeBack`).

export let state = "new"; // "new" | "waiting" | "enrol" | "again" | "out" | "in" | "off"
let info = {};

const CHECK = 1500, MINUTE = 60 * 1000, ALIVE = 5 * MINUTE;
const TICK = 5000, HIDDEN = 5 * MINUTE, SILENCE = MINUTE, KNOCK = 25_000, SOON = 8000, OPENED = 20_000, ANSWER = 30_000, KEPT = 3000;
const listeners = new Set();
let app = null, ask = null;
let paired = null;  // { device, name, how, passkey, key }: what this browser keeps
let pending = null; // a pairing under way: { ticket, name, key }
let session = null; // { token, idle, levels, stays }
let touched = false, lastTouch = null, lastSent = null;
let ticked = null;  // when the look at the clock was last taken
let hidden = null;  // since when nobody can see this page
let silent = 0;     // how long the PC has not answered, while this page was awake to hear it
let knocking = false, coming = false;
let quitting = null; // a `quit` on its way
let came = null, quick = 0; // when this page last came back by itself, and how often in a row that was soon after the time before
let hold = null;            // { at, ms }: it does not come back by itself before that is over
let turn = 0;       // goes up when a pairing is given up, so that an old wait does not come back

export class GateError extends Error {
  constructor(code, status = 0, retry = 0) {
    super(code);
    Object.assign(this, { name: "GateError", code, status, retry });
  }
}

export function onState(fn) {
  listeners.add(fn);
  fn(state, info);
  return () => listeners.delete(fn);
}

function become(next, more = {}) {
  state = next;
  info = more;
  for (const fn of listeners) {
    try { fn(state, info); } catch (e) { console.error(e); }
  }
}

/** The state that fits what is known, when nobody is in. */
function rest() {
  if (pending) become(pending.ready ? "enrol" : "waiting", pending.info);
  else if (paired?.stays) comeBack();
  else if (paired) become("out", { how: paired.how, name: paired.name });
  else become("new");
}

// ---- how long ago

// The clock of the device can be put back, and the other one may stand still while it sleeps: the longer time counts.
const mark = () => ({ wall: Date.now(), run: performance.now() });
const since = at => Math.max(Date.now() - at.wall, performance.now() - at.run);

// ---- bytes and texts

const utf8 = text => new TextEncoder().encode(text);

function b64(buffer) {
  let text = "";
  for (const byte of new Uint8Array(buffer)) text += String.fromCharCode(byte);
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function unb64(text) {
  return Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
}

const sha256 = data => crypto.subtle.digest("SHA-256", data);
const signedText = (purpose, ...rest) => utf8(JSON.stringify(["gate/1", purpose, app, location.origin, ...rest]));
const SIGN = { name: "ECDSA", hash: "SHA-256" };
const signed = async (key, text) => b64(await crypto.subtle.sign(SIGN, key, text));

// ---- what stays in this browser

function store(mode, run) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open("gate", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("kept");
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result, change = db.transaction("kept", mode);
      const request = run(change.objectStore("kept"));
      change.oncomplete = () => { db.close(); resolve(request.result); };
      change.onabort = change.onerror = () => { db.close(); reject(change.error); };
    };
  });
}

// ---- asking the PC

// within: how many ms may pass without a byte of the answer, up to its end (`whole`) or only to its beginning. A network that went without a word
// would keep the call, and all that waits for it, for ever.
async function request(method, path, { body, proof, signal, within = 0, whole = true } = {}) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (session) headers.authorization = `Bearer ${session.token}`;
  if (session && touched && path !== "/gate/here") headers["gate-touched"] = "1"; // `here` knows no session
  if (proof) headers["gate-proof"] = proof;
  const was = session;
  let answer, timer;
  const cut = new AbortController(), stop = () => cut.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener("abort", stop, { once: true });
  try {
    const asked = fetch(path, {
      method, body, headers, signal: cut.signal,
      mode: "same-origin", credentials: "omit", cache: "no-store", redirect: "error",
    }).then(async got => {
      if (!within || !whole || !got.body || got.status === 204) return got; // 204: nothing comes, and it may not be made with a body
      const parts = [], reader = got.body.getReader();
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        parts.push(part.value);
        begin();
      }
      return new Response(new Blob(parts), { status: got.status, headers: got.headers });
    });
    let begin = () => {};
    const late = within && new Promise((resolve, reject) => {
      begin = () => {
        clearTimeout(timer);
        timer = setTimeout(() => { stop(); reject(new GateError("off")); }, within);
      };
      begin();
    });
    answer = await (late ? Promise.race([asked, late]) : asked);
  } catch {
    if (signal?.aborted) throw new GateError("cancelled");
    throw gone();
  } finally {
    clearTimeout(timer);
  }
  // 502 to 504 come from Tailscale, when nobody listens at the PC.
  if (answer.status >= 502 && answer.status <= 504) throw gone();
  silent = 0;
  if (headers["gate-touched"]) {
    touched = false;
    lastSent = mark();
  }
  if (state === "off") back();
  if (answer.ok) return answer;

  let said = {};
  try { said = await answer.json(); } catch { /* the status is enough */ }
  if (answer.status === 401 && said.error === "out" && was && session === was) signedOut();
  const error = new GateError(String(said.error ?? "failed"), answer.status, Number(said.retry) || 0);
  if (answer.status === 428) Object.assign(error, { nonce: said.nonce, what: said.what });
  throw error;
}

function gone() {
  if (state !== "off") become("off", { was: state });
  return new GateError("off");
}

function back() {
  if (session) become("in", { levels: session.levels, name: paired.name });
  else rest();
}

function signedOut() {
  session = null;
  rest();
}

const post = async (path, body, how) => {
  const answer = await request("POST", path, { body: JSON.stringify(body), ...how });
  return answer.status === 204 ? null : answer.json();
};

// ---- the person is there

export function touch() {
  touched = true;
  lastTouch = mark();
}

function watchPerson() {
  for (const what of ["pointerdown", "keydown"]) {
    addEventListener(what, e => { if (e.isTrusted) touch(); }, { capture: true, passive: true });
  }
  setInterval(tick, TICK);
}

/**
 * Whether this page was left alone for too long: whoever holds the device now may be somebody else. A device that slept
 * ran no timer, so a long hole between two looks at the clock counts as hidden too.
 */
const alone = () => since(lastTouch) >= session.idle || (!session.stays && (since(ticked) >= HIDDEN || (hidden !== null && since(hidden) >= HIDDEN)));

/** Off the screen. Where the device stays in the PC decides: another tab may have been used meanwhile, and then this one is there again. */
const away = () => (session.stays ? signedOut() : void leave());

function tick() {
  const passed = ticked ? since(ticked) : 0;
  if (!session) {
    ticked = mark();
    tryAgain();
    return;
  }
  // The PC ends the session by itself. This takes it off the screen too, when nothing is asked any more.
  if (alone()) return void away();
  ticked = mark();
  // Time that was slept through is no silence of the PC: nobody listened.
  silent += Math.min(passed, 2 * TICK);
  // One that stays only goes off the screen: it comes back by itself when the PC answers.
  if (silent >= SILENCE) return void away();
  if (silent >= KNOCK || (state === "off" && session.stays && !document.hidden)) knock();
  if (touched && since(lastSent) > ALIVE) post("/gate/alive", {}).catch(() => {});
}

/** Nobody is in, and it is not the person who is missing: this looks whether it can go on by itself. Only a page that is seen does. */
function tryAgain() {
  if (session || document.hidden || !(paired?.stays || paired?.leaving)) return;
  if (state === "off") knock();
  else if (paired.leaving) quit();
  else if (state === "again") comeBack();
}

function knock() {
  if (knocking) return;
  knocking = true;
  look().catch(() => {}).finally(() => { knocking = false; });
}

// Here and not in `start`, so that this is heard before anything the app does when the page is seen again.
document.addEventListener("visibilitychange", () => {
  if (session && alone()) away();
  hidden = document.hidden ? hidden ?? mark() : null;
  if (!hidden) hold = null; // the person is here and waits
  tryAgain();
});

// ---- pairing and signing in

export async function start(options) {
  if (app) throw new Error("gate: started already");
  ({ app, ask = null } = options);
  paired = await store("readonly", kept => kept.get("device")) ?? null;
  watchPerson();
  rest();
}

export async function pair(code, name) {
  const mine = ++turn;
  pending = null;
  const kind = { name: "ECDSA", namedCurve: "P-256" };
  const keys = await crypto.subtle.generateKey(kind, false, ["sign", "verify"]);
  const { x, y } = await crypto.subtle.exportKey("jwk", keys.publicKey);
  const digits = String(code).replace(/\D/g, ""), called = String(name).trim();
  const sig = await signed(keys.privateKey, signedText("pair", digits, called, x, y));
  const { ticket, salt } = await post("/gate/pair", { code: digits, name: called, key: { x, y }, sig });

  // Worked out here from the key, not told by the PC: the person compares two results, not one with itself.
  const sum = new DataView(await sha256(signedText("words", x, y, salt)));
  const words = String(sum.getUint32(0) % 1_000_000).padStart(6, "0");
  if (mine !== turn) throw new GateError("cancelled");
  pending = { ticket, name: called, key: keys.privateKey, ready: false, info: { words } };
  rest();
  while (true) {
    await new Promise(resolve => setTimeout(resolve, CHECK));
    if (mine !== turn) throw new GateError("cancelled");
    let said;
    try {
      said = await post("/gate/wait", { ticket });
    } catch (e) {
      if (e.code === "off" || e.code === "wait") continue; // the network may come back while the code still holds
      if (mine === turn) {
        pending = null;
        rest();
      }
      throw e;
    }
    if (mine !== turn) throw new GateError("cancelled");
    if (said.state !== "yes") continue;
    Object.assign(pending, { ready: true, info: { words, phrase: said.phrase } });
    rest();
    return;
  }
}

export async function enrol(phrase) {
  if (!pending?.ready) throw new GateError("no");
  const mine = pending, text = signedText("enrol", mine.ticket);
  const body = { ticket: mine.ticket, sig: await signed(mine.key, text) };
  let passkey = null;
  if (phrase === undefined) {
    const challenge = await sha256(text);
    const made = await withPerson(() => navigator.credentials.create({
      publicKey: {
        rp: { id: location.hostname, name: app },
        // A number of its own: with the same one, the passkey of the other app at this name would be replaced.
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: mine.name || app, displayName: mine.name || app },
        challenge,
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { userVerification: "required", residentKey: "discouraged" },
        attestation: "none", timeout: 60_000,
      },
    }));
    passkey = b64(made.rawId);
    body.passkey = { client: b64(made.response.clientDataJSON), object: b64(made.response.attestationObject) };
  } else {
    body.phrase = phrase;
  }
  const { device } = await post("/gate/enrol", body);
  const kept = { device, name: mine.name, how: passkey ? "passkey" : "phrase", passkey, key: mine.key };
  await store("readwrite", box => box.put(kept, "device"));
  paired = kept;
  pending = null;
  rest();
  // Another press is wanted by some browsers for a second passkey dialog, so the app asks for it: state "out".
  if (phrase !== undefined) await signIn(phrase);
}

/** Runs a dialog of the passkey. Closing it, or no finger in time, is no error of the app. */
async function withPerson(show) {
  let made;
  try {
    made = await show();
  } catch {
    throw new GateError("cancelled");
  }
  if (!made) throw new GateError("cancelled");
  touch();
  return made;
}

async function passkeyProof(text) {
  const challenge = await sha256(text);
  const made = await withPerson(() => navigator.credentials.get({
    publicKey: {
      rpId: location.hostname, challenge, userVerification: "required", timeout: 60_000,
      allowCredentials: [{ type: "public-key", id: unb64(paired.passkey) }],
    },
  }));
  const { clientDataJSON, authenticatorData, signature } = made.response;
  return { id: b64(made.rawId), client: b64(clientDataJSON), auth: b64(authenticatorData), sig: b64(signature) };
}

export async function signIn(phrase) {
  if (!paired) throw new GateError("no");
  await quitting; // it would end the new session too
  if (await replaced()) throw new GateError("cancelled");
  const { device, key, how } = paired;
  const { nonce } = await post("/gate/begin", { device });
  const text = signedText("enter", device, nonce);
  const body = { device, nonce, sig: await signed(key, text) };
  if (how === "passkey") body.passkey = await passkeyProof(text);
  else body.phrase = String(phrase ?? "");
  const said = await post("/gate/enter", body);
  if (!!said.stays !== !!paired.stays || paired.leaving) await keep({ stays: !!said.stays, leaving: false });
  enter(said);
  touch();
}

function enter(said) {
  session = { token: said.token, idle: said.idle, levels: said.levels, stays: !!said.stays };
  paired.name = said.name;
  // Coming back by itself is no sign of a person: the time without one goes on from where it was, and the PC knows that.
  touched = false;
  lastTouch = { wall: Date.now() - (said.used ?? 0), run: performance.now() - (said.used ?? 0) };
  lastSent = ticked = mark();
  hidden = document.hidden ? mark() : null;
  silent = 0;
  become("in", { levels: said.levels, name: said.name });
}

/**
 * Notes something with the pairing of this page, never over that of another one, which a second tab may have made meanwhile. When the
 * browser does not take it, it still counts for this page.
 */
const keep = more => keepOf(paired, more);
async function keepOf(mine, more) {
  Object.assign(mine, more);
  await bounded(store("readwrite", box => {
    const asked = box.get("device");
    asked.addEventListener("success", () => {
      if (asked.result?.device === mine.device) box.put({ ...asked.result, ...more }, "device");
    });
    return asked;
  }), KEPT).catch(() => {});
}

/** What the browser keeps now: another tab may have changed it. undefined when it does not say. */
const keptNow = () => bounded(store("readonly", box => box.get("device")).then(kept => kept ?? null), KEPT).catch(() => undefined);

/** Another tab has paired this browser anew: this page still has the old key, and begins again with the new one. */
async function replaced() {
  const mine = paired, kept = await keptNow();
  if (!kept || !mine || kept.device === mine.device) return false;
  location.reload();
  return true;
}

/** A call that the key of the device signs, without the person. */
async function byKey(purpose, mine) {
  // The PC may have begun anew between the two calls, or this device slept there: then the second try is the right one.
  return once(purpose, mine).catch(e => { if (e.status === 401) return once(purpose, mine); throw e; });
}

async function once(purpose, { device, key }) {
  const { nonce } = await post("/gate/begin", { device }, { within: SOON });
  const sig = await signed(key, signedText(purpose, device, nonce));
  return post(`/gate/${purpose}`, { device, nonce, sig }, { within: SOON });
}

/** The PC asked for the person before, and the access is still the same one: the key of this device is enough. */
async function comeBack() {
  if (coming) return;
  if (state !== "again") become("again", { how: paired.how, name: paired.name });
  // A page that nobody sees waits until it is seen, and one that is thrown out again and again (many tabs) takes its time.
  if (document.hidden || (hold && since(hold.at) < hold.ms)) return;
  coming = true;
  const mine = paired;
  try {
    const said = await byKey("back", mine);
    if (paired !== mine || pending || !mine.stays) return;
    quick = came && since(came) < MINUTE ? quick + 1 : 0;
    came = mark();
    hold = quick > 2 ? { at: came, ms: Math.min(TICK * 2 ** (quick - 2), ALIVE) } : null;
    enter(said);
  } catch (e) {
    if (paired !== mine || pending || e.code === "off") return; // it is tried again when the PC answers
    if (e.status === 429 || e.status >= 500) { // not now, and that is no no
      hold = { at: mark(), ms: Math.max(TICK, e.retry * 1000) };
      return;
    }
    if (e.status === 401 && await replaced()) return;
    if (e.status === 401) await keep({ stays: false });
    if (paired === mine && !session) become("out", { how: mine.how, name: mine.name });
  } finally {
    coming = false;
  }
}

/** Tells the PC of a "leave" that did not arrive. Until it has, this is noted in the browser. */
function quit() {
  quitting ??= sendQuit().finally(() => { quitting = null; });
}

async function sendQuit() {
  const mine = paired, kept = await keptNow();
  if (paired !== mine || !mine.leaving) return;
  // In another tab the person came in again since, or it has told the PC: then this note is an old one.
  if (kept !== undefined && !(kept?.device === mine.device && kept.leaving)) {
    mine.leaving = false;
    if (kept?.device === mine.device) mine.stays = kept.stays;
    if (mine.stays && !session) rest();
    return;
  }
  try {
    await byKey("quit", mine);
  } catch (e) {
    if (e.status !== 401) return; // it is tried again. 401: the PC does not know this device any more
  }
  await keepOf(mine, { leaving: false });
}

export async function leave() {
  const had = session, mine = paired;
  if (!had) return;
  const { stays } = had;
  if (stays) mine.stays = false;
  // Off the screen first, whatever the browser and the network do.
  signedOut();
  const noted = stays ? keepOf(mine, { stays: false, leaving: true }) : null;
  const headers = { authorization: `Bearer ${had.token}`, "content-type": "application/json" };
  const cut = new AbortController(), timer = setTimeout(() => cut.abort(), SOON);
  const told = await fetch("/gate/leave", { method: "POST", body: "{}", headers, credentials: "omit", signal: cut.signal }).then(r => r.status === 204, () => false);
  clearTimeout(timer);
  // Without `stay` the PC ends the session by itself. With it, it is told again until it has heard (`quit`).
  await noted;
  if (stays && told && paired === mine && !session) await keep({ leaving: false });
}

export async function look() {
  try {
    await request("GET", "/gate/here", { within: SOON });
    return true;
  } catch (e) {
    if (e.code === "off") return false;
    throw e;
  }
}

export async function forget() {
  turn++;
  pending = null;
  if (await replaced()) throw new GateError("cancelled"); // what is kept is the pairing of another tab
  await leave();
  await store("readwrite", box => box.delete("device"));
  paired = null;
  rest();
}

// ---- what the app asks

async function call(method, path, body, signal, within = ANSWER) {
  if (session && alone()) away();
  if (!session) throw new GateError("out");
  const text = method === "GET" ? undefined : JSON.stringify(body ?? {});
  try {
    return await request(method, path, { body: text, signal, within });
  } catch (e) {
    if (e.code !== "proof" || !e.nonce) throw e;
    const proof = await prove(e, method, path, text);
    return request(method, path, { body: text, proof, signal });
  }
}

/** The passkey signs exactly this request: what is sent a second time cannot be another one. */
async function prove({ nonce, what }, method, path, body) {
  if (ask && !await ask({ method, path, what })) throw new GateError("cancelled");
  const sum = body === undefined ? "" : b64(await sha256(utf8(body)));
  const proof = await passkeyProof(signedText("prove", paired.device, nonce, method, path, sum, what));
  return b64(utf8(JSON.stringify({ nonce, ...proof })));
}

export async function api(method, path, body, { signal, within } = {}) {
  const answer = await call(method, path, body, signal, within);
  return answer.status === 204 ? null : answer.json();
}

export async function blob(path, { signal } = {}) {
  return (await call("GET", path, undefined, signal)).blob();
}

export function stream(onMessage) {
  const stopped = new AbortController();
  run().catch(e => console.error(e));
  return () => stopped.abort();

  async function run() {
    const mine = session; // a new session gets a stream of its own from the app
    let wait = 1000;
    while (session && session === mine && !stopped.signal.aborted) {
      try {
        const answer = await request("GET", "/gate/stream", { signal: stopped.signal, within: OPENED, whole: false });
        wait = 1000;
        await lines(answer.body.pipeThrough(new TextDecoderStream()).getReader(), mine);
      } catch (e) {
        if (e.code === "out" || e.code === "cancelled") return;
      }
      await new Promise(resolve => setTimeout(resolve, wait));
      wait = Math.min(wait * 2, 30_000);
    }
  }

  async function lines(reader, mine) {
    let rest = "";
    while (true) {
      // A beat comes every 20 seconds. Without one for a minute the line is dead, though nobody said so.
      const { value, done } = await inTime(reader, 60_000);
      if (done) return;
      silent = 0;
      const parts = (rest + value).split("\n");
      rest = parts.pop();
      for (const part of parts) {
        const { what, data } = JSON.parse(part);
        if (what === "out") {
          if (session === mine) signedOut();
          return;
        }
        if (what === "beat" || stopped.signal.aborted) continue;
        try { onMessage(what, data); } catch (e) { console.error(e); }
      }
    }
  }
}

const inTime = (reader, ms) => bounded(reader.read(), ms, () => { reader.cancel().catch(() => {}); });

function bounded(promise, ms, stop = () => {}) {
  let timer;
  const late = new Promise((resolve, reject) => {
    timer = setTimeout(() => { stop(); reject(new GateError("off")); }, ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}
