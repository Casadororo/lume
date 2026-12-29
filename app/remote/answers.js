// Answering, from afar. This file, drafts.js, questions.js and answers.css are all of it here (at the PC: src/remote-answers.mjs), and
// remote.js joins them. Without them Lume is looked at and commented.
// Two things of the client, out of reach of any page. The strip under the page names what waits in what is open, a delivered page (pages, below)
// or the main page of a project (source, in questions.js), and one press on it saves. The field stands at the option that asks for words, over the
// page and not in it. What is saved is what the strip was drawn for (shown), with the words that stand here at the moment of the press, and only
// while the PC still has saved what the person saw. The app at the PC does the same (app/strip.js, app/note.js).
import * as drafts from "/drafts.js";
import * as frame from "/frame.js";
import * as gate from "/gate.js";
import { entry } from "/entry.js";
import { $, el, fill, note, onlyHere } from "/look.js";
import { load, ref, why } from "/state.js";
import { LIMITS, chosen, flat } from "/words.js";

export { any, clear, gone, keep, of, places, settle, take } from "/drafts.js";
let unsure = false; // no reply came: nobody knows whether it was saved, until the PC tells
let src = null, room = null, shown = null, saving = false, trouble = "", closing = 0, later = 0, ready = 0, armed = false, knew = new Map(); // src: what is open. room: the same, when it is a delivered page. knew: the saved lines that the page was told of
const mine = f => e => { if (e.isTrusted) f(); }; // a press of the person, not of a script
const says = el("span", { role: "status" }), no = el("button", { onclick: mine(() => { if (calm && !saving) discard(); }) }, "Descartar"), yes = el("button", { className: "act", onclick: mine(() => save()) }, "Salvar");
const told = el("p", { role: "alert" }), list = el("ul", { "aria-label": "O que será salvo" }), strip = el("div", { id: "save", role: "region", "aria-label": "Escolhas por salvar", hidden: true }, told, list, el("div", { className: "row" }, says, no, yes));
// a press on it leaves the keyboard where it is: without that the strip would slide away from under the finger
strip.addEventListener("mousedown", e => { if (e.target.closest("button")) e.preventDefault(); });
// Nothing is pressed in the first moment of a drawing, so a page puts nothing under a finger that is already on its way.
// Nor before what the page changed by itself, or what was saved elsewhere meanwhile, has been in sight: the end of its row, with nothing over it, or the field that
// stands at it. What the person pressed and wrote holds nothing. seen: what has been in sight, for each place, { key: as it stood }.
const stood = i => JSON.stringify([i.x, i.saved?.id]), isNew = i => !src.live && known().get(i.x.key) !== stood(i), strange = i => isNew(i) && (drafts.alone(room.d).has(i.x.key) || i.saved?.id !== knew.get(i.x.key));
const seen = new Map(), known = () => { if (!seen.has(src.place)) seen.set(src.place, new Map(src.live ? [] : src.items().filter(i => drafts.alone(room.d).get(i.x.key) === false).map(i => [i.x.key, stood(i)]))); return seen.get(src.place); };
let lastOwn = null; /* the answer that the person gave last: it stands first */ const changedAt = new Map(); let turn = 0, gateIs = "", must = [], penIn = false, cameIn = 0;
let calm = false; const lock = () => { no.disabled = saving || !calm; yes.disabled = saving || !armed; for (const b of list.querySelectorAll("button")) b.disabled = saving; };
function arm() { clearTimeout(ready); armed = calm = false; lock(); const met = new Set(), is = gateIs, look = () => {
  if (!src || !shown || is !== gateIs) return; if (!calm) { calm = true; lock(); } for (const li of list.children) { const r = li.getBoundingClientRect(); if (li.contains(document.elementFromPoint(r.x + 3, r.bottom - 3)) || r.bottom < list.getBoundingClientRect().top) met.add(li.dataset.key); } // or scrolled past: only the person does that
  if (must.some(i => !met.has(i.x.key))) { if (list.scrollHeight > list.clientHeight + 2) says.textContent = `${src.count().text}. Veja a lista até o fim`; ready = setTimeout(look, 150); return; }
  if (!src.live) for (const i of shown.items) { known().set(i.x.key, stood(i)); if (drafts.alone(room.d).get(i.x.key) && JSON.stringify(drafts.of(room.d).get(i.x.key)) === JSON.stringify(i.x)) drafts.lone(room.d, i.x.key, false); } must = []; says.textContent = src.count().text; armed = true; strip.classList.remove("tall"); if (document.activeElement !== area) strip.classList.remove("news"); lock();
}; ready = setTimeout(look, 500); }

