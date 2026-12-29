import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { openGate, refuse } from "../src/gate/gate.mjs";
import { listen, pour } from "../src/gate/http.mjs";
import { nameApart, nameOf } from "../src/gate/signin.mjs";
import { callOf, Device, seal, setUp, streamOf, unseal, until } from "./gate-kit.mjs";

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const signedIn = async (kit, ...pairing) => {
  const device = new Device(kit);
  assert.equal((await device.pair(...pairing)).status, 200);
  assert.equal((await device.enter()).status, 200);
  return device;
};

// ---- every request

test("only the exact host is served", async t => {
  const kit = await setUp(t), { host } = new URL(kit.gate.state().origin);
  assert.equal((await kit.call("GET", "/")).status, 200);
  for (const other of ["evil.example", `127.0.0.1:${host.split(":")[1]}`, "localhost", `${host}.`, "localhost:1"]) {
    assert.equal((await kit.call("GET", "/", { headers: { host: other } })).status, 403, other);
  }
});

test("a POST needs the exact origin, and a GET that names one too", async t => {
  const kit = await setUp(t), device = await signedIn(kit), body = { text: "a" };
  const say = headers => device.call("POST", "/api/say", { body, headers });
  assert.equal((await say({})).status, 200);
  for (const origin of [undefined, "null", "http://evil.example", "http://localhost", "https://localhost:1"]) {
    assert.equal((await say({ origin })).status, 403, String(origin));
  }
  const own = kit.gate.state().origin;
  assert.equal((await device.call("GET", "/api/all", { headers: { origin: own } })).status, 200);
  for (const origin of ["null", "http://evil.example"]) {
    assert.equal((await device.call("GET", "/api/all", { headers: { origin } })).status, 403);
  }
});

test("what another site sends is refused, and only the first page may be opened from nowhere, by a link or by the app on the home screen", async t => {
  const kit = await setUp(t), device = await signedIn(kit);
  const get = (at, site) => device.call("GET", at, { headers: { "sec-fetch-site": site } });
  assert.equal((await get("/api/all", "same-origin")).status, 200);
  assert.equal((await get("/", "none")).status, 200);
  for (const site of ["none", "same-site", "cross-site"]) assert.equal((await get("/api/all", site)).status, 403);
  for (const site of ["same-site", "cross-site"]) assert.equal((await get("/", site)).status, 403);
  assert.equal((await get("/gate.js", "none")).status, 403);
  // a link in another app, and the app on the home screen of an Android: a page of its own, and nothing else
  const from = (at, site, mode, dest, method = "GET") => device.call(method, at, { headers: { "sec-fetch-site": site, "sec-fetch-mode": mode, "sec-fetch-dest": dest } });
  for (const site of ["same-site", "cross-site"]) {
    assert.equal((await from("/", site, "navigate", "document")).status, 200);
    for (const [mode, dest] of [["navigate", "iframe"], ["navigate", "frame"], ["navigate", "embed"], ["navigate", "object"], ["no-cors", "document"], ["cors", "empty"], ["no-cors", "script"], ["no-cors", "image"], ["navigate", ""], ["", "document"]]) {
      assert.equal((await from("/", site, mode, dest)).status, 403, `${mode} ${dest}`);
    }
    for (const at of ["/api/all", "/gate.js", "/app.webmanifest", "/gate/here", "//", "/x"]) assert.equal((await from(at, site, "navigate", "document")).status, 403, at);
    assert.equal((await from("/", site, "navigate", "document", "POST")).status, 403);
  }
});

test("Tailscale Funnel is refused in every spelling, and so is a header that is said twice", async t => {
  const kit = await setUp(t);
  for (const name of ["Tailscale-Funnel-Request", "tailscale_funnel_request", "Tailscale-Ingress-Src"]) {
    assert.equal((await kit.call("GET", "/", { headers: { [name]: "?1" } })).status, 403, name);
  }
  const { host, port } = new URL(kit.gate.state().origin);
  const said = await raw(port, `GET / HTTP/1.1\r\nHost: ${host}\r\nHost: evil.example\r\nConnection: close\r\n\r\n`);
  assert.match(said, /^HTTP\/1\.1 40[03] /);
  const twice = await raw(port, `GET / HTTP/1.1\r\nHost: ${host}\r\nSec-Fetch-Site: none\r\nSec-Fetch-Site: none\r\nConnection: close\r\n\r\n`);
  assert.match(twice, /^HTTP\/1\.1 403 /);
});

function raw(port, text, { wait = 15_000 } = {}) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, "127.0.0.1", () => text && socket.write(text));
    let said = "";
    socket.on("data", part => { said += part; });
    socket.on("close", () => resolve(said));
    socket.on("error", () => resolve(said));
    socket.setTimeout(wait, () => { socket.destroy(); reject(new Error("still open")); });
  });
}

test("the login of Tailscale has to fit when it was asked for, and opens nothing alone", async t => {
  const kit = await setUp(t);
  await kit.gate.stop();
  await kit.gate.start({ host: "localhost", until: kit.clock.at + HOUR, login: "Me@Example.com" });
  assert.equal((await kit.call("GET", "/")).status, 403);
  assert.equal((await kit.call("GET", "/", { headers: { "tailscale-user-login": "you@example.com" } })).status, 403);
  const mine = { "tailscale-user-login": "me@example.com" };
  assert.equal((await kit.call("GET", "/", { headers: mine })).status, 200);
  assert.equal((await kit.call("GET", "/api/all", { headers: mine })).status, 401);
});

test("bodies: JSON only, small, whole, and an object", async t => {
  const kit = await setUp(t), device = await signedIn(kit);
  const say = more => device.call("POST", "/api/say", more);
  for (const type of ["text/plain", "application/x-www-form-urlencoded", undefined, "application/jsonp"]) {
    assert.equal((await say({ raw: "{}", headers: { "content-type": type } })).status, 415, String(type));
  }
  for (const text of ["", "[]", "null", "\"a\"", "{", "{\"a\":\"\xff"]) assert.equal((await say({ raw: text })).status, 400, text);
  assert.equal((await say({ body: { text: "a".repeat(64 * 1024) } })).status, 413);
  const chunked = { "content-length": undefined, "transfer-encoding": "chunked" };
  assert.equal((await say({ body: { text: "a".repeat(70_000) }, headers: chunked })).status, 413);
  assert.equal((await say({ body: { text: "a" }, headers: { "content-encoding": "gzip" } })).status, 415);
  assert.equal((await device.call("GET", "/api/all", { raw: "{}" })).status, 400);
  assert.equal((await say({ body: { text: "still here" } })).status, 200);
});

test("odd addresses and methods are refused, parts are decoded once", async t => {
  const kit = await setUp(t), device = await signedIn(kit);
  const one = at => device.call("GET", at);
  assert.deepEqual((await one("/api/one/a%20b/c/d.png")).json, { a: "a b", rest: "c/d.png" });
  assert.deepEqual((await one("/api/one/a/%2520")).json, { a: "a", rest: "%20" });
  for (const at of ["/api/one/a/../x", "/api/one/a/%2e%2e/x", "/api/one/a/b%2fc", "/api/one/a/b%5cc", "/api/one/a/%00",
    "/api/one/a/c:d", "/api/one/a/%zz", "//api/all", "/api/all#x", "http://localhost/api/all"]) {
    assert.equal((await one(at)).status, 400, at);
  }
  for (const at of ["/api/one/a", "/api/one/a/", "/api/one//b", "/api/all/", "/API/all"]) assert.equal((await one(at)).status, 404, at);
  for (const method of ["PUT", "DELETE", "OPTIONS", "HEAD"]) {
    const { status, headers } = await device.call(method, "/api/all");
    assert.equal(status, 405, method);
    assert.equal(headers["access-control-allow-origin"], undefined);
  }
});

