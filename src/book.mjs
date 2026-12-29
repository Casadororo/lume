// main.json: the main page of a project, drawn by the app. One place says what it may hold, and a mistake is answered with its place.
import path from "node:path";
import { createHash } from "node:crypto";

export const FILE = "main.json";
export const GUIDE = `lume main <folder>: the main page of the project, which stays and grows. The folder holds main.json, the pictures and
the pages it names. Deliver the whole folder again after each change: the app shows the person what is new or changed in it,
piece by piece. Only "title" and "chapters" are needed, and every text is plain text (an empty line makes a paragraph).

{
  "title": "The observatory",  "line": "what the project is, in one sentence",  "cover": "img/front.webp",
  "chapters": [{
    "id": "screens",  "name": "Screens",  "line": "one sentence",  "group": "The game",  "cover": "img/screens.webp",
    "pages": [{ "name": "Arsenal", "open": "arsenal.html" }],          pages that open whole; "text" and "picture" may follow
    "pieces": [{
      "id": "hud",  "title": "The HUD",  "text": "what it is now",  "picture": "img/hud.webp",
      "open": "hud.html",                                              a page of the folder
      "delivery": "game",                                              or a delivery of this project, by its id
      "details": [{ "name": "Gauge", "text": "..." }],
      "before": [{ "name": "Round 5", "picture": "img/hud-5.webp", "text": "why it is not the one of now" }]
    }]
  }],
  "questions": [{                                                      what waits for the person. Another question takes another id
    "id": "inventory",  "title": "Which Inventory?",  "text": "...",  "meanwhile": "what happens without an answer",
    "in": "screens",  "open": "inventory.html",
    "options": [{ "id": "drawer", "name": "The drawer", "text": "...", "picture": "img/drawer.webp", "ours": true }]
  }],
  "decisions": [{ "on": "2026-12-26", "what": "what was decided", "said": "the person's own words", "in": "screens" }]
}

The person comments on a piece and answers the questions in the app. Read both with lume feedback, write what was decided under
"decisions", and take the question out.`;

const ID = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/, PICTURE = /\.(png|jpe?g|webp|gif|avif|svg)$/i, DAY = /^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?)?$/;
const SHAPES = {
  book: { title: "text!", line: "text", cover: "picture", chapters: "chapter[]!", questions: "question[]", decisions: "decision[]" },
  chapter: { id: "id!", name: "text!", line: "text", group: "text", cover: "picture", pages: "page[]", pieces: "piece[]" },
  page: { name: "text!", open: "page!", text: "text", picture: "picture" },
  piece: { id: "id!", title: "text!", text: "text", picture: "picture", open: "page", delivery: "id", details: "detail[]", before: "before[]" },
  detail: { name: "text!", text: "text!" },
  before: { name: "text!", text: "text", picture: "picture" },
  question: { id: "id!", title: "text!", text: "text", meanwhile: "text", in: "chapter", open: "page", options: "option[]" },
  option: { id: "id!", name: "text!", text: "text", picture: "picture", ours: "yes" },
  decision: { on: "day!", what: "text!", said: "text", in: "chapter" },
};