// ---- what the room asks for ----
// on: { saved() -> Map(key -> line), values(), refresh() }
export function show(d, on) { room = { d, on }; knew = lines(); put(pages(d, on)); }
export function hide() { shut(); src = room = shown = null; trouble = ""; undone(); clearTimeout(later); clearTimeout(ready); gateIs = ""; must = []; changedAt.clear(); strip.hidden = true; strip.classList.remove("news", "tall"); fill(list); says.textContent = told.textContent = ""; } // nothing of it stays behind, also not hidden
// Something else is open, or the same drawn anew. What was told of a main page stays when its next version comes.
export function put(next) { const same = src?.place === next.place; if (!same) { shown = lastOwn = null; changedAt.clear(); if (!src?.live || !next.live) trouble = ""; undone(); } src = next; if ($(next.before).previousElementSibling !== strip) $(next.before).before(strip); count(); }
export const isOpen = () => saving, holds = () => saving || !!src?.count().n;
export function changed() { trouble = ""; undone(); count(); } // by the person, on a card
const lines = () => new Map([...room.on.saved()].map(([k, l]) => [k, l.id]));

// A page suggests x. By the hand of the person is what comes right after a press of theirs: that opens the field, and is drawn at once.
// While they write in the field the page cannot be pressed, so nothing is by their hand then. Nor is a press on the strip one in the page (inPage): it takes the
// focus out of the page, and a press in the page brings it back.
// Nor is what comes after the page took them out of the field (putOut): there they were writing, until they press in the page again.
let putOut = false; const byHand = () => { if (document.activeElement?.localName === "iframe") putOut = false; return !putOut && inPage() && document.activeElement !== area && (navigator.userActivation?.isActive ?? document.activeElement?.localName === "iframe"); };
let pressed = 0; const inPage = () => document.activeElement?.localName === "iframe" || Date.now() - pressed > 6000;
// own: the hand was on this very question, as the page's first script tells (frame.js). By their hand is also what the same press gives besides.
export function answer(x, own = false) {
  const { d, on } = room, line = on.saved().get(x.key), hand = byHand(), apart = () => drafts.spare(d, drafts.of(d).values()).length, stood = apart(), had = pen?.key === x.key ? { ...pen } : null, other = drafts.suggest(d, x, line, hand);
  if (other) { drafts.lone(d, x.key, own ? null : true); if (own) lastOwn = x.key; }
  if (hand && x.asks && !drafts.of(d).has(x.key) && drafts.like(line, x)) { drafts.reopen(d, line, x.asks); open(x.key, true, line); } // chosen again as it is saved: only its words can be another
  else if (had || (hand && other && x.asks)) open(x.key, hand); else if (hand && other) shut(); // they went on to another question: what they wrote stands in the strip
  const lost = had?.x.asks && drafts.slot(had.x) !== pen?.slot && drafts.textOf(d, had.x); if (lost) { note(`O texto que você escreveu para “${flat(had.x.choice || had.x.question)}” está guardado nos comentários.`, 6000); }
  if (lost || apart() !== stood) on.refresh();
  if (other) trouble = ""; if (other && hand) undone(); count(!hand && !had && pen?.key !== x.key); // what stands in the field is what the strip holds, at once
}
export function edit(line) { undone(); drafts.reopen(room.d, line); open(line.key, true, line); count(); }

