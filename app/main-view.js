"use strict";
// The main page of a project (its main.json is described in src/book.mjs): the chapters at the left, one of them at the right.
// It comes before shell.js and uses its helpers. drawMain() may be called at any time: only another version or another chapter
// builds the page again, and a part with words that change (a count, a comment, an answer) draws itself, so nothing jumps.
const START = "", DECISIONS = "@decisions", LOOK = 2000, WORDS = { new: "Nova", changed: "Mudou" };
// What the person began and did not send. The app keeps it too (see half in main.mjs), so it is there after the window was closed.
class Kept extends Map { constructor(kind) { super(); this.kind = kind; } set(k, v) { super.set(k, v); app.half(this.kind, k, v); return this; } delete(k) { app.half(this.kind, k); return super.delete(k); } read(o) { this.clear(); for (const [k, v] of Object.entries(o || {})) super.set(k, v); } }
// Nothing is cut without a word: a text that is too long is not sent, and stays whole where it is.
const fits = t => { const n = t.trim().length; if (n > 8000) note(`Seu texto tem ${n} letras, e cabem 8000. Nada foi enviado, e ele continua aqui inteiro: encurte ou divida em dois.`, 9000); return n <= 8000; };
const books = new Map(), drafts = new Kept("words"), picks = new Kept("picks"), reopened = new Set(), moved = new Map(), faded = new Map();
// What the person wrote belongs to the question or the piece as it stood: its words, and the names of its options. A pick belongs to one version
// too, since the picture of an option may be another one there. So a new version that has the same ids takes nothing over by itself.
const askedAs = (d, q) => `${keyOf(d)} ? ${JSON.stringify([q.title, q.id, q.text || "", q.options.map(o => [o.id, o.name, o.text || ""])])}`, pieceAs = (d, p) => `${keyOf(d)} # ${JSON.stringify([p.title, p.id])}`, pickAs = (d, q) => `${d.n} ${askedAs(d, q)}`;
let chapter = START, main = null, book = null, built = "", building = 0, past = 0, filter = "", scrolled = 0, eyes = null;

const ref = d => ({ project: d.project, id: d.id, n: d.n }), fileOf = f => `file/${keyOf(main)}/${main.n}/${f.split("/").map(encodeURIComponent).join("/")}`;
const paras = t => (t || "").split(/\n\s*\n/).filter(Boolean).map(p => el("p", {}, p)), firstPicture = c => c.cover || c.pieces.find(p => p.picture)?.picture;
const live = (name, className, words, parts) => { const e = el(name, { className }); let was; e.setAttribute("data-live", "");
  // drawn again under the hand of the person, the field keeps the place where they write
  e.refresh = () => { const w = JSON.stringify(words()); if (w === was) return; was = w; const f = document.activeElement, on = f?.matches("textarea") && e.contains(f) && [f.selectionStart, f.selectionEnd]; fill(e, ...parts()); const a = on && e.querySelector("textarea"); if (a) { a.focus({ preventScroll: true }); a.setSelectionRange(...on); } }; e.refresh(); return e; };
const marked = c => c.pieces.filter(p => main.marks[p.id]).length, open = () => (past ? [] : book.questions.filter(q => !answerTo(main, q)));

