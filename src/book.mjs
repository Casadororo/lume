// main.json, the main page of a project, and now.json, its page "Agora": both drawn by the app. One place says what they may hold, and a mistake is answered with its place.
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

// The page "Agora": where the product is, for the person who only reads it, often on a phone.
export const NOW = "now.json";
export const NOW_GUIDE = `lume now <folder>: the page "Agora" of the project, which tells the person in one minute where the product is, what is being made
now and what comes next. They only read it, often on a phone. It changes many times a day: change the texts in now.json and deliver
the folder again. It makes no sound and asks for nothing; the app keeps the earlier versions, and marks what is new or changed since
the person last looked. The folder holds now.json and the pictures it names. Every text is plain text.

{
  "title": "The doors open on 14 March",                               the state of the product in one sentence
  "text": "The dome is ready. The sign and the tickets are what is missing.",
  "color": "#13614f",                                                  the colour of the project. Without it, that of the first picture
  "path": [                                                            the way of the product, two to four stops
    { "name": "Today: the dome, open for tests", "at": "done" },
    { "name": "14 March: the opening night", "text": "The sign lit, and tickets on the phone", "at": "now" },
    { "name": "Then: the night of the comet" }
  ],
  "parts": [{                                                          such as: being made now, what the next version has, what comes after
    "name": "Being made now",  "text": "...",
    "items": [{ "id": "ticket", "title": "A ticket with one thumb", "text": "You said that the form was long. It takes three taps
                now, and the date fills itself in.", "picture": "img/ticket.webp" }]
  }, { "name": "Where it goes", "text": "A part without items is a closing word, in a band of its own." }]
}

Write about the product, never about the work: no name of an agent, no test, file, branch or hour of a task. Say what is being made,
why (the person's own words, when they asked for it) and what it changes for who uses the product. One or two sentences for each item, few
items, and a picture wherever there is one. An item keeps its "id" while it lives, also when it goes from one part to another.
Only one agent writes this page: the one that leads the project. Deliver it when the product changes: something began, was finished or
was dropped, an answer of the person changed the way, a version closed. What waits for an answer goes in a page or in the main page.`;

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
  now: { title: "text!", text: "text", cover: "picture", color: "color", path: "stop[]", parts: "part[]!" },
  stop: { name: "text!", text: "text", at: "stage" },
  part: { name: "text!", text: "text", items: "thing[]" },
  thing: { id: "id!", title: "text!", text: "text", picture: "picture" },
};

const FILES = { book: FILE, now: NOW };
// root: "book" for a main page, "now" for the page "Agora". has(file) says whether the delivery holds it. Gives the book back, or throws with every mistake.
export function parse(json, has, root = "book") {
  const FILE = FILES[root];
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
    if (kind === "color") return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : bad(`is "${v}": use #13614f`);
    if (kind === "stage") return ["done", "now", "next"].includes(v) ? v : bad(`is "${v}": use done, now or next`);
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
  const book = shape(raw, root, FILE), twice = (l, what) => { const seen = new Set(); for (const { id } of l || []) { if (id && seen.has(id)) wrong.push(`two ${what} are called ${id}`); seen.add(id); } };
  twice(book.parts?.flatMap(p => p.items || []), "items"); twice(book.chapters, "chapters"); twice(book.chapters?.flatMap(c => c.pieces || []), "pieces"); twice(book.questions, "questions"); for (const q of book.questions || []) twice(q.options, `options of ${q.id}`);
  if (wrong.length) throw new Error(`${FILE} has ${wrong.length === 1 ? "a mistake" : `${wrong.length} mistakes`}:\n  ${wrong.slice(0, 12).join("\n  ")}${wrong.length > 12 ? `\n  and ${wrong.length - 12} more` : ""}`);
  return book;
}
// The same book as it is shown and told: every text of it in the letters that are drawn (flat, of store.mjs), so nothing in it reads one way
// on the screen and another way to the agent. The paragraphs stay.
export function drawn(book, flat, root = "book") {
  const text = (t, need) => t.split("\n").map(flat).join("\n").trim() || (need ? "(sem nenhuma letra visível)" : "");
  const shape = (v, kind) => Object.fromEntries(Object.entries(v).map(([k, x]) => { const rule = SHAPES[kind][k]; return [k, Array.isArray(x) ? x.map(y => shape(y, rule.replace(/\[.*/, ""))) : /^text!?$/.test(rule) && x ? text(x, rule.endsWith("!")) : x]; }));
  return shape(book, root);
}
export const pagesOf = book => [...new Set([...book.chapters.flatMap(c => [...c.pages, ...c.pieces]), ...book.questions].map(x => x.open).filter(Boolean).map(p => p.split(/[?#]/)[0]))];
// What a piece says and shows now, as one short word: another word means that it changed. Its older versions do not count.
export const marksOf = (book, hash) => Object.fromEntries(book.chapters.flatMap(c => c.pieces).map(p => [p.id, createHash("sha256").update(JSON.stringify([p.title, p.text, p.open, p.delivery, p.details, p.picture && hash(p.picture)])).digest("hex").slice(0, 16)]));
// The same for the page "Agora". An item that went to another part changed too: what was being made is there now.
export const nowMarksOf = (page, hash) => Object.fromEntries(page.parts.flatMap(p => p.items.map(i => [i.id, createHash("sha256").update(JSON.stringify([p.name, i.title, i.text, i.picture && hash(i.picture)])).digest("hex").slice(0, 16)])));
