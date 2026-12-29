// What every request has to pass before anything looks at it, and how every answer leaves.
import http from "node:http";

export const BODY_MAX = 64 * 1024;
const ONCE = new Set([
  "host", "origin", "authorization", "content-type", "content-length", "transfer-encoding",
  "sec-fetch-site", "sec-fetch-mode", "sec-fetch-dest", "gate-proof", "gate-touched", "tailscale-user-login",
]);

/**
 * Milliseconds that only go forward, for how long something may last. The clock of the computer can be put back, and
 * the one of the process may stand still while the computer sleeps: whichever went further counts.
 */
export function forwardClock(wall, run = () => performance.now()) {
  const whole = () => Math.floor(run()); // whole numbers, so that nothing is lost in adding
  let ahead = wall() - whole(), more = 0;
  return () => {
    const passed = whole(), apart = wall() - passed;
    // Less than a second is rounding, and small steps would add up. A step back is taken note of, and adds nothing.
    if (Math.abs(apart - ahead) >= 1000) {
      more += Math.max(0, apart - ahead);
      ahead = apart;
    }
    return passed + more;
  };
}

/** An error that is told to the other side: a status and one word. */
export class Refusal extends Error {
  constructor(status, code, more = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.more = more;
  }
}

export function refuse(status, code, more) {
  if (!(status >= 400 && status <= 599) || !/^[a-z][a-z0-9-]{0,39}$/.test(code)) {
    return new Refusal(500, "failed");
  }
  return new Refusal(status, code, more);
}

const MANY = 200, MOST = 1000, SILENT = 3000, STUCK = 20_000, PIECE = 16 * 1024;
const signedIn = new WeakSet(); // connections whose request in progress showed a session, or the key of a page

/** This request came from someone who is in: its connection is never the one that is cut for want of room. */
export const keep = req => signedIn.add(req.socket);

/**
 * The newest connection is never the one that is refused, or whoever opens many would keep the owner out. The one that
 * has been quiet for the longest time goes instead; and near the hard limit, the oldest request of nobody known.
 */
function makeRoom(quiet, busy) {
  if (quiet.size > MANY) cut(quiet.values().next().value);
  if (quiet.size + busy.size < MOST) return;
  for (const socket of busy.keys()) if (!signedIn.has(socket)) return cut(socket);

  function cut(socket) {
    quiet.delete(socket); // now, not when its "close" comes: many may arrive before that
    busy.delete(socket);
    socket.destroy();
  }
}

/** Ends an answer that is on its way. What waits in the connection is thrown away too, not sent to its end. */
export function drop(res) {
  res.socket?.resetAndDestroy();
  res.destroy();
}

/** Sends a body in small pieces, each when the one before has left, so that it can be seen whether anybody reads it. */
export function pour(res, bytes) {
  let at = 0;
  const more = () => {
    while (at < bytes.length && !res.destroyed) {
      const piece = bytes.subarray(at, at += PIECE);
      if (at >= bytes.length) return res.end(piece);
      if (!res.write(piece)) return res.once("drain", more);
    }
  };
  more();
}

/** Cuts the answers of a listener that nobody reads: something waits to leave, and nothing left for `stuck` ms. */
function watch(answers, stuck) {
  for (const [res, seen] of answers) {
    const { socket } = res, left = socket ? socket.bytesWritten - socket.writableLength : 0;
    if (!res.writableLength || left !== seen.left) Object.assign(seen, { left, at: performance.now() });
    else if (performance.now() - seen.at >= stuck) drop(res);
  }
}

/**
 * A listener on this computer only. Slow ones are cut: ten seconds for the head, twenty for the whole request.
 * The wait between two requests is longer than the one of Tailscale's proxy (90 s), so that it is never cut in use.
 */
