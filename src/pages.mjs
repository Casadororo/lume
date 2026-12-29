// Delivered pages, seen from afar. The gate (gate.pages) gives each one an address that opens only its own version, and
// the rules that keep it apart; here stands what it answers with: a file of that version, and a page made ready for
// such an address. A page of the app lives at the root of an origin of its own; here it lives under a key, without an
// origin. So what it names from the root is written from where it stands, and a script comes first (app/remote/bridge.js)
// that gives it lume.answer and what a page without an origin does not have.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const TEXT = "; charset=utf-8", BIG = 32 * 1024 ** 2;
export const TYPES = {
  html: "text/html" + TEXT, htm: "text/html" + TEXT, js: "text/javascript" + TEXT, mjs: "text/javascript" + TEXT,
  css: "text/css" + TEXT, json: "application/json", map: "application/json", txt: "text/plain" + TEXT,
  md: "text/plain" + TEXT, csv: "text/csv" + TEXT, svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg",
  jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif", ico: "image/x-icon",
  woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf", wasm: "application/wasm",
  mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4", mp4: "video/mp4", webm: "video/webm",
  pdf: "application/pdf", glb: "model/gltf-binary", gltf: "model/gltf+json",
};
export const typeOf = f => TYPES[path.extname(f).slice(1).toLowerCase()] || "application/octet-stream";

