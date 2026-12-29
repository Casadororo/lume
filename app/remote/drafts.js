// Answers that wait for the person, and the words that go with them. They live in the memory of this window, and this
// browser keeps them until they are sent or thrown away (state.js). What waits in the app at the PC is not touched.
import { homeOf, now, spell, stir, unspell } from "/state.js";
import { LIMITS, answerOf, chosen, flat, prose } from "/words.js";

const kept = new Map(); // "project/id/n/made" -> { given: Map(key -> answer, as the page said it last), words: Map(slot -> { question, choice, text }), alone: Map(key -> true, or false when it has been in sight), what the page changed by itself }
export const placeOf = spell;
const mine = d => kept.get(placeOf(d)) || { given: new Map(), words: new Map() };
const own = d => { const m = mine(d); kept.set(placeOf(d), m); return m; };
export const of = d => mine(d).given;
// What the page changed by itself, and not the hand of the person on that very question. It is kept with the answer, so a page that loads again hides nothing.
export const alone = d => mine(d).alone || new Map();
export const lone = (d, key, is) => { const m = own(d); m.alone ||= new Map(); if (is === null) m.alone.delete(key); else m.alone.set(key, is); stir(); };
export const any = () => [...kept.values()].some(m => m.given.size || [...m.words.values()].some(w => w.text));
export const clear = () => kept.clear();

// What words belong to: this question, this option and this value. They stay with it, whatever the page does.
export const slot = x => JSON.stringify([x.key, x.question, x.choice, x.value]);
export const like = (a, b) => !!a && slot(a) === slot(b);
const weight = x => JSON.stringify(x.value).length;
const same = (saved, x, n) => saved?.version === n && JSON.stringify(saved.value) === JSON.stringify(x.value)
  && ["question", "choice"].every(k => (saved[k] || "") === (x[k] || ""));
// The words of an answer: those typed for it, or those saved with the very same one.
export const textOf = (d, x, saved) => (x.asks ? mine(d).words.get(slot(x))?.text ?? (like(saved, x) ? saved.text || "" : "") : "");

// A page suggests x. saved: what is saved for that key. byHand: it came with a press of the person, and then the words go along when an option is added to theirs or
// taken away in a set of several. Gives true when something else waits than before.
export function suggest(d, x, saved, byHand = false) {
  const { given } = mine(d), had = given.get(x.key), before = JSON.stringify(had); if (!had && given.size >= LIMITS.answers) return false;
  if ([...given.values()].reduce((n, o) => n + (o.key === x.key ? 0 : weight(o)), weight(x)) > LIMITS.all) return false;
  if (had) x.page = had.page; // the same answer said again from another place of the page is the same one
  if (like(had, x)) x.asks ??= had.asks;
  const of_ = had || saved, v = x.asks?.v; if (byHand && x.asks && Array.isArray(x.value) && of_ && !like(of_, x) && of_.question === x.question && (of_.asks ? of_.asks.v === v : [of_.value].flat().map(String).includes(v))) {
    const text = of_ === saved ? saved.text : textOf(d, of_, saved); if (text) { own(d).words.delete(slot(of_)); own(d).words.set(slot(x), { question: x.question || x.key, choice: x.choice, text }); }
  }
  // without a field for them the words that are saved stay as they are: the page only said again what stands there
  const nothing = saved ? same(saved, x, d.n) && (!x.asks || textOf(d, x, saved) === (saved.text || "")) : x.value === null;
  if (nothing) given.delete(x.key); else own(d).given.set(x.key, x); stir();
  return JSON.stringify(of(d).get(x.key)) !== before;
}
// The person comes back to the words of a saved answer: it waits again, with a field. settled: they only looked at it.
export function settled(d, key, line) { const m = mine(d), x = m.given.get(key); if (x && like(line, x) && textOf(d, x, line) === (line.text || "")) { m.given.delete(key); m.words.delete(slot(x)); stir(); } }
export function reopen(d, line, asks = { hint: "" }) {
  const { given } = own(d), had = given.get(line.key); if (like(had, line)) { had.asks ||= asks; return; }
  stir(); own(d).alone?.delete(line.key); given.set(line.key, { ...Object.fromEntries(["key", "value", "question", "choice", "page"].filter(k => line[k] !== undefined).map(k => [k, line[k]])), asks });
}
export const write = (d, x, text) => { own(d).words.set(slot(x), { question: x.question || x.key, choice: x.choice, text: prose(text) }); stir(); };
// The deliveries and versions in which something waits: { place, waits, words, page }, page being where the first of it was chosen.
export const places = () => [...kept].map(([place, m]) => { const l = [...m.given.values()], here = new Set(l.filter(x => x.asks).map(slot)); return { place, waits: l.length, words: [...m.words].some(([s, w]) => w.text && !here.has(s)), page: l.find(x => x.page)?.page || "" }; }).filter(x => x.waits || x.words);
// What waits for a delivery that is not in the list any more.
export const gone = () => [...kept].filter(([at, m]) => !homeOf(unspell(at)) && (m.given.size || [...m.words.values()].some(w => w.text))).map(([at, m]) => ({ about: `Marcado ou escrito em “${unspell(at).id}”`, drop: () => kept.delete(at),
  text: [...[...m.given.values()].map(x => `${x.question || x.key}: ${flat(chosen(x))}`), ...[...m.words.values()].map(w => w.text)].filter(Boolean).join("\n") }));
