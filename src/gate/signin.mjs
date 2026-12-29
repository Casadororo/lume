// Who may come in: pairing, signing in, sessions and fresh proofs. Knows nothing of HTTP.
//
// A device has a key of its own, made in its browser. With each entry it signs a text that names the app, the
// origin, the device and a nonce; the passkey of the person signs the same text. What fails says "no" and never why.
import {
  createHash, createHmac, createPublicKey, generateKeyPairSync, randomBytes, randomInt, scrypt, verify,
} from "node:crypto";
import { promisify } from "node:util";
import { refuse } from "./http.mjs";
import { bytesOf, checkNewPasskey, checkPasskey, same } from "./webauthn.mjs";

const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE;
export const IDLE = 30 * MINUTE;
export const AWAY = HOUR; // the same where a device stays in: after so long without the person it wants them again
const LONGEST = 12 * HOUR, NONCE = MINUTE, CODE = 2 * MINUTE, ENROL = 5 * MINUTE;
const MAX_SESSIONS = 5, MAX_PROOFS = 4, MAX_DEVICES = 20;
const CODE_TRIES = 5, PHRASE_TRIES = 10;

const hash = data => createHash("sha256").update(data).digest();
const random = (size = 32) => randomBytes(size).toString("base64url");
const stretch = promisify(scrypt);
const no = () => refuse(401, "no");

// ---- names

const NAME = 40;
// All of them are written from left to right. The others would turn the sentence of the app around them.
const ALPHABETS = [
  /^\p{Script=Latin}$/u, /^\p{Script=Greek}$/u, /^\p{Script=Cyrillic}$/u, /^\p{Script=Hangul}$/u,
  /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]$/u,
];
// Latin has hundreds of letters that only look like others. With an accent or without, these are the ones of names.
const plain = letter => letter.normalize("NFD").replace(/\p{M}/gu, "");
const inUse = letter => !/^\p{Script=Latin}$/u.test(letter) || /^[A-Za-zßæÆœŒøØđĐłŁðÐþÞı]$/.test(plain(letter));

/**
 * A name of a device stands inside sentences of the app, at the PC. So it has letters, digits, spaces and - _ . ' +
 * and nothing else, and a word is of one alphabet: with letters of two, one of them is there to look like another.
 */