test("every answer carries the closed headers and no name", async t => {
  const kit = await setUp(t), device = await signedIn(kit);
  const answers = [await kit.call("GET", "/"), await device.call("GET", "/api/all"), await kit.call("GET", "/api/all"),
    await device.call("GET", "/api/picture"), await kit.call("GET", "/", { headers: { host: "x" } })];
  for (const { headers } of answers) {
    assert.equal(headers["cache-control"], "no-store");
    assert.equal(headers["x-content-type-options"], "nosniff");
    assert.equal(headers["referrer-policy"], "no-referrer");
    assert.equal(headers["cross-origin-opener-policy"], "same-origin");
    assert.equal(headers["cross-origin-resource-policy"], "same-origin");
    assert.match(headers["content-security-policy"], /default-src 'none'.*frame-ancestors 'none'/);
    for (const name of ["server", "x-powered-by", "access-control-allow-origin", "set-cookie"]) assert.equal(headers[name], undefined);
  }
  const csp = answers[0].headers["content-security-policy"];
  assert.match(csp, /script-src 'self';/);
  assert.doesNotMatch(csp, /unsafe/);
  assert.match(answers[0].headers["permissions-policy"], /publickey-credentials-get=\(self\).*camera=\(\)/);
  assert.equal(answers[3].headers["content-type"], "image/png");
  assert.equal(answers[3].body, "abc");
});

test("without a session nothing tells which addresses exist", async t => {
  const kit = await setUp(t);
  for (const at of ["/api/all", "/api/nothing", "/gate/stream", "/gate/nothing", "/devices", "/constructor"]) {
    const { status, json } = await kit.call("GET", at);
    assert.deepEqual([status, json], [401, { error: "out" }], at);
  }
  for (const token of ["a".repeat(43), "x", ""]) {
    assert.equal((await kit.call("GET", "/api/all", { headers: { authorization: `Bearer ${token}` } })).status, 401);
  }
});

test("a handler that fails tells nothing outside, and the app goes on", async t => {
  const kit = await setUp(t, {}, gate => {
    gate.route("GET", "/api/gone", { level: "read" }, () => { throw refuse(404, "gone"); });
  });
  const device = await signedIn(kit), broken = await device.call("GET", "/api/broken");
  assert.deepEqual([broken.status, broken.json], [500, { error: "failed" }]);
  assert.equal(kit.problems.at(-1).message, "secret of the inside");
  assert.deepEqual((await device.call("GET", "/api/gone")).json, { error: "gone" });
  assert.equal((await device.call("GET", "/api/all")).status, 200);
});

test("rubbish on the wire and slow ones do not stop it", { timeout: 40_000 }, async t => {
  const kit = await setUp(t), { host, port } = new URL(kit.gate.state().origin);
  await raw(port, "\x00\x01\x02 rubbish\r\n\r\n");
  const start = Date.now();
  const post = `POST /gate/begin HTTP/1.1\r\nHost: ${host}\r\nOrigin: http://${host}\r\nContent-Type: application/json\r\nContent-Length: 50\r\n\r\n{`;
  await Promise.all([
    raw(port, "", { wait: 30_000 }),
    raw(port, `GET / HTTP/1.1\r\nHost: ${host}\r\n`, { wait: 30_000 }),
    raw(port, post, { wait: 30_000 }),
  ]);
  assert.ok(Date.now() - start < 28_000);
  assert.equal((await kit.call("GET", "/")).status, 200);
  assert.deepEqual(kit.problems, []);
});

test("a refused body without end, or one that hardly moves, gets its answer and is cut, and holds nobody up", { timeout: 40_000 }, async t => {
  const kit = await setUp(t), device = await signedIn(kit), { host, port } = new URL(kit.gate.state().origin);
  // Sends the head and then `chunk` every `every` ms, or as fast as it goes, until the other side ends it.
  const pour = (at, { chunk, every, length, token }) => new Promise(done => {
    const from = Date.now(), out = { text: "", sent: 0 }, socket = net.connect(port, "127.0.0.1");
    const end = () => { clearInterval(timer); done({ ...out, status: Number(out.text.split(" ")[1]), took: Date.now() - from }); };
    const more = () => { while (!socket.destroyed) { out.sent += chunk.length; if (!socket.write(chunk) || every) return; } };
    const size = length ? `content-length: ${length}` : "transfer-encoding: chunked";
    socket.write(`POST ${at} HTTP/1.1\r\nhost: ${host}\r\norigin: http://${host}\r\ncontent-type: application/json\r\n${token ? `authorization: Bearer ${token}\r\n` : ""}${size}\r\n\r\n`);
    const timer = every ? setInterval(more, every) : undefined;
    socket.on("data", data => { out.text += data; }).on("error", () => {}).on("close", end); if (!every) { socket.on("drain", more); more(); }
  });
  const flood = Buffer.concat([Buffer.from("10000\r\n"), Buffer.alloc(65536, 32), Buffer.from("\r\n")]), drop = Buffer.from("1\r\n \r\n"), { token } = device;
  const poured = Promise.all([
    pour("/api/say", { chunk: flood, token }), pour("/api/say", { chunk: flood }),
    pour("/api/say", { chunk: Buffer.from(" "), every: 100, length: 1e9, token }), pour("/api/none", { chunk: drop, every: 100, token }),
    ...Array.from({ length: 20 }, () => pour("/api/say", { chunk: drop, every: 100 })),
  ]);
  let asked = 0, longest = 0, over = false; poured.finally(() => { over = true; });
  while (!over) {
    const from = Date.now(); assert.equal((await device.call("GET", "/api/all")).status, 200);
    longest = Math.max(longest, Date.now() - from); asked++; await new Promise(next => setTimeout(next, 20));
  }
  const all = await poured, [large, stranger, slow, none, ...drops] = all;
  t.diagnostic(`longest: ${Math.max(...all.map(x => x.took))} ms; others: ${asked} asked, ${longest} ms at most; flood: ${stranger.sent} bytes`);
  assert.equal(slow.status, 413); assert.equal(none.status, 404); for (const x of drops) assert.equal(x.status, 401);
  for (const x of all) assert.ok(x.took < 5000, `cut after ${x.took} ms`); for (const x of [large, stranger]) assert.ok(x.sent < 64 * 1024 ** 2, `${x.sent} bytes`);
  assert.ok(asked > 20 && longest < 1000, `${asked} asked, ${longest} ms`); assert.deepEqual(kit.problems, []);
});

/**
 * Opens `many` connections and a new one for each that is cut, from a thread of its own, as another program would.
 * In steps: more than about 230 in one moment are refused by Windows itself, before anybody here hears of them.
 */
async function flood(t, port, many, first) {
  const crowd = new Worker(`
    const net = require("node:net"), { parentPort, workerData: { port, many, first } } = require("node:worker_threads");
    const seen = { opened: 0, cut: 0, refused: 0, open: 0 };
    const one = () => {
      let there = false;
      const socket = net.connect(port, "127.0.0.1", () => { there = true; seen.opened++; seen.open++; if (first) socket.write(first); });
      socket.on("error", () => {}).on("close", () => { if (there) { seen.cut++; seen.open--; } else seen.refused++; setTimeout(one, 20); });
    };
    let begun = 0;
    const more = setInterval(() => { for (let i = 0; i < 50 && begun < many; i++, begun++) one(); if (begun >= many) clearInterval(more); }, 25);
    setInterval(() => parentPort.postMessage(seen), 50);
  `, { eval: true, workerData: { port, many, first } });
  let seen = { opened: 0, cut: 0 };
  crowd.on("message", now => { seen = now; });
  t.after(() => crowd.terminate());
  await until(() => seen.opened >= many && seen.cut > 0, 15_000);
  return () => seen;
}

for (const [name, many, how] of [
  ["silent connections, always new ones", 400, () => ""],
  ["requests of nobody that never end", 1100, host => `POST /gate/begin HTTP/1.1\r\nhost: ${host}\r\norigin: http://${host}\r\ncontent-type: application/json\r\ncontent-length: 50\r\n\r\n{`],
]) test(`${name} do not keep the owner out`, { timeout: 60_000 }, async t => {
  const kit = await setUp(t), device = await signedIn(kit), { host, port } = new URL(kit.gate.state().origin);
  const stream = streamOf(device); // the oldest connection of all
  await until(() => stream.lines.length);
  const crowd = await flood(t, port, many, how(host));
  const end = Date.now() + 5000;
  let asked = 0, longest = 0;
  while (Date.now() < end) {
    const from = Date.now();
    assert.equal((await device.call("GET", "/api/all")).status, 200);
    assert.equal((await device.call("POST", "/api/say", { body: { text: "a" } })).status, 200);
    longest = Math.max(longest, Date.now() - from);
    asked++;
    await new Promise(next => setTimeout(next, 20));
  }
  assert.equal((await device.enter()).status, 200); // and whoever is not in yet can sign in
  kit.gate.push("changed", asked, { level: "read" });
  await until(() => stream.lines.at(-1).data === asked);
  assert.equal(stream.ended, false);
  t.diagnostic(`${JSON.stringify(crowd())}; the owner asked ${asked} times two, ${longest} ms at most`);
  assert.deepEqual(kit.problems, []);
});

