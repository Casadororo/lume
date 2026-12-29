// The main page of a project (its main.json is described in src/book.mjs), for a small screen: the chapters in a row
// that stays at the top, one of them below. The words are those of app/main-view.js.
import * as room from "/room.js";
import * as gate from "/gate.js";
import { $, blank, el, fill, hueOf, image, letterAll, note, onlyHere, paintWith, rested, sign, touched, when } from "/look.js";
import * as sent from "/sent.js";
import { answerTo, call, keyOf, lastTo, load, now, ref, say, stir } from "/state.js";
import { flat } from "/words.js";

const START = "", DECISIONS = "@decisions", LOOK = 2000, WORDS = { new: "Nova", changed: "Mudou" };
const books = new Map(), drafts = new Map();
let chapter = START, past = 0, main = null, whose = "", book = null, built = "", go = {}, eyes = null, visiting = 0, turns = 0, typed = 0, later = 0, warned = false; // warned: this drawing says already that words are only here

// what answers the questions: the strip (answers.js) and what waits for it (questions.js), joined in remote.js. Without them they are only shown
let strip = null, part = null; export const join = (s, q) => { strip = s; part = q; };
$("#home").addEventListener("input", () => { typed = Date.now(); });

// Another part of the app is shown.
export function cover() { if (built && !room.isOpen()) strip?.hide(); turns++; built = ""; eyes?.disconnect(); clearTimeout(visiting); clearTimeout(later); }
// Something waits here to be saved: what arrives does not take the person elsewhere without a word.
export const busy = () => !!built && !room.isOpen() && !!strip?.holds();
// Another main page will be. What was being written stays with the one it was written for, until the person is another one.
export function reset() { cover(); chapter = START; past = 0; main = book = null; whose = ""; books.clear(); }
export const forget = () => drafts.clear(), where = () => whose.split("/")[0];
// The session ended: what was shown goes, and what was typed waits in memory for the same main page.
export function put() { cover(); past = 0; main = book = null; books.clear(); }
export const any = () => [...drafts.values()].some(t => t.trim());
// What this browser keeps of it (see state.js): the words, and the piece they are about.
const pieceOf = field => { const i = field.indexOf(' ["'), [project, id, made] = field.slice(0, i).split("/"); return { project, id, made, piece: JSON.parse(field.slice(i + 1))[1] }; };
export const keep = () => [...drafts].filter(([, t]) => t.trim()).map(([field, text]) => [`piece ${field}`, { is: "piece", field, text }]);
export function take({ is, field, text }) {
  if (is !== "piece" || typeof text !== "string") return null; const p = pieceOf(field); if (![p.project, p.id, p.made, p.piece].every(x => x && typeof x === "string")) return null;
  const had = drafts.get(field); if (had?.trim() && had !== text) return ""; drafts.set(field, text); return `piece ${field}`;
}
const fileOf = f => `/api/file/${keyOf(main)}/${main.n}/${f.split("/").map(encodeURIComponent).join("/")}`;
// What was written about a piece belongs to the piece as it stood, with its name, in the main page that began with this first version.
const bookOf = d => `${keyOf(d)}/${Date.parse(d.versions[0].at)} `, aboutOf = p => `${bookOf(main)}${JSON.stringify([p.title, p.id])}`;
function strays() {
  if (past || !say()) return section(gone(again)); const mine = bookOf(main), all = new Set(book.chapters.flatMap(c => c.pieces.map(p => p.id))), apart = (x, d) => d && keyOf(d) === keyOf(main) && !all.has(x.body.piece), here = new Set(book.chapters.flatMap(c => c.pieces.map(aboutOf)));
  const l = [...gone(again), sent.any(apart) ? sent.cards(apart) : null, ...(part?.apart(main, book.questions, again) || []), ...[...drafts].filter(([k, t]) => t.trim() && k.startsWith(mine) && !here.has(k)).map(([k, t]) => el("article", { className: "question" },
    el("p", { className: "hint" }, `Escrito sobre “${JSON.parse(k.slice(mine.length))[0]}”, que mudou ou não está mais na página.`), el("p", { className: "words" }, t),
    el("div", { className: "row" }, el("button", { className: "bare", onclick: () => { drafts.delete(k); stir(); again(); } }, "Descartar este texto")))), ...room.waiting(main).map(x => el("article", { className: "question" }, el("p", { className: "hint" }, `${room.left(x)}, na página “${flat(x.page)}”.`),
    el("div", { className: "row" }, el("button", { onclick: () => room.enter(main, x.n, { open: x.page, name: x.page }) }, "Abrir essa página"))))];
  return section(l.filter(Boolean));
}
export const section = l => (l.length ? el("section", { className: "part strays" }, el("h2", {}, "Texto seu guardado"), l) : null);
// What was written for a delivery that is not in the list any more.
export function gone(redraw) {
  const lost = [...[...drafts].filter(([k, t]) => t.trim() && !now.list.some(d => k.startsWith(bookOf(d)))).map(([k, text]) => ({ about: `Escrito sobre “${JSON.parse(k.slice(k.indexOf(' ["') + 1))[0]}”`, text, drop: () => drafts.delete(k) })), ...room.gone()], of = (x, d) => !d;
  return [...(sent.any(of) ? [sent.cards(of)] : []), ...(part?.gone(redraw) || []), ...lost.map(x => el("article", { className: "question" }, el("p", { className: "hint" }, `${x.about}. Essa página não está mais na lista. Se ainda precisar do texto, copie daqui.`), el("p", { className: "words" }, x.text),
    el("div", { className: "row" }, el("button", { className: "bare", onclick: () => { x.drop(); stir(); redraw(); } }, "Descartar este texto"))))];
}
const firstOf = c => c.cover || c.pieces.find(p => p.picture)?.picture;
const paras = t => (t || "").split(/\n\s*\n/).filter(Boolean).map(p => el("p", {}, p));
const open = () => (past ? [] : book.questions.filter(q => !answerTo(main, q)));
const marked = c => c.pieces.filter(p => main.marks[p.id]).length;