async function drawMain(d) {
  const home = $("#home"), other = !main || keyOf(main) !== keyOf(d); if (other) { chapter = START; past = 0; filter = ""; faded.clear(); }
  if (past && !d.versions.some(v => v.n === past && v.n !== d.n)) past = 0; if (past) d = { ...d, n: past, at: d.versions.find(v => v.n === past).at, marks: {} };
  const key = `${keyOf(d)}/${d.n}`, mine = ++building; if (!books.has(key)) { const b = await app.book(ref(d)); if (mine !== building) return; books.set(key, b); }
  main = d; book = books.get(key);
  if (!book) { built = ""; home.className = ""; fill(home, el("div", { className: "empty" }, sign("Esta página não abre"), el("p", {}, "O arquivo main.json desta versão não está inteiro. Peça ao agente para entregar a página principal de novo."))); letterAll(); return; }
  if (![START, DECISIONS].includes(chapter) && !book.chapters.some(c => c.id === chapter)) chapter = START;
  if (built === `${key}/${chapter}` && $("#chapter")) { for (const e of document.querySelectorAll("[data-live]")) e.refresh(); if ($("#chapter").scrollTop !== scrolled) $("#chapter").scrollTop = scrolled; visit(); return; }
  const c = book.chapters.find(c => c.id === chapter), [top, ...parts] = c ? chapterOf(c) : chapter === DECISIONS ? decisions() : front(), body = el("div", { id: "chapter", tabIndex: -1, onscroll: () => { if (!at) scrolled = $("#chapter").scrollTop; } }, top, ...(past ? [] : [strays()]), ...parts);
  // the pictures first, so the page does not grow under the eyes; a slow one does not hold it for long
  await Promise.race([Promise.all([...body.querySelectorAll("img:not([loading])")].map(i => i.decode().catch(() => {}))), new Promise(y => setTimeout(y, 700))]); if (mine !== building) return;
  const stay = built.startsWith(`${keyOf(d)}/`) && built.endsWith(`/${chapter}`) ? scrolled : 0; built = `${key}/${chapter}`; home.className = "main"; fill(home, rails(), body); scrolled = body.scrollTop = stay; letterAll(); look(body); visit();
  const picture = c ? firstPicture(c) : book.cover || book.chapters.map(firstPicture).find(Boolean), here = built; if (picture && !/\.svg$/i.test(picture)) paintWith(fileOf(picture), () => built === here); else if (!picture) paint({ h: ownHue(d), c: .04 });
}
// The notice of a new version goes when the main page was in front of the person for a moment; its pieces keep their own marks.
let visiting; function visit() { clearTimeout(visiting); if (main?.later && !past) visiting = setTimeout(() => { if (main?.later && !past && !at && built && document.hasFocus()) app.visited(ref(main)); }, 1200); }
addEventListener("focus", visit);
function leaveMain() { building++; built = ""; eyes?.disconnect(); eyes = null; $("#home").className = ""; }
async function turn(id, piece) { chapter = id; scrolled = 0; faded.clear(); built = ""; await drawMain(mainNow()); if (piece) document.getElementById(`piece-${piece}`)?.scrollIntoView({ block: "start" }); }
function stepChapter(step) { const l = [START, ...book.chapters.map(c => c.id), ...(book.decisions.length ? [DECISIONS] : [])], next = l[l.indexOf(chapter) + step]; if (next !== undefined) turn(next); }

// A piece was seen when it stood on the screen for two seconds. Its word stays, without its light, until the chapter closes.
function look(body) {
  eyes?.disconnect(); const clocks = new Map(); eyes = new IntersectionObserver(l => { for (const x of l) {
    const id = x.target.dataset.piece, on = x.isIntersecting && (x.intersectionRatio >= .5 || x.intersectionRect.height > innerHeight * .4); clearTimeout(clocks.get(id));
    if (on && main.marks[id]) clocks.set(id, setTimeout(() => { if (document.hidden || at || !main.marks[id]) return; faded.set(id, main.marks[id]); app.saw(ref(main), [id]); }, LOOK));
  } }, { root: body, threshold: [0, .25, .5, .75, 1] });
  for (const e of body.querySelectorAll("[data-piece]")) eyes.observe(e);
}
const tag = id => live("span", "mark", () => [main.marks[id], faded.get(id)], () => (main.marks[id] ? [el("span", { className: "tag" }, WORDS[main.marks[id]])] : faded.has(id) ? [el("span", { className: "tag out" }, WORDS[faded.get(id)])] : []));

function rails() {
  const row = (id, name, count) => el("button", { "aria-current": chapter === id ? "page" : null, onclick: () => turn(id) }, el("span", {}, name), live("span", "count", count, () => [count() ? String(count()) : ""]));
  const groups = new Map(); for (const c of book.chapters) groups.set(c.group || "", [...(groups.get(c.group || "") || []), c]);
  return el("nav", { id: "chapters", "aria-label": "Capítulos" }, el("div", {}, row(START, "Início", () => open().length)), ...[...groups].map(([g, l]) => el("div", {}, g ? el("h3", {}, g) : null, ...l.map(c => row(c.id, c.name, () => marked(c))))),
    book.decisions.length ? el("div", {}, row(DECISIONS, "Decisões", () => 0)) : null,
    el("div", { className: "foot" }, live("div", "", () => Object.keys(main.marks).length, () => (Object.keys(main.marks).length ? [el("button", { className: "bare", onclick: () => app.saw(ref(main), null) }, "Marcar tudo como visto")] : [])),
      main.versions.length > 1 ? el("select", { "aria-label": "Versão da página", onchange: e => { past = +e.target.value === main.versions.at(-1).n ? 0 : +e.target.value; built = ""; drawMain(mainNow()); } }, ...[...main.versions].reverse().map((v, i) => el("option", { value: v.n, selected: v.n === main.n }, `Versão ${v.n}${i ? "" : " (atual)"}, ${when(v.at)}`))) : null));
}

