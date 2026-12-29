// What the person says, made ready to be written down: comments, answers and choices, cleaned and cut in one way,
// whether they come from the window at the PC (app/main.mjs) or from a device of the owner (remote.mjs).
// from: the name of that device. At the PC there is none.
import { flat, spotPath } from "./store.mjs";

export const LIMITS = { comment: 8000, text: 4000, value: 20000, answers: 300, all: 5e5 };

export const prose = s => String(s ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f]+/g, " ").trim().slice(0, LIMITS.text);
// What a page gave as an answer, in letters that a person reads: an object line by line, with its names.
export const readable = v => (v == null ? "" : v === true ? "sim" : v === false ? "não" : Array.isArray(v) ? v.map(readable).filter(Boolean).join(", ") : typeof v === "object" ? Object.entries(v).map(([k, x]) => [flat(k), readable(x)]).filter(([, t]) => t).map(([k, t]) => `${k}: ${t}`).join("\n") : String(v));
export const word = (s, n) => String(s ?? "").replace(/[\u0000-\u001f]+/g, " ").slice(0, n);
// The page that a word is about: the name of a file of that version, or "". What an address says behind it (? and #) was never shown to anybody.
export const pageIn = (store, d, p) => (typeof p === "string" && p && p.length <= 300 && flat(p) === p && store.file(d.project, d.id, d.n, p) ? p : "");
const num = x => (Number.isFinite(x) ? x : 0);
export const placeOf = p => ({ x: num(p.x), y: num(p.y), width: num(p.width), height: num(p.height), selector: spotPath(p.selector), near: flat(p.near).slice(0, 120) });

// ---- an answer given in a page ----
// said: { question, choice }, the words the page has for it. Gives { key, value, question?, choice? }, or null.
export function answerOf(key, value, said) {
  let text; try { text = JSON.stringify(value ?? null); } catch { return null; }
  if (typeof key !== "string" || !key.trim() || text === undefined || text.length > LIMITS.value) return null;
  const words = Object.fromEntries(["question", "choice"].map(k => [k, flat(said?.[k]).slice(0, 160)]).filter(([, v]) => v));
  return { key: word(key, 120), value: JSON.parse(text), ...words };
}
const weights = new WeakMap(), weight = x => { if (!weights.has(x)) weights.set(x, JSON.stringify(x.value).length); return weights.get(x); };
// Whether one more answer has room beside those that are there. given: [[key, answer], ...]
export function room(given, key, x) {
  if (given.length >= LIMITS.answers && !given.some(([k]) => k === key)) return false;
  return given.reduce((n, [k, g]) => n + (k === key ? 0 : weight(g)), weight(x)) <= LIMITS.all;
}
// Whether the saved line says answer x already, in version n, but for the words of the person. Other words of the page over the same
// value are another answer, and so are words where there were none: what stood before the person is what is kept.
export const same = (line, x, n) => line?.version === n && JSON.stringify(line.value) === JSON.stringify(x.value) && ["question", "choice"].every(k => (line[k] || "") === (x[k] || ""));
// Whether nothing at all of it is new, with the words of the person and the name of the page, which stand before them too.
const file = p => (p && p !== "index.html" ? p : ""); export const stands = (line, x, n) => same(line, x, n) && (line.text || "") === (x.text || "") && file(line.page) === file(x.page);
// given: [[key, answer], ...]. Only what is new is written, so the same ones sent twice are said once. Gives how many were.
export function sayAnswers(store, d, given, from) {
  const had = store.answers(d.project, d.id, d.n), l = given.filter(([key, x]) => !stands(had.get(key), x, d.n));
  if (l.length) store.say(d.project, ...l.map(([key, x]) => ({ kind: "answer", delivery: d.id, version: d.n, key, ...x, ...by(from) })));
  return l.length;
}

// ---- words, and the questions of a main page ----
// Words that are too long are refused and never cut: the person would not know what is missing.
const by = from => (from ? { from } : {}); export const wrote = t => String(t ?? "").trim(), fits = t => wrote(t).length <= LIMITS.comment;
// sent: the mark of a comment from afar that may come a second time (see remote.mjs).
// spot: { page, where?, shot?, sent? }. shot may be a function, called only when there is something to say.
export function sayComment(store, d, text, { page, where, shot, sent } = {}, from) {
  text = wrote(text); if (!text || !fits(text)) return false;
  const picture = typeof shot === "function" ? shot() : shot;
  store.say(d.project, { kind: "comment", delivery: d.id, version: d.n, page, text, ...(where && { where, shot: picture }), ...by(from), ...(sent && { sent }) }); return true;
}
export function sayOnPiece(store, d, piece, text, from, sent) {
  text = wrote(text); if (!text || !fits(text) || !Object.hasOwn(store.book(d.project, d.id, d.n)?.marks || {}, piece)) return false;
  store.say(d.project, { kind: "comment", delivery: d.id, version: d.n, piece, text, ...by(from), ...(sent && { sent }) }); return true;
}
// Whether d is the version that a person sees now, and what is saved for one of its questions.
export const newest = (store, d) => store.versions(d.project, d.id).filter(n => store.head(d.project, d.id, n)).at(-1) === d.n;
export const choiceNow = (store, d, question) => store.feedback(d.project).find(l => l.kind === "choice" && l.delivery === d.id && l.key === question);
// The questions of a main page as the list tells them, and the answer that was given to one with what was asked then: another version may ask
// something else under the same id.
export const asked = book => book.questions.map(({ id, title, options }) => ({ id, title, options: options.map(o => ({ id: o.id, name: o.name })) }));
export const asWritten = (store, project, l) => (l.kind === "choice" ? { ...l, question: store.named(project, l), ...(l.value && { value: { ...l.value, name: flat(l.value.name) } }) } : l);
// l: [{ question, pick, text }, ...]. All of them are written, at once, or none.
export function sayChoices(store, d, l, from) {
  const all = store.book(d.project, d.id, d.n)?.book.questions, lines = [];
  for (const { question, pick, text: t } of l) {
    const q = all?.find(x => x.id === question), o = q?.options.find(x => x.id === pick), text = wrote(t); if (!q || (!o && !text) || !fits(text)) return false;
    lines.push({ kind: "choice", delivery: d.id, version: d.n, key: q.id, value: o ? { pick: o.id, name: o.name } : null, text, ...by(from) });
  }
  if (lines.length) store.say(d.project, ...lines); return true;
}
export const sayChoice = (store, d, question, pick, text) => sayChoices(store, d, [{ question, pick, text }]);
// Whether the saved line says this very answer already, given in version n.
export const chose = (line, o, text, n) => line?.version === n && (line.value?.pick ?? null) === (o?.id ?? null) && (line.value?.name ?? "") === (o?.name ?? "") && (line.text || "") === text;