test("who connects and says nothing is cut after three seconds, and who waits between two requests is not", { timeout: 20_000 }, async t => {
  const kit = await setUp(t), { host, port } = new URL(kit.gate.state().origin), from = Date.now();
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 }), ports = [];
  const here = () => new Promise((resolve, reject) => http.get({ hostname: "127.0.0.1", port, path: "/gate/here", headers: { host }, agent }, res => {
    ports.push(res.socket.localPort);
    res.resume().on("end", resolve);
  }).on("error", reject));
  await here();
  await raw(port, "", { wait: 15_000 });
  const took = Date.now() - from;
  assert.ok(took > 2500 && took < 5000, `${took} ms`);
  await new Promise(next => setTimeout(next, 1500));
  await here();
  assert.equal(ports[0], ports[1]);
  agent.destroy();
});

test("it listens on this computer only", async t => {
  const servers = [], { listen } = net.Server.prototype;
  net.Server.prototype.listen = function (...args) {
    servers.push(this);
    return listen.apply(this, args);
  };
  t.after(() => { net.Server.prototype.listen = listen; });
  await setUp(t, {}, gate => gate.pages({ port: 0, serve: () => null }));
  net.Server.prototype.listen = listen;
  assert.deepEqual(servers.map(server => server.address().address), ["127.0.0.1", "127.0.0.1"]);
});

// ---- on and off

test("wrong use fails at the start, not open", async t => {
  const kit = await setUp(t), { gate, clock } = kit;
  const fresh = kit.make(), later = clock.at + HOUR;
  assert.throws(() => fresh.route("GET", "/x", {}, () => 1), /level is needed/);
  assert.throws(() => fresh.route("GET", "/x", { level: "all" }, () => 1), /level is needed/);
  assert.throws(() => fresh.route("GET", "/x", { level: "read", proof: true }, () => 1), /proof/);
  assert.throws(() => fresh.route("GET", "/api/all", { level: "read" }, () => 1), /twice/);
  assert.throws(() => fresh.route("GET", "/gate/x", { level: "read" }, () => 1), /address/);
  assert.throws(() => gate.route("GET", "/x", { level: "read" }, () => 1), /before start/);
  assert.throws(() => gate.push("changed", null), /level is needed/);
  assert.throws(() => openGate({ app: "lume", file: "x", port: 1, levels: ["read"] }), /seal/);
  await assert.rejects(fresh.start({ host: "localhost" }), /until when/);
  await assert.rejects(fresh.start({ host: "localhost", until: clock.at + 15 * DAY }), /14 days/);
  for (const host of ["", "evil.example", "PC.tail.ts.net", "ts.net", "pc.ts.net", "a.b.ts.net/x", "127.0.0.1"]) {
    await assert.rejects(fresh.start({ host, until: later }), /full name/, host);
  }
  await assert.rejects(fresh.start({ host: "pc.tail1.ts.net", until: later }), /port/);
  assert.equal(fresh.state().on, false);
  assert.throws(() => fresh.pair({ levels: ["read"] }), /turn it on/);
});

test("stop ends sessions and streams at once, and closes the port", async t => {
  const kit = await setUp(t), device = await signedIn(kit), stream = streamOf(device);
  await until(() => stream.lines.length);
  const { origin } = kit.gate.state(), stopping = kit.gate.stop();
  assert.equal(kit.gate.sessions().length, 0);
  await stopping;
  await until(() => stream.ended);
  assert.deepEqual(stream.lines.at(-1), { what: "out" }); // so that the browser empties itself, and does not wait for the network
  await assert.rejects(callOf(origin, "GET", "/"));
  await kit.gate.start({ host: "localhost", until: kit.clock.at + HOUR });
  assert.equal((await device.call("GET", "/api/all")).status, 401);
  assert.equal((await device.enter()).status, 200); // the pairing is still there
});

test("at its end it goes off by itself", async t => {
  const kit = await setUp(t), device = await signedIn(kit), { origin } = kit.gate.state();
  kit.clock.at += HOUR;
  await assert.rejects(callOf(origin, "GET", "/api/all", { token: device.token }));
  await until(() => !kit.gate.state().on);
  assert.equal(await kit.gate.resume(), false);
});

test("from the end on nothing runs and nothing leaves, also before the next look at the clock", async t => {
  const ran = [], slow = {}, answers = new Promise(resolve => { slow.go = resolve; });
  const kit = await setUp(t, { tick: 60_000 }, gate => {
    gate.route("POST", "/api/late", { level: "say" }, () => { ran.push("late"); });
    gate.route("POST", "/api/proof", { level: "say", proof: () => { ran.push("proof"); return "x"; } }, () => {});
    gate.route("GET", "/api/slow", { level: "read" }, async () => { ran.push("slow"); await answers; return { secret: 1 }; });
  });
  const device = await signedIn(kit);
  // Ten minutes, so that the end comes while the session is still good.
  const open = async () => {
    await kit.gate.stop();
    await kit.gate.start({ host: "localhost", until: kit.clock.at + 10 * MINUTE });
    assert.equal((await device.enter()).status, 200);
  };
  for (const at of ["/api/late", "/api/proof"]) {
    await open();
    const { host, port } = new URL(device.origin), body = "{\"a\":1}";
    const headers = { host, origin: device.origin, "content-type": "application/json", authorization: `Bearer ${device.token}`, "content-length": body.length };
    let req;
    const answer = new Promise(resolve => {
      req = http.request({ hostname: "127.0.0.1", port, method: "POST", path: at, headers, agent: false }, res => { res.resume(); resolve(res.statusCode); });
      req.on("error", () => resolve("cut"));
      req.write(body.slice(0, 4));
    });
    await new Promise(done => setTimeout(done, 100));
    kit.clock.at += 10 * MINUTE;
    req.end(body.slice(4));
    assert.ok([401, "cut"].includes(await answer), at);
    assert.deepEqual([ran, kit.gate.state().on], [[], false], at);
  }
  await open();
  const answer = device.call("GET", "/api/slow").then(a => a.body, () => "cut");
  await until(() => ran.length);
  kit.clock.at += 10 * MINUTE;
  slow.go();
  assert.doesNotMatch(await answer, /secret/);
  await open();
  const stream = streamOf(device);
  await until(() => stream.lines.length);
  kit.gate.push("card", 1, { level: "read" });
  kit.clock.at += 10 * MINUTE;
  kit.gate.push("card", 2, { level: "read" });
  await until(() => stream.ended);
  assert.deepEqual(stream.lines.filter(l => l.what === "card").map(l => l.data), [1]);
});

test("after a restart it goes on until its end, with no session, and stays off when it was turned off", async t => {
  const kit = await setUp(t), device = await signedIn(kit);
  await kit.gate.close();
  kit.gate = kit.make();
  assert.equal(kit.gate.state().on, false);
  assert.equal(await kit.gate.resume(), true);
  assert.equal(kit.gate.state().until, kit.clock.at + HOUR);
  assert.equal((await device.call("GET", "/api/all")).status, 401);
  assert.equal((await device.enter()).status, 200);

  await kit.gate.close();
  kit.gate = kit.make();
  assert.equal(await kit.gate.resume(), true);
  await kit.gate.stop();
  kit.gate = kit.make();
  assert.equal(await kit.gate.resume(), false);
});