// ---- the strip ----
// calm: the page changed something by itself. That is drawn every second and a half at most, so a page that never rests holds nobody.
export function count(calm = false) {
  clearTimeout(later); if (!src || saving) return; const { n, text } = src.count(); if (unsure && !n) unsure = false, trouble = ""; const items = src.items(), is = JSON.stringify([src.place, src.live ? "" : items]);
  if (closing) return; // it says that all was saved; then what waits is named
  if (shown?.is !== is) {
    const rest = shown && calm ? shown.at + 1500 - Date.now() : 0; if (rest > 0) { later = setTimeout(count, rest); return; }
    const had = new Map(shown?.items.map(i => [i.x.key, JSON.stringify(i.x)])), now = new Map(items.map(i => [i.x.key, JSON.stringify(i.x)]));
    turn++; for (const [k, x] of now) if (had.get(k) !== x) changedAt.set(k, turn);
    shown = { is, items, at: Date.now(), last: src.live ? null : items.filter(i => had.get(i.x.key) !== JSON.stringify(i.x)).at(-1)?.x.key };
  }
  strip.hidden = !n && !trouble; no.hidden = yes.hidden = !n; says.textContent = n ? text : ""; told.textContent = trouble; if (!n && trouble) later = setTimeout(changed, 9000);
  // What the person gave last stands at the top, then the newest. The one whose field is open has its words there, while the field is in sight. The list grows for what has not been in sight, and stays above the keyboard for it.
  penIn = inSight(); const rows = src.live ? [] : shown.items.filter(i => !(penIn && i.x.key === pen.key)).sort((a, b) => (b.x.key === lastOwn) - (a.x.key === lastOwn) || changedAt.get(b.x.key) - changedAt.get(a.x.key)), penToo = penIn && shown.items.some(i => i.x.key === pen.key && strange(i)); must = rows.filter(strange);
  const gate = JSON.stringify([src.place, turn, must.map(i => [i.x.key, stood(i)]), penToo && cameIn]), other = gate !== gateIs, old = gateIs && JSON.parse(gateIs); strip.classList.toggle("tall", must.length > 0); if (rows.some(isNew)) strip.classList.add("news");
  list.hidden = !rows.length; const top = list.scrollTop; fill(list, ...rows.map(row)); list.scrollTop = other && (must.length || old?.[1] !== turn) ? 0 : top; gateIs = gate; if (other && (must.length || penToo || !armed || old?.[0] !== src.place || old?.[1] !== turn)) arm(); else lock();
}
const cut = (s, n) => (s.length > n ? `${s.slice(0, n)}… (mais ${s.length - n} letras)` : s);
// The words stand on one line, whatever they are: the page under the strip can measure how high it is.
function row({ x, saved }) {
  const { asked, given, was } = entry(x, saved, { flat, chosen }), words = drafts.textOf(room.d, x, saved);
  return el("li", { className: x.key === shown.last ? "on" : "", "data-key": x.key }, el("span", { className: "what" }, `${asked}${/[?!:.]$/.test(asked) ? "" : ":"} ${cut(given, 300)}`),
    x.asks ? el("button", { className: "bare words", "aria-label": `${words ? "Mudar o texto" : "Escrever"}: ${asked}`, onclick: mine(() => { if (!saving) open(x.key, true); count(); }) }, words ? flat(cut(words, 200)) : "Escrever")
      : words ? el("span", { className: "words" }, flat(cut(words, 200))) : null, // the page gives no field for them any more, and they go along
    saved && saved.id !== knew.get(x.key) ? el("span", { className: "was" }, cut(was, 300)) : null);
}
function undone() { clearTimeout(closing); closing = 0; strip.classList.remove("done"); }
function done() { strip.classList.add("done"); strip.hidden = list.hidden = false; list.hidden = no.hidden = yes.hidden = true; told.textContent = ""; says.textContent = "Salvo para o agente"; clearTimeout(closing); closing = setTimeout(() => { undone(); count(); }, 1900); }