export const drop = (d, s) => { mine(d).words.delete(s); stir(); };
// Words whose question or option is not among these answers: [slot, words]. They go only when the person says so.
export function spare(d, answers) {
  const here = new Set([...answers].filter(x => x.asks).map(slot)); return [...mine(d).words].filter(([s, w]) => w.text && !here.has(s));
}
// These copies were saved. What the page changed after they were taken stays, for the next time.
export function saved(d, copies) {
  const { given, words } = mine(d);
  for (const x of copies) { if (like(given.get(x.key), x)) { given.delete(x.key); mine(d).alone?.delete(x.key); } words.delete(slot(x)); }
  stir();
}
// All that waits goes, and the words that were written for it. Gives the keys, so the page can put back what it had. Words that stand with none of it stay.
export function discard(d) { const m = mine(d), keys = [...m.given.keys()], left = new Map(spare(d, m.given.values())); m.given.clear(); m.alone?.clear(); if (left.size) m.words = left; else kept.delete(placeOf(d)); stir(); return keys; }

// ---- what this browser keeps of it (see state.js) ----
// An answer is kept with its question and option, words with the slot they belong to. The hint of a field is the page's, and is not.
const PLACE = /^[^/]+\/[^/]+\/[1-9]\d*\/-?\d+$/, isText = (...l) => l.every(t => t === undefined || typeof t === "string");
export function keep() {
  const l = [];
  for (const [at, m] of kept) {
    const here = new Set([...m.given.values()].map(slot));
    for (const { asks, ...x } of m.given.values()) l.push([`answer ${at} ${x.key}`, { is: "answer", at, x, asks: !!asks, ...(m.alone?.has(x.key) && { alone: m.alone.get(x.key) }) }]);
    for (const [s, w] of m.words) if (w.text || here.has(s)) l.push([`words ${at} ${s}`, { is: "words", at, s, ...w }]);
  }
  return l;
}
export function take({ is, at, x, asks, alone, s, question, choice, text }) {
  if (is !== "answer" && is !== "words") return null; if (!PLACE.test(at)) return null; const m = kept.get(at) || { given: new Map(), words: new Map() };
  if (is === "words") {
    if (!isText(question, choice) || typeof text !== "string" || typeof s !== "string" || JSON.parse(s).length !== 4) return null; const had = m.words.get(s); if (had && had.text !== text) return "";
    m.words.set(s, { question, choice, text: prose(text) }); kept.set(at, m); return `words ${at} ${s}`;
  }
  const a = answerOf(x); if (!a || !isText(x.page)) return null; const had = m.given.get(a.key); if (had && !like(had, a)) return "";
  if (!had) { if (m.given.size >= LIMITS.answers) return null; m.given.set(a.key, { ...a, ...(x.page && { page: x.page }), ...(asks && { asks: { hint: "" } }) }); if (typeof alone === "boolean") (m.alone ||= new Map()).set(a.key, alone); } kept.set(at, m); return `answer ${at} ${a.key}`;
}
// Signed in again, and the PC has told what is saved: what had arrived, though its reply never came, does not wait any more.
export function settle() {
  for (const [at, m] of kept) {
    const { project, id, n } = unspell(at), saved = new Map((now.said[project] || []).filter(l => l.kind === "answer" && l.delivery === id && l.version <= n).map(l => [l.key, l]));
    for (const x of [...m.given.values()]) { const l = saved.get(x.key), w = m.words.get(slot(x)); if (l && same(l, x, n) && (!w || w.text === (l.text || ""))) { m.given.delete(x.key); m.words.delete(slot(x)); } }
  }
  stir();
}
