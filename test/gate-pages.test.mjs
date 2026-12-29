import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { callOf, Device, setUp, until } from "./gate-kit.mjs";
import http from "node:http";
import { rangeOf } from "../src/gate/pages.mjs";

const HOUR = 60 * 60_000;
const FILES = { "": "<p>first", "a b.js": "export default 1", "big.bin": "0123456789" };
let slow = null, closed = 0;

async function withPages(t) {
  const kit = await setUp(t, {}, gate => {
    gate.pages({
      port: 0,
      serve({ data, path }) {
        if (path === "slow") return { type: "text/plain", size: 100, read: () => (slow = new Readable({ read() {} })) };
        if (path === "stream") return { type: "x/y", size: 10, read: (a, b) => Readable.from([FILES["big.bin"].slice(a, b + 1)]) };
        if (path === "less") return { type: "x/y", size: 10, read: () => Readable.from(["01234"]), close: () => { closed++; } };
        if (path === "more") return { type: "x/y", size: 10, read: () => Readable.from(["01234", "567890123"]), close: () => { closed++; } };
        if (path === "odd") return { type: "text/html\r\nx: y", body: "a" };
        return Object.hasOwn(FILES, path) ? { type: "text/html", body: `${FILES[path]}${data.mark}` } : null;
      },
    });
    gate.route("POST", "/api/open", { level: "read" }, ctx => ctx.openPage({ mark: ctx.body.mark ?? "" }));
    gate.route("POST", "/api/close", { level: "read" }, ctx => ({ closed: ctx.closePage(ctx.body.key) }));
  });
  const device = new Device(kit);
  await device.pair();
  await device.enter();
  const open = async (mark = "") => (await device.call("POST", "/api/open", { body: { mark } })).json;
  const get = (src, more, method = "GET") => {
    const { origin, pathname } = new URL(src);
    return callOf(origin, method, pathname, more);
  };
  return { kit, device, open, get };
}

test("a key opens the files of its own page and nothing else", async t => {
  const { kit, open, get } = await withPages(t), one = await open("1"), two = await open("2");
  assert.match(one.key, /^[\w-]{43}$/);
  assert.equal((await get(one.src)).body, "<p>first1");
  assert.equal((await get(two.src)).body, "<p>first2");
  assert.equal((await get(`${one.src}a%20b.js`)).body, "export default 11");
  const { origin } = new URL(one.src);
  for (const at of ["/", "/gate.js", "/gate/here", "/api/all", `/${"a".repeat(43)}/`, `/${one.key}`, `/${one.key}/none`, `/${one.key}/a//b`,
    `/${one.key}/..%2f`, `/${one.key}/%2e%2e/x`]) {
    const { status, body } = await callOf(origin, "GET", at);
    assert.deepEqual([status, body], [404, ""], at);
  }
  assert.equal((await callOf(kit.gate.state().origin, "GET", `/${one.key}/`)).status, 401); // not at the port of the app
});

test("a page has no origin and may load only its own files", async t => {
  const { kit, open, get } = await withPages(t), { src } = await open(), { headers } = await get(src);
  const rules = Object.fromEntries(headers["content-security-policy"].split("; ").map(r => {
    const [name, ...rest] = r.split(" ");
    return [name, rest];
  }));
  assert.deepEqual(rules.sandbox, ["allow-scripts", "allow-forms", "allow-pointer-lock"]);
  assert.deepEqual(rules["frame-ancestors"], [kit.gate.state().origin]);
  assert.deepEqual(rules["form-action"], [src]);
  assert.deepEqual(rules["base-uri"], ["'none'"]);
  assert.deepEqual(rules.webrtc, ["'block'"]);
  for (const name of ["default-src", "connect-src", "frame-src", "worker-src", "script-src", "style-src"]) {
    const places = rules[name].filter(x => !x.startsWith("'"));
    // a frame made of a text would be a page that nothing was put into first
    assert.deepEqual(places, name === "frame-src" ? [src] : [src, "data:", "blob:"], name);
  }
  assert.equal(headers["access-control-allow-origin"], "null");
  assert.equal(headers["cache-control"], "no-store");
  assert.equal(headers["referrer-policy"], "no-referrer");
  assert.match(headers["permissions-policy"], /publickey-credentials-get=\(\).*camera=\(\)/);
  assert.equal((await get(`${src}odd`)).headers["content-type"], "application/octet-stream");
});