export function listen(port, onRequest, { stuck = STUCK } = {}) {
  const server = http.createServer({
    maxHeaderSize: 16 * 1024,
    headersTimeout: 10_000,
    requestTimeout: 20_000,
    keepAliveTimeout: 120_000,
    connectionsCheckingInterval: 1000,
  });
  server.maxConnections = MOST;
  const quiet = new Set(); // no request in progress; the one that is quiet for the longest time stands first
  const busy = new Map();  // -> how many requests are in progress
  const answers = new Map(); // -> how much of it has left, and since when no more
  const watching = setInterval(() => watch(answers, stuck), stuck / 20);
  watching.unref();
  server.on("close", () => clearInterval(watching));
  server.on("connection", socket => {
    socket.on("error", () => {});
    socket.setTimeout(10_000, () => socket.destroy());
    const silent = setTimeout(() => { if (!socket.bytesRead) socket.destroy(); }, SILENT);
    socket.on("close", () => {
      clearTimeout(silent);
      quiet.delete(socket);
      busy.delete(socket);
    });
    quiet.add(socket);
    makeRoom(quiet, busy);
  });
  server.on("clientError", (e, socket) => socket.destroy());
  server.on("request", (req, res) => {
    const { socket } = req;
    socket.setTimeout(0);
    quiet.delete(socket);
    if (!socket.destroyed) busy.set(socket, (busy.get(socket) ?? 0) + 1);
    answers.set(res, { left: 0, at: performance.now() });
    res.on("close", () => {
      answers.delete(res);
      signedIn.delete(socket);
      const left = busy.get(socket) - 1;
      if (left > 0) return busy.set(socket, left);
      if (busy.delete(socket) && !socket.destroyed) quiet.add(socket);
    });
    req.on("error", () => {});
    res.on("error", () => {});
    onRequest(req, res);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen({ port, host: "127.0.0.1", exclusive: true }, () => {
      server.off("error", reject);
      server.on("error", () => {});
      resolve(server);
    });
  });
}

/** Who this request says it was sent to and by whom. Returns why it is refused, or null. */
export function stranger(req, { host, login }) {
  const seen = new Set();
  for (let i = 0; i < req.rawHeaders.length; i += 2) {
    const name = req.rawHeaders[i].toLowerCase().replaceAll("_", "-");
    // Funnel opens a port to the whole internet. Tailscale marks such requests with Tailscale-Funnel-Request.
    if (/^tailscale-(?:funnel|ingress)/.test(name)) return "funnel";
    // Said twice, two readers may each believe another one.
    if (ONCE.has(name) && seen.has(name)) return "header twice";
    seen.add(name);
  }
  if (req.headers.host !== host) return "host";
  if (login && String(req.headers["tailscale-user-login"]).toLowerCase() !== login) return "login";
  return null;
}

/**
 * Whether something other than a page of this origin sent it. `first`: the one address that may be opened from nowhere, and also from a
 * link or by the app on the home screen, which a phone reports as another site. Only as a page of its own: nothing else may load it.
 */
export function forged(req, { origin, first }) {
  const from = req.headers.origin;
  if (from !== undefined && from !== origin) return "origin";
  if (from === undefined && req.method !== "GET") return "origin";
  const site = req.headers["sec-fetch-site"];
  const opened = first && (site === "none" || (req.headers["sec-fetch-mode"] === "navigate" && req.headers["sec-fetch-dest"] === "document"));
  if (site !== undefined && site !== "same-origin" && !opened) return "site";
  return null;
}

