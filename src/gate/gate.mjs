// The gate: the only way from the owner's phone or laptop into this app. README.md beside this file has the contract.
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  address, drop, forged, forwardClock, keep, listen, openLines, readBody, Refusal, refuse, send, sendJson, shellHeaders, stranger,
} from "./http.mjs";
import { openLog, openVault } from "./keep.mjs";
import { openPages } from "./pages.mjs";
import { openSignIn } from "./signin.mjs";

export { refuse };

const DAY = 24 * 60 * 60 * 1000, LONGEST = 14 * DAY;
const BEAT = 20_000, MAX_STREAMS = 3, MAX_WAITING = 1024 * 1024;
const TAILSCALE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2,}ts\.net$/;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
  ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".wav": "audio/wav",
};
const CLIENT = fileURLToPath(new URL("./web/gate.js", import.meta.url));

const MEANWHILE = "gate: it was turned off meanwhile";

export function openGate(options) {
  const { app, file, port, levels, seal, unseal, passkeyOnly = ["decide"], now = Date.now, tick = 5000, again = 60_000, stay = false } = options;
  const run = options.run ?? (() => performance.now());
  const steady = forwardClock(now, options.run);
  if (!/^[a-z]{2,20}$/.test(app)) throw new Error("gate: app");
  if (typeof seal !== "function" || typeof unseal !== "function") throw new Error("gate: seal and unseal are needed");
  if (!Array.isArray(levels) || !levels.length) throw new Error("gate: levels");

  const listeners = { change: new Set(), asks: new Set(), problem: new Set() };
  const routes = [], files = new Map();
  const vault = openVault({ file, mark: options.mark, app, seal, unseal, trouble: e => problem(e), clock: now });
  const log = openLog({ file: `${file}.log`, now });
  let on = null;     // { host, until, login, origin, hostHeader, pagesOrigin, pagesHost, servers, beat }
  let starting = null, opening = null; // { turn, done }, one at a time: a second call gets the answer of the first
  let turns = 0;      // how often it was turned off, so that an opening on its way notices
  let today = null;   // { host, until, login, since, begun }: a choice for today is only here, and so a restart ends it
  let past = null;    // since when, by run(), the clock on the wall stands past the end without a break
  let waiting = null; // why it is closed although it was chosen
  let wanted = false; // the app has asked for it: before that nothing opens by itself
  let pages = null, pagesPort = 0;

  /** What listens to the gate may fail without taking it along. */
  function emit(what, value) {
    for (const fn of listeners[what]) {
      try {
        fn(value);
      } catch (e) {
        if (what !== "problem") problem(e);
      }
    }
  }
  const problem = e => emit("problem", e);

  const door = openSignIn({
    app, vault, log, now, steady, levels, passkeyOnly,
    place: () => ({ origin: on.origin, rpId: on.host }),
    term: () => (stay ? chosen()?.term ?? chosen()?.since ?? null : null), // an older list has no term
    changed: () => emit("change"),
    asks: who => emit("asks", who),
    ended(session) {
      // The last line leaves before the connection is cut: without it the browser takes this for a network that went
      // for a moment, and keeps what it shows.
      for (const res of session.streams ?? []) {
        res.end(`${JSON.stringify({ what: "out" })}\n`);
        res.destroy();
      }
      // An answer that is on its way stops here. One that has not begun yet says "out" by itself.
      for (const res of session.answers ?? []) if (res.headersSent) drop(res);
      pages?.ended(session.id);
    },
  });

  // ---- what the app offers

  function notYet() {
    if (on) throw new Error("gate: routes and files are given before start");
  }

  function route(method, pattern, { level, proof, max, log: logged = method === "POST" } = {}, run) {
    notYet();
    const name = `${method} ${pattern}`;
    if (method !== "GET" && method !== "POST") throw new Error(`gate: ${name}: GET or POST`);
    if (!levels.includes(level)) throw new Error(`gate: ${name}: a level is needed`);
    if (proof !== undefined && typeof proof !== "function") throw new Error(`gate: ${name}: proof`);
    if (typeof run !== "function") throw new Error(`gate: ${name}: nothing to run`);
    if (!/^(?:\/(?::?[\w.-]+|\*\w+$))+$/.test(pattern) || pattern.startsWith("/gate/")) {
      throw new Error(`gate: ${name}: address`);
    }
    if (routes.some(r => r.name === name)) throw new Error(`gate: ${name}: twice`);
    routes.push({ name, method, parts: pattern.slice(1).split("/"), level, proof, max, logged, run });
  }

  function addFiles(map) {
    notYet();
    for (const [at, given] of Object.entries(map)) {
      if (!/^\/[\w./-]*$/.test(at) || at.startsWith("/gate/")) throw new Error(`gate: file ${at}`);
      const from = typeof given === "string" ? given : given.file;
      const type = given.type ?? TYPES[path.extname(from ?? at)];
      if (!type) throw new Error(`gate: file ${at}: type`);
      files.set(at, { type, body: from ? fs.readFileSync(from) : Buffer.from(given.body) });
    }
  }
  addFiles({ "/gate.js": CLIENT });

  function addPages({ port: second, serve }) {
    notYet();
    if (typeof serve !== "function") throw new Error("gate: pages: serve");
    if (second === port && port !== 0) throw new Error("gate: pages need a port of their own");
    pagesPort = second;
    pages = openPages({
      serve, now: steady, problem, ...(stay && { longest: Infinity }), // with the session it was opened from
      place: () => ({ host: on.pagesHost, origin: on.pagesOrigin, shell: on.origin, login: on.login }),
    });
  }

  // ---- on and off

  // The rule of time: it is open exactly while the clock on the wall stands between the moment it was turned on and its end.
  // Outside of that it is closed, and it looks again each minute. Nobody from afar can set that clock.

  const chosen = () => today ?? vault.data.on;

  /** What is chosen, against the time: "" it fits, "clock" it is before, "over" it is after, "off" there is nothing, or not any more. */
  function look() {
    const choice = chosen();
    if (!choice) return "off";
    const wall = now(), passed = run();
    past = wall >= choice.until ? past ?? passed : null;
    // A day of running past the end is no wrong clock. One for today ends after a day in any case.
    if ((past !== null && passed - past >= DAY) || (today && passed - today.begun >= DAY)) {
      off();
      return "off";
    }
    return wall < choice.since ? "clock" : past !== null ? "over" : "";
  }

  /** Whatever is opening just now, to be waited for. */
  const under = () => Promise.allSettled([starting?.done, opening?.done]);

  // Off wins over what began before it: each opening knows the turn in which it was asked for, and what is asked for after an
  // off is not the same call any more.
  function start(choice) {
    if (starting?.turn !== turns) {
      const mine = { turn: turns };
      mine.done = begin(choice, turns, under()).finally(() => { if (starting === mine) starting = null; });
      starting = mine;
    }
    return starting.done;
  }

  async function begin({ host, until, login, wait = false }, turn, before) {
    if (vault.problem) throw new Error(`gate: the list of devices cannot be opened: ${vault.problem}`);
    const local = host === "localhost"; // for tests: nothing outside this computer has this name
    if (!local && !TAILSCALE.test(host)) throw new Error("gate: host is the full name in Tailscale, name.tailnet.ts.net");
    if (!Number.isFinite(until) || until <= now()) throw new Error("gate: until when?");
    if (until > now() + LONGEST) throw new Error("gate: at most 14 days");
    if (login !== undefined && !(typeof login === "string" && login.trim())) throw new Error("gate: login");
    for (const p of pages ? [port, pagesPort] : [port]) {
      if (!Number.isInteger(p) || p > 65535 || (p < 1024 && !(local && p === 0))) throw new Error("gate: port");
    }
    await before;
    if (turn !== turns) throw new Error(MEANWHILE);
    if (on) throw new Error("gate: it is on already");
    const choice = { host, until, login: login?.trim().toLowerCase(), since: now(), term: randomUUID() };
    // Until it is really on, the choice of before stays as it is.
    await openFor(choice, turn, () => {
      vault.save(data => { data.on = wait === true ? choice : null; data.host = host; }, { first: wait === true || !!vault.data.on, counts: true });
      today = wait === true ? null : { ...choice, begun: run() };
      past = null;
      wanted = true;
    });
  }

  async function openFor({ host, until, login }, turn, keep = () => {}) {
    const servers = [];
    try {
      servers.push(await listen(port, (req, res) => handle(req, res)));
      if (pages) servers.push(await listen(pagesPort, onPage));
      if (turn !== turns) throw new Error(MEANWHILE);
      keep();
    } catch (e) {
      for (const server of servers) cut(server);
      throw turn === turns ? e : new Error(MEANWHILE);
    }
    const [main, second] = servers.map(server => `${host}:${server.address().port}`);
    const scheme = host === "localhost" ? "http" : "https";
    waiting = null;
    on = {
      host, until, login, servers, beat: steady(),
      hostHeader: main, origin: `${scheme}://${main}`,
      pagesHost: second, pagesOrigin: second && `${scheme}://${second}`,
    };
    log.add(null, "gate", "on");
    emit("change");
  }

  function cut(server) {
    server.close();
    server.closeAllConnections();
  }

  /** Everything ends before anything is awaited: after this line nobody is in. */
  function shutDown(why) {
    if (!on) return;
    const { servers } = on;
    door.shutDown();
    on = null;
    for (const server of servers) cut(server);
    log.add(null, "gate", why);
  }

  /** It is off, whatever the disk says of it: state().unsaved. */
  function off() {
    turns++;
    if (waiting) log.add(null, "gate", "off");
    waiting = today = past = null;
    shutDown("off");
    vault.drop();
    emit("change");
  }
  /** It is off after this line. Its promise ends when no port listens any more, also of what was just opening. */
  function stop() {
    const before = under();
    off();
    return before.then(() => {});
  }

  /** The app ends. */
  async function close() {
    const before = under();
    turns++;
    clocks.forEach(clearInterval);
    waiting = today = null;
    shutDown("closed");
    vault.reopen(); // the last try
    vault.settle();
    emit("change");
    await before;
  }

  /** Opens what was chosen, now or as soon as it can be → whether it is on. */
  function resume() {
    wanted = true;
    return attempt();
  }
  function attempt() {
    const is = () => on !== null;
    if (starting?.turn === turns) return starting.done.then(is, is);
    if (opening?.turn !== turns) {
      const mine = { turn: turns };
      mine.done = tryChoice(turns, under()).finally(() => { if (opening === mine) opening = null; });
      opening = mine;
    }
    return opening.done;
  }
  async function tryChoice(turn, before) {
    await before;
    if (turn !== turns) return false;
    if (on) return true;
    let why = vault.problem ? "off" : look(), wrong = null;
    if (!why) {
      try {
        await openFor(chosen(), turn);
        return true;
      } catch (e) {
        if (turn !== turns) return false;
        wrong = e;
        why = e.code === "EADDRINUSE" || e.code === "EACCES" ? "port" : "start";
      }
    }
    waits(why, wrong);
    return false;
  }

  function waits(why, wrong) {
    if (why === "off") why = null;
    if (why === waiting) return;
    waiting = why;
    if (wrong) problem(wrong);
    if (why) log.add(null, "gate", `waits: ${why}`);
    emit("change");
  }

  /** Whether it is on and the time fits. When not, nobody is in after this line. */
  function open() {
    if (!on) return false;
    const why = look();
    if (why && why !== "off") {
      shutDown(`waits: ${why}`);
      waiting = why;
      emit("change");
    }
    return !why;
  }

  /** Reads the files again when they could not be opened → whether they are now. */
  function reopen() {
    const before = vault.problem;
    if (before === null) return true;
    vault.reopen();
    if (vault.problem !== before) emit("change");
    if (vault.problem === null && wanted) attempt();
    return vault.problem === null;
  }

  function sweep() {
    if (vault.problem && vault.owed) reopen();
    if (vault.settle()) emit("change");
    if (!open()) return;
    door.sweep();
    pages?.sweep();
    if (steady() - on.beat >= BEAT) {
      on.beat = steady();
      for (const session of door.live()) line(session, { what: "beat" });
    }
  }

  const clocks = [
    setInterval(sweep, tick),
    setInterval(() => { if (vault.problem) reopen(); else if (wanted && !on) attempt(); }, again),
  ];
  clocks.forEach(clock => clock.unref());

  // ---- requests

  function onPage(req, res) {
    if (!open()) return res.destroy();
    pages.handle(req, res);
  }

  async function handle(req, res) {
    try {
      if (!open()) return res.destroy();
      await answer(req, res);
    } catch (e) {
      if (!(e instanceof Refusal)) problem(e);
      const { status, code, more } = e instanceof Refusal ? e : refuse(500, "failed");
      if (more.retry && !res.headersSent) res.setHeader("retry-after", String(more.retry));
      sendJson(req, res, status, { error: code, ...more });
    }
  }

  async function answer(req, res) {
    const at = address(req.url);
    const first = req.method === "GET" && at?.path === "/";
    const odd = stranger(req, { host: on.hostHeader, login: on.login }) ?? forged(req, { origin: on.origin, first });
    if (odd) {
      log.stranger("request", odd);
      throw refuse(403, "no");
    }
    if (!at) throw refuse(400, "bad");
    if (req.method !== "GET" && req.method !== "POST") throw refuse(405, "bad");

    const found = req.method === "GET" && files.get(at.path);
    if (found) return send(req, res, 200, found.body, { "content-type": found.type, ...shellHeaders(on.pagesOrigin) });
    if (req.method === "GET" && at.path === "/gate/here") return sendJson(req, res, 204);

    const call = req.method === "POST" && Object.hasOwn(entry, at.path) && entry[at.path];
    if (call) {
      const { value } = await readBody(req);
      if (!open()) return res.destroy();
      return sendJson(req, res, 200, await call(value));
    }
    await inside(req, res, at);
  }

  /** The few calls that are open to somebody who is not in yet. */
  const entry = {
    "/gate/pair": door.takeCode,
    "/gate/wait": door.wait,
    "/gate/enrol": door.enrol,
    "/gate/begin": door.begin,
    "/gate/enter": door.enter,
    "/gate/back": door.comeBack,
    "/gate/quit": door.quit,
  };

  /** From here on a session is needed: without one, an address that exists and one that does not look the same. */
  async function inside(req, res, at) {
    const token = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization ?? "")?.[1];
    const session = token && door.sessionOf(token, req.headers["gate-touched"] === "1");
    if (!session) throw refuse(401, "out");
    keep(req);

    if (req.method === "GET" && at.path === "/gate/stream") return openStream(res, session);
    const own = req.method === "POST" && at.path;
    if (own === "/gate/alive" || own === "/gate/leave") {
      await readBody(req);
      if (own === "/gate/leave") door.leave(session);
      return sendJson(req, res, 204);
    }

    const { wanted, params } = match(req.method, at.parts);
    if (!wanted) throw refuse(404, "missing");
    session.answers ??= new Set();
    session.answers.add(res);
    res.on("close", () => session.answers.delete(res));
    const allowed = () => door.alive(session) && door.rights(session).includes(wanted.level);
    if (!allowed()) {
      log.add(session.name, wanted.name, "level");
      throw refuse(403, "level");
    }
    // What is waited for takes its time: the device may have been removed meanwhile, or the span be over.
    const still = () => { if (!open() || !allowed()) throw refuse(401, "out"); };
    const { bytes, value } = await readBody(req, wanted.max);
    still();
    const ctx = contextOf(req, session, at, params, value);
    if (wanted.proof) {
      const what = await wanted.proof(ctx);
      still();
      freshProof(req, session, wanted, what, bytes);
    }

    let result;
    try {
      result = await wanted.run(ctx);
    } catch (e) {
      log.add(session.name, wanted.name, e instanceof Refusal ? e.code : "failed");
      throw e;
    }
    if (wanted.logged) log.add(session.name, wanted.name);
    still();
    if (result instanceof Bytes) return send(req, res, 200, result.body, { "content-type": result.type });
    sendJson(req, res, 200, result);
  }

  function match(method, parts) {
    for (const wanted of routes) {
      if (wanted.method !== method) continue;
      const params = Object.create(null);
      if (fits(wanted.parts, parts, params)) return { wanted, params };
    }
    return {};
  }

  function fits(pattern, parts, params) {
    for (let i = 0; i < pattern.length; i++) {
      const part = pattern[i];
      if (part[0] === "*") {
        const rest = parts.slice(i);
        params[part.slice(1)] = rest.join("/");
        return rest.length > 0 && !rest.includes("");
      }
      if (part[0] === ":") {
        if (!parts[i]) return false;
        params[part.slice(1)] = parts[i];
      } else if (part !== parts[i]) {
        return false;
      }
    }
    return pattern.length === parts.length;
  }

  function contextOf(req, session, at, params, body) {
    return {
      method: req.method, path: at.path, params, query: at.query, body,
      device: { id: session.device, name: session.name },
      session: session.id, levels: door.rights(session), signal: session.abort.signal,
      bytes: (data, type) => new Bytes(data, type),
      openPage(data) {
        if (!pages) throw new Error("gate: there are no pages here");
        if (!door.alive(session)) throw refuse(401, "out");
        return pages.open(session.id, data);
      },
      closePage: key => pages?.close(session.id, key) ?? false,
    };
  }

  function freshProof(req, session, wanted, what, bytes) {
    if (typeof what !== "string" || !what) throw new Error(`gate: ${wanted.name}: proof gave no text`);
    const body = bytes ? createHash("sha256").update(bytes).digest("base64url") : "";
    const action = { method: req.method, path: req.url, body, what };
    if (req.headers["gate-proof"] === undefined) throw door.askProof(session, action);
    door.takeProof(session, req.headers["gate-proof"], action);
    log.add(session.name, wanted.name, "proved");
  }

  // ---- the stream

  function openStream(res, session) {
    session.streams ??= new Set();
    if (session.streams.size >= MAX_STREAMS) session.streams.values().next().value.destroy();
    session.streams.add(res);
    res.on("close", () => { session.streams.delete(res); if (stay) emit("change"); });
    openLines(res);
    line(session, { what: "open" }, [res]);
    if (stay) emit("change"); // who is there is another now
  }

  function line(session, message, streams = session.streams ?? []) {
    const text = `${JSON.stringify(message)}\n`;
    for (const res of streams) {
      // Someone who reads too slowly loses the stream, not the app its memory.
      if (res.writableLength > MAX_WAITING) res.destroy();
      else res.write(text);
    }
  }

  function push(what, data, { level } = {}) {
    if (!levels.includes(level)) throw new Error("gate: push: a level is needed");
    if (["open", "beat", "out"].includes(what)) throw new Error("gate: push: this name is taken");
    if (!open()) return;
    for (const session of door.live()) {
      if (door.rights(session).includes(level)) line(session, { what, data });
    }
  }

  return {
    route, files: addFiles, pages: addPages, start, stop, close, resume, reopen, push,
    pair(wanted) {
      if (!on) throw new Error("gate: turn it on first");
      return door.pair(wanted);
    },
    unpair: door.unpair, answer: door.answer,
    devices: door.devices, remove: door.remove, setLevels: door.setLevels, unblock: door.unblock,
    sessions: door.sessions, endAll: () => door.endAll("ended at the PC"),
    log: n => log.last(n),
    state: () => ({
      on: on !== null, host: on?.host ?? null, until: on?.until ?? null,
      since: on ? chosen()?.since ?? null : null, origin: on?.origin ?? null, pages: on?.pagesOrigin ?? null, problem: vault.problem, older: vault.older, renewed: vault.renewed,
      unread: vault.unread, gone: vault.gone, unsaved: vault.owed,
      stays: !today && !!vault.data.on, last: vault.data.host ?? null,
      waiting: waiting && { why: waiting, host: chosen().host, until: chosen().until },
    }),
    reset() {
      if (on) throw new Error("gate: turn it off first");
      vault.reset(); // or it throws, and nothing has changed
      turns++;
      waiting = today = null;
      log.add(null, "devices", "begun again");
      emit("change");
    },
    on(what, fn) {
      if (!Object.hasOwn(listeners, what)) throw new Error(`gate: there is no "${what}"`);
      listeners[what].add(fn);
      return () => listeners[what].delete(fn);
    },
  };
}

class Bytes {
  constructor(data, type) {
    if (!/^[\w.+-]+\/[\w.+-]+(?:; ?charset=[\w-]+)?$/.test(type)) throw new Error("gate: type");
    this.body = Buffer.from(data);
    this.type = type;
  }
}