// ---- the text of a page, made ready for its address ----
// Every address that begins at the root ("/x.png") is written from where the file stands ("../x.png"), so it stays
// inside the key. The page is read once from left to right, also when it is broken: one that is made to be slow is not.
// It is handled as bytes (latin1), so its letters stay as they are.
const ROOTED = /(\s(?:src|href|poster|action|formaction|data)\s*=\s*["']?)\/(?!\/)/gi;
const CSS = /(url\(\s*["']?|@import\s+["'])\/(?!\/)/gi;
const OWN_RULES = /\shttp-equiv\s*=\s*["']?content-security-policy/i, MAP = /\stype\s*=\s*["']?importmap/i;

export const upOf = file => "../".repeat(file.split("/").length - 1) || "./";
export const mendCss = (css, up) => css.replace(CSS, (_all, before) => before + up);

function tagEnd(s, i) {
  for (; i < s.length; i++) {
    if (s[i] === ">") return i;
    if (s[i] === '"' || s[i] === "'") { i = s.indexOf(s[i], i + 1); if (i < 0) return -1; }
  }
  return -1;
}
// A picture of the page's own comes from "another" origin, so a canvas would refuse to give back what was drawn with it.
// Asked for in this way it is the page's own again: the gate allows it to a page without an origin.
const SHARED = /^<(?:img|video|audio)(?=[\s/>])/i;
function mendTag(tag, up) {
  if (SHARED.test(tag) && !/\scrossorigin/i.test(tag)) tag = tag.replace(SHARED, m => m + " crossorigin");
  if (!tag.includes("/")) return tag;
  return mendCss(tag.replace(ROOTED, (_all, before) => before + up), up)
    .replace(/(\ssrcset\s*=\s*)("[^"]*"|'[^']*')/i, (_all, before, list) =>
      before + list.replace(/(^["']|,)(\s*)\/(?!\/)/g, (_a, c, space) => c + space + up));
}

// first: gives what is put before everything else in the page, after its doctype, so that it stays in the mode it was
// made for. It is told whether the page says nothing about small screens (wide), as a page made for a PC does.
export function mendHtml(html, up, first = () => "") {
  const out = []; let i = 0, top = -1, before = true, own = false, wide = true;
  while (i < html.length) {
    const a = html.indexOf("<", i); if (a < 0) break;
    if (before && /[^\s\xef\xbb\xbf]/.test(html.slice(i, a))) before = false;
    out.push(html.slice(i, a)); i = a;
    if (html.startsWith("<!--", a)) {
      const end = html.indexOf("-->", a + 4); if (end < 0) break;
      out.push(html.slice(a, end + 3)); i = end + 3; continue;
    }
    if (!/[a-z!/]/i.test(html[a + 1] || "")) { out.push("<"); i = a + 1; continue; }
    const end = tagEnd(html, a + 1); if (end < 0) break;
    const tag = html.slice(a, end + 1), name = /^<([a-z]+)/i.exec(tag)?.[1].toLowerCase(); i = end + 1;
    if (before && /^<!doctype/i.test(tag)) { out.push(tag); top = out.length; before = false; continue; }
    before = false;
    // rules of its own say 'self', which is nobody here, and the ones of the address are narrower
    if (name === "meta" && OWN_RULES.test(tag)) continue;
    if (name === "meta" && /\sname\s*=\s*["']?viewport/i.test(tag)) wide = false;
    out.push(name ? mendTag(tag, up) : tag);
    if (name !== "script" && name !== "style") continue;
    const close = name === "script" ? /<\/script/gi : /<\/style/gi; close.lastIndex = i;
    const stop = close.exec(html)?.index ?? html.length, inside = html.slice(i, stop); i = stop;
    if (name === "style") out.push(mendCss(inside, up));
    else if (MAP.test(tag)) { own = true; out.push(inside.replace(/(:\s*")\/(?!\/)/g, (_a, b) => b + up)); }
    else out.push(inside);
  }
  out.push(html.slice(i));
  // import "/x.js" goes to the same place; what already stands inside the key stays where it is
  const map = own ? "" : `<script type="importmap">${JSON.stringify({ imports: { "/": up, [up]: up } })}</script>`;
  out.splice(Math.max(0, top), 0, first(wide) + map); return out.join("");
}

// The script that stands first in each page, with what was already answered in this version. "<" is written so that no
// answer can close it.
let bridge = "";
export function bridgeFor(given) {
  bridge ||= fs.readFileSync(path.join(here, "../app/remote/bridge.js"), "utf8");
  const json = JSON.stringify(given).replace(/[<\u2028\u2029]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  return `<script>${bridge.replace('"GIVEN"', () => json)}</script>`;
}
const answersIn = (store, d) =>
  Object.fromEntries([...store.answers(d.project, d.id, d.n)].map(([k, l]) => [k, l.value]));

// store: the Store, or a function that gives the one that is open now. What comes out is what gate.pages({ serve }) asks
// for: null, { type, body } or { type, size, read, close }, with size and bytes from one open file. data: { project, id, n }, as it was given to ctx.openPage.
export const serve = store => async ({ data: d, path: p }) => {
  const s = typeof store === "function" ? store() : store; if (!s) return null;
  if (!p || p.endsWith("/")) p += "index.html";
  const file = s.file(d.project, d.id, d.n, p); if (!file) return null;
  const type = typeOf(p), made = /^text\/(html|css)/.exec(type)?.[1], open = await fs.promises.open(file); let bytes, kept = false;
  try {
    const { size } = await open.stat();
    if (made === "html" && size > BIG) return null; // too large to be made ready, and never given without the script that stands first
    if (!made || size > BIG) { kept = true; return { type, size, read: (start, end) => open.createReadStream({ start, end }), close: () => open.close() }; }
    bytes = await open.readFile();
  } finally { if (!kept) await open.close(); }
  const wide = { fffe: "utf-16le", feff: "utf-16be" }[bytes.toString("hex", 0, 2)];
  if (wide) bytes = Buffer.from(new TextDecoder(wide).decode(bytes));
  const text = bytes.toString("latin1").replace(/^\xef\xbb\xbf/, ""), up = upOf(p);
  const first = wide => Buffer.from(bridgeFor({ answers: answersIn(s, d), up, wide })).toString("latin1");
  return { type, body: Buffer.from(made === "html" ? mendHtml(text, up, first) : mendCss(text, up), "latin1") };
};

// The address of a page inside its key: "sub/page.html?x#y", as the store and a main page name it.
export const addressOf = open => {
  const [, file, rest] = /^([^?#]*)(.*)$/s.exec(open); return file.split("/").map(encodeURIComponent).join("/") + rest;
};
