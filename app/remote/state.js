// What the client knows, as the PC told it last: nothing of it is kept when the session ends. And, at the end of this file, what the person began and
// did not send yet, which this browser keeps.
import * as gate from "/gate.js";
import { isKept, keeps, note } from "/look.js";

export const now = { list: [], nows: [], said: {}, notices: [], shut: false, can: new Set(), device: "", read: false };
let heard = () => {}, last = "", asking = null, again = false, turn = 0;
export const onChange = f => { heard = f; };

// Reads all of it. Two at once become one, and what did not change draws nothing. A part (see the end of this file) that waits to hear something of the PC asks then too.
export async function load() {
  if (asking) { again = true; return asking; }
  const mine = turn, run = asking = (async () => {
    do {
      again = false; const s = await gate.api("GET", "/api/all"), text = JSON.stringify(s); for (const p of parts) await p.read?.();
      if (mine !== turn) return; // the session ended meanwhile: nothing of it is kept
      Object.assign(now, { list: s.list, nows: s.nows, said: s.said, notices: s.notices, shut: !!s.shut, read: true });
      if (text !== last) { last = text; heard(); }
    } while (again);
  })().finally(() => { if (asking === run) asking = null; });
  return run;
}
export function empty() {
  turn++; asking = null; again = false;
  Object.assign(now, { list: [], nows: [], said: {}, notices: [], shut: false, can: new Set(), device: "", read: false }); last = "";
}

const WHY = {
  out: "A sessão terminou. Entre de novo.", off: "O PC não respondeu, e não sei se o pedido chegou nele.",
  level: "Este aparelho só pode olhar. Quem muda isso é o Lume no PC.", wait: "Muitos pedidos seguidos. Espere um pouco.",
  changed: "Outra resposta foi salva enquanto isso. Nada foi salvo agora: veja e salve de novo.",
  newer: "Chegou uma versão nova desta página enquanto isso. Nada foi salvo agora. O que você marcou e escreveu está guardado: responda na versão nova.",
  other: "Já chegou ao PC outro texto com o mesmo número deste. Este não foi salvo.",
  another: "Nada foi salvo: esta entrega saiu do PC, e a que está lá agora com o mesmo nome é outra.", old: "Nada foi salvo: esta tela é de antes de uma atualização do Lume.",
  asked: "A pergunta no PC não é mais a que você está vendo. Nada foi salvo agora. O que você marcou e escreveu está guardado: confira na página.",
};
export function why(e) {
  if (e.code === "another") load().catch(() => {}); if (e.code !== "old") return WHY[e.code] || "Não deu certo. Tente de novo.";
  if (!isKept()) return `${WHY.old} Copie o que você escreveu e recarregue a página.`; setTimeout(() => { write(); location.reload(); }, 4000); return `${WHY.old} Ela vai abrir de novo sozinha.`;
}
// A call whose trouble is told to the person. Gives undefined when it did not work.
export async function call(path, body = {}) {
  try { return (await gate.api("POST", `/api/${path}`, body)) ?? true; }
  catch (e) { note(why(e)); return undefined; }
}

// ---- small questions about a delivery ----
// ref: a version as it was made, not only its name and number. A later delivery under the same ones takes nothing over, and the PC refuses what is meant for the one before.
export const keyOf = d => `${d.project}/${d.id}`, ref = d => ({ project: d.project, id: d.id, n: d.n, made: d.made ?? Date.parse(d.versions?.find(v => v.n === d.n)?.at) });
export const spell = p => `${keyOf(p)}/${p.n}/${p.made}`, unspell = s => { const [, project, id, n, made, more = ""] = /^([^/]+)\/([^/]+)\/([1-9]\d*)\/(-?\d+)(?:\/(.*))?$/s.exec(s); return { project, id, n: +n, made: +made, more }; };
// The delivery it is in now, or nothing when that one is gone.
export const homeOf = p => now.list.find(d => keyOf(d) === keyOf(p) && d.versions.some(v => v.n === p.n && Date.parse(v.at) === p.made));
export const coverOf = d => (d.cover ? "cover" : d.drawn ? "drawn" : "") && `/api/${d.cover ? "cover" : "drawn"}/${keyOf(d)}/${d.n}`;
// A question is answered when the last answer under its id was given to the same words: another version may ask something else under it.
export const lastTo = (d, id) => (now.said[d.project] || []).find(l => l.kind === "choice" && l.delivery === d.id && l.key === id);
const plain = t => String(t ?? "").replace(/\s+/g, " ").trim();
export const answerTo = (d, q) => {
  const l = lastTo(d, q.id); return l && plain(l.question) === plain(q.title) && (!l.value || q.options.some(o => o.id === l.value.pick && plain(o.name) === plain(l.value.name))) ? l : undefined;
};
export const owes = d => !d.main && !d.isNew && !!((d.waits && !d.left) || (d.lacks && !d.passed));
export const calls = d => (d.main ? waiting(d) > 0 : d.isNew || owes(d));
export const waiting = d => (d.isNew ? 1 : Object.keys(d.marks).length) + d.questions.filter(q => !answerTo(d, q)).length;
export const due = d => [
  d.waits ? `${d.waits} por salvar no PC` : "",
  d.lacks && !(d.passed && !d.isNew) ? (d.lacks === 1 ? "falta 1 resposta" : `faltam ${d.lacks} respostas`) : "",
].filter(Boolean).join(", ");
export const say = () => now.can.has("say");