// a picture that opens something, or a plate of its own colour with the name on it
function tile(name, text, picture, key, onclick) {
  const b = el("span", { className: "blank" }, name); b.style.setProperty("--own", [...key].reduce((h, x) => (h * 31 + x.charCodeAt(0)) % 360, 7));
  return el("article", { className: "piece" }, el("button", { className: "pic", onclick, "aria-label": `Abrir ${name}` }, picture ? el("img", { src: fileOf(picture), alt: "" }) : b), el("h3", {}, name), text ? el("div", { className: "from" }, text) : null);
}

// ---- the first page: what waits, what changed, and the way into each chapter ----
function front() {
  const src = book.cover || book.chapters.map(firstPicture).find(Boolean), changes = book.chapters.flatMap(c => c.pieces.filter(p => main.marks[p.id]).map(p => ({ ...p, c }))), first = book.chapters[0];
  const go = (text, act, f) => el("button", { className: act ? "act" : null, onclick: f }, text), jump = q => () => $(q)?.scrollIntoView({ behavior: still.matches ? "auto" : "smooth" });
  const n = open().length, blank = () => { const b = el("span", { className: "blank" }, book.title); b.style.setProperty("--own", ownHue(main)); return b; };
  return [
    el("section", { className: "show" }, el("div", { className: "glass" }, src ? el("img", { src: fileOf(src), alt: "" }) : blank()),
      el("div", { className: "label" }, el("div", { className: "from" }, el("span", {}, `${past ? "Versão antiga, de" : "Atualizada"} ${when(main.at)}`)), sign(book.title), ...(book.line ? [el("p", {}, book.line)] : []),
        el("div", { className: "row" }, n ? go(n === 1 ? "Responder 1 pergunta" : `Responder ${n} perguntas`, true, jump("#questions")) : null, changes.length ? go(`Ver o que mudou (${changes.length})`, !n, jump("#changes")) : null, !n && !changes.length && first ? go(`Abrir ${first.name}`, true, () => turn(first.id)) : null))),
    book.questions.length && !past ? el("section", { id: "questions", className: "part" }, el("h2", {}, "Esperando você"), ...[...book.questions].sort((a, b) => !!answerTo(main, a) - !!answerTo(main, b)).map(question)) : null,
    live("section", "part changes", () => Object.keys(main.marks), () => changesOf(book.chapters.flatMap(c => c.pieces.filter(p => main.marks[p.id]).map(p => ({ ...p, c }))))),
    el("section", { className: "part" }, el("h2", {}, "Capítulos"), el("div", { className: "wall" }, ...book.chapters.map(c => tile(c.name, c.line, firstPicture(c), c.id, () => turn(c.id))))),
  ].filter(Boolean);
}
function changesOf(l) {
  if (!l.length) return []; const shown = l.sort((a, b) => !!b.picture - !!a.picture).slice(0, 8);
  return [el("h2", { id: "changes" }, "O que mudou desde a última vez"), el("div", { className: "paper" }, ...shown.map(p => el("button", { className: "news", onclick: () => turn(p.c.id, p.id) }, p.picture ? el("img", { src: fileOf(p.picture), alt: "" }) : null, el("span", { className: "from" }, el("span", { className: "tag" }, WORDS[main.marks[p.id]]), p.c.name), el("h3", {}, p.title), p.text ? el("span", { className: "text" }, p.text) : null))),
    l.length > shown.length ? el("p", { className: "hint" }, `E mais ${l.length - shown.length}, nos capítulos com número ao lado.`) : null];
}