// both(ms) is time that passes; clock.at alone is a clock that jumps
const chosen = async (t, more = {}) => {
  const steady = { at: 5 * DAY }, kit = await setUp(t, { run: () => steady.at, again: 20, ...more });
  await kit.gate.stop();
  const end = kit.clock.at + 5 * DAY;
  await kit.gate.start({ host: "localhost", until: end, wait: true });
  const both = ms => { kit.clock.at += ms; steady.at += ms; }, why = () => kit.gate.state().waiting?.why ?? null;
  const restart = async (extra) => { await kit.gate.close(); steady.at = 0; kit.gate = kit.make(extra); return kit.gate.resume(); };
  return { kit, end, both, why, restart, pause: () => new Promise(y => setTimeout(y, 120)) };
};

test("open exactly while the clock on the wall stands between turning on and the end; closed outside, and back by itself", async t => {
  const { kit, end, both, why, restart, pause } = await chosen(t), device = await signedIn(kit), { origin } = kit.gate.state();
  for (const [wrong, says] of [[-300 * DAY, "clock"], [-1, "clock"], [90 * DAY, "over"], [5 * DAY, "over"]]) {
    for (const again of [false, true]) {
      kit.clock.at += wrong;
      if (again) assert.equal(await restart(), false);
      else await assert.rejects(callOf(origin, "GET", "/api/all", { token: device.token }));
      assert.deepEqual([kit.gate.state().on, kit.gate.state().waiting, kit.gate.sessions()], [false, { why: says, host: "localhost", until: end }, []]);
      await pause();
      assert.equal(kit.gate.state().on, false, "closed as long as it lasts");
      kit.clock.at -= wrong;
      await until(() => kit.gate.state().on);
      assert.deepEqual([kit.gate.state().until, why()], [end, null]);
      await kit.gate.close();
      kit.gate = kit.make({ port: Number(new URL(origin).port) });
      assert.equal(await kit.gate.resume(), true);
      assert.equal((await device.enter()).status, 200);
    }
  }
  both(1000);
});

test("a clock that was ahead inside the span when the app opened, and is put right, shuts nobody out", async t => {
  const { kit, end, both, why, restart, pause } = await chosen(t), device = await signedIn(kit);
  both(HOUR);
  kit.clock.at += DAY;
  assert.equal(await restart(), true);
  kit.clock.at -= DAY;
  await pause();
  assert.deepEqual([kit.gate.state().on, why()], [true, null]);
  both(end - kit.clock.at - MINUTE);
  await pause();
  assert.equal(kit.gate.state().on, true, "to the end that was chosen");
  assert.equal(await restart(), true);
  assert.equal((await device.enter()).status, 200);
});

test("a choice is erased by a day of running past its end without a break, and by nothing less", async t => {
  const { kit, end, both, why, restart, pause } = await chosen(t);
  both(end - kit.clock.at);
  await until(() => why() === "over");
  both(23 * HOUR);
  await pause();
  kit.clock.at -= 2 * DAY; // the price that the README names: put back within the span, it is open that much longer
  await until(() => kit.gate.state().on);
  kit.clock.at += 2 * DAY;
  await until(() => why() === "over");
  both(23 * HOUR);
  await pause();
  assert.equal(why(), "over", "the day begins anew");
  both(HOUR);
  await until(() => why() === null);
  kit.clock.at = end - DAY;
  assert.equal(await restart(), false, "for good");
});

test("a choice for today: the same rule, a day of running at most, and never after a restart", async t => {
  const { kit, both, why, restart, pause } = await chosen(t);
  await kit.gate.stop();
  const today = () => kit.gate.start({ host: "localhost", until: kit.clock.at + 5 * HOUR });
  await today();
  assert.deepEqual([kit.gate.state().on, kit.gate.state().stays, kit.gate.state().last], [true, false, "localhost"]);
  kit.clock.at += 9 * DAY;
  await until(() => why() === "over");
  kit.clock.at -= 9 * DAY;
  await until(() => kit.gate.state().on);
  for (let i = 0; i < 23; i++) { both(HOUR); kit.clock.at -= HOUR; } // a clock that stands still
  await pause();
  assert.equal(kit.gate.state().on, true);
  both(HOUR);
  await until(() => !kit.gate.state().on);
  assert.equal(why(), null);
  await today();
  assert.equal(await restart(), false);
  assert.deepEqual([kit.gate.state().on, why()], [false, null]);
});

test("a port that another program holds is waited for, and turning off or closing meanwhile counts", async t => {
  const { kit, end, why, restart, pause } = await chosen(t), other = net.createServer().listen(0, "127.0.0.1");
  await new Promise(resolve => other.once("listening", resolve));
  const { port } = other.address();
  t.after(() => other.close());
  assert.equal(await restart({ port }), false);
  assert.deepEqual([why(), kit.problems.length], ["port", 1]);
  await pause();
  assert.equal(kit.problems.length, 1, "told once");
  // a new choice that does not get on leaves the one that waits
  for (const wait of [true, false]) await assert.rejects(kit.gate.start({ host: "localhost", until: end - DAY, wait }), { code: "EADDRINUSE" });
  assert.deepEqual(kit.gate.state().waiting, { why: "port", host: "localhost", until: end });
  await new Promise(resolve => other.close(resolve));
  await until(() => kit.gate.state().on);
  assert.equal(kit.gate.state().until, end);
  // turned off while it opens: it does not end up on
  await kit.gate.close();
  kit.gate = kit.make({ port });
  const opening = kit.gate.resume();
  await kit.gate.stop();
  assert.equal(await opening, false);
  await pause();
  assert.deepEqual([kit.gate.state().on, why()], [false, null]);
  await assert.rejects(callOf(`http://localhost:${port}`, "GET", "/"));
  assert.equal(await kit.make({ port }).resume(), false);
});

test("a second call gets the answer of the first", async t => {
  const { kit, end, restart } = await chosen(t);
  await kit.gate.stop();
  const twice = () => kit.gate.start({ host: "localhost", until: end, wait: true });
  await Promise.all([twice(), twice(), twice()]);
  assert.equal(kit.gate.state().on, true);
  await kit.gate.close();
  kit.gate = kit.make();
  assert.deepEqual(await Promise.all([kit.gate.resume(), kit.gate.resume(), kit.gate.resume()]), [true, true, true]);
  assert.equal(kit.gate.state().until, end);
  assert.equal(await restart(), true);
});

/** A port of this computer that nothing uses, and whether somebody listens on it. */
async function freePort() {
  const server = net.createServer();
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const { port } = server.address();
  await new Promise(done => server.close(done));
  return port;
}
const listens = port => new Promise(done => {
  const socket = net.connect(port, "127.0.0.1");
  socket.on("connect", () => { socket.destroy(); done(true); });
  socket.on("error", () => done(false));
});

test("off wins over everything that began before it, and what begins after it counts", async t => {
  const kit = await setUp(t, { again: 20 }), port = await freePort();
  const end = kit.clock.at + HOUR, choice = { host: "localhost", until: end, wait: true };
  const file = path.join(kit.dir, "devices"), aside = path.join(kit.dir, "devices.broken");
  const ways = {
    "a start": gate => [gate.start(choice)],
    "a start for today": gate => [gate.start({ ...choice, wait: false })],
    "a start while an earlier try is opening": gate => [gate.resume(), gate.start(choice)],
    "an earlier try": gate => [gate.resume()],
    "a try while a start is opening": gate => [gate.start(choice), gate.resume()],
    "files that can be read again": gate => [gate.resume(), fs.rmdirSync(file), fs.renameSync(aside, file), gate.reopen()],
  };
  for (const [name, begin] of Object.entries(ways)) for (const ticks of [0, 1, 3]) {
    // Before each: a choice that is kept, and an app that has just begun.
    await kit.gate.close();
    kit.gate = kit.make({ port });
    await kit.gate.start(choice);
    await kit.gate.close();
    if (name.startsWith("files")) { fs.renameSync(file, aside); fs.mkdirSync(file); }
    kit.gate = kit.make({ port });
    const begun = begin(kit.gate);
    const over = Promise.allSettled(begun);
    for (let i = 0; i < ticks; i++) await null;
    await kit.gate.stop();
    const isOff = async when => assert.deepEqual([kit.gate.state().on, kit.gate.state().waiting, await listens(port)], [false, null, false], `${name}, ${ticks}: ${when}`);
    await isOff("at once");
    await over;
    await new Promise(done => setTimeout(done, 60));
    await isOff("later");
    await kit.gate.close();
    kit.gate = kit.make({ port });
    assert.equal(await kit.gate.resume(), false, `${name}, ${ticks}: after a restart`);
    await isOff("after a restart");
  }
  // On, off, on, all at once: the last word counts, and the first call hears that it was turned off.
  const first = kit.gate.start(choice);
  const off = kit.gate.stop();
  const last = kit.gate.start({ ...choice, until: end - 1000 });
  await assert.rejects(first, /turned off/);
  await off;
  await last;
  assert.deepEqual([kit.gate.state().on, kit.gate.state().until], [true, end - 1000]);
});