// asked: the person did something. What only arrived does not draw the page under fingers that write: it waits until they rest.
export async function draw(d, how, asked = false) {
  go = how; if (whose && whose !== keyOf(d)) reset(); whose = keyOf(d); clearTimeout(later);
  if (!asked && built && writing() && Date.now() - typed < 3000) { const wait = () => { if (touched()) { later = setTimeout(wait, 150); return; } const d = now.list.find(d => keyOf(d) === whose); if (d && built && !room.isOpen()) draw(d, go); }; later = setTimeout(wait, 1000); return; }
  const home = $("#home"), top = home.scrollTop, mine = ++turns;
  if (past && past !== d.n) d = { ...d, n: past, at: d.versions.find(v => v.n === past)?.at || d.at, marks: {} };
  const key = `${keyOf(d)}/${d.n}`, made = `${key}/${ref(d).made}`;
  if (!books.has(made)) {
    let got; try { got = await gate.api("GET", `/api/book/${key}`); } catch { if (mine === turns) note("A página principal não chegou. Tente de novo."); return; }
    await rested(); if (mine !== turns) return; books.set(made, got); if (room.isOpen()) return;
  }
  const newer = part && main && keyOf(main) === keyOf(d) && main.n < d.n && !past; main = d; book = books.get(made);
  if (!book) {
    strip?.hide(); fill(home, el("div", { className: "empty" }, sign("Esta página não abre"),
      el("p", {}, "O arquivo desta versão não está inteiro. Peça ao agente para entregar a página principal de novo."))); letterAll(); return;
  }
  if (chapter !== DECISIONS && !book.chapters.some(c => c.id === chapter)) chapter = START;
  const c = book.chapters.find(c => c.id === chapter), here = `${key}/${chapter}`, stay = built === here;
  const field = writing(), typing = field?.name, at = field && [field.selectionStart, field.selectionEnd]; built = here; home.className = "main";
  warned = false; const [head, ...parts] = c ? chapterOf(c) : chapter === DECISIONS ? decisions() : front(); fill(home, chapters(), el("div", { id: "chapter" }, head, strays(), ...parts));
  letterAll(); home.scrollTop = stay ? top : 0; const same = typing && $(`#home textarea[name="${CSS.escape(typing)}"]`); if (same) { same.focus({ preventScroll: true }); same.setSelectionRange(...at); }
  if (!room.isOpen()) { if (part && !past) strip.put(part.source(main, book.questions, again, () => { books.delete(made); again(); })); else strip?.hide(); }
  if (newer && part.left(main)) note("Chegou uma versão nova desta página. O que você marcou ou escreveu está guardado no alto dela, em “Texto seu guardado”.", 9000);
  const row = $("#chapters"), on = row.querySelector("[aria-current]"); if (on) row.scrollLeft = on.offsetLeft - 24;
  look(); visit(); const src = c ? firstOf(c) : book.cover || book.chapters.map(firstOf).find(Boolean);
  paintWith(src && !/\.svg$/i.test(src) ? fileOf(src) : "", { h: hueOf(keyOf(d)), c: .04 });
}
const writing = () => document.activeElement?.closest?.("#home textarea");
const again = () => { const d = main && now.list.find(d => keyOf(d) === keyOf(main)); if (d) return draw(d, go, true); };
async function turn(id, piece) {
  chapter = id; await again(); if (piece) document.getElementById(`piece-${piece}`)?.scrollIntoView({ block: "start" });
}
// The notice of a new version goes when the page was in front of the person for a moment.
function visit() {
  clearTimeout(visiting); if (!main.later || past) return;
  visiting = setTimeout(() => { if (!document.hidden && built && !room.isOpen()) call("visited", ref(main)); }, 1200);
}
// A piece was seen when it stood on the screen for two seconds. Its word stays until the chapter is drawn again.
function look() {
  eyes?.disconnect(); const clocks = new Map(), marks = main.marks, d = ref(main);
  eyes = new IntersectionObserver(l => {
    for (const x of l) {
      const id = x.target.dataset.piece, on = x.isIntersecting && (x.intersectionRatio >= .5 || x.intersectionRect.height > innerHeight * .4);
      clearTimeout(clocks.get(id)); if (!on || !marks[id]) continue;
      clocks.set(id, setTimeout(() => { if (!document.hidden && !room.isOpen()) call("saw", { ...d, ids: [id] }); }, LOOK));
    }
  }, { root: $("#home"), threshold: [0, .25, .5, .75, 1] });
  for (const e of document.querySelectorAll("#home [data-piece]")) eyes.observe(e);
}
const tag = id => (main.marks[id] ? el("span", { className: "tag" }, WORDS[main.marks[id]]) : null);