// ---- words whose question or piece is not there any more, or not as it was: they stay in sight, apart, until the person moves them or throws them away. So does what waits in a page of this main page. ----
function strays() {
  const d = main, b = book, here = new Set([...b.questions.map(q => askedAs(d, q)), ...b.chapters.flatMap(c => c.pieces.map(p => pieceAs(d, p)))]), l = () => [...drafts].filter(([k, t]) => t.trim() && k.startsWith(`${keyOf(d)} `) && !here.has(k)), again = () => { for (const e of document.querySelectorAll("[data-live]")) e.refresh(); };
  const use = (k, q) => { const to = askedAs(d, q), t = [drafts.get(to), drafts.get(k)].filter(x => x?.trim()).join("\n"); if (t.length > 8000) { note(`Os dois textos juntos têm ${t.length} letras, e cabem 8000. Nada saiu do lugar.`); return; } drafts.set(to, t); drafts.delete(k); reopened.add(to); moved.set(to, (moved.get(to) || 0) + 1); again(); };
  const pages = () => main?.older || [];
  return live("section", "part strays", () => [l(), pages()], () => (l().length || pages().length ? [el("h2", {}, "Texto seu guardado"), ...l().map(([k, t]) => { const q = k.startsWith(`${keyOf(d)} ? `), [title] = JSON.parse(k.slice(keyOf(d).length + 3));
    return el("article", { className: "question" }, el("p", { className: "hint" }, `${q ? "Escrito para a pergunta" : "Escrito sobre"} “${title}”, que mudou ou não está mais na página.`), el("p", { className: "words" }, t), el("div", { className: "row" }, ...(q ? b.questions.map(x => el("button", { onclick: () => use(k, x) }, `Usar em “${x.title}”`)) : []), el("button", { className: "bare", onclick: () => { drafts.delete(k); again(); } }, "Descartar este texto"))); }), ...pages().map(x => el("article", { className: "question" }, el("p", { className: "hint" }, `${left(x)}, na página “${x.page}”.`), el("div", { className: "row" }, el("button", { onclick: () => enter(main, x.n, null, { open: x.page, name: x.page }) }, "Abrir essa página"))))] : []));
}

// ---- a question ----
// d is the version that the card shows. It is the one that is answered, also when a newer one came and is not drawn yet; the app refuses that then.
function question(q) {
  const d = main, key = askedAs(d, q), at = pickAs(d, q), said = () => answerTo(d, q), last = () => lastTo(d, q.id), busy = () => reopened.has(key) || !!drafts.get(key)?.trim() || !!picks.get(at), again = () => card.refresh(); let shows = null; // the answer that the card tells of
  const send = once(async () => { const pick = picks.get(at), text = drafts.get(key) || ""; if (!fits(text)) return; const r = await app.choose(ref(d), q.id, pick, text, shows).catch(() => "refused"); if (r === "refused") { refused(); return; } if (r === "changed") { await load(); note("A pergunta mudou ou outra resposta foi salva enquanto isso. Nada foi salvo agora: confira de novo."); return; } if (!r) { note("Escolha uma opção ou escreva a resposta."); return; }
    // what was typed or picked while it was on its way stays
    if ((drafts.get(key) || "") === text && picks.get(at) === pick) { drafts.delete(key); for (const k of [...picks.keys()]) if (k.endsWith(` ${key}`)) picks.delete(k); reopened.delete(key); } await load(); again(); note("Resposta guardada para o agente"); });
  const card = live("article", "question", () => [last(), picks.get(at), !!said() && busy(), moved.get(key)], () => {
    const now = last(), same = !!said(), a = busy() || !same ? null : now, today = now && [now.value?.name, now.text].filter(Boolean).join(": "), before = !picks.has(at) && [...picks].some(([k, v]) => v && k.endsWith(` ${key}`)); shows = now?.id ?? null; const page = q.open ? el("button", { onclick: () => enter(d, d.n, null, { open: q.open, name: q.title }) }, "Abrir a página") : null;
    if (a) return [el("h3", {}, q.title), el("p", { className: "given" }, el("b", {}, a.value ? a.value.name : a.text), a.value && a.text ? `: ${a.text}` : ""), el("div", { className: "row" }, el("span", { className: "hint" }, `Respondida ${when(a.at)}, ${a.read ? "lida pelo agente" : "ainda não lida"}`), past ? null : el("button", { className: "bare", onclick: () => { reopened.add(key); picks.set(at, a.value?.pick); drafts.set(key, a.text || ""); again(); } }, "Mudar a resposta"))];
    return [el("h3", {}, q.title), ...paras(q.text), q.options.length ? el("div", { className: "options" }, ...q.options.map(o => el("button", { className: "option", disabled: !!past, "aria-pressed": String(picks.get(at) === o.id), onclick: () => { picks.set(at, picks.get(at) === o.id ? undefined : o.id); again(); } }, o.picture ? el("img", { src: fileOf(o.picture), alt: "" }) : null, el("span", { className: "name" }, o.name, o.ours ? el("span", { className: "tag out" }, "Sugestão do agente") : null), o.text ? el("span", { className: "text" }, o.text) : null))) : null,
      before ? el("p", { className: "hint" }, "Chegou uma versão nova desta página: escolha de novo.") : null, now ? el("p", { className: "hint" }, same ? `Hoje está salvo: “${today}”` : `Esta pergunta é outra. Antes, para “${now.question}”, você respondeu: “${today}”`) : null,
      past ? null : el("textarea", { value: drafts.get(key) || "", "aria-label": "Sua resposta", placeholder: q.options.length ? "Quer dizer algo a mais? (opcional)" : "Sua resposta", oninput: e => { drafts.set(key, e.target.value); reopened.add(key); }, onkeydown: e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send(); } }),
      el("div", { className: "row" }, past ? null : el("button", { className: "act", onclick: send }, "Responder"), page, q.meanwhile ? el("span", { className: "hint" }, `Enquanto isso: ${q.meanwhile}`) : null)];
  });
  return card;
}

