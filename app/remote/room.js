// One delivery, open: the page in its frame, and the comments. What answers it is a part of its own (answers.js), joined in remote.js.
import * as frame from "/frame.js";
import { $, el, fill, hueOf, icon, image, note, onlyHere, paintWith, sheet, tool, when } from "/look.js";
import * as sent from "/sent.js";
import { call, coverOf, homeOf, keyOf, load, now, owes, ref, say, spell as placed, stir, unspell } from "/state.js";
import { chosen, flat } from "/words.js";

let at = null, page = "", key = "", pick = null, pointing = false, written = "", closed = () => {}, part = null, warned = 0, wide = "", lost = false, known = 0; // known: the newest version when this one was opened, or the one of which the person closed the notice. lost: these words were about a point, which was not kept when the page was closed
export const join = p => { part = p; };
// The words for a comment, and the point they are about, stay with the version, and the page of a main page, that they were written beside: also when one
// goes back to the list, and until they were sent. They live in the memory of this window, and this browser keeps the words (state.js).
const begun = new Map(), beside = d => `${placed(d)}/${d.open || ""}`;
const hold = () => { if (!at) return; if (!written.trim() || pick) lost = false; if (written.trim() || pick) begun.set(beside(at), { written, pick, lost }); else begun.delete(beside(at)); stir(); };
export const any = () => [...begun.values()].some(x => x.written.trim()), forget = () => begun.clear();
// Of a point only that there was one: where it was, and the words around it, are the page's.
export const keep = () => [...begun].filter(([, x]) => x.written.trim()).map(([b, x]) => [`comment ${b}`, { is: "comment", beside: b, text: x.written, point: !!(x.pick || x.lost) }]);
export function take({ is, beside: b, text, point }) {
  if (is !== "comment" || typeof text !== "string" || !text.trim()) return null; unspell(b); const had = begun.get(b); if (had && had.written !== text) return "";
  if (!had) begun.set(b, { written: text, pick: null, lost: point === true }); return `comment ${b}`;
}
// What waits in the versions of a delivery: [{ n, waits, words, page? }], the newest first. In a main page it waits in one of its pages.
export function waiting(d) {
  const l = new Map(), mine = `${keyOf(d)}/`, put = (at, page, waits, words) => { const { n } = at; if (!homeOf(at) || (d.main && !page)) return; const k = `${n}/${d.main ? page : ""}`, x = l.get(k) || { n, waits: 0, words: false, ...(d.main && { page }) }; l.set(k, { ...x, waits: x.waits + waits, words: x.words || words }); };
  for (const x of part?.places() || []) if (x.place.startsWith(mine)) put(unspell(x.place), x.page, x.waits, x.words);
  for (const [k, x] of begun) if (k.startsWith(mine) && x.written.trim()) { const at = unspell(k); put(at, at.more, 0, true); }
  return [...l.values()].sort((a, b) => b.n - a.n);
}
// last: it is the version that one opens anyway, which needs no number.
export const left = (x, last = false) => `${[x.waits ? (x.waits === 1 ? "1 escolha por salvar" : `${x.waits} escolhas por salvar`) : "", x.words ? "texto seu guardado" : ""].filter(Boolean).join(" e ")}${last === true ? "" : ` na versão ${x.n}`}`;
// What waits for a delivery that is not in the list any more.
export const gone = () => [...(part?.gone() || []), ...[...begun].filter(([b, x]) => x.written.trim() && !homeOf(unspell(b))).map(([b, x]) => ({ about: `Escrito em “${unspell(b).id}”`, text: x.written, drop: () => begun.delete(b) }))];
export const isOpen = () => !!at;
export const onClose = f => { closed = f; };
const current = () => at && homeOf(at);
const lines = () => (now.said[at.project] || []).filter(l => l.delivery === at.id);
const savedIn = () => new Map(lines().filter(l => l.kind === "answer" && l.version <= at.n).map(l => [l.key, l]));
const values = () => Object.fromEntries([...savedIn(), ...(part?.of(at) || [])].map(([k, x]) => [k, x.value]));
const spell = k => { const t = k.split("/").at(-1).replace(/[-_]+/g, " ").trim() || k; return t[0].toUpperCase() + t.slice(1); };