function chapters() {
  const row = (id, name, n) => el("button", { "aria-current": chapter === id ? "page" : null, onclick: () => turn(id) }, name,
    n ? el("span", { className: "count" }, String(n)) : null);
  return el("nav", { id: "chapters", "aria-label": "Capítulos" }, row(START, "Início", open().length),
    ...book.chapters.map(c => row(c.id, c.name, marked(c))), book.decisions.length ? row(DECISIONS, "Decisões", 0) : null);
}
function tile(name, text, picture, key, onclick) {
  return el("button", { className: "piece", onclick, "aria-label": `Abrir ${name}` }, el("span", { className: "pic" },
    picture ? image(fileOf(picture)) : blank(name, key)), el("span", { className: "say" }, el("strong", {}, name), text ? el("span", { className: "from" }, text) : null));
}

// ---- the first page: what waits, what changed, and the way into each chapter ----
function front() {
  const src = book.cover || book.chapters.map(firstOf).find(Boolean), n = open().length;
  const changes = book.chapters.flatMap(c => c.pieces.filter(p => main.marks[p.id]).map(p => ({ ...p, c })));
  const jump = q => () => $(q)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const asked = [...book.questions].sort((a, b) => !!answerTo(main, a) - !!answerTo(main, b));
  return [
    el("section", { className: "show" }, el("div", { className: "glass" }, src ? image(fileOf(src), { now: true }) : blank(book.title, keyOf(main))),
      el("div", { className: "label" }, el("div", { className: "from" }, `${past ? "Versão antiga, de" : "Atualizada"} ${when(main.at)}`),
        sign(book.title), book.line ? el("p", {}, book.line) : null, el("div", { className: "row" },
          n ? el("button", { className: "act big", onclick: jump("#questions") }, `${part && say() ? "Responder" : "Ver"} ${n === 1 ? "1 pergunta" : `${n} perguntas`}`) : null,
          changes.length ? el("button", { className: n ? "big" : "act big", onclick: jump("#changes") }, `Ver o que mudou (${changes.length})`) : null))),
    asked.length && !past ? el("section", { id: "questions", className: "part" }, el("h2", {}, n ? "Esperando você" : "O que você respondeu"), ...asked.map(question)) : null,
    changes.length ? el("section", { id: "changes", className: "part" }, el("header", {}, el("h2", {}, "O que mudou desde a última vez"),
      el("button", { className: "bare", onclick: async () => { if (await call("saw", { ...ref(main), ids: null })) load().catch(() => {}); } }, "Marcar tudo como visto")),
    el("div", { className: "wall rows" }, ...changes.map(p => el("button", { className: "piece", onclick: () => turn(p.c.id, p.id) },
      el("span", { className: "pic" }, p.picture ? image(fileOf(p.picture)) : blank(p.title, p.id)),
      el("span", { className: "say" }, el("strong", {}, p.title), el("span", { className: "from" }, el("b", {}, WORDS[main.marks[p.id]]), `, ${p.c.name}`)))))) : null,
    el("section", { className: "part" }, el("h2", {}, "Capítulos"), el("div", { className: "wall grid" },
      ...book.chapters.map(c => tile(c.name, c.line, firstOf(c), c.id, () => turn(c.id))))),
    main.versions.length > 1 ? el("label", { className: "part versions" }, el("span", {}, "Versão da página"), el("select", { onchange: e => {
      past = +e.target.value === main.versions.at(-1).n ? 0 : +e.target.value; again();
    } }, ...[...main.versions].reverse().map((v, i) =>
      el("option", { value: v.n, selected: v.n === main.n }, `Versão ${v.n}${i ? "" : " (atual)"}, ${when(v.at)}`)))) : null,
  ].filter(Boolean);
}