// ---- the field at the option ----
// The page says where its option stands, and nothing else; it learns that the field is there, and nothing that is written in it. line: the saved answer that the person came back to.
let pen = null; const area = el("textarea", { rows: 1, dir: "auto", maxLength: LIMITS.text, "aria-labelledby": "pen-what" }), what = el("b", { id: "pen-what" }), limit = el("p", { role: "alert" });
const box = el("div", { id: "pen", role: "group" }, what, area, limit, el("div", { className: "row" }, onlyHere(true), el("button", { className: "bare", onclick: mine(() => fold()) }, "Fechar"))), fine = matchMedia("(pointer: fine)");
const full = () => { limit.textContent = area.value.length >= LIMITS.text ? `Cabem ${LIMITS.text} letras. O que passar disso não entra.` : ""; };
area.addEventListener("input", () => { if (!pen) return; drafts.write(room.d, pen.x, area.value); trouble = ""; full(); stand(); });
// A press on a button takes the focus out of the field only when it is done: before, the strip would grow back and the button move away under the finger.
for (const x of [strip, box]) {
  x.addEventListener("mousedown", e => { if (document.activeElement === area && e.target !== area) e.preventDefault(); });
  x.addEventListener("pointerdown", () => { pressed = Date.now(); }, true); x.addEventListener("pointerup", () => { if (document.activeElement?.localName === "iframe") document.activeElement.blur(); });
}
area.addEventListener("focus", () => { putOut = false; if (!src?.live && shown?.items.some(i => i.x.key !== pen?.key && isNew(i))) strip.classList.add("news"); frame.still(true); fit(); }); area.addEventListener("blur", () => { strip.classList.remove("news"); frame.still(false); fit(); });
area.addEventListener("keydown", e => { if (e.isComposing) return; if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } else if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey && fine.matches)) { e.preventDefault(); e.stopPropagation(); fold(); } });
// a press beside it, while the page cannot be pressed, puts the keyboard away
$("#stage").addEventListener("pointerdown", e => { if (document.activeElement === area && !box.contains(e.target)) { e.preventDefault(); area.blur(); } });
function open(key, focus, line = null) {
  const { d, on } = room, x = drafts.of(d).get(key); if (!x?.asks) { shut(); return; } const slot = drafts.slot(x), again = pen?.key === key;
  if (!again) { settle(); pen = { key, line, at: null }; if (!line && drafts.like(on.saved().get(key), x)) pen.line = on.saved().get(key); }
  if (pen.slot !== slot) { area.value = drafts.textOf(d, x, on.saved().get(key)); if (again && !focus && document.activeElement === area) { putOut = true; area.blur(); getSelection().removeAllRanges(); } } // other words above it, and not by the hand: nobody goes on typing under them
  Object.assign(pen, { slot, x: structuredClone(x) }); const { asked, given } = entry(x, null, { flat, chosen }); what.textContent = `${asked}${/[?!:.]$/.test(asked) ? "" : ":"} ${given}`; area.placeholder = x.asks.hint || "Escreva aqui o que você quer"; full();
  if (!box.isConnected) { box.querySelector(".hint").replaceWith(onlyHere(true)); $("#stage").append(box); } const mine = pen; stand(); frame.watch(key, x.asks.v ?? x.value, 190, p => { if (pen === mine) { pen.at = p; stand(); } });
  setTimeout(() => { if (pen === mine && !pen.at) { pen.at = { seen: true }; stand(); } }, 400); // a page that does not say where: then at the bottom
  if (focus && (fine.matches || line || !again)) { box.style.visibility = ""; area.focus({ preventScroll: true }); }
}
const inSight = () => !!pen && box.isConnected && box.style.visibility !== "hidden" && $("#stage").clientHeight > 60; let flips = 0;
const between = (v, a, b) => Math.round(Math.max(a, Math.min(v, b)));
function stand() {
  if (!pen) return; const s = $("#stage"), { x = 8, y = 1e6, seen } = pen.at || {}; box.style.visibility = seen || document.activeElement === area ? "" : "hidden";
  box.style.left = `${between(x, 8, s.clientWidth - box.offsetWidth - 8)}px`; box.style.top = `${between(y + 6, 8, s.clientHeight - box.offsetHeight - 8)}px`;
  // out of sight, its answer stands in the strip like the others
  const now = inSight(); if (now !== pen.in) { pen.in = now; if (now) cameIn++; clearTimeout(flips); const mine = pen; flips = setTimeout(() => { if (pen === mine && inSight() !== penIn) count(); }, now || shown?.items.some(i => i.x.key === mine.key && strange(i)) ? 0 : 300); }
}
// What was saved before and was only looked at leaves nothing to save.
function settle() { if (pen?.line && room) drafts.settled(room.d, pen.key, room.on.saved().get(pen.key)); }
function shut() { if (!pen) return; settle(); pen = null; frame.watch(null); if (document.activeElement === area) area.blur(); box.remove(); area.value = ""; }
function fold() { shut(); count(); }
// Some keyboards lie over the page without making it smaller: what is open is then as high as what is in sight, and the strip stands above the keyboard.
function fit() { const v = visualViewport, r = $("#room").style, on = document.activeElement === area && v.scale < 1.01 && innerHeight - v.height > 100; r.height = on ? `${v.height}px` : ""; r.top = on ? `${v.offsetTop}px` : ""; stand(); }
for (const x of ["resize", "scroll"]) visualViewport.addEventListener(x, fit); new ResizeObserver(stand).observe($("#stage"));