// has(file) says whether the delivery holds it. Gives the book back, or throws with every mistake.
export function parse(json, has) {
  let raw; try { raw = JSON.parse(json.replace(/^\uFEFF/, "")); } catch (e) { throw new Error(`${FILE} is not JSON: ${e.message}`); }
  const wrong = [], chapters = new Set((Array.isArray(raw?.chapters) ? raw.chapters : []).map(c => c?.id));
  const one = (v, kind, at) => {
    const bad = why => { wrong.push(`${at} ${why}`); return undefined; };
    if (SHAPES[kind] && kind !== "page" && kind !== "chapter") return shape(v, kind, at);
    if (kind === "yes") return typeof v === "boolean" ? v : bad("is true or false");
    if (typeof v !== "string" || !v.trim()) return bad("has to be a text"); if (v.length > 20000) return bad(`has ${v.length} characters, and there is room for 20000. A page holds the rest`);
    if (kind === "text") return v.trim();
    if (kind === "id") return ID.test(v) ? v : bad(`is "${v}": use small letters, digits and "-", at most 50`);
    if (kind === "day") return DAY.test(v) ? v : bad(`is "${v}": use 2026-12-26 or 2026-12-26T15:50`);
    if (kind === "chapter") return chapters.has(v) ? v : bad(`names a chapter that is not there: ${v}`);
    const [, file, rest] = /^([^?#]*)(.*)$/s.exec(v), name = path.posix.normalize(file.replaceAll("\\", "/"));
    if (kind === "picture" && !PICTURE.test(name)) return bad(`is no picture: ${v}`);
    if (kind === "page" && !/\.html?$/i.test(name)) return bad(`is no page: ${v}`);
    return has(name) ? name + (kind === "page" ? rest : "") : bad(`names a file that is not in the folder: ${v}`);
  };
  const shape = (v, kind, at) => {
    if (!v || typeof v !== "object" || Array.isArray(v)) { wrong.push(`${at} has to be { ... }`); return {}; }
    const out = {}, keys = SHAPES[kind];
    for (const k of Object.keys(v)) if (!(k in keys)) wrong.push(`${at} has "${k}", which nobody reads. It may have: ${Object.keys(keys).join(", ")}`);
    for (const [k, rule] of Object.entries(keys)) {
      const need = rule.endsWith("!"), type = rule.replace(/!$/, ""), list = type.endsWith("[]"), where = `${at === FILE ? "" : `${at}.`}${k}`;
      if (v[k] == null || v[k] === "") { if (need) wrong.push(`${at} needs "${k}"`); else if (list) out[k] = []; continue; }
      if (!list) { out[k] = one(v[k], type, where); continue; }
      if (!Array.isArray(v[k])) { wrong.push(`${where} has to be a list`); out[k] = []; continue; }
      const item = type.slice(0, -2); out[k] = v[k].map((x, i) => shape(x, item, `${where}[${x?.id || i}]`));
    }
    return out;
  };
  const book = shape(raw, "book", FILE), twice = (l, what) => { const seen = new Set(); for (const { id } of l || []) { if (id && seen.has(id)) wrong.push(`two ${what} are called ${id}`); seen.add(id); } };
  twice(book.chapters, "chapters"); twice(book.chapters?.flatMap(c => c.pieces || []), "pieces"); twice(book.questions, "questions"); for (const q of book.questions || []) twice(q.options, `options of ${q.id}`);
  if (wrong.length) throw new Error(`${FILE} has ${wrong.length === 1 ? "a mistake" : `${wrong.length} mistakes`}:\n  ${wrong.slice(0, 12).join("\n  ")}${wrong.length > 12 ? `\n  and ${wrong.length - 12} more` : ""}`);
  return book;
}
// The same book as it is shown and told: every text of it in the letters that are drawn (flat, of store.mjs), so nothing in it reads one way
// on the screen and another way to the agent. The paragraphs stay.
export function drawn(book, flat) {
  const text = (t, need) => t.split("\n").map(flat).join("\n").trim() || (need ? "(sem nenhuma letra visível)" : "");
  const shape = (v, kind) => Object.fromEntries(Object.entries(v).map(([k, x]) => { const rule = SHAPES[kind][k]; return [k, Array.isArray(x) ? x.map(y => shape(y, rule.replace(/\[.*/, ""))) : /^text!?$/.test(rule) && x ? text(x, rule.endsWith("!")) : x]; }));
  return shape(book, "book");
}
export const pagesOf = book => [...new Set([...book.chapters.flatMap(c => [...c.pages, ...c.pieces]), ...book.questions].map(x => x.open).filter(Boolean).map(p => p.split(/[?#]/)[0]))];
// What a piece says and shows now, as one short word: another word means that it changed. Its older versions do not count.
export const marksOf = (book, hash) => Object.fromEntries(book.chapters.flatMap(c => c.pieces).map(p => [p.id, createHash("sha256").update(JSON.stringify([p.title, p.text, p.open, p.delivery, p.details, p.picture && hash(p.picture)])).digest("hex").slice(0, 16)]));