// ---- a question: what answers it comes from the part, as { open, picked, pick(id), change, extra } ----
function question(q) {
  const first = !warned, can = part && !past && say() ? part.on(main, q, { first, changed: () => strip.changed(), redraw: () => { if (first) warned = false; card.replaceWith(question(q)); } }) : null; if (can?.open) warned = true;
  const last = lastTo(main, q.id), said = answerTo(main, q), today = last && [last.value?.name, last.text].filter(Boolean).join(": ");
  let card; if (said && !can?.open) return card = el("article", { className: "question" }, el("h3", {}, q.title), el("p", { className: "given" }, el("b", {}, said.value ? said.value.name : said.text), said.value && said.text ? `: ${said.text}` : ""),
    el("p", { className: "hint" }, `Respondida ${when(said.at)}, ${said.read ? "lida pelo agente" : "ainda não lida"}`), can ? el("button", { className: "bare", onclick: can.change }, "Mudar a resposta") : null);
  const press = o => can && { "aria-pressed": String(can.picked === o.id), onclick: () => { const id = can.pick(o.id); options.forEach((e, i) => e.setAttribute("aria-pressed", String(q.options[i].id === id))); } };
  const option = o => el(can ? "button" : "div", { className: "option", ...press(o) }, o.picture ? image(fileOf(o.picture)) : null, el("span", { className: "name" }, o.name,
    o.ours ? el("span", { className: "tag out" }, "Sugestão do agente") : null), o.text ? el("span", { className: "text" }, o.text) : null);
  const options = q.options.map(option);
  const looks = first && !can && !past; if (looks) warned = true;
  return card = el("article", { className: "question" }, el("h3", {}, q.title), ...paras(q.text), options.length ? el("div", { className: "options" }, ...options) : null, can?.extra,
    looks ? el("p", { className: "hint" }, "Este aparelho só pode olhar. Quem muda isso é o Lume no PC.") : null,
    last && !can ? el("p", { className: "hint" }, `Esta pergunta é outra. Antes, para “${last.question}”, você respondeu: “${today}”`) : null, q.meanwhile ? el("p", { className: "hint" }, `Enquanto isso: ${q.meanwhile}`) : null,
    q.open ? el("div", { className: "row" }, el("button", { onclick: () => room.enter(main, main.n, { open: q.open, name: q.title }) }, "Abrir a página")) : null);
}