// ---- the files

const readList = kit => JSON.parse(unseal(fs.readFileSync(path.join(kit.dir, "devices"))));

test("only what gives a right needs the disk: the rest counts at once, is told, and is written as soon as it can be", async t => {
  let full = false;
  const kit = await setUp(t, { seal: text => { if (full) throw new Error("disk"); return seal(text); } });
  const [gone, less] = [await signedIn(kit), await signedIn(kit)], mark = path.join(kit.dir, "mark");
  full = true;
  assert.equal((await less.enter()).status, 200, "signing in does not fail because of the disk");
  assert.equal(kit.gate.state().unsaved, false, "no right is gone that is still on the disk");
  assert.equal(kit.gate.remove(gone.id), true);
  assert.equal(kit.gate.setLevels(less.id, ["read"]), true);
  assert.equal((await less.call("GET", "/api/all")).status, 401);
  assert.equal((await gone.enter()).status, 401);
  assert.deepEqual([kit.gate.devices().map(d => d.levels), kit.gate.state().unsaved], [[["read"]], true]);
  assert.throws(() => kit.gate.setLevels(less.id, ["read", "say"]), /disk/);
  assert.deepEqual(kit.gate.devices()[0].levels, ["read"], "a right more needs the disk");
  assert.equal((await new Device(kit).pair()).status, 500, "and so does a new device");
  assert.equal(kit.gate.devices().length, 1);
  await kit.gate.stop();
  assert.deepEqual([kit.gate.state().on, readList(kit).devices.length, !!readList(kit).on], [false, 2, true]);
  await assert.rejects(kit.gate.start({ host: "localhost", until: kit.clock.at + HOUR, wait: true }), /disk/);
  assert.equal(kit.gate.state().on, false, "and turning on");
  full = false;
  await until(() => !kit.gate.state().unsaved);
  assert.deepEqual([readList(kit).devices.map(d => [d.id, d.levels]), readList(kit).on, readList(kit).lost], [[[less.id, ["read"]]], null, 6]); // on, two devices, one gone, a right less, off
  await until(() => JSON.parse(unseal(fs.readFileSync(mark))).lost === 6);
  const next = kit.make();
  assert.deepEqual([next.state().problem, await next.resume()], [null, false]);
});

test("a removal that the list refuses leaves both files as they were, and is written later", async t => {
  const kit = await setUp(t), device = await signedIn(kit), files = ["devices", "mark"].map(f => path.join(kit.dir, f)), part = `${files[0]}.part`;
  const before = files.map(f => fs.readFileSync(f));
  fs.mkdirSync(part); // the list cannot be written, the second file could
  try {
    assert.equal(kit.gate.remove(device.id), true);
    assert.deepEqual(files.map(f => fs.readFileSync(f)), before);
    assert.equal((await device.enter()).status, 401);
  } finally {
    fs.rmdirSync(part);
  }
  await until(() => !kit.gate.state().unsaved);
  assert.deepEqual([kit.make().state().problem, kit.make().devices()], [null, []]);
});

test("files that the disk does not give, or gives torn, close it and erase nothing, and it comes back by itself", async t => {
  const { kit, end, restart, pause } = await chosen(t), device = await signedIn(kit), [list, mark] = ["devices", "mark"].map(f => path.join(kit.dir, f));
  const ways = { held: f => { fs.rmSync(f); fs.mkdirSync(f); }, torn: f => fs.writeFileSync(f, fs.readFileSync(f).subarray(0, 40)) };
  for (const [file, way] of [[list, "held"], [list, "torn"], [mark, "held"]]) {
    await kit.gate.close();
    const good = fs.readFileSync(file);
    ways[way](file);
    try {
      kit.gate = kit.make();
      assert.equal(await kit.gate.resume(), false);
      assert.deepEqual([!!kit.gate.state().problem, kit.gate.state().unread], [true, way === "held"]);
      if (way === "held") assert.throws(() => file === list ? kit.gate.reset() : assert.fail("the list alone is enough"));
      await pause();
      assert.equal(kit.gate.state().on, false);
    } finally {
      if (way === "held") fs.rmdirSync(file);
      fs.writeFileSync(file, good);
    }
    await until(() => kit.gate.state().on);
    assert.deepEqual([kit.gate.state().until, kit.gate.devices().map(d => d.id)], [end, [device.id]]);
  }
  assert.equal(await restart(), true);
});

test("a new beginning that fails changes neither file", async t => {
  const kit = await setUp(t), device = await signedIn(kit), files = ["devices", "mark"].map(f => path.join(kit.dir, f)), part = `${files[0]}.part`;
  await kit.gate.close();
  const before = files.map(f => fs.readFileSync(f));
  kit.gate = kit.make();
  fs.mkdirSync(part);
  assert.throws(() => kit.gate.reset());
  fs.rmdirSync(part);
  assert.deepEqual(files.map(f => fs.readFileSync(f)), before);
  assert.deepEqual([kit.gate.devices().map(d => d.id), kit.make().state().problem], [[device.id], null]);
});

test("turning off while the list cannot be read holds when it can be read again", async t => {
  const { kit, pause, restart } = await chosen(t), list = path.join(kit.dir, "devices");
  await kit.gate.close();
  const good = fs.readFileSync(list);
  fs.writeFileSync(list, "");
  kit.gate = kit.make();
  await kit.gate.resume();
  assert.equal(kit.gate.state().unsaved, false);
  await kit.gate.stop();
  assert.equal(kit.gate.state().unsaved, true, "the choice still stands in the list");
  fs.writeFileSync(list, good);
  await until(() => !kit.gate.state().problem);
  await pause();
  assert.deepEqual([kit.gate.state().on, kit.gate.state().stays, kit.gate.state().unsaved, readList(kit).on], [false, false, false, null]);
  assert.equal(await restart(), false);

  // The app ends before the next look: closing is the last try.
  await kit.gate.start({ host: "localhost", until: kit.clock.at + DAY, wait: true });
  await kit.gate.close();
  const other = fs.readFileSync(list);
  fs.writeFileSync(list, "");
  kit.gate = kit.make({ tick: 60_000, again: 60_000 });
  await kit.gate.resume();
  await kit.gate.stop();
  fs.writeFileSync(list, other);
  assert.equal(await restart(), false);

  // An empty list has no choice left to erase.
  fs.writeFileSync(list, "");
  await restart();
  await kit.gate.stop();
  kit.gate.reset();
  assert.equal(kit.gate.state().unsaved, false);
});

/** From the call `n` on nothing reaches the disk: the power is gone. A write that it hits is half there. */
function powerCut(n) {
  const names = ["openSync", "writeFileSync", "fsyncSync", "renameSync", "copyFileSync", "appendFileSync", "mkdirSync"], real = {};
  let left = n;
  for (const name of names) {
    real[name] = fs[name];
    fs[name] = (...a) => {
      if (left-- > 0) return real[name].apply(fs, a);
      if (left === -1 && name === "writeFileSync") real[name].call(fs, a[0], Buffer.from(a[1]).subarray(0, 30));
      throw Object.assign(new Error("no power"), { code: "EIO" });
    };
  }
  return () => { Object.assign(fs, real); return left < 0; };
}

