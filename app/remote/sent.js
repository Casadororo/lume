// A comment that was sent, until its fate is known. It is a thing of its own, apart from the field: before it leaves it is written down whole, with an id
// that is made here, and it goes again only as that very record, to the version it was written for. What is written afterwards is another comment.
// It ends when the PC replies, or tells that it has the id (read). Otherwise nobody knows, and that is what the person is told.
import * as gate from "/gate.js";
import { el, fill, isKept, note, rested } from "/look.js";
import { homeOf, load, ref, say, stir, why, write } from "/state.js";
import { LIMITS } from "/words.js";

const out = new Map(); // once -> { once, path, body, going, slow, lost }. lost: it went, and no reply came
const home = x => homeOf(x.body);
const show = async () => { await rested(); for (const e of document.querySelectorAll(".sent")) e.draw(); };
const end = x => { out.delete(x.once); stir(); show(); };
export const any = (which = () => true) => [...out.values()].some(x => which(x, home(x))), clear = () => { out.clear(); show(); };

// Nothing is cut without a word: a text that is too long is not sent, and stays whole where it is.
export function fits({ length: n }) { if (n > LIMITS.comment) note(`Seu texto tem ${n} letras, e cabem ${LIMITS.comment}. Nada foi enviado, e ele continua aqui inteiro: encurte ou divida em dois.`, 9000); return n <= LIMITS.comment; }
// The words have left their field when this is called. Gives true when they are saved, false when they surely are not and go back there, undefined when nobody knows.
export function send(path, d, body) {
  const x = { once: crypto.randomUUID(), path, body: { ...ref(d), ...body } }; out.set(x.once, x); write(); return go(x); // before it goes: the page may be closed before the reply comes
}
async function go(x) {
  if (x.going) return undefined; x.going = true; x.slow = x.lost; const slow = setTimeout(() => { x.slow = true; show(); }, 900); show(); let bad = null;
  try { await gate.api("POST", `/api/${x.path}`, { ...x.body, once: x.once }); } catch (e) { bad = e; }
  clearTimeout(slow); x.going = false; if (x.there) return true; if (!out.has(x.once)) return undefined; // the person went
  if (!bad) { end(x); return true; }
  // refused before anything was written. One that went before may have arrived all the same, and 401 may come after the writing
  if (!x.lost && (bad.status ? bad.status < 500 && bad.status !== 401 : bad.code === "out")) { end(x); note(`${why(bad)} O texto ${bad.code === "another" ? "fica em “Texto seu guardado”" : "continua aqui"}.`, 9000); return false; }
  x.lost = true; show(); note(bad.status && bad.status < 500 ? `${why(bad)} Continuo sem saber se o comentário chegou antes.` : `Não sei se o comentário chegou ao PC. ${isKept() ? "Ele está guardado aqui" : "Ele está só nesta tela: não a feche"}, e eu confiro quando o PC responder.`, 9000);
  load().catch(() => {}); return undefined;
}
// Asks the PC which of them it has. It tells a device only of its own.
export async function read() {
  const l = [...out.values()].filter(x => x.lost); if (!l.length) return;
  const got = await gate.api("POST", "/api/arrived", { list: l.map(x => ({ project: x.body.project, once: x.once })) }).catch(() => null);
  for (const x of l) if (got?.there.includes(x.once) && out.get(x.once) === x) { x.there = true; end(x); note("O comentário que você mandou chegou ao PC."); }
}
export const told = () => { const x = [...out.values()].find(x => x.lost), d = x && home(x); return x ? `Não sei se um comentário seu chegou ao PC. Ele está em ${d ? `“${d.title}”` : "“Texto seu guardado”"}, para mandar de novo ou descartar.` : ""; };

// The ones for which `which(x, its delivery)` holds, as a list that draws itself anew.
export function cards(which) { const e = el("div", { className: "sent" }); e.draw = () => fill(e, [...out.values()].filter(x => (x.lost || x.slow) && which(x, home(x))).map(card)); e.draw(); return e; }
function card(x) {
  const d = home(x), hint = t => el("p", { className: "hint" }, t), text = el("p", { className: "words" }, x.body.text); if (x.going) return el("article", { className: "question" }, text, hint("Enviando…"));
  return el("article", { className: "question" }, text, hint(`Não sei se chegou.${!d ? " Essa página não está mais na lista. Se ainda precisar do texto, copie daqui." : d.n !== x.body.n ? ` Foi escrito na versão ${x.body.n}.` : ""}`), el("div", { className: "row" },
    d && say() ? el("button", { onclick: async () => { if (await go(x)) { note("Comentário guardado para o agente"); load().catch(() => {}); } } }, "Mandar de novo") : null, el("button", { className: "bare", onclick: () => { end(x); write(); } }, "Descartar")));
}

// ---- what this browser keeps of it (see state.js) ----
export const keep = () => [...out.values()].map(({ once, path, body }) => [`sent ${once}`, { is: "sent", once, path, body }]);
export function take({ is, once, path, body }) {
  if (is !== "sent" || !["comment", "comment-piece"].includes(path) || !/^[\w-]{16,64}$/.test(once) || !Number.isFinite(body.made) || !Number.isInteger(body.n) || ![body.project, body.id, body.text].every(t => t && typeof t === "string")) return null;
  if (!out.has(once)) out.set(once, { once, path, body, lost: true }); return `sent ${once}`;
}