// ---- a chapter ----
function chapterOf(c) {
  const next = book.chapters[book.chapters.indexOf(c) + 1];
  return [el("header", { className: "head" }, el("div", {}, sign(c.name), c.line ? el("p", {}, c.line) : null, c.pages.length && c.pieces.length ? el("div", { className: "row" }, ...c.pages.map(p => el("button", { onclick: () => enter(main, main.n, null, p) }, p.name))) : null), c.cover ? el("img", { src: fileOf(c.cover), alt: "" }) : null),
    ...(past ? [] : book.questions.filter(q => q.in === c.id).map(question)), ...c.pieces.map(item),
    c.pages.length && !c.pieces.length ? el("div", { className: "wall large-ones" }, ...c.pages.map(p => tile(p.name, p.text, p.picture, `${c.id}/${p.name}`, () => enter(main, main.n, null, p)))) : null,
    !c.pieces.length && !c.pages.length ? el("p", { className: "hint" }, "Este capítulo ainda está vazio.") : null, next ? el("div", { className: "row on" }, el("button", { onclick: () => turn(next.id) }, `Próximo: ${next.name}`)) : null].filter(Boolean);
}
function item(p) {
  const img = el("img", { alt: p.title }), pic = el("button", { className: "photo", "aria-label": `Ampliar ${p.title}`, onclick: () => enlarge(img.src, img.alt) }, img), words = el("div", { className: "words" }), there = p.delivery && all.find(d => !d.main && d.project === main.project && d.id === p.delivery);
  const was = p.before.map((b, i) => el("button", { className: "was", title: b.name, "aria-label": b.name, onclick: () => put(i) }, b.picture ? el("img", { src: fileOf(b.picture), alt: "", loading: "lazy" }) : el("span", {}, b.name))), today = p.before.length ? el("button", { className: "was", title: "Agora", "aria-label": "Agora", onclick: () => put(-1) }, p.picture ? el("img", { src: fileOf(p.picture), alt: "" }) : el("span", {}, "Agora")) : null;
  // an older version takes the place of the picture and of the words, and says why it is not the one of now
  function put(i) {
    const b = p.before[i], picture = b ? b.picture : p.picture; pic.hidden = !picture; if (picture) img.src = fileOf(picture); pic.classList.toggle("drawn", /\.svg$/i.test(img.src)); pic.classList.toggle("past", !!b); [today, ...was].forEach((e, j) => e?.setAttribute("aria-pressed", String(j === i + 1)));
    fill(words, ...(b ? [el("p", { className: "name" }, b.name), ...paras(b.text)] : paras(p.text)));
  }
  put(-1);
  const e = el("article", { className: "item", id: `piece-${p.id}` }, pic, el("div", { className: "say" }, tag(p.id), el("h2", {}, p.title), words,
    p.open || there ? el("div", { className: "row" }, p.open ? el("button", { className: "act", onclick: () => enter(main, main.n, null, { open: p.open, name: p.title }) }, "Abrir") : null, there ? el("button", { className: p.open ? null : "act", title: there.open ? null : there.run, onclick: () => (there.open ? enter(there, there.n) : run(there)) }, there.open ? "Abrir a entrega" : "Executar") : null) : null,
    today ? el("div", { className: "before" }, el("h3", {}, "Agora e antes"), el("div", {}, today, ...was)) : null,
    p.details.length ? el("details", {}, el("summary", {}, "Detalhes"), el("dl", {}, ...p.details.flatMap(x => [el("dt", {}, x.name), el("dd", {}, x.text)]))) : null, saidOf(p)));
  e.dataset.piece = p.id; return e;
}
// what was said about a piece, and the place to say it
function saidOf(p) {
  const d = main, key = pieceAs(d, p), mine = () => (said[d.project] || []).filter(l => l.piece === p.id && l.delivery === d.id);
  const save = once(async () => { const t = (drafts.get(key) || "").trim(); if (!t || !fits(t)) return; const ok = await app.commentPiece(ref(d), p.id, t).catch(() => "refused"); if (ok === "refused") { refused(); return; } if (!ok) { note("Este item não está mais na página. O que você escreveu continua aqui.", 8000); return; } if ((drafts.get(key) || "").trim() === t) drafts.delete(key); await load(); box.refresh(); note("Comentário guardado para o agente"); });
  const box = live("div", "talk", () => [mine(), drafts.has(key)], () => [...mine().map(l => el("div", { className: "said" }, el("p", {}, l.text), el("div", { className: "from" }, l.read ? "Lido pelo agente" : "Ainda não lido", l.read ? null : el("button", { className: "bare", onclick: () => erase(d.project, l.id) }, "Apagar")))),
    ...(past ? [] : drafts.has(key) ? [el("textarea", { value: drafts.get(key), placeholder: "O que você achou?", "aria-label": `Comentário sobre ${p.title}`, oninput: e => drafts.set(key, e.target.value), onkeydown: e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save(); } }), el("div", { className: "row" }, el("button", { className: "act", onclick: save }, "Comentar"), el("button", { className: "bare", onclick: () => { drafts.delete(key); box.refresh(); } }, "Cancelar"))]
      : [el("button", { className: "bare", onclick: () => { drafts.set(key, ""); box.refresh(); box.querySelector("textarea").focus(); } }, "Comentar")])]);
  return box;
}
function enlarge(src, alt) { const d = el("dialog", { className: "large", "aria-label": alt, onclick: () => d.close(), onclose: () => d.remove() }, el("img", { src, alt })); document.body.append(d); d.showModal(); }