test("host, origin, kind of request: exact here too", async t => {
  const { open, get } = await withPages(t), { src } = await open();
  const status = async (headers, method) => (await get(src, { headers }, method)).status;
  assert.equal(await status({ origin: "null" }), 200);
  assert.equal(await status({ "sec-fetch-dest": "iframe" }), 200);
  assert.equal(await status({ "sec-fetch-dest": "document" }), 403);
  assert.equal(await status({ host: "evil.example" }), 403);
  assert.equal(await status({ origin: "https://evil.example" }), 403);
  assert.equal(await status({ "tailscale-funnel-request": "?1" }), 403);
  assert.equal(await status({}, "POST"), 405);
  assert.equal(await status({ origin: undefined }, "HEAD"), 200);
});

test("ranges", async t => {
  const { open, get } = await withPages(t), { src } = await open();
  for (const name of ["big.bin", "stream"]) {
    const part = await get(src + name, { headers: { range: "bytes=2-4" } });
    assert.deepEqual([part.status, part.body, part.headers["content-range"]], [206, "234", "bytes 2-4/10"]);
    assert.equal((await get(src + name)).body, "0123456789");
  }
  assert.equal((await get(`${src}big.bin`, { headers: { range: "bytes=10-" } })).status, 416);
  assert.deepEqual(rangeOf("bytes=-3", 10), [7, 9]);
  assert.deepEqual(rangeOf("bytes=0-99", 10), [0, 9]);
  assert.equal(rangeOf("bytes=5-2", 10), false);
  for (const whole of [undefined, "bytes=-", "bytes=1-2,4-5", "lines=1-2"]) assert.equal(rangeOf(whole, 10), null);
});

test("a file that changed its size while it was read ends the connection, so that no other answer is taken for its rest", async t => {
  const { kit, open } = await withPages(t), { src } = await open(), { port, host, pathname } = new URL(src);
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 }); // like the proxy, which asks for many on one connection
  t.after(() => agent.destroy());
  const ask = (name, method = "GET") => new Promise(done => {
    http.request({ hostname: "127.0.0.1", port, method, path: pathname + name, headers: { host }, agent }, res => {
      const out = { from: res.socket.localPort, body: "", whole: false };
      res.on("data", part => { out.body += part; }).on("error", () => {}).on("close", () => done({ ...out, whole: res.complete }));
    }).on("error", () => done({ whole: false })).end();
  });
  const before = await ask("big.bin"), again = await ask("big.bin");
  assert.equal(before.from, again.from);
  for (const name of ["less", "more"]) {
    const broken = await ask(name);
    assert.equal(broken.whole, false, name);
    assert.match("0123456789", new RegExp(`^${broken.body ?? ""}`));
    const next = await ask("big.bin");
    assert.deepEqual([next.body, next.whole], ["0123456789", true]);
    assert.notEqual(next.from, broken.from);
  }
  assert.equal(kit.problems.length, 2);
  assert.match(kit.problems[0].message, /less than its size/);
  assert.match(kit.problems[1].message, /more than its size/);
  closed = 0;
  await ask("less", "HEAD"); // nobody reads it, so the gate closes it
  await until(() => closed === 1);
});

test("a page dies when it is closed, by its own session only", async t => {
  const { kit, device, open, get } = await withPages(t), { src, key } = await open(), other = new Device(kit);
  await other.pair();
  await other.enter();
  assert.deepEqual((await other.call("POST", "/api/close", { body: { key } })).json, { closed: false });
  const waiting = assert.rejects(get(`${src}slow`)); // also what is on its way
  await until(() => slow);
  assert.deepEqual((await device.call("POST", "/api/close", { body: { key } })).json, { closed: true });
  await waiting;
  assert.equal((await get(src)).status, 404);
});

test("a page dies with the session, after two hours, and when it goes off", async t => {
  const { kit, device, open, get } = await withPages(t);
  let page = await open();
  await device.call("POST", "/gate/leave", { body: {} });
  assert.equal((await get(page.src)).status, 404);

  await kit.gate.stop();
  await assert.rejects(get(page.src));
  await kit.gate.start({ host: "localhost", until: kit.clock.at + 24 * HOUR });
  await device.enter();
  page = await open();
  for (let i = 0; i < 5; i++) {
    kit.clock.at += 0.4 * HOUR;
    assert.equal((await get(page.src)).status, i < 4 ? 200 : 404, String(i));
    assert.equal((await device.call("GET", "/api/all", { headers: { "gate-touched": "1" } })).status, 200);
  }
  page = await open();
  kit.gate.remove(device.id);
  assert.equal((await get(page.src)).status, 404);
});

test("one session keeps at most twenty pages", async t => {
  const { open, get } = await withPages(t), first = await open(), second = await open();
  for (let i = 0; i < 19; i++) await open();
  assert.equal((await get(first.src)).status, 404);
  assert.equal((await get(second.src)).status, 200);
});