// ---- words that stand with no answer that waits: in the comments, until the person comes back to their option or throws them away ----
export function parted() {
  const l = room ? drafts.spare(room.d, drafts.of(room.d).values()) : []; if (!l.length) return null;
  return el("ol", { className: "parted" }, el("li", { className: "picks" }, el("h3", {}, "Texto seu guardado"), el("dl", {}, ...l.map(([slot, w]) => el("div", {}, el("dt", {}, `Escrito para “${flat(w.question)}”${w.choice ? `, “${flat(w.choice)}”` : ""}`), el("dd", { className: "wrote" }, w.text),
    el("button", { className: "bare", onclick: mine(() => { drafts.drop(room.d, slot); room.on.refresh(); }) }, "Descartar este texto"))))));
}

// ---- the answers of a delivered page ----
const pages = (d, on) => ({
  place: drafts.placeOf(d), before: "#dock", refresh: on.refresh,
  count: () => { const n = drafts.of(d).size; return { n, text: `${n} por salvar` }; },
  items: () => { const had = on.saved(); return structuredClone([...drafts.of(d).values()]).map(x => ({ x, saved: had.get(x.key) })); },
  send: items => gate.api("POST", "/api/answers", { ...ref(d), items: items.map(({ x: { asks, ...x }, saved }) => ({ ...x, was: saved?.id ?? null, text: drafts.textOf(d, { ...x, asks }, saved) || undefined })) }),
  saved: items => drafts.saved(d, items.map(i => i.x)), after: () => { knew = lines(); frame.give(on.values(), true); },
  discard: () => { const keys = drafts.discard(d); frame.discard(on.values(), keys); },
});

// ---- saving ----
// Another answer stands there now, or the question itself is another one: what there is has to be fetched before the person sees it.
const MOVED = ["changed", "newer", "asked", "another"];
async function save() {
  if (saving || !src || !shown || !armed) return; const mine = src, items = mine.live ? mine.items() : shown.items; clearTimeout(later);
  if (!items.length) { trouble = mine.over?.() || ""; count(); return; }
  if (pen) pen.line = null; shut(); saving = true; trouble = ""; told.textContent = ""; says.textContent = "Salvando…"; lock(); let bad = null;
  try { await mine.send(items); } catch (e) { bad = e; }
  if (!bad) mine.saved(items); if (!bad || MOVED.includes(bad.code)) await load().catch(() => {}); if (bad?.code === "asked") mine.reread?.();
  saving = false; lock(); unsure = bad?.code === "off"; const what = !bad ? "" : bad.code === "off" ? "O PC não respondeu, e não sei se foi salvo. Está tudo aqui ainda: tente de novo." : MOVED.includes(bad.code) ? why(bad) : `Não foi salvo. Está tudo aqui ainda. ${why(bad)}`;
  if (src?.place !== mine.place) { if (what && src) note(what, 9000); count(); return; } // the person is somewhere else by now
  if (!bad) { mine.after?.(); done(); trouble = mine.over?.() || ""; src.refresh(); return; }
  trouble = what; src.refresh(); count();
}
function discard() { if (pen) pen.line = null; shut(); trouble = ""; src.discard(); count(); src?.refresh(); }