test("a power cut between any two writes leaves what was before or what came after, and never shuts anybody out", { timeout: 60_000 }, async t => {
  const steps = {
    "sign in": (kit, a) => a.enter(),
    pair: kit => new Device(kit).pair().catch(() => {}),
    remove: (kit, a, b) => kit.gate.remove(b.id),
    less: (kit, a, b) => kit.gate.setLevels(b.id, ["read"]),
    off: kit => kit.gate.stop(),
    today: async kit => { await kit.gate.stop(); await kit.gate.start({ host: "localhost", until: kit.clock.at + MINUTE }); },
    empty: async kit => { await kit.gate.close(); kit.gate = kit.make(); kit.gate.reset(); },
  };
  for (const [name, step] of Object.entries(steps)) {
    let cut = true, n = 0;
    for (; cut; n++) {
      const { kit, end } = await chosen(t), [a, b] = [await signedIn(kit), await signedIn(kit)];
      const all = [a.id, b.id], back = powerCut(n);
      try { await step(kit, a, b); } catch { /* it says so */ } finally {
        await kit.gate.close();
        cut = back();
      }
      const at = `${name}, ${n}`;
      kit.gate = kit.make();
      const on = await kit.gate.resume(), s = kit.gate.state(), ids = kit.gate.devices().map(d => d.id);
      assert.equal(s.problem, null, at);
      if (["sign in", "pair", "remove", "less"].includes(name)) assert.deepEqual([on, s.until], [true, end], at);
      else assert.ok(on ? s.until === end : s.waiting === null, at);
      if (!cut && ["off", "today", "empty"].includes(name)) assert.equal(on, false, at);
      if (name === "remove") assert.ok(ids.includes(a.id) && (cut || !ids.includes(b.id)), at);
      else if (name === "empty") assert.ok([0, 2].includes(ids.length) && (cut || !ids.length), at);
      else assert.ok(all.every(id => ids.includes(id)), at);
      if (ids.includes(a.id) && on) assert.equal((await a.enter()).status, 200, at);
    }
    assert.ok(n > 3, name);
  }
});

test("whatever the clock, the disk and restarts do: never open outside the span, and open again soon after the causes are over", { timeout: 120_000 }, async t => {
  let seed = 20261228;
  const chance = () => { // mulberry32
    seed = seed + 0x6D2B79F5 | 0;
    let x = Math.imul(seed ^ seed >>> 15, 1 | seed);
    x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x;
    return ((x ^ x >>> 14) >>> 0) / 2 ** 32;
  };
  for (let round = 0; round < 25; round++) {
    const { kit, end, both, restart } = await chosen(t, { tick: 5, again: 10 }), device = await signedIn(kit), since = end - 5 * DAY;
    const [list, mark] = ["devices", "mark"].map(f => path.join(kit.dir, f)), held = new Map(), trail = [];
    let off = 0;
    const free = () => {
      for (const [f, good] of held) { fs.rmdirSync(f); if (good) fs.writeFileSync(f, good); }
      held.clear();
    };
    const right = () => { kit.clock.at -= off; off = 0; };
    const steps = [
      () => { const jump = Math.round((chance() - 0.5) * 24 * DAY); kit.clock.at += jump - off; off = jump; return `jump ${jump / HOUR | 0}h`; },
      () => { right(); return "right"; },
      async () => { await restart(); return "restart"; },
      () => { if (!held.has(`${list}.part`)) { fs.rmSync(`${list}.part`, { force: true }); fs.mkdirSync(`${list}.part`); held.set(`${list}.part`, null); } return "refused"; },
      () => { for (const f of [list, mark]) if (!held.has(f) && chance() < 0.5) { held.set(f, fs.readFileSync(f)); fs.rmSync(f); fs.mkdirSync(f); } return "locked"; },
      () => { free(); return "free"; },
      async () => { if (kit.gate.state().on) assert.equal((await device.enter()).status, 200, trail.join(", ")); return "sign in"; },
    ];
    for (let i = 0; i < 16; i++) {
      trail.push(await steps[Math.floor(chance() * steps.length)]());
      both(Math.floor(chance() * 90 * MINUTE)); // less than a day in all, so that it is not over for good
      const { origin } = kit.gate.state(), wall = kit.clock.at;
      const came = origin !== null && await callOf(origin, "GET", "/gate/here").then(() => true, () => false);
      if (came) assert.ok(wall >= since && wall < end, trail.join(", "));
      await new Promise(done => setTimeout(done, 15));
      if (kit.gate.state().on) assert.ok(kit.clock.at >= since && kit.clock.at < end, trail.join(", "));
    }
    free();
    right();
    await until(() => kit.gate.state().on).catch(() => assert.fail(`${JSON.stringify(kit.gate.state())}: ${trail.join(", ")}`));
    assert.equal((await device.enter()).status, 200, trail.join(", "));
    assert.equal(kit.gate.state().until, end);
    await kit.gate.close();
  }
});

test("a list from before an empty one was begun opens nothing, whatever is left of the files", async t => {
  const kit = await setUp(t), file = path.join(kit.dir, "devices"), mark = path.join(kit.dir, "mark");
  for (let i = 0; i < 3; i++) kit.gate.remove((await signedIn(kit)).id);
  await signedIn(kit);
  await kit.gate.close();
  const old = fs.readFileSync(file);
  for (const lose of [() => {}, () => fs.rmSync(mark), () => fs.writeFileSync(mark, "")]) {
    fs.writeFileSync(file, "torn");
    lose();
    kit.gate = kit.make();
    assert.ok(kit.gate.state().problem);
    kit.gate.reset();
    assert.deepEqual([kit.gate.state().problem, kit.gate.devices()], [null, []]);
    fs.writeFileSync(file, old);
    assert.equal(kit.make().state().older, true);
  }
  fs.rmSync(file);
});

test("the second file is brought up to the list, and one that cannot be read is told as that and read again", async t => {
  const kit = await setUp(t), file = path.join(kit.dir, "devices"), mark = path.join(kit.dir, "mark"), device = await signedIn(kit), old = fs.readFileSync(file), before = fs.readFileSync(mark);
  kit.gate.remove(device.id);
  await kit.gate.close();
  fs.writeFileSync(mark, before); // the power went before it was written
  assert.equal(kit.make().state().problem, null);
  const list = fs.readFileSync(file);
  fs.writeFileSync(file, old);
  assert.equal(kit.make().state().older, true, "one opening was enough");
  fs.writeFileSync(file, list);
  const good = fs.readFileSync(mark);
  fs.rmSync(mark);
  fs.mkdirSync(mark); // stands in for a file that another program holds
  kit.gate = kit.make();
  try {
    assert.deepEqual([!!kit.gate.state().problem, kit.gate.state().unread, kit.gate.state().older], [true, true, false]);
    assert.equal(kit.gate.reopen(), false);
    assert.deepEqual(fs.readFileSync(file), list);
  } finally {
    fs.rmdirSync(mark);
  }
  fs.writeFileSync(mark, good);
  assert.equal(kit.gate.reopen(), true);
  assert.deepEqual([kit.gate.state().problem, kit.gate.state().unread], [null, false]);
  await kit.gate.start({ host: "localhost", until: kit.clock.at + HOUR });
});

test("a list of devices that was changed opens nothing", async t => {
  const kit = await setUp(t), file = path.join(kit.dir, "devices");
  await signedIn(kit);
  await kit.gate.close();
  const good = fs.readFileSync(file);
  assert.doesNotMatch(good.toString(), /Phone/);
  const other = JSON.stringify({ ...JSON.parse(unseal(good)), app: "leme" });
  for (const bad of [good.subarray(0, 40), Buffer.alloc(0), Buffer.from("{}"), seal(other)]) {
    fs.writeFileSync(file, bad);
    kit.gate = kit.make();
    assert.ok(kit.gate.state().problem);
    assert.equal(await kit.gate.resume(), false);
    await assert.rejects(kit.gate.start({ host: "localhost", until: kit.clock.at + HOUR }), /cannot be opened/);
    assert.deepEqual(fs.readFileSync(file), bad); // it is not written over
  }
  kit.gate.reset();
  await kit.gate.start({ host: "localhost", until: kit.clock.at + HOUR });
  assert.deepEqual(kit.gate.devices(), []);
});

