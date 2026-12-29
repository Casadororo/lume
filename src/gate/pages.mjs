// The second listener: whole pages made by others. They get an origin of nobody, an address that opens only
// their own files, and rules that let them load nothing else. There is no sign-in here and no API.
import { createHash, randomBytes } from "node:crypto";
import { Transform, pipeline } from "node:stream";
import { address, drop, keep, pour, shut, stranger } from "./http.mjs";

const LONGEST = 2 * 60 * 60 * 1000, MAX_OPEN = 20;
const TYPE = /^[\w.+-]+\/[\w.+-]+(?:; ?charset=[\w-]+)?$/;
const hash = key => createHash("sha256").update(key).digest("hex");

// A picture may be a page too: one that is opened in a frame runs its scripts, and nothing of the app stands first in it.
const DRAWN = /^(?:image\/svg|application\/xhtml|application\/xml|text\/xml)/;

function headersFor(base, shell, type) {
  const own = `${base} data: blob:`;
  const csp = [
    // Without allow-same-origin the page has no origin: no storage, no key, no other delivery.
    DRAWN.test(type) ? "sandbox" : "sandbox allow-scripts allow-forms allow-pointer-lock",
    `default-src ${own}`,
    `script-src ${own} 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'`,
    `style-src ${own} 'unsafe-inline'`,
    // A frame made of a text (data:, blob:) would be a page that nothing was put into first.
    `connect-src ${own}`, `frame-src ${base}`, `worker-src ${own}`, `form-action ${base}`,
    "object-src 'none'", "base-uri 'none'", `frame-ancestors ${shell}`, "webrtc 'block'",
  ];
  return {
    "content-security-policy": csp.join("; "),
    "permissions-policy": `publickey-credentials-get=(), publickey-credentials-create=(), ${shut()}`,
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    // The page has no origin, so its own pictures, modules and fonts come from "another" one.
    "cross-origin-resource-policy": "cross-origin",
    "access-control-allow-origin": "null",
  };
}

/** "bytes=2-5" → [2, 5], null when the whole is meant, false when there is no such part. */
export function rangeOf(header, size) {
  const found = /^bytes=(\d{0,15})-(\d{0,15})$/.exec(header ?? "");
  if (!found || (!found[1] && !found[2])) return null;
  const [, from, to] = found;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start > end || start >= size ? false : [start, end];
}

/**
 * Lets this many bytes through. A file can change while it is read, and with fewer or more bytes than were announced the
 * next answer on the same connection, perhaps to somebody else, would begin in the wrong place. So the connection ends.
 */
function exactly(size) {
  let left = size;
  return new Transform({
    transform(chunk, _encoding, next) {
      left -= chunk.length;
      if (left < 0) next(new Error("gate: a file gave more than its size"));
      else next(null, chunk);
    },
    flush(next) { next(left ? new Error("gate: a file gave less than its size") : null); },
  });
}

/** `place()` → { host, origin, shell, login } of this listener. */
export function openPages({ serve, now, place, problem, longest = LONGEST }) {
  const open = new Map(); // hash of the key -> { data, session, until, answers }

  function shutPage(id) {
    const page = open.get(id);
    if (!page) return false;
    open.delete(id);
    for (const res of page.answers) drop(res);
    return true;
  }

  async function handle(req, res) {
    const { host, origin, shell, login } = place();
    const nothing = (status = 404) => {
      if (res.headersSent) return res.destroy();
      res.writeHead(status, { "cache-control": "no-store", "content-length": 0, connection: "close" });
      res.end();
    };
    if (req.method !== "GET" && req.method !== "HEAD") return nothing(405);
    if (stranger(req, { host, login })) return nothing(403);
    const from = req.headers.origin;
    if (from !== undefined && from !== "null") return nothing(403);
    // Only ever inside the frame, under the bar of the app.
    if (req.headers["sec-fetch-dest"] === "document") return nothing(403);

    const at = address(req.url);
    const [key, ...parts] = at?.parts ?? [];
    const id = hash(String(key)), page = open.get(id);
    if (!page || !at.path.startsWith(`/${key}/`)) return nothing();
    if (now() >= page.until) {
      shutPage(id);
      return nothing();
    }
    if (parts.length > 1 && parts.includes("")) return nothing();

    keep(req);
    page.answers.add(res);
    res.on("close", () => page.answers.delete(res));
    const file = await serve({ data: page.data, path: parts.join("/") });
    let reads = false;
    try {
      if (open.get(id) !== page || res.destroyed) return res.destroy(); // closed meanwhile
      if (!file) return nothing();
      reads = answer(req, res, file, headersFor(`${origin}/${key}/`, shell, file.type));
    } finally {
      if (!reads) await file?.close?.();
    }
  }

  /** True when the file is being read, and closes itself at the end. */
  function answer(req, res, file, headers) {
    const body = file.body === undefined ? null : Buffer.from(file.body);
    const size = body ? body.length : file.size;
    const range = rangeOf(req.headers.range, size);
    headers["content-type"] = TYPE.test(file.type) ? file.type : "application/octet-stream";
    headers["accept-ranges"] = "bytes";
    if (range === false) {
      res.writeHead(416, { ...headers, "content-range": `bytes */${size}`, "content-length": 0 });
      res.end();
      return false;
    }
    const [start, end] = range ?? [0, size - 1];
    headers["content-length"] = end - start + 1;
    if (range) headers["content-range"] = `bytes ${start}-${end}/${size}`;
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === "HEAD" || size === 0 || body) {
      if (body?.length && req.method !== "HEAD") pour(res, body.subarray(start, end + 1));
      else res.end();
      return false;
    }
    pipeline(file.read(start, end), exactly(end - start + 1), res, e => {
      if (e && e.code !== "ERR_STREAM_PREMATURE_CLOSE") problem(e); // that one: the other side went away
    });
    return true;
  }

  return {
    handle(req, res) {
      handle(req, res).catch(e => {
        problem(e);
        res.destroy();
      });
    },
    open(session, data) {
      const mine = [...open].filter(([, p]) => p.session === session);
      if (mine.length >= MAX_OPEN) shutPage(mine[0][0]);
      const key = randomBytes(32).toString("base64url");
      open.set(hash(key), { data, session, until: now() + longest, answers: new Set() });
      return { key, src: `${place().origin}/${key}/` };
    },
    close(session, key) {
      const id = hash(String(key));
      return open.get(id)?.session === session && shutPage(id);
    },
    ended(session) {
      for (const [id, page] of [...open]) if (page.session === session) shutPage(id);
    },
    sweep() {
      for (const [id, page] of [...open]) if (now() >= page.until) shutPage(id);
    },
  };
}