export function nameOf(text) {
  const clean = String(text ?? "").slice(0, 400).normalize("NFKC").replace(/[’`´]/gu, "'")
    .replace(/[\p{M}\p{Default_Ignorable_Code_Point}]+/gu, "").replace(/[^\p{L}0-9 _.'+-]+/gu, " ");
  const words = clean.split(" ").filter(Boolean).map(word => {
    const letters = [...word].filter(c => /\p{L}/u.test(c));
    const one = !letters.length || ALPHABETS.some(a => letters.every(c => a.test(c)));
    return one && letters.every(inUse) ? word : "?";
  });
  const name = [...words.join(" ")].slice(0, NAME).join("").trim();
  return /[\p{L}0-9]/u.test(name) ? name : "";
}

const LOOKS = new Map(Object.entries({
  // Cyrillic and Greek that are drawn like Latin, small and large
  а: "a", в: "b", с: "c", ԁ: "d", е: "e", һ: "h", і: "l", ӏ: "l", ј: "j", к: "k", м: "m", н: "h", о: "o", р: "p", ԛ: "q", г: "r",
  ѕ: "s", т: "t", у: "y", ѵ: "v", ԝ: "w", х: "x", п: "n", и: "u", ү: "y", А: "a", В: "b", С: "c", Е: "e", Н: "h", І: "l",
  Ј: "j", К: "k", М: "m", О: "o", Р: "p", Ѕ: "s", Т: "t", У: "y", Х: "x", Ү: "y",
  α: "a", β: "b", ε: "e", η: "n", ι: "l", κ: "k", ν: "v", ο: "o", ρ: "p", σ: "o", τ: "t", υ: "u", χ: "x", γ: "y", ω: "w",
  Α: "a", Β: "b", Ε: "e", Ζ: "z", Η: "h", Ι: "l", Κ: "k", Μ: "m", Ν: "n", Ο: "o", Ρ: "p", Τ: "t", Υ: "y", Χ: "x",
  0: "o", 1: "l", I: "l", i: "l", ı: "l", 5: "s", 2: "z", 8: "b", 9: "g", ł: "l", Ł: "l", ø: "o", Ø: "o", đ: "d", Đ: "d", ð: "d", Ð: "d", ß: "b",
}));
/** Two names that are drawn alike give the same text here. */
const looks = name => [...name.normalize("NFD").replace(/\p{M}/gu, "")].map(c => LOOKS.get(c) ?? c.toLowerCase()).join("")
  .replace(/[^\p{L}0-9]/gu, "").replaceAll("rn", "m").replaceAll("nn", "m").replaceAll("vv", "w").replaceAll("cl", "d");

/** The name, with a number behind it when a device is there already whose name is the same or looks the same. */
export function nameApart(name, taken) {
  const known = new Set(taken.map(looks)), alone = name || "?";
  if (!known.has(looks(alone))) return alone;
  for (let n = 2; ; n++) {
    const other = `${[...alone].slice(0, NAME - 3).join("").trim()} ${n}`;
    if (!known.has(looks(other))) return other;
  }
}

/** Counts failures: `size` at once, then one more each `every` ms. */
class Bucket {
  constructor(size, every, now) {
    Object.assign(this, { size, every, now, left: size, at: now() });
  }
  /** Takes one. Returns 0, or the seconds to wait. */
  take() {
    const back = Math.max(0, this.now() - this.at) / this.every;
    this.left = Math.min(this.size, this.left + back);
    this.at = this.now();
    if (this.left >= 1) {
      this.left--;
      return 0;
    }
    return Math.ceil((1 - this.left) * this.every / SECOND);
  }
}

const pointOf = key => {
  const x = bytesOf(key?.x, 32), y = bytesOf(key?.y, 32);
  if (x.length !== 32 || y.length !== 32) throw new Error("key");
  return { x: key.x, y: key.y };
};

function signedBy(key, text, sig) {
  try {
    const jwk = { kty: "EC", crv: "P-256", ...pointOf(key) };
    const publicKey = createPublicKey({ key: jwk, format: "jwk" });
    return verify("sha256", Buffer.from(text), { key: publicKey, dsaEncoding: "ieee-p1363" }, bytesOf(sig, 64));
  } catch {
    return false;
  }
}

async function stretched(phrase, salt) {
  const cost = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
  return stretch(phrase.normalize("NFKC"), Buffer.from(salt, "base64url"), 32, cost);
}

/**
 * `term()`: null, or what names the time for which the access was turned on. With it a session ends only when the person has not
 * touched the device for an hour or proved to be there for twelve, whichever tab it is; and until then a
 * device in which the person proved to be there comes back by its key alone (`comeBack`) while that name is the same: also when its page was
 * closed or the PC began anew. Turned off and on again is another one, and the person is asked for once more.
 * `place()` → { origin, rpId }. `ended(session)` is called for each session that ends. */
export function openSignIn({ app, vault, log, now, steady, place, levels, passkeyOnly, changed, asks, ended, term = () => null }) {
  const sessions = new Map();   // hash of the token -> session
  const buckets = new Map();    // device id -> Bucket
  const waits = new Map();      // device id -> when the next phrase may be tried
  const trying = new Set();     // devices whose phrase is being worked out
  const people = new Map();     // device id -> { proved, used }: when the person last proved to be there, and last touched it
  const usedNonces = new Map(); // -> when it can be forgotten
  const nobody = generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ format: "jwk" });
  let strangers = new Bucket(20, 3 * SECOND, steady);
  let secret = randomBytes(32); // of this run: a nonce of before a stop is worth nothing
  let pairing = null;
  let ends = 0; // how often everything was ended, so that a sign-in on its way notices

  const text = (purpose, ...rest) => JSON.stringify(["gate/1", purpose, app, place().origin, ...rest]);
  const find = id => vault.data.devices.find(d => d.id === id);
  const change = (id, fn, how) => vault.save(data => fn(data.devices.find(d => d.id === id)), how);

  /**
   * A failure of someone unknown. Only failures count: a right signature always passes, so nobody who
   * floods this can keep the owner out.
   */
  function failed(what) {
    log.stranger(what, "no");
    const wait = strangers.take();
    return wait ? refuse(429, "wait", { retry: wait }) : no();
  }

  function failedDevice(device, what) {
    log.add(device.name, what, "no");
    if (!buckets.has(device.id)) buckets.set(device.id, new Bucket(10, 10 * SECOND, steady));
    const wait = buckets.get(device.id).take();
    return wait ? refuse(429, "wait", { retry: wait }) : no();
  }

  // ---- levels

  function checkLevels(wanted, phrase) {
    if (!Array.isArray(wanted) || !wanted.length || !wanted.every(l => levels.includes(l))) {
      throw new Error(`levels: some of ${levels.join(", ")}`);
    }
    const strong = wanted.filter(l => passkeyOnly.includes(l));
    if (phrase && strong.length) throw new Error(`a device with a phrase cannot have ${strong.join(", ")}`);
    return levels.filter(l => wanted.includes(l));
  }

  function rights(session) {
    const device = find(session.device);
    if (!device) return [];
    return device.how === "passkey" ? device.levels : device.levels.filter(l => !passkeyOnly.includes(l));
  }

  // ---- pairing

  function current() {
    if (pairing && steady() >= pairing.end) {
      pairing = null;
      changed();
    }
    return pairing;
  }

  function pair({ name, levels: wanted, phrase = false } = {}) {
    const granted = checkLevels(wanted, phrase);
    if (vault.data.devices.length >= MAX_DEVICES) throw new Error("too many devices: remove one first");
    const code = String(randomInt(10 ** 8)).padStart(8, "0");
    pairing = {
      stage: "code", code: hash(code), tries: 0,
      end: steady() + CODE, name: nameOf(name), levels: granted, phrase: phrase === true,
    };
    changed();
    return { code, until: now() + CODE };
  }

  function takeCode({ code, name, key, sig }) {
    const p = current();
    if (!p || p.stage !== "code") throw failed("pair");
    const right = same(hash(String(code)), p.code);
    if (!right || !signedBy(key, text("pair", code, name, key?.x, key?.y), sig)) {
      p.tries++;
      if (p.tries >= CODE_TRIES) {
        pairing = null;
        log.add(null, "pair", "too many wrong codes");
        changed();
      }
      throw failed("pair");
    }
    const ticket = random(), salt = random(16);
    const words = hash(text("words", key.x, key.y, salt)).readUInt32BE(0) % 1_000_000;
    Object.assign(p, {
      stage: "asks", id: random(12), code: null, ticket: hash(ticket), key: pointOf(key), end: steady() + CODE,
      name: nameApart(p.name || nameOf(name), vault.data.devices.map(d => d.name)), words: String(words).padStart(6, "0"), tries: 0,
    });
    log.add(p.name, "pair", "asks");
    asks({ id: p.id, name: p.name, words: p.words });
    changed();
    return { ticket, salt };
  }

  /** The click at the PC. */
  function answer(id, yes) {
    const p = current();
    if (!p || p.stage !== "asks" || p.id !== id) return false;
    log.add(p.name, "pair", yes === true ? "accepted" : "refused");
    if (yes === true) Object.assign(p, { stage: "enrol", end: steady() + ENROL });
    else pairing = null;
    changed();
    return true;
  }

  function byTicket(ticket) {
    const p = current();
    if (!p?.ticket || !same(hash(String(ticket)), p.ticket)) throw failed("pair");
    return p;
  }

  function wait({ ticket }) {
    const p = byTicket(ticket);
    return p.stage === "enrol" ? { state: "yes", phrase: p.phrase } : { state: "waiting" };
  }

  async function enrol({ ticket, sig, passkey, phrase }) {
    const p = byTicket(ticket);
    if (p.stage !== "enrol" || p.busy) throw failed("enrol");
    const signed = text("enrol", ticket);
    if (!signedBy(p.key, signed, sig)) throw failed("enrol");

    const device = {
      id: random(16), name: p.name, key: p.key, levels: p.levels, since: now(), last: null, wrong: 0,
    };
    if (passkey) {
      try {
        const { origin, rpId } = place();
        device.passkey = checkNewPasskey(passkey, { text: signed, origin, rpId });
      } catch {
        throw failed("enrol");
      }
      if (vault.data.devices.some(d => d.passkey?.id === device.passkey.id)) throw failed("enrol");
      device.how = "passkey";
    } else {
      if (!p.phrase) throw failed("enrol");
      if (!goodPhrase(phrase)) throw refuse(400, "short");
      const salt = random(16);
      p.busy = true;
      try {
        device.phrase = { salt, hash: (await stretched(phrase, salt)).toString("base64url") };
      } finally {
        p.busy = false;
      }
      device.how = "phrase";
      if (current() !== p) throw no(); // called off meanwhile
    }
    vault.save(data => { data.devices.push(device); }, { first: true });
    pairing = null;
    log.add(device.name, "enrol", device.how);
    changed();
    return { device: device.id };
  }

  function goodPhrase(phrase) {
    if (typeof phrase !== "string" || phrase.length > 400) return false;
    const letters = [...phrase.normalize("NFKC").trim()];
    return letters.length >= 12 && new Set(letters).size >= 5;
  }

  // ---- signing in

  // The nonce carries its own end and a seal, so that a flood of them takes no memory from the owner.
  const sealed = (device, body) => createHmac("sha256", secret).update(`${device}|${body}`).digest();

  function begin({ device }) {
    const body = `${(steady() + NONCE).toString(36)}.${random(16)}`;
    return { nonce: `${body}.${sealed(String(device), body).toString("base64url")}` };
  }

  function freshNonce(device, nonce) {
    const [end, salt, seal] = String(nonce).split(".");
    if (!seal || usedNonces.has(nonce)) return false;
    try {
      if (!same(bytesOf(seal, 32), sealed(String(device), `${end}.${salt}`))) return false;
    } catch {
      return false;
    }
    return nonce === `${end}.${salt}.${seal}` && steady() < parseInt(end, 36);
  }

  async function enter({ device: id, nonce, sig, passkey, phrase }) {
    const device = typeof id === "string" ? find(id) : undefined;
    const signed = text("enter", id, nonce);
    // Someone unknown is checked against a key of nobody: the same work, the same answer.
    const right = signedBy(device?.key ?? nobody, signed, sig);
    if (!freshNonce(id, nonce) || !right || !device) throw failed("enter");
    usedNonces.set(nonce, steady() + NONCE);

    if (device.how === "passkey") {
      if (!provePasskey(device, passkey, signed)) throw failedDevice(device, "enter");
    } else {
      await provePhrase(device, phrase);
    }
    return openSession(id);
  }

  /** The device alone, without the person. It may do what the PC allows it now. `leave`, `quit` or a new term ends it; fewer rights do not. */
  function comeBack({ device: id, nonce, sig }) {
    const device = typeof id === "string" ? find(id) : undefined;
    const right = signedBy(device?.key ?? nobody, text("back", id, nonce), sig);
    if (!freshNonce(id, nonce) || !right || !device) throw failed("enter");
    usedNonces.set(nonce, steady() + NONCE);
    // The key was right, so this is no failure of a stranger: it is only asked for the person again.
    if (term() === null || device.stays !== term() || wanted(id) || device.wrong >= PHRASE_TRIES) throw no();
    return openSession(id, "back");
  }

  function provePasskey(device, passkey, signed) {
    try {
      const { origin, rpId } = place();
      const count = checkPasskey(passkey, device.passkey, { text: signed, origin, rpId });
      if (count !== device.passkey.count) change(device.id, d => { d.passkey.count = count; });
      return true;
    } catch {
      return false;
    }
  }

  async function provePhrase({ id, name, phrase: known }, phrase) {
    if (find(id).wrong >= PHRASE_TRIES) throw refuse(403, "pc");
    const left = (waits.get(id) ?? 0) - steady();
    if (left > 0 || trying.has(id)) {
      throw refuse(429, "wait", { retry: Math.max(1, Math.ceil(left / SECOND)) });
    }
    if (typeof phrase !== "string" || phrase.length > 400) throw no();
    // Counted before it is known to be wrong: many at once do not get more tries than one after the other.
    trying.add(id);
    const before = ends;
    let right;
    try {
      const wrong = change(id, d => ++d.wrong);
      waits.set(id, steady() + Math.min(2 ** wrong, 300) * SECOND);
      right = same(await stretched(phrase, known.salt), Buffer.from(known.hash, "base64url"));
    } finally {
      trying.delete(id);
    }
    if (before !== ends || !find(id)) throw no(); // ended or removed meanwhile
    if (!right) {
      log.add(name, "enter", "no");
      throw no();
    }
    waits.delete(id);
    change(id, d => { d.wrong = 0; });
  }

  // ---- sessions

  /**
   * When the person was last there. After a new beginning of the PC only the clock on the wall can tell, from the list. One that stands
   * before what was noted tells nothing: then it is too long ago.
   */
  function person(id) {
    if (!people.has(id)) {
      const device = find(id), ago = at => (Number.isFinite(at) && at <= now() ? now() - at : Infinity);
      people.set(id, { proved: steady() - ago(device?.proved), used: steady() - ago(device?.used) });
    }
    return people.get(id);
  }
  const wanted = id => steady() - person(id).used >= AWAY || steady() - person(id).proved >= LONGEST;

  function used(id) {
    person(id).used = steady();
    // The disk needs it only for a new beginning, and not at every touch.
    if (!(Math.abs(now() - find(id).used) < 5 * MINUTE)) change(id, d => { d.used = now(); });
  }

  /** `how`: "ok", the person proved to be there; or "back", the device came by itself, and that is no sign of a person. */
  function openSession(id, how = "ok") {
    const stays = term() !== null, proved = how === "ok";
    if (proved) people.set(id, { proved: steady(), used: steady() });
    const device = change(id, d => {
      d.last = now();
      if (stays && proved) Object.assign(d, { stays: term(), proved: now(), used: now() });
      return d;
    });
    const mine = [...sessions.values()].filter(s => s.device === id);
    if (mine.length >= MAX_SESSIONS) end(mine.find(s => !s.streams?.size) ?? mine[0]); // first one whose page is gone
    const token = random();
    const session = {
      id: random(12), key: hash(token).toString("hex"), device: id, name: device.name,
      since: now(), last: now(), begun: steady(), touched: steady(), proofs: new Map(), abort: new AbortController(),
    };
    sessions.set(session.key, session);
    log.add(device.name, "enter", how);
    changed();
    return { token, name: device.name, levels: rights(session), how: device.how, idle: stays ? AWAY : IDLE, used: steady() - person(id).used, stays };
  }

  const late = s => (term() === null ? steady() - s.touched >= IDLE || steady() - s.begun >= LONGEST : wanted(s.device));
  const over = s => late(s) || !find(s.device);

  /**
   * The person goes. Where devices stay in, all that is open on this device ends, in every tab, and it does not come back without them.
   * Otherwise only this session does: the others end by the clock.
   */
  function leave(session) {
    if (term() === null) return end(session, "left");
    leaveAll(session.device);
  }

  function leaveAll(id) {
    if (find(id)?.stays !== undefined) change(id, d => { delete d.stays; }, { takes: true });
    for (const s of [...sessions.values()]) if (s.device === id) end(s, "left");
  }

  /** The same without a session, by the key of the device: for a "Leave" that did not arrive when it was pressed. */
  function quit({ device: id, nonce, sig }) {
    const device = typeof id === "string" ? find(id) : undefined;
    const right = signedBy(device?.key ?? nobody, text("quit", id, nonce), sig);
    if (!freshNonce(id, nonce) || !right || !device) throw failed("enter");
    usedNonces.set(nonce, steady() + NONCE);
    leaveAll(id);
    return {};
  }

  function end(session, why = "ended") {
    if (!sessions.delete(session.key)) return;
    session.proofs.clear();
    session.abort.abort();
    log.add(session.name, "session", why);
    ended(session);
    changed();
  }

  /** The session of a token, or undefined. `touched`: the person was there, not only their page. */
  function sessionOf(token, touched) {
    const session = sessions.get(hash(token).toString("hex"));
    if (!session) return undefined;
    if (over(session)) {
      end(session);
      return undefined;
    }
    if (touched) {
      Object.assign(session, { last: now(), touched: steady() });
      if (term() !== null) used(session.device);
    }
    return session;
  }

  const alive = session => sessions.get(session.key) === session && !over(session);

  function sweep() {
    current();
    for (const session of [...sessions.values()]) if (over(session)) end(session);
    for (const [nonce, until] of usedNonces) if (steady() >= until) usedNonces.delete(nonce);
  }

  function endAll(why) {
    ends++;
    for (const session of [...sessions.values()]) end(session, why);
  }

  /** Nothing of before is worth anything after this. */
  function shutDown() {
    endAll("off");
    pairing = null;
    secret = randomBytes(32);
    usedNonces.clear();
  }

  // ---- a fresh proof for one action

  const proofText = (session, nonce, action) =>
    text("prove", session.device, nonce, action.method, action.path, action.body, action.what);

  function askProof(session, action) {
    if (find(session.device)?.how !== "passkey") throw refuse(403, "proof");
    for (const [nonce, p] of session.proofs) if (steady() >= p.until) session.proofs.delete(nonce);
    if (session.proofs.size >= MAX_PROOFS) session.proofs.delete(session.proofs.keys().next().value);
    const nonce = random(16);
    session.proofs.set(nonce, { until: steady() + NONCE, text: proofText(session, nonce, action) });
    return refuse(428, "proof", { nonce, what: action.what });
  }

  function takeProof(session, header, action) {
    const device = find(session.device);
    let proof = null;
    try { proof = JSON.parse(bytesOf(header, 8192).toString()); } catch { /* stays null */ }
    const asked = session.proofs.get(proof?.nonce);
    session.proofs.delete(proof?.nonce); // gone before it is looked at: once is once
    const signed = asked && proofText(session, proof.nonce, action);
    const right = asked && steady() < asked.until && asked.text === signed;
    if (!device?.passkey || !right || !provePasskey(device, proof, signed)) {
      throw device ? failedDevice(device, "prove") : no();
    }
  }

  // ---- the devices, as the PC sees them

  const seen = d => ({
    id: d.id, name: d.name, levels: [...d.levels], how: d.how, since: d.since, last: d.last,
    blocked: d.wrong >= PHRASE_TRIES,
  });

  function remove(id) {
    const device = find(id);
    if (!device) return false;
    vault.save(data => { data.devices = data.devices.filter(d => d.id !== id); }, { takes: true });
    for (const s of [...sessions.values()]) if (s.device === id) end(s, "removed");
    log.add(device.name, "device", "removed");
    changed();
    return true;
  }

  function setLevels(id, wanted) {
    const device = find(id);
    if (!device) return false;
    const granted = checkLevels(wanted, device.how === "phrase");
    const left = device.levels.filter(l => granted.includes(l));
    const set = (to, how) => change(id, d => { d.levels = to; }, how);
    if (left.length < device.levels.length) {
      set(left, { takes: true });
      // With fewer rights everything that is open ends: what an open stream or page shows was granted by the old ones.
      for (const s of [...sessions.values()]) if (s.device === id) end(s, "levels");
      changed();
    }
    if (left.length < granted.length) set(granted, { first: true });
    log.add(device.name, "levels", granted.join(" "));
    changed();
    return true;
  }

  function unblock(id) {
    if (!find(id)) return false;
    change(id, d => { d.wrong = 0; });
    waits.delete(id);
    changed();
    return true;
  }

  return {
    pair, takeCode, answer, wait, enrol, begin, enter, comeBack, quit, leave, sessionOf, alive, rights, end, endAll, sweep, shutDown,
    askProof, takeProof, remove, setLevels, unblock,
    unpair() { pairing = null; changed(); },
    devices: () => vault.data.devices.map(seen),
    sessions: () => [...sessions.values()].filter(s => !over(s)).map(s => ({
      id: s.id, device: s.device, name: s.name, since: s.since, last: s.last,
      there: !!s.streams?.size || steady() - s.touched < MINUTE, // its page is open, or was used a moment ago
    })),
    live: () => [...sessions.values()].filter(alive),
  };
}