test("a list that is older than the last change opens nothing, and one that is not older does", async t => {
  const kit = await setUp(t), file = path.join(kit.dir, "devices"), mark = path.join(kit.dir, "mark");
  const start = async () => { kit.gate = kit.make(); await kit.gate.start({ host: "localhost", until: kit.clock.at + HOUR }); };
  const first = await signedIn(kit), second = await signedIn(kit);
  await kit.gate.close();
  assert.equal(fs.existsSync(mark), true, "it is there since the list is");
  await start();
  assert.equal(kit.gate.state().renewed, false);
  const old = fs.readFileSync(file);
  kit.gate.remove(first.id);
  await kit.gate.close();
  await start();
  assert.deepEqual(kit.gate.devices().map(d => d.id), [second.id]);
  await kit.gate.close();
  fs.writeFileSync(file, old); // from a backup
  kit.gate = kit.make();
  assert.deepEqual([kit.gate.state().older, kit.gate.state().renewed], [true, false]);
  assert.deepEqual(kit.gate.devices(), []);
  assert.equal(await kit.gate.resume(), false);
  await assert.rejects(kit.gate.start({ host: "localhost", until: kit.clock.at + HOUR }), /older/);
  kit.gate.reset();
  assert.equal(kit.gate.state().older, false);
  await kit.gate.start({ host: "localhost", until: kit.clock.at + HOUR });
  await kit.gate.close();
  await start(); // the new list counts on from the second file

  await kit.gate.close();
  fs.rmSync(file); // both gone is a beginning, and stays one after the next start
  fs.rmSync(mark);
  await start();
  await signedIn(kit);
  await kit.gate.close();
  await start();
  assert.equal(kit.gate.devices().length, 1);
  const less = kit.gate.devices()[0].id, before = fs.readFileSync(file);
  kit.gate.setLevels(less, ["read"]);
  await kit.gate.close();
  fs.writeFileSync(file, before); // with fewer levels too
  assert.equal(kit.make().state().older, true);
});

test("a list from before any right or choice that was given or taken opens nothing, and one that is ahead does", async t => {
  const kit = await setUp(t), files = ["devices", "mark"].map(f => path.join(kit.dir, f)), read = () => files.map(f => fs.readFileSync(f));
  const device = await signedIn(kit), on = more => kit.gate.start({ host: "localhost", until: kit.clock.at + HOUR, ...more });
  kit.gate.setLevels(device.id, ["read"]);
  const steps = {
    "a new device": () => signedIn(kit),
    "a right more": () => kit.gate.setLevels(device.id, ["read", "say"]),
    off: () => kit.gate.stop(),
    "a choice that stays": () => on({ wait: true }),
    "a choice for today in its place": async () => { await kit.gate.close(); kit.gate = kit.make(); await on(); },
  };
  for (const [name, step] of Object.entries(steps)) {
    const before = read();
    await step();
    const after = read();
    fs.writeFileSync(files[0], before[0]);
    assert.deepEqual([kit.make().state().older, kit.make().devices()], [true, []], name);
    fs.writeFileSync(files[0], after[0]);
    fs.writeFileSync(files[1], before[1]); // the power went between the two
    assert.deepEqual([kit.make().state().problem, read()[0]], [null, after[0]], name);
    assert.deepEqual(kit.make().state().problem, null, name);
  }
  // Signing in gives and takes nothing: a list from before it is not older.
  await kit.gate.stop();
  await on({ wait: true });
  const before = read();
  assert.equal((await device.enter()).status, 200);
  fs.writeFileSync(files[0], before[0]);
  assert.equal(kit.make().state().problem, null);
});

test("a list that is gone beside its second file is told, written over by nothing, and taken again when it comes back", async t => {
  const { kit, end, restart, pause } = await chosen(t), device = await signedIn(kit), [file, mark] = ["devices", "mark"].map(f => path.join(kit.dir, f));
  await kit.gate.close();
  const good = fs.readFileSync(file), known = fs.readFileSync(mark);
  for (const beside of [known, ""]) { // also when the second file is torn: there was a list
    fs.rmSync(file);
    fs.writeFileSync(mark, beside);
    assert.equal(await restart(), false);
    const s = kit.gate.state();
    assert.deepEqual([!!s.problem, s.gone, s.older, s.unread, s.renewed, s.on], [true, true, false, false, false, false]);
    await assert.rejects(kit.gate.start({ host: "localhost", until: end }), /cannot be opened/);
    await pause();
    assert.deepEqual([fs.existsSync(file), kit.gate.state().gone], [false, true]);
    fs.writeFileSync(file, good);
    await until(() => kit.gate.state().on);
    assert.deepEqual([kit.gate.state().gone, kit.gate.devices().map(d => d.id)], [false, [device.id]]);
    await kit.gate.close();
  }
  // or the person begins with an empty one
  fs.rmSync(file);
  await restart();
  kit.gate.reset();
  assert.deepEqual([kit.gate.state().problem, kit.gate.state().gone, kit.gate.devices()], [null, false, []]);
  assert.deepEqual([await restart(), kit.gate.state().problem], [false, null]);
  fs.writeFileSync(file, good);
  assert.equal(kit.make().state().older, true);
});

test("a true first start is no trouble, however often it is begun without turning on", async t => {
  const { kit, restart, pause } = await chosen(t), [file, mark] = ["devices", "mark"].map(f => path.join(kit.dir, f));
  await kit.gate.close();
  fs.rmSync(file);
  fs.rmSync(mark);
  for (let i = 0; i < 2; i++) {
    assert.equal(await restart(), false);
    await pause();
    assert.deepEqual([kit.gate.state().problem, kit.gate.state().gone, fs.existsSync(mark)], [null, false, false]);
  }
  await kit.gate.start({ host: "localhost", until: kit.clock.at + HOUR });
  assert.deepEqual([fs.existsSync(file), fs.existsSync(mark)], [true, true]);
  await restart();
  assert.deepEqual([kit.gate.state().problem, kit.gate.state().renewed], [null, false]);
});

test("a second file that is gone, empty or torn shuts nobody out, and is written anew", async t => {
  const kit = await setUp(t), file = path.join(kit.dir, "devices"), mark = path.join(kit.dir, "mark"), open = () => { kit.gate = kit.make(); return kit.gate.state(); };
  const [first, second, third] = [await signedIn(kit), await signedIn(kit), await signedIn(kit)];
  // the power goes at a removal, after the list and before the second file: at the first one, and at a later one
  for (const gone of [first, second]) {
    const before = fs.readFileSync(mark);
    kit.gate.remove(gone.id);
    await kit.gate.close();
    fs.writeFileSync(mark, before);
    assert.deepEqual([open().problem, kit.gate.state().renewed], [null, false], "the list is ahead");
  }
  const list = fs.readFileSync(file);
  for (const torn of [null, "", Buffer.alloc(60), "{}"]) {
    if (torn === null) fs.rmSync(mark); else fs.writeFileSync(mark, torn);
    const s = open();
    assert.deepEqual([s.problem, s.older, s.renewed], [null, false, true]);
    assert.deepEqual(kit.gate.devices().map(d => d.id), [third.id]);
    await kit.gate.start({ host: "localhost", until: kit.clock.at + HOUR });
    await kit.gate.close();
    assert.equal(open().renewed, false, "once");
  }
  // made anew, it guards again
  kit.gate.remove(third.id);
  const known = fs.readFileSync(mark);
  fs.writeFileSync(file, list);
  assert.equal(open().older, true);
  // a list that is broken is not mended by it, and an empty one begins with what the second file knows
  fs.writeFileSync(file, "{}");
  fs.rmSync(mark);
  assert.deepEqual([!!open().problem, kit.gate.state().renewed, fs.existsSync(mark)], [true, false, false]);
  fs.writeFileSync(mark, known);
  fs.rmSync(file);
  assert.equal(open().gone, true);
  kit.gate.reset();
  await kit.gate.start({ host: "localhost", until: kit.clock.at + HOUR });
  await kit.gate.close();
  assert.deepEqual([open().problem, kit.gate.state().older], [null, false]);
});

// ---- answers that nobody reads