// ---- a chapter ----
function chapterOf(c) {
  const next = book.chapters[book.chapters.indexOf(c) + 1], enter = p => () => room.enter(main, main.n, p);
  return [el("header", { className: "head" }, c.cover ? image(fileOf(c.cover), { now: true }) : null, el("div", {}, sign(c.name), c.line ? el("p", {}, c.line) : null,
    c.pages.length && c.pieces.length ? el("div", { className: "row" }, ...c.pages.map(p => el("button", { onclick: enter(p) }, p.name))) : null)),
  ...(past ? [] : book.questions.filter(q => q.in === c.id).map(question)), ...c.pieces.map(item),
  c.pages.length && !c.pieces.length ? el("div", { className: "wall grid" }, ...c.pages.map(p => tile(p.name, p.text, p.picture, `${c.id}/${p.name}`, enter(p)))) : null,
  !c.pieces.length && !c.pages.length ? el("p", { className: "hint" }, "Este capítulo ainda está vazio.") : null,
  next ? el("button", { className: "big on", onclick: () => turn(next.id) }, `Próximo: ${next.name}`) : null].filter(Boolean);
}
function item(p) {
  const there = p.delivery && now.list.find(d => !d.main && d.project === main.project && d.id === p.delivery);
  const photo = el("div", { className: "photo" }), words = el("div", { className: "words" });
  const thumb = (name, src, i) => el("button", { className: "was", title: name, "aria-label": name, onclick: () => put(i) }, src ? image(fileOf(src)) : el("span", {}, name));
  const all = p.before.length ? [thumb("Agora", p.picture, -1), ...p.before.map((b, i) => thumb(b.name, b.picture, i))] : [];
  // an older version takes the place of the picture and of the words, and says why it is not the one of now
  function put(i) {
    const b = p.before[i], src = b ? b.picture : p.picture; photo.hidden = !src; photo.classList.toggle("past", !!b);
    fill(photo, src ? image(fileOf(src), { now: i >= 0, alt: b ? b.name : p.title }) : null);
    fill(words, b ? el("p", { className: "name" }, b.name) : null, ...paras(b ? b.text : p.text));
    all.forEach((e, j) => e.setAttribute("aria-pressed", String(j === i + 1)));
  }
  put(-1);
  const e = el("article", { className: "item", id: `piece-${p.id}` }, photo, el("div", { className: "say" }, tag(p.id), el("h2", {}, p.title), words,
    p.open || there ? el("div", { className: "row" },
      p.open ? el("button", { className: "act", onclick: () => room.enter(main, main.n, { open: p.open, name: p.title }) }, "Abrir") : null,
      there ? el("button", { className: p.open ? "" : "act", disabled: !there.open, onclick: () => go.open(there) }, there.open ? "Abrir a entrega" : "Só abre no PC") : null) : null,
    all.length ? el("div", { className: "before" }, el("h3", {}, "Agora e antes"), el("div", {}, ...all)) : null,
    p.details.length ? el("details", {}, el("summary", {}, "Detalhes"),
      el("dl", {}, ...p.details.flatMap(x => [el("dt", {}, x.name), el("dd", {}, x.text)]))) : null, saidOf(p)));
  e.dataset.piece = p.id; return e;
}
// what was said about a piece, and the place to say it
function saidOf(p) {
  const field = aboutOf(p), d = main, mine = (now.said[main.project] || []).filter(l => l.piece === p.id && l.delivery === main.id);
  const box = el("div", { className: "talk" }), send = async () => {
    const text = (drafts.get(field) || "").trim(); if (!text || !sent.fits(text)) return; const area = box.querySelector("textarea"); drafts.set(field, ""); if (area) area.value = ""; // what is typed from here on is another comment
    const done = await sent.send("comment-piece", d, { piece: p.id, text }), more = (drafts.get(field) || "").trim();
    if (done === false) drafts.set(field, [text, more].filter(Boolean).join("\n")); else if (!more) drafts.delete(field); stir();
    if (done) await load().catch(() => {}); await rested(); if (built) again(); if (done) note("Comentário guardado para o agente");
  };
  const write = () => {
    const area = el("textarea", { name: field, rows: 3, value: drafts.get(field) || "", placeholder: "O que você achou?",
      "aria-label": `Comentário sobre ${p.title}`, oninput: () => { drafts.set(field, area.value); stir(); }, onkeydown: e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send(); } });
    const first = !warned; warned = true; return [area, first ? onlyHere() : null, el("div", { className: "row" }, el("button", { className: "act", onclick: send }, "Comentar"),
      el("button", { className: "bare", onclick: () => { drafts.delete(field); stir(); put(); } }, "Cancelar"))];
  };
  const put = () => fill(box, ...mine.map(l => el("div", { className: "said" }, el("p", {}, l.text),
    el("div", { className: "from" }, `${when(l.at)}, ${l.read ? "lido pelo agente" : "ainda não lido"}`))), sent.cards((x, h) => h && keyOf(h) === keyOf(d) && x.body.piece === p.id),
  ...(past || !say() ? [] : drafts.has(field) ? write()
    : [el("button", { className: "bare", onclick: () => { drafts.set(field, ""); put(); box.querySelector("textarea").focus(); } }, "Comentar")]));
  put(); return box;
}

// ---- the decisions, in the person's own words ----
function decisions() {
  const days = new Map(), nameOf = id => book.chapters.find(c => c.id === id)?.name;
  for (const x of [...book.decisions].sort((a, b) => b.on.localeCompare(a.on))) days.set(x.on.slice(0, 10), [...(days.get(x.on.slice(0, 10)) || []), x]);
  return [el("header", { className: "head" }, el("div", {}, sign("Decisões"), el("p", {}, "O que você decidiu, quando, e com as suas palavras."))),
    ...[...days].map(([day, l]) => el("section", { className: "day" },
      el("h2", {}, new Date(`${day}T12:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "long" })),
      el("div", {}, ...l.map(x => el("article", {}, el("h3", {}, x.what), x.said ? el("blockquote", {}, `“${x.said}”`) : null, x.on.length > 10 ? el("p", { className: "from" }, x.on.slice(11, 16)) : null,
        x.in ? el("button", { className: "bare", onclick: () => turn(x.in) }, nameOf(x.in)) : null)))))];
}