/** "/a/b%20c?x=1" → { path, parts, query }, or null. Nothing is made simpler here: odd ones are refused. */
export function address(url) {
  if (url.length > 2048 || !/^\/(?!\/)[!-~]*$/.test(url) || /[\\#]/.test(url)) return null;
  const mark = url.indexOf("?");
  const path = mark < 0 ? url : url.slice(0, mark);
  const parts = path.slice(1).split("/").map(partOf);
  if (parts.includes(null)) return null;
  return { path, parts, query: new URLSearchParams(mark < 0 ? "" : url.slice(mark + 1)) };
}

function partOf(raw) {
  let part;
  try { part = decodeURIComponent(raw); } catch { return null; }
  if (part === "." || part === ".." || /[\\/:\p{Cc}]/u.test(part)) return null;
  return part;
}

const hasBody = req =>
  req.headers["transfer-encoding"] !== undefined || Number(req.headers["content-length"] ?? 0) !== 0;

/** The body as { bytes, value }. A GET has none. */
export async function readBody(req, max = BODY_MAX) {
  if (req.method === "GET") {
    if (hasBody(req)) throw refuse(400, "bad");
    return { bytes: null, value: undefined };
  }
  if (!/^application\/json(?:; ?charset=utf-8)?$/i.test(req.headers["content-type"] ?? "")) {
    throw refuse(415, "bad");
  }
  if (req.headers["content-encoding"] !== undefined) throw refuse(415, "bad");
  if (Number(req.headers["content-length"] ?? 0) > max) throw refuse(413, "large");
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > max) throw refuse(413, "large");
      chunks.push(chunk);
    }
  } catch (e) {
    throw e instanceof Refusal ? e : refuse(400, "bad");
  }
  const bytes = Buffer.concat(chunks);
  let value;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw refuse(400, "bad");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw refuse(400, "bad");
  return { bytes, value };
}

const ALWAYS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
};
// What the API sends is data. Should a browser ever show it as a page, that page can do nothing.
const DATA = {
  ...ALWAYS,
  "content-security-policy": "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox",
};

const SHUT = [
  "accelerometer", "autoplay", "bluetooth", "browsing-topics", "camera", "clipboard-read", "clipboard-write",
  "display-capture", "encrypted-media", "gamepad", "geolocation", "gyroscope", "hid", "idle-detection",
  "local-fonts", "magnetometer", "microphone", "midi", "otp-credentials", "payment", "picture-in-picture",
  "screen-wake-lock", "serial", "storage-access", "usb", "web-share", "window-management", "xr-spatial-tracking",
];
export const shut = () => SHUT.map(name => `${name}=()`).join(", ");

/** For the few files of the client. `pages`: the origin of the delivered pages, when there is one. */
export function shellHeaders(pages) {
  const csp = [
    "default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'", "connect-src 'self'",
    "img-src 'self' blob: data:", "media-src 'self' blob:", "manifest-src 'self'",
    `frame-src ${pages ?? "'none'"}`, "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
    "require-trusted-types-for 'script'", "trusted-types 'none'",
  ];
  const own = "publickey-credentials-get=(self), publickey-credentials-create=(self)";
  const full = `fullscreen=(self${pages ? ` "${pages}"` : ""})`;
  return {
    ...ALWAYS,
    "content-security-policy": csp.join("; "),
    "permissions-policy": `${own}, ${full}, ${shut()}`,
  };
}

export function send(req, res, status, bytes, headers = {}) {
  if (res.headersSent || res.destroyed) return;
  const answer = () => {
    if (res.headersSent || res.destroyed) return;
    res.writeHead(status, { ...DATA, "content-length": bytes?.length ?? 0, ...headers });
    if (bytes?.length) pour(res, bytes);
    else res.end();
  };
  if (req.complete || !hasBody(req)) return answer();
  // A body that was not read to its end would be taken for the next request, so this connection ends with the answer.
  // Ended while the other side still sends, the answer would be lost on its way: the rest is thrown away first.
  res.setHeader("connection", "close");
  throwAway(req, answer);
}

const REST_MAX = 8 * 1024 * 1024;
const REST_MS = 2000;

/** Reads the rest of a body into nothing, up to a size and a time, then calls `then` once. */
function throwAway(req, then) {
  let left = REST_MAX;
  const done = () => {
    clearTimeout(late);
    req.off("data", count).off("end", done).off("close", done).pause();
    then();
  };
  const count = chunk => { if ((left -= chunk.length) < 0) done(); };
  const late = setTimeout(done, REST_MS);
  req.on("data", count).on("end", done).on("close", done).resume();
}

export function sendJson(req, res, status, value) {
  if (value === undefined) return send(req, res, 204, null);
  send(req, res, status, Buffer.from(JSON.stringify(value)), { "content-type": "application/json; charset=utf-8" });
}

export function openLines(res) {
  res.writeHead(200, { ...DATA, "content-type": "application/x-ndjson; charset=utf-8" });
  res.flushHeaders();
}