test("what is on its way to a device stops when it is removed", async t => {
  const size = 48 * 1024 * 1024, kit = await setUp(t, {}, gate => gate.route("GET", "/api/large", { level: "read" }, ctx => ctx.bytes(Buffer.alloc(size), "image/png")));
  const device = await signedIn(kit), { host, port } = new URL(device.origin), seen = []; let reading = false;
  for (let i = 0; i < 5; i++) {
    const socket = net.connect(port, "127.0.0.1"), one = { bytes: 0, shut: false, socket };
    socket.on("data", part => { one.bytes += part.length; if (one.bytes >= 1e6 && !reading) socket.pause(); });
    socket.on("error", () => {}); socket.on("close", () => { one.shut = true; });
    socket.write(`GET /api/large HTTP/1.1\r\nHost: ${host}\r\nAuthorization: Bearer ${device.token}\r\n\r\n`); seen.push(one);
  }
  await until(() => seen.every(s => s.bytes >= 1e6));
  const had = seen.map(s => s.bytes);
  kit.gate.remove(device.id);
  await new Promise(resolve => setTimeout(resolve, 200));
  reading = true;
  for (const s of seen) s.socket.resume();
  await until(() => seen.every(s => s.shut));
  const after = seen.map((s, i) => s.bytes - had[i]);
  t.diagnostic(`after the removal: ${after.join(", ")} bytes`);
  // Linux still hands over what had reached this side before the cut, up to the 6 MB that a connection holds there; Windows throws it away
  const most = process.platform === "win32" ? 1024 * 1024 : 8 * 1024 * 1024;
  assert.ok(after.every(n => n < most), after.join(", "));
});

test("an answer that nobody reads is cut, and one that is read slowly comes whole", async t => {
  const size = 24 * 1024 * 1024, server = await listen(0, (req, res) => {
    res.writeHead(200, { "content-length": size });
    pour(res, Buffer.alloc(size, 7));
  }, { stuck: 600 });
  t.after(() => { server.close(); server.closeAllConnections(); });
  const ask = slow => new Promise(resolve => {
    const socket = net.connect(server.address().port, "127.0.0.1"), begun = performance.now();
    let bytes = 0;
    socket.on("data", part => {
      bytes += part.length;
      if (!slow) return socket.pause();
      if (bytes < size) { socket.pause(); setTimeout(() => socket.resume(), 3); } else socket.end();
    });
    socket.on("error", () => {});
    socket.on("close", () => resolve({ bytes, ms: performance.now() - begun }));
    socket.write("GET / HTTP/1.1\r\nHost: x\r\n\r\n");
  });
  const slow = ask(true), cut = [];
  server.on("request", (req, res) => res.on("close", () => cut.push(res.writableFinished)));
  ask(false);
  await until(() => cut.length === 1, 5000);
  assert.deepEqual(cut, [false]);
  const { bytes, ms } = await slow;
  assert.ok(bytes > size && ms > 1200, `${bytes} bytes in ${ms} ms`); // longer than what cuts the other one
});

// ---- names

test("a name has letters, digits and few signs, of one alphabet in a word", () => {
  const names = {
    "  My\u202e phone\n\u200b ": "My phone", "João’s iPhone_2 (1.4+)": "João's iPhone_2 1.4+", "電話のデータ": "電話のデータ", "Мой телефон": "Мой телефон",
    "Celular» foi aceito. Diga sim a «Outro": "Celular foi aceito. Diga sim a Outro", "“Celular” <b>x</b>": "Celular b x b", "a\u0323\u0300\u0335b": "ạ̀b",
    "Cеlular": "", "Celulаr novo": "? novo", "ＣＥＬＵＬＡＲ": "CELULAR", "ꓚelular": "", "ɡato": "", "\u05d0\u05d1": "", "\u3164\u115f": "", "+++": "", "😀": "",
    [`${"W".repeat(5000)}`]: "W".repeat(40),
  };
  for (const [given, wanted] of Object.entries(names)) {
    const name = nameOf(given);
    if (given.startsWith("a\u0323")) assert.doesNotMatch(name, /\p{M}/u);
    else assert.equal(name, wanted, given);
  }
  for (const odd of [undefined, null, 5, {}]) assert.equal(typeof nameOf(odd), "string");
});

test("no two devices have the same name, or names that look the same", async t => {
  for (const [name, taken, wanted] of [
    ["Celular", [], "Celular"], ["", [], "?"], ["", ["?"], "? 2"], ["celular", ["Celular"], "celular 2"], ["Celu1ar", ["Celular", "Celular 2"], "Celu1ar 3"],
    ["Galaxy Sg", ["Galaxy S9"], "Galaxy Sg 2"], ["Moclelo", ["Modelo"], "Moclelo 2"], ["Annie", ["Amie"], "Annie 2"],
    ["сор", ["cop"], "сор 2"], ["Cé-lular", ["Celular"], "Cé-lular 2"], ["Notebook", ["Celular"], "Notebook"], ["W".repeat(40), ["W".repeat(40)], `${"W".repeat(37)} 2`],
  ]) assert.equal(nameApart(name, taken), wanted, name);
  const kit = await setUp(t);
  for (const name of ["Celular", "Celular", "Ce1ular"]) await signedIn(kit, ["read"], { name });
  assert.deepEqual(kit.gate.devices().map(d => d.name), ["Celular", "Celular 2", "Ce1ular 3"]);
  assert.equal(kit.asked.at(-1).name, "Ce1ular 3"); // the name in the question at the PC is the one that is kept
});

// ---- the stream

test("the stream carries what the level allows, beats, and has a limit", async t => {
  const kit = await setUp(t), reader = await signedIn(kit, ["read"]);
  const streams = [];
  for (let i = 0; i < 4; i++) {
    streams.push(streamOf(reader));
    await until(() => streams[i].lines.length);
  }
  await until(() => streams[0].ended);
  assert.deepEqual(streams.map(s => s.ended), [true, false, false, false]);
  kit.gate.push("changed", { n: 1 }, { level: "read" });
  kit.gate.push("secret", null, { level: "decide" });
  kit.clock.at += 20_000;
  await until(() => streams[3].lines.length >= 3);
  assert.deepEqual(streams[3].lines, [{ what: "open" }, { what: "changed", data: { n: 1 } }, { what: "beat" }]);
});

// ---- the log

test("the log names device, act and result, and holds no secret and no content", async t => {
  const kit = await setUp(t), device = new Device(kit);
  const phrase = "correct horse battery";
  const { code } = kit.gate.pair({ levels: ["read", "say"], phrase: true });
  device.ticket = (await device.askIn(code)).json.ticket;
  kit.gate.answer(kit.asked[0].id, true);
  device.id = (await device.enrolWith({ phrase })).json.device;
  await device.enter({ phrase });
  await device.call("POST", "/api/say", { body: { text: "words of mine" } });
  await device.call("GET", "/api/one/projekt/name");
  await device.call("POST", "/api/decide", { body: { card: 1 } });
  const text = fs.readFileSync(path.join(kit.dir, "devices.log"), "utf8");
  for (const secret of [code, phrase, device.ticket, device.token, device.id, "words of mine", "projekt"]) {
    assert.ok(!text.includes(secret), secret);
  }
  const lines = kit.gate.log(50);
  assert.ok(lines.every(line => line.at && line.what && line.result));
  assert.ok(lines.some(l => l.device === "Phone" && l.what === "POST /api/say" && l.result === "ok"));
  assert.ok(lines.some(l => l.device === "Phone" && l.what === "POST /api/decide" && l.result === "level"));
});

test("strangers cannot fill the log, and it is cut at its size", async t => {
  const kit = await setUp(t), file = path.join(kit.dir, "devices.log");
  for (let i = 0; i < 30; i++) await kit.call("GET", "/", { headers: { host: "x" } });
  assert.equal(kit.gate.log(100).filter(l => l.result === "host").length, 1);
  kit.clock.at += MINUTE;
  await kit.call("GET", "/", { headers: { host: "x" } });
  assert.equal(kit.gate.log(1)[0].before, 29);
  fs.writeFileSync(file, `${JSON.stringify({ at: "x", what: "old", result: "ok" })}\n`.repeat(60_000));
  assert.ok(fs.statSync(file).size > 2 * 1024 * 1024);
  await signedIn(kit);
  assert.ok(fs.statSync(file).size < 1.1 * 1024 * 1024);
  assert.equal(kit.gate.log(1)[0].what, "enter");
  assert.ok(kit.gate.log(1e6).every(line => line.what));
});
