// Answering the questions of a main page, from afar: what the person picks and writes on a card waits here, and is saved by the same
// strip as the answers of a delivered page (answers.js). One of the files of answering, see there. Like drafts.js it lives in the memory
// of this window, and this browser keeps it until it is sent or thrown away (state.js). All of it belongs to one version of the page and to the question as it stood there, every letter of it (stood, in entry.js):
// a new version takes nothing over by itself, and what waited for the one before is shown apart until the person moves it or throws it away.
import * as gate from "/gate.js";
import { stood } from "/entry.js";
import { el, note, onlyHere } from "/look.js";
import { answerTo, homeOf, keyOf, lastTo, ref, spell, stir } from "/state.js";
import { LIMITS, flat } from "/words.js";

const kept = new Map(); // slot -> { d, q, pick, text, open, from }. open: the person asked to change the saved answer. from: that one, as it was put in the card
const slotOf = (d, q) => `${spell(ref(d))} ${stood(q)}`, given = w => !!w && (!!w.pick || !!w.text.trim());
const own = (d, q) => { const k = slotOf(d, q); if (!kept.has(k)) kept.set(k, { d: ref(d), q, pick: null, text: "", open: false, from: null }); return kept.get(k); };
const like = (w, l) => !!l && l.n === w.d.n && l.pick === w.pick && l.text === w.text.trim(), lineOf = l => l && { n: l.version, pick: l.value?.pick ?? null, text: (l.text || "").trim() };
// Whether it was given in some version of d, or of one that is gone when d is none.
const isOf = (w, d) => { const h = homeOf(w.d); return d ? !!h && keyOf(h) === keyOf(d) : !h; };
// Whether it says something that is not saved already.
const waits = w => given(w) && !like(w, w.from) && !like(w, lineOf(answerTo(w.d, w.q)));
const nameOf = w => w.q.options.find(o => o.id === w.pick)?.name;

export const any = () => [...kept.values()].some(waits);
export const clear = () => kept.clear();

// The card of question q in version d. redraw: draws this card anew. changed: something else waits now. first: the sentence about words that are only here is said once in the page.
// Gives { open, picked, pick(id), change, extra: what stands under the options }.
export function on(d, q, { redraw, changed, first }) {
  const w = kept.get(slotOf(d, q)), saved = lastTo(d, q.id), same = !!answerTo(d, q);
  // opened to be changed and not touched yet, and another answer was given meanwhile: that one stands in the card now
  if (same && w?.open && w.from && like(w, w.from) && !like(w, lineOf(saved))) { const l = lineOf(saved); Object.assign(w, { pick: l.pick, text: l.text, from: l }); }
  if (same && !w?.open && !waits(w)) return { open: false, change: () => { const w = own(d, q), l = lineOf(saved); Object.assign(w, { open: true, pick: l.pick, text: l.text, from: l }); redraw(); changed(); } };
  const today = saved && [saved.value && flat(saved.value.name), saved.text].filter(Boolean).join(": "), old = [...kept.values()].some(w => w.d.n !== d.n && isOf(w, d) && w.q.id === q.id && waits(w));
  const hint = t => el("p", { className: "hint" }, t);
  const field = el("textarea", { name: `q ${slotOf(d, q)}`, rows: 2, value: w?.text || "", "aria-label": `Sua resposta para ${q.title}`, placeholder: q.options.length ? "Quer dizer algo a mais? (opcional)" : "Sua resposta", dir: "auto",
    oninput: () => { own(d, q).text = field.value; stir(); changed(); } });
  return { open: true, picked: w?.pick, pick: id => { const w = own(d, q); w.pick = w.pick === id ? null : id; stir(); changed(); return w.pick; }, extra: [
    old ? hint("Chegou uma versão nova desta página: responda de novo. O que você tinha marcado ou escrito está no alto, em “Texto seu guardado”.") : null,
    saved ? hint(same ? `Hoje está salvo: “${today}”` : `Esta pergunta é outra. Antes, para “${saved.question}”, você respondeu: “${today}”`) : null, field, first ? onlyHere() : null,
    w?.open && same ? el("button", { className: "bare", onclick: () => { kept.delete(slotOf(d, q)); stir(); redraw(); changed(); } }, "Deixar a resposta como está") : null] };
}