// open: a page of a main page, by its address; without it, the page the delivery begins with
export async function enter(d, n = d.n, open = null) {
  shut(); at = { ...ref({ ...d, n }), open: open?.open, name: open?.name }; const mine = at; page = ""; known = d.versions?.at(-1)?.n || n; ({ written, pick, lost = false } = begun.get(beside(at)) || { written: "", pick: null });
  document.body.classList.add("in"); $("#app").hidden = true; $("#room").hidden = false; $("#talk").classList.remove("up");
  const src = !d.main && n === d.n && coverOf(d); if (!d.main) paintWith(src, { h: hueOf(keyOf(d)), c: .05 });
  fill($("#stage"), src ? image(src, { now: true, className: "cover" }) : el("p", { className: "still" }, "Abrindo…"));
  head(); dock(); talk(); part?.show(at, { saved: savedIn, values, refresh });
  await start(mine, d);
}
async function start(mine, d) {
  const got = await call("open", { ...ref(mine), ...(mine.open && { page: mine.open }) }); if (at !== mine) return;
  if (got === undefined) {
    fill($("#stage"), el("div", { className: "lost" }, el("p", {}, "A página não abriu."),
      el("button", { onclick: () => enter(d, mine.n, mine.open && { open: mine.open, name: mine.name }) }, "Tentar de novo"))); return;
  }
  key = got.key; wide = ""; let alive = false;
  frame.open($("#stage"), got.src, {
    hello: p => { page = p; lead(); alive = true; $("#stage .gone")?.remove(); frame.give(values()); lit(); },
    moved: p => { page = p; lead(); },
    link: to => { const h = hostOf(to); note(`Este link leva para fora e só abre no PC${h ? `: “${h}”` : ""}`); },
    answer: (x, own) => {
      if (!part || !say()) { note(part ? "Este aparelho só pode olhar. Para responder, mude isso no Lume do PC." : "De longe não se responde a uma página."); frame.give(values()); return; }
      if (x.key === wide) wide = ""; // it took a text again: too long once more is told anew
      x.page ??= page; part.answer(x, own);
    },
    long: k => {
      if (!part || !say() || (k === wide && Date.now() - warned < 15000)) return; warned = Date.now(); wide = k;
      note("Cabem perto de 20 mil letras num campo. O que entrou por último não está guardado: encurte o texto.", 9000);
    },
    // a page that went where it may not go leaves an empty frame, and nobody in it says hello
    load: () => {
      lit(); const was = alive; alive = false; if (was) return;
      setTimeout(() => { if (at === mine && !alive) away(d); }, 700);
    },
  });
  load().catch(() => {});
}
// Of a link of the page only the name of the place is told, in plain letters, as the browser writes it: the rest could say anything.
function hostOf(to) {
  try { const { host } = new URL(to); return /^[\w.:-]+$/.test(host) ? (host.length > 40 ? `…${host.slice(-39)}` : host) : ""; } catch { return ""; }
}
// The page has something to show: its picture, which stood in its place, goes.
function lit() {
  const s = $("#stage"); if (s.classList.contains("on")) return; s.classList.add("on"); dock();
  setTimeout(() => s.querySelector(".cover, .still")?.remove(), 350);
}
function away(d) {
  if ($("#stage .gone")) return;
  $("#stage").append(el("div", { className: "gone" }, el("span", {}, "A página foi para outro lugar"),
    el("button", { onclick: () => enter(d, at.n, at.open && { open: at.open, name: at.name }) }, "Voltar ao começo")));
}
function shut() {
  frame.close(); part?.hide(); aim(false); fill($("#talk")); // the field goes with its version, also when it has the focus: talk() would leave it as it is
  $("#stage").classList.remove("on"); if (key) call("close", { key }).catch?.(() => {}); key = "";
}
export function leave() {
  if (!at) return; hold(); shut(); at = null; pick = null; written = "";
  clear(); $("#app").hidden = false; closed();
}
// The person goes: what they typed in the page a moment ago comes out of it first.
export function goOut(f = leave) { const mine = at; if (frame.saying()) setTimeout(() => { if (at === mine) f(); }, 300); else f(); }
// Nothing of a page that was left stays in the document, also not out of sight.
function clear() {
  for (const q of ["#bar", "#stage", "#dock", "#talk"]) fill($(q)); document.body.classList.remove("in"); $("#room").hidden = true;
}
// The session ended: what was shown goes, and what was chosen stays in memory. Gives back where the person was.
export function put() {
  if (!at) return null; hold(); const was = { at }; key = ""; shut(); at = null; clear(); return was;
}
export async function back(was) {
  const d = homeOf(was.at); if (!d) return false;
  await enter(d, was.at.n, was.at.open && { open: was.at.open, name: was.at.name });
  return true;
}