// ---- what the person began and did not send yet: kept by this browser, for the device that wrote it ----
// Each open page has a box of its own in localStorage, "lume.words <device> <page>", and holds a lock with that name for as long as it lives, so two pages never
// write over each other. What a closed page left is taken in at one moment only, right after signing in and before anything is drawn. It is a list of
// [when it was written, what], where each part (parts, given by remote.js) says what it has and takes back its own: { keep() -> [[id, what]], take(what) -> id,
// "" when other words stand in that very place, or null when it is none }, and may have read(), see load(). A delivered page has another origin and does not reach it.
const BOX = "lume.words ", WEEK = 7 * 864e5, SOON = 500;
let parts = [], who = null, box = "", free = null, live = false, timer = 0, known = new Map(), behind = new Set(), aged = 0, round = 0, came = new Set();
export const join = l => { parts = l; };
// The device as the gate wrote it down in this browser. Nothing is made when it is not there.
const paired = () => new Promise(done => {
  setTimeout(done, 5000, ""); // a database that never answers keeps nobody out
  const o = indexedDB.open("gate"); o.onupgradeneeded = () => o.transaction.abort(); o.onerror = () => done(""); o.onsuccess = () => {
    const db = o.result, end = x => { db.close(); done(typeof x === "string" ? x : ""); };
    try { const r = db.transaction("kept").objectStore("kept").get("device"); r.onsuccess = () => end(r.result?.device); r.onerror = () => end(""); } catch { end(""); }
  };
}).catch(() => "");
export const meet = () => { who ||= paired(); };

const names = () => { try { return Object.keys(localStorage).filter(k => k.startsWith(BOX)); } catch { return []; } };
// Holds a name. Gives what lets it go, or null when another page has it, or when this browser has no locks.
const hold = name => new Promise(done => { navigator.locks.request(name, { ifAvailable: true }, l => { if (!l) { done(null); return undefined; } return new Promise(go => done(go)); }).catch(() => done(null)); });
// One page at a time looks into the boxes of the others.
const alone = async f => navigator.locks.request(BOX, { signal: AbortSignal.timeout(3000) }, f);
const open = name => { const l = JSON.parse(localStorage.getItem(name) || "[]"); if (!Array.isArray(l)) throw new Error("no list"); return l; };
const shut = (name, l) => { if (l.length) localStorage.setItem(name, JSON.stringify(l)); else localStorage.removeItem(name); };
const old = e => Date.now() - e[0] >= WEEK, sound = e => Array.isArray(e) && Number.isFinite(e[0]) && !!e[1] && typeof e[1] === "object";

// What is too old goes when the page opens, also when nobody signs in.
export const sweep = () => alone(async () => {
  for (const name of names()) {
    const go = await hold(name); if (!go) continue;
    try { const l = open(name), young = l.filter(e => !sound(e) || !old(e)); if (young.length < l.length) { shut(name, young); aged += l.length - young.length; } } catch { /* take() tells it */ } finally { go(); }
  }
}).catch(() => {});

// All that waits in this page, now. What did not change keeps its time. Without a room for it the page goes on as it is, and says so.
export function write() {
  clearTimeout(timer); timer = 0; if (!box || !live) return; const was = known, l = []; known = new Map();
  for (const p of parts) for (const [id, x] of p.keep()) {
    const text = JSON.stringify(x), had = was.get(id), at = had && (had.text === null || had.text === text) ? had.at : Date.now(); known.set(id, { at, text }); if (!old([at])) l.push([at, x]);
  }
  const put = () => localStorage.setItem(box, JSON.stringify(l));
  try { try { put(); } catch { localStorage.removeItem(box); put(); } if (!l.length) localStorage.removeItem(box); keeps(true); } catch { refused(); } // what stood there before does not come back as if it were the last; tried also when nothing waits: the sentence has to be true before the first word
}
const NOT = "Este navegador não está guardando o que você escreve. Até você enviar, o texto vive só nesta tela: não a feche.";
function refused() { if (isKept()) note(NOT, 9000); keeps(false); }
export const stir = () => { if (!live || timer) return; if (document.hidden) write(); else timer = setTimeout(write, SOON); };
document.addEventListener("visibilitychange", () => { if (document.hidden) write(); }); addEventListener("pagehide", write);
// Another page paired this browser anew: what is of the device of before is not kept any more.
addEventListener("storage", e => { if (box && (e.key === null || (e.key === box && e.newValue === null))) { box = ""; refused(); } });