// What waited for a question that is not there any more, or not in this version: in sight, apart, until the person moves the words or throws it away.
export function apart(d, questions, again, why = "A página mudou, e isto não foi enviado.") {
  const here = new Set(d ? questions.map(q => slotOf(d, q)) : []), drop = k => { kept.delete(k); stir(); again(); };
  const use = (k, q) => {
    const w = kept.get(k), to = own(d, q), t = [to.text, w.text].filter(x => x.trim()).join("\n");
    if (t.length > LIMITS.comment) { note(`Os dois textos juntos têm ${t.length} letras, e cabem ${LIMITS.comment}. Nada saiu do lugar.`); return; } to.text = t; to.open = true; drop(k);
    if (w.pick) note(`Só o texto foi usado. A opção que você tinha marcado, “${nameOf(w)}”, não veio junto: marque de novo, se ainda valer.`, 9000);
  };
  return [...kept].filter(([k, w]) => isOf(w, d) && !here.has(k) && waits(w)).map(([k, w]) => el("article", { className: "question" },
    el("p", { className: "hint" }, `Da versão ${w.d.n}, para a pergunta “${w.q.title}”. ${why}`), w.pick ? el("p", {}, `Você tinha marcado: “${nameOf(w)}”`) : null, w.text.trim() ? el("p", { className: "words" }, w.text) : null,
    el("div", { className: "row" }, w.text.trim() ? questions.map(q => el("button", { onclick: () => use(k, q) }, `Usar o texto em “${q.title}”`)) : null, el("button", { className: "bare", onclick: () => drop(k) }, "Descartar"))));
}
// The same for main pages that are not in the list any more.
export const gone = again => apart(null, [], again, "Essa página não está mais na lista. Se ainda precisar do texto, copie daqui.");

// ---- what this browser keeps of it (see state.js): the question as it stood, which says which one it is, and the answer ----
const asStood = s => { const [id, title, text, meanwhile, open, options] = JSON.parse(s); return { id, title, text, meanwhile, open, options: options.map(([id, name, text, picture, ours]) => ({ id, name, text, picture, ours })) }; };
export const keep = () => [...kept].filter(([, w]) => waits(w)).map(([k, w]) => [`question ${k}`, { is: "question", d: w.d, stood: stood(w.q), pick: w.pick, text: w.text }]);
export function take({ is, d, stood: s, pick, text }) {
  if (is !== "question") return null; const q = asStood(s); if (stood(q) !== s || ![d.project, d.id, text].every(x => typeof x === "string") || !Number.isInteger(d.n) || !Number.isFinite(d.made) || !(pick === null || q.options.some(o => o.id === pick))) return null;
  const k = slotOf(d, q), had = kept.get(k); if (given(had) && (had.pick !== pick || had.text !== text)) return ""; if (!given(had)) kept.set(k, { d: ref(d), q, pick, text, open: true, from: null }); return `question ${k}`;
}
// Signed in again: what is saved already does not wait, and its card is closed.
export const settle = () => { for (const [k, w] of kept) if (!waits(w)) kept.delete(k); };
export const left = d => [...kept.values()].some(w => isOf(w, d) && w.d.n !== d.n && waits(w));

// ---- what the strip asks for (see answers.js) ----
// d: the version that stands on the screen. again: draws the page anew. reread: asks the PC for the page anew too.
// All of it was done by the person on the cards, which stand there to be read, also with what is saved today (stands). So the strip only counts, and what goes is what the cards hold at the press (live).
export function source(d, questions, again, reread) {
  const mine = () => questions.map(q => kept.get(slotOf(d, q))).filter(waits), wide = w => w.text.trim().length > LIMITS.comment, stands = new Map(questions.map(q => [q.id, lastTo(d, q.id)]));
  return {
    place: `? ${keyOf(d)}/${d.n}`, before: "#foot", live: true, refresh: again, reread,
    count: () => { const n = mine().length; return { n, text: `${n} por salvar` }; },
    // a text that is too long is told and stays on its card; the others can be saved
    items: () => mine().filter(w => !wide(w)).map(w => ({ x: { key: w.q.id }, w: { ...structuredClone(w), text: w.text.trim() }, saved: stands.get(w.q.id) })),
    over: () => mine().filter(wide).map(w => `O seu texto em “${flat(w.q.title)}” tem ${w.text.trim().length} letras, e cabem ${LIMITS.comment}. Ele não foi salvo, e continua inteiro na página: encurte e salve de novo.`).join(" "),
    send: items => gate.api("POST", "/api/choose", { ...ref(d), items: items.map(({ w, saved }) => ({ question: w.q.id, stood: stood(w.q), pick: w.pick, text: w.text, was: saved?.id ?? null })) }),
    // what was changed on the card after the press stays, for the next time
    saved: items => { for (const { w } of items) { const k = slotOf(w.d, w.q), now = kept.get(k); if (now && now.pick === w.pick && now.text.trim() === w.text) kept.delete(k); } stir(); },
    discard: () => { for (const w of mine()) kept.delete(slotOf(w.d, w.q)); stir(); },
  };
}