// ---- around the page ----
function head() {
  const d = current() || at, v = d.versions?.find(v => v.n === at.n);
  fill($("#bar"), tool("left", "Voltar", () => goOut()), el("h2", { title: d.title }, at.name || v?.title || d.title),
    d.versions?.length > 1 && !d.main ? el("button", { className: "bare version", onclick: versions, "aria-label": `Versão ${at.n}. Trocar` },
      `v${at.n}`, icon("down")) : null, tool("more", "Mais", more),
    d.versions && !d.main ? waiting(d).filter(x => x.n !== at.n).map(x => el("div", { className: "older" }, el("span", {}, left(x)), el("button", { onclick: () => goOut(() => enter(d, x.n)) }, "Abrir"))) : null);
  came(d);
}
// A newer version came while this one is read. It is only told: the page stays until the person says so.
function came(d) {
  const n = d.main || !d.versions ? 0 : d.versions.at(-1).n, had = $("#stage .came"); if (n <= known) { had?.remove(); return; } if (had?.dataset.n === String(n)) return; had?.remove();
  const e = el("div", { className: "came", role: "status" }, el("span", {}, `Chegou a versão ${n}`), el("button", { onclick: () => goOut(() => enter(current() || d, n)) }, "Abrir"), tool("close", "Fechar o aviso", () => { known = n; e.remove(); })); e.dataset.n = n; $("#stage").append(e);
}
function versions() {
  const d = current(); if (!d) return;
  const s = sheet("Versões", el("div", { className: "choose" }, ...[...d.versions].reverse().map((v, i) =>
    el("button", { "aria-current": v.n === at.n ? "true" : null, onclick: () => { s.close(); if (v.n !== at.n) enter(d, v.n); } },
      el("b", {}, `Versão ${v.n}${i ? "" : ", a atual"}`), el("span", {}, `${when(v.at)}${v.title !== d.title ? `, ${v.title}` : ""}`)))));
}
function more() {
  const d = current(); if (!d) return; const go = f => () => { s.close(); f(); }, last = d.versions.at(-1).n === at.n;
  const pass = on => async () => { if (await call("pass", { ...ref(d), on })) { await load(); if (on) leave(); } };
  const s = sheet(d.title, d.text ? el("p", { className: "about" }, d.text) : null, el("div", { className: "choose" },
    el("button", { onclick: go(() => enter(d, at.n, at.open && { open: at.open, name: at.name })) }, el("b", {}, "Recarregar a página")),
    d.versions.length > 1 && !d.main ? el("button", { onclick: versions }, el("b", {}, "Trocar de versão")) : null,
    say() && last && owes(d) ? el("button", { onclick: go(pass(true)) }, el("b", {}, "Marcar como visto"),
      el("span", {}, "Sai das que esperam a sua resposta, sem responder")) : null,
    say() && last && d.passed && d.lacks ? el("button", { onclick: go(pass(false)) }, el("b", {}, "Quero responder"),
      el("span", {}, "Volta para as que esperam a sua resposta")) : null),
  d.runs ? el("p", { className: "hint" }, "Esta entrega também tem um programa. Ele só abre no PC.") : null,
  el("p", { className: "hint" }, "De longe, a página não usa a internet, não abre janelas e não salva arquivos."));
}
const spoken = () => lines().filter(l => l.kind === "comment" && !l.piece && (!at.open || bare(l.page) === bare(at.open))).length;
function dock() {
  const n = spoken();
  fill($("#dock"), pointing ? [el("span", { className: "hint" }, "Toque no ponto da página"), el("button", { onclick: () => aim(false) }, "Cancelar")]
    : [el("button", { className: "bare", "aria-expanded": String($("#talk").classList.contains("up")), onclick: () => lift() },
      icon("say"), "Comentários", n ? el("span", { className: "count" }, String(n)) : null),
    say() ? el("button", { className: "bare", onclick: () => aim(true) }, icon("point"), "Apontar") : null,
    frame.small() ? el("button", { className: "bare", "aria-pressed": String(frame.isWide()), onclick: () => { frame.setWide(!frame.isWide()); dock(); } },
      icon(frame.isWide() ? "phone" : "wide"), frame.isWide() ? "No celular" : "Como no PC") : null]);
}
function lift(up = !$("#talk").classList.contains("up")) { $("#talk").classList.toggle("up", up); if (!up) mark(null); dock(); }