// Right after signing in. Gives what there is to tell, or "".
export async function take() {
  const mine = ++round, tell = []; came = new Set(); let bad = 0, over = 0; live = false; behind = new Set();
  try {
    const id = await who; if (mine !== round) return ""; if (!id) { who = null; throw new Error("no device"); }
    await alone(async () => {
      if (!box) { const name = `${BOX}${id} ${crypto.randomUUID()}`, go = await hold(name); if (!go) throw new Error("no lock"); if (mine !== round) { go(); return; } box = name; free = go; }
      const had = []; // the boxes that no open page holds, the newest words first
      for (const name of names()) { if (name === box) continue; const go = await hold(name); if (go) had.push({ name, go }); }
      try {
        if (mine !== round) return; const left = [];
        for (const h of had) {
          if (!h.name.startsWith(`${BOX}${id} `)) { localStorage.removeItem(h.name); continue; } // of another device
          try { h.list = open(h.name); } catch { bad++; localStorage.removeItem(h.name); continue; } left.push(h);
        }
        const last = h => Math.max(0, ...h.list.filter(sound).map(e => e[0])); left.sort((a, b) => last(b) - last(a));
        for (const h of left) h.rest = h.list.filter(e => {
          if (!sound(e)) { bad++; return false; } if (old(e)) { aged++; return false; }
          let got = null; for (const p of parts) { try { got = p.take(e[1]); } catch { got = null; } if (got !== null) break; }
          if (got === null) { bad++; return false; } if (got === "") { over++; return true; }
          known.set(got, { at: Math.min(e[0], Date.now()), text: null }); if (e[1].is !== "sent") came.add(got); return false;
        });
        live = true; write(); const clear = () => { for (const h of left) { shut(h.name, h.rest); if (h.rest.length) behind.add(h.name); } };
        if (isKept()) clear(); else if (left.length) { // no room for both at once? A browser that takes nothing at all keeps what it has
          try { localStorage.setItem(left[0].name, localStorage.getItem(left[0].name)); clear(); write(); } catch { for (const h of left) behind.add(h.name); }
        }
      } finally { for (const h of had) h.go(); }
    });
  } catch { live = !!box; keeps(false); }
  if (mine !== round) return "";
  if (!isKept() && say()) tell.push(NOT);
  if (over) tell.push("Outra página do Lume deixou outro texto para o mesmo lugar. Ele continua guardado e volta quando você entrar de novo, depois de enviar ou descartar este.");
  if (aged) tell.push("O que estava guardado há mais de sete dias foi apagado."); if (bad) tell.push("Uma parte do que estava guardado neste navegador não abre mais e foi apagada."); aged = 0; return tell.join(" ");
}
// Said after the PC has told what it has: whether something of the last time still waits. gone: some of it was for a delivery that is not there any more.
export function returned(gone) { write(); const l = [...came].filter(id => known.has(id)); came = new Set(); return l.length ? `O que você escreveu ou marcou e ainda não está salvo no PC voltou para onde estava${gone ? ", ou está em “Texto seu guardado”, se a página saiu da lista" : ""}.` : ""; }
// The session ends. What waits stays in memory and in the box.
export const rest = () => { write(); live = false; };
// The person goes. keep: what waits stays in the box, for when this device signs in again. Otherwise it goes, and what was left behind with it.
export function part(keep) {
  round++; if (keep) write(); live = false; clearTimeout(timer); timer = 0; known = new Map();
  if (!keep) for (const name of [box, ...behind]) if (name) try { localStorage.removeItem(name); } catch { /* it was never written */ }
  behind = new Set(); free?.(); free = null; box = "";
}
// Another device from here on: nothing of the one before stays.
export function wipe() { part(false); who = null; aged = 0; for (const name of names()) try { localStorage.removeItem(name); } catch { /* the same */ } }
export const leftBehind = () => behind.size > 0, stored = () => names().some(n => n !== box);