// ---- the decisions, in the person's own words ----
function decisions() {
  const l = book.decisions, count = id => l.filter(x => x.in === id).length, nameOf = id => book.chapters.find(c => c.id === id)?.name, box = live("div", "", () => filter, () => {
    const days = new Map(); for (const x of [...l].filter(x => !filter || x.in === filter).sort((a, b) => b.on.localeCompare(a.on))) days.set(x.on.slice(0, 10), [...(days.get(x.on.slice(0, 10)) || []), x]);
    return [el("div", { className: "row filters" }, ...["", ...book.chapters.map(c => c.id).filter(count)].map(id => el("button", { className: "bare", "aria-pressed": String(filter === id), onclick: () => { filter = id; box.refresh(); } }, id ? nameOf(id) : "Todas", el("span", { className: "count" }, String(id ? count(id) : l.length))))),
      ...[...days].map(([day, l]) => el("section", { className: "day" }, el("h2", {}, new Date(`${day}T12:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "long" })), el("div", {}, ...l.map(x => el("article", {}, el("h3", {}, x.what), x.said ? el("blockquote", {}, `“${x.said}”`) : null, el("div", { className: "from" }, x.on.length > 10 ? x.on.slice(11, 16) : "", x.in ? el("button", { className: "bare", onclick: () => turn(x.in) }, nameOf(x.in)) : null))))))];
  });
  return [el("header", { className: "head" }, el("div", {}, sign("Decisões"), el("p", {}, "O que você decidiu, quando, e com as suas palavras."))), box];
}