// ---- pointing: a sheet of glass of the client lies over the page, so the page does not feel the press ----
let glass = null;
function aim(on) {
  glass?.remove(); glass = null; pointing = on; if (!at) return;
  if (on) {
    lift(false); glass = el("button", { className: "glass-over", "aria-label": "Toque no ponto da página que você quer comentar. Esc cancela.",
      onkeydown: e => { if (e.key === "Escape") aim(false); }, onclick: async e => {
        if (!e.isTrusted) return; const r = $("#stage").getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        aim(false); const mine = at, place = await frame.placeAt(x, y); if (at !== mine) return;
        pick = place; hold(); mark({ x, y }); talk(); lift(true); $("#talk textarea")?.focus({ preventScroll: true });
      } });
    $("#stage").append(glass); glass.focus({ preventScroll: true });
  }
  dock(); talk();
}
function mark(p) {
  $("#stage .ring")?.remove(); if (!p) return; const r = el("i", { className: "ring" });
  r.style.left = `${p.x}px`; r.style.top = `${p.y}px`; $("#stage").append(r);
}

// ---- what was said, and the place to say it ----
function choices(l) {
  const n = l[0].version, fresh = l.filter(x => !x.read).length;
  const read = !fresh ? "lidas pelo agente" : fresh === l.length ? "ainda não lidas" : fresh === 1 ? "1 ainda não lida" : `${fresh} ainda não lidas`;
  const edit = x => (part && say() && x.text && n === at.n ? el("button", { className: "bare", onclick: () => { lift(false); part.edit(x); } }, "Mudar o texto") : null);
  return el("li", { className: "picks" }, el("h3", {}, l.length === 1 ? "1 escolha" : `${l.length} escolhas`),
    el("dl", {}, ...l.map(x => el("div", {}, el("dt", {}, flat(x.question) || spell(x.key)), el("dd", {}, flat(chosen(x))),
      x.text ? el("dd", { className: "wrote" }, x.text) : null, edit(x)))),
    el("div", { className: "from" }, `versão ${n}, ${l.length === 1 ? (fresh ? "ainda não lida" : "lida pelo agente") : read}`));
}
// the file that goes along with a comment, when it is not the first page
const spotOf = () => { const p = page || bare(at?.open); return p && p !== "index.html" ? `O agente recebe também o nome da página: “${p}”` : ""; }, lead = () => { const e = $("#spot"); if (e) e.textContent = spotOf(); };
const bare = p => (p || "").split(/[?#]/)[0];
function talk() {
  if (!at) return; const old = $("#talk textarea"), typing = old && document.activeElement === old;
  const l = lines().filter(x => x.kind !== "choice" && !x.piece && (!at.open || bare(x.page) === bare(at.open))), given = new Map();
  for (const x of l) if (x.kind === "answer") given.set(x.version, [...(given.get(x.version) || []), x]);
  const rows = [], shown = new Set(); // a card stands where the last of its choices was made
  for (const x of [...l].reverse()) {
    if (x.kind !== "answer") rows.push(comment(x)); else if (!shown.has(x.version)) { shown.add(x.version); rows.push(choices(given.get(x.version))); }
  }
  const parted = part?.parted(), said = () => (rows.length ? el("ol", {}, ...rows) : el("p", { className: "hint none" }, say() ? "Nada foi dito ainda. O agente lê o que você escrever aqui quando você pedir no chat." : "Nada foi dito ainda."));
  // the field in which one writes is not touched, or the keyboard would close: only what was said changes
  const list = typing && say() && !!pick === !!$("#talk .spot") && (lost || !$("#talk .lost-point")) && $("#talk > ol:not(.parted), #talk > .none"); if (list) { $("#talk > .parted")?.remove(); list.replaceWith(...[parted, said()].filter(Boolean)); return; }
  const area = typing ? old : el("textarea", { value: written, rows: 3, "aria-label": "Comentário",
    placeholder: pick ? "O que você achou deste ponto?" : "O que você achou?", oninput: () => { written = area.value; hold(); },
    onfocus: () => frame.still(true), onblur: () => frame.still(false),
    onkeydown: e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send(); } });
  const write = say() ? el("div", { className: "write" }, pick ? el("p", { className: "spot" }, icon("point"),
    el("span", {}, pick.near ? `No ponto: “${pick.near}”` : "No ponto que você tocou"), tool("close", "Tirar o ponto", () => { pick = null; hold(); mark(null); talk(); })) : lost ? el("p", { className: "hint lost-point" }, "Você tinha apontado um ponto da página. O texto ficou, o ponto não: aponte de novo antes de enviar.") : null,
  area, el("p", { className: "hint", id: "spot" }, spotOf()), onlyHere(), el("div", { className: "row" }, pick ? null : el("button", { onclick: () => aim(true) }, "Apontar na página"),
    el("button", { className: "act", onclick: send }, "Comentar"))) : el("p", { className: "hint" }, "Este aparelho só pode olhar. Quem muda isso é o Lume no PC.");
  const parts = [el("header", {}, el("h2", {}, "Comentários"), tool("down", "Fechar os comentários", () => lift(false))), write, sent.cards((x, d) => d && keyOf(d) === keyOf(at) && x.path === "comment" && (!at.open || bare(x.body.page) === bare(at.open))), parted, said()];
  const box = $("#talk"), top = box.scrollTop; fill(box, ...parts); box.scrollTop = top; if (typing && area.isConnected) area.focus({ preventScroll: true });
}
function comment(x) {
  return el("li", {}, x.where?.near ? el("p", { className: "at" }, `No ponto: “${flat(x.where.near)}”`) : null, el("p", {}, x.text),
    x.shot ? image(`/api/shot/${at.project}/${x.shot}`, { alt: "O ponto comentado" }) : null,
    el("div", { className: "from" }, [`versão ${x.version}`, when(x.at), x.from ? `por ${flat(x.from)}` : "", x.read ? "lido pelo agente" : "ainda não lido"].filter(Boolean).join(", ")));
}
async function send() {
  const field = () => $("#talk textarea"); if (field() && field().value !== written) { written = field().value; hold(); } // what goes is what stands in the field
  const text = written.trim(), mine = at, spot = pick, here = () => at && beside(at) === beside(mine); if (!text) { field()?.focus(); return; } if (!sent.fits(text)) return;
  const put = (words, point) => { written = words; pick = point; lost = false; hold(); if (field()) field().value = words; if (!point) mark(null); talk(); };
  put("", null); const done = await sent.send("comment", mine, { page: page || bare(mine.open), text, ...(spot && { where: spot }) }); // what is typed from here on is another comment
  if (done === false) { // back to where it was, before what was typed meanwhile
    const x = here() ? { written, pick } : begun.get(beside(mine)) || { written: "", pick: null }, words = [text, x.written.trim()].filter(Boolean).join("\n"), point = x.pick || spot;
    if (here()) put(words, point); else { begun.set(beside(mine), { written: words, pick: point }); stir(); }
    if (x.pick && spot) note(`${$("#note").textContent} Ficou o ponto novo, e o ponto de antes saiu.`, 9000);
  }
  if (!done) return; if (here() && !written && !pick) { field()?.blur(); lift(false); talk(); }
  note("Comentário guardado para o agente"); load().catch(() => {});
}

// Something changed at the PC: only the words around the page are drawn again.
// A delivery that is gone is left, but not while its answers are on their way.
export function refresh() { if (!at) return; if (!current()) { if (!part?.isOpen()) leave(); return; } head(); dock(); talk(); part?.count(); }
addEventListener("keydown", e => { if (e.key === "Escape" && at && !$("#sheet").open) { if (pointing) aim(false); else lift(false); } });
