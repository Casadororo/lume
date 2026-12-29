// The deliveries: what is new first, then what waits for an answer, then the ones that were seen. A project may have a
// main page beside them (main.js). On a phone the controls lie at the bottom, where the thumb is.
import * as gate from "/gate.js";
import * as main from "/main.js";
import * as room from "/room.js";
import { $, blank, el, fill, hueOf, icon, image, isKept, letterAll, note, paint, paintOf, paintWith, rested, sheet, sign, tool, when } from "/look.js";
import { answerTo, call, calls, coverOf, due, keyOf, load, now, owes, ref, waiting } from "/state.js";

let project = "", view = "", shown = "", leaveGate = () => {}, waits = () => false;
// w: () => whether the person chose or wrote something that is not sent yet
export const onLeave = (f, w) => { leaveGate = f; waits = w; };
const names = () => [...new Set([...now.list, ...now.nows].map(d => d.project))].sort();
const scope = () => project || (names().length === 1 ? names()[0] : "");
const mainNow = () => (scope() ? now.list.find(d => d.main && d.project === scope()) : null);
const nowNow = () => (scope() ? now.nows.find(d => d.project === scope()) : null);
const pages = () => now.list.filter(d => !d.main && (!scope() || d.project === scope()));
const news = p => now.list.filter(d => !p || d.project === p).reduce((n, d) => n + (d.main ? waiting(d) : calls(d) ? 1 : 0), 0);
function sight() {
  const l = [nowNow() && "now", mainNow() && "main", pages().length && "pages"].filter(Boolean); if (l.length < 2) return l[0] || "pages";
  return l.includes(view) ? view : view = pages().some(calls) ? "pages" : l[0];
}
const badge = (n, what = "Para você ver ou responder") => (n ? el("span", { className: "count", title: what }, String(n)) : null);
const pictureOf = (d, now) => (coverOf(d) ? image(coverOf(d), { now }) : blank(d.title, keyOf(d)));
const paintFor = d => paintWith(d && coverOf(d), d ? { h: hueOf(keyOf(d)), c: .05 } : undefined);

// ---- the page "Agora" of a project: app/now.js, the same as at the PC ----
const dot = d => (d.later ? el("span", { className: "dot", role: "img", "aria-label": "mudou" }) : null);
const fileOf = (d, f) => `/api/file/${keyOf(d)}/${d.n}/${f.split("/").map(encodeURIComponent).join("/")}`;
const solid = color => { const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = c.height = 1; g.fillStyle = color; g.fillRect(0, 0, 1, 1); return c; };
const agora = globalThis.nowView({ el, fill, when, rested, book: d => gate.api("GET", `/api/book/${keyOf(d)}/${d.n}`), picture: (d, f) => image(fileOf(d, f)),
  seen: d => call("saw", { ...ref(d), ids: null }), there: () => !document.hidden && !room.isOpen() && sight() === "now", lost: () => note("A página Agora não chegou. Tente de novo."),
  paint(d, page) {
    const f = page.cover || page.parts.flatMap(p => p.items).find(i => i.picture)?.picture, own = { h: hueOf(keyOf(d)), c: .05 };
    if (page.color) { paintWith("", paintOf(solid(page.color))); return; } paintWith(f && !/\.svg$/i.test(f) ? fileOf(d, f) : "", own);
  } });
const nowRows = () => (scope() || !now.nows.length ? null : el("div", { className: "nows" }, ...now.nows.map(d => el("button", { onclick: () => toNow(d) },
  el("span", { className: "from" }, `Agora em ${d.project}, ${when(d.at)}`), el("strong", {}, d.title), dot(d)))));
function toNow(d) { project = scope() === d.project ? project : d.project; view = "now"; draw(); $("#home").scrollTop = 0; }

// ---- where one is ----
function turn(p) { project = p; view = ""; shown = ""; main.reset(); draw(); $("#home").scrollTop = 0; } // what was being written stays with its page
function projects() {
  const row = (p, name) => el("button", { "aria-current": project === p ? "true" : null, onclick: () => { s.close(); turn(p); } },
    el("b", {}, name), badge(news(p)));
  const s = sheet("Projetos", el("div", { className: "choose wide" }, row("", "Todos os projetos"), ...names().map(p => row(p, p))));
}
function about() {
  const can = now.can.has("say") ? "olhar, comentar e responder" : "só olhar";
  const s = sheet(now.device || "Este aparelho", el("p", { className: "about" }, `Daqui você pode ${can}. O resto só se faz no PC.`),
    el("div", { className: "choose" }, el("button", { onclick: () => { if (waits()) sure(); else { s.close(); leaveGate(true); } } }, el("b", {}, "Sair"),
      el("span", {}, "Para voltar, o aparelho confirma de novo que é você"))));
}
// what waits is kept by this browser, or goes with the session that the person ends: that is theirs to say. When nothing can be kept it is only told
function sure() {
  const go = keep => () => { s.close(); leaveGate(keep); }, can = isKept();
  const s = sheet("Sair agora?", el("p", { className: "about" }, `Há escolhas ou textos que você ainda não enviou, ou que não sei se chegaram. Eles estão só neste aparelho${can ? "." : ", e se você sair agora tudo isso se perde."}`),
    el("div", { className: "choose" }, el("button", { onclick: () => s.close() }, el("b", {}, "Ficar")),
      can ? el("button", { onclick: go(true) }, el("b", {}, "Sair e deixar guardado"), el("span", {}, "Fica neste navegador por até sete dias e volta quando você entrar de novo. Quem abrir os dados dele, com o aparelho desbloqueado, consegue ler")) : null,
      el("button", { onclick: go(false) }, el("b", {}, can ? "Sair e jogar fora" : "Sair e perder"))));
}
function rail() {
  const several = names().length > 1, fresh = now.notices.filter(x => x.unread).length;
  const side = (v, name, n, d) => el("button", { "aria-pressed": String(sight() === v), onclick: () => {
    if (sight() !== v) { if (d && !scope()) project = d.project; view = v; draw(); $("#home").scrollTop = 0; }
  } }, name, typeof n === "number" ? badge(n) : n);
  const choose = several ? el("button", { className: "bare where", onclick: projects }, el("span", {}, project || "Todos"),
    project ? null : badge(news("")), icon("down")) : null;
  // With all the projects in sight the same buttons stand there, and lead to the project whose page changed last.
  const l = scope() ? [nowNow()].filter(Boolean) : now.nows, m = scope() ? [mainNow()].filter(Boolean) : now.list.filter(d => d.main);
  const sides = [l.length && side("now", "Agora", dot(l.find(d => d.later) || l[0]), l[0]), m.length && side("main", "Principal", m.reduce((n, d) => n + waiting(d), 0), m[0]), pages().length && side("pages", "Páginas", pages().filter(calls).length)].filter(Boolean);
  const both = sides.length > 1 ? el("div", { className: "sides", role: "group", "aria-label": "O que mostrar" }, sides) : null;
  const bell = el("button", { className: "bare bell", onclick: notices, "aria-label": fresh ? `Avisos, ${fresh} novos` : "Avisos" },
    icon("bell"), el("span", {}, "Avisos"), badge(fresh, "Ainda não vistos"));
  fill($("#top"), el("h1", {}, "Lume"), choose, tool("more", "Este aparelho", about)); fill($("#foot"), both, bell);
}

// ---- what arrived ----
// The same days, sides and rows as the window at the PC (app/news.js). There is no pause here: the phone makes no sound.
let retell = null; // draws the notices again while their sheet is open
const dayOf = iso => {
  const d = new Date(iso), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5);
  if (days <= 0) return "Hoje"; if (days === 1) return "Ontem";
  const t = d.toLocaleDateString("pt-BR", days < 7 ? { weekday: "long" } : { day: "numeric", month: "long", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) }); return t[0].toUpperCase() + t.slice(1);
};
const newWords = () => now.notices.some(x => x.unread && x.kind === "words");
// Read and seen are one state. These are the calls that any device has: what was seen, and that the words were read.
async function readAll() {
  const list = now.notices.filter(x => x.unread && x.kind !== "words").map(x => now.list.find(d => d.project === x.project && d.id === x.id)).filter(Boolean).slice(0, 500).map(ref);
  if (list.length && !await call("seen", { list })) return; if (newWords() && !await call("read-notices")) return;
  await load().catch(() => {});
}
function notices() {
  let side = now.notices.some(x => x.unread) ? "unread" : "all"; const open = new Set(), box = el("div", { className: "told" }), s = sheet("Avisos", box);
  const row = x => {
    const d = x.id && [...now.list, ...now.nows].find(d => d.project === x.project && d.id === x.id), words = x.kind === "words", id = `${x.key} ${x.n}`, title = x.title || d?.title || "Página";
    const pic = words ? el("span", { className: "pic speech" }, icon("say")) : el("span", { className: "pic" }, d && coverOf(d) ? image(coverOf(d), { now: true }) : blank([...title.trim()][0]?.toUpperCase() || "?", keyOf(x)));
    const from = [x.project, x.kind === "main" ? "página principal" : "", new Date(x.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }), !words && x.n > 1 ? `versão ${x.n}` : ""].filter(Boolean).join(", ");
    const spoke = words ? el("span", { className: "spoke" }, x.text) : null, turnWhole = () => { if (!open.delete(id)) open.add(id); retell(); };
    const whole = el("button", { className: "whole", hidden: true, "aria-expanded": String(open.has(id)), onclick: turnWhole }), does = words ? el("div", { className: "does" }, whole, d ? el("button", { onclick: () => { s.close(); goTo(d); } }, "Abrir a página") : null) : null;
    const li = el("li", { className: [x.unread ? "unread" : "", words ? "spoken" : "", open.has(id) ? "open" : ""].join(" ").trim() },
      el("button", { className: "notice", onclick: () => {
        if (!words) { if (d) { s.close(); goTo(d); } return; }
        if (!whole.hidden) turnWhole();
      } }, el("span", { className: "point" }), pic, el("span", { className: "told-say" }, x.unread ? el("span", { className: "unseen" }, "Não lido. ") : null,
        words ? [el("span", { className: "unseen" }, `Recado de ${x.project}: `), spoke] : [el("strong", {}, title), x.text ? el("span", { className: "text" }, x.text) : null],
        el("span", { className: "from" }, from))), does);
    const measure = () => { if (!words) return; whole.textContent = open.has(id) ? "Recolher" : spoke.scrollHeight > spoke.clientHeight + 1 ? "Ler tudo" : ""; whole.hidden = !whole.textContent; does.hidden = whole.hidden && !d; };
    return { li, measure };
  };
  const turn = (v, ...kids) => el("button", { "aria-pressed": String(side === v), onclick: () => { side = v; retell(); } }, ...kids);
  retell = () => {
    const scroller = s.querySelector(".in"), top = scroller.scrollTop, fresh = now.notices.filter(x => x.unread).length, list = side === "unread" ? now.notices.filter(x => x.unread) : now.notices;
    const days = new Map(), rows = list.map(x => { const r = row(x), day = dayOf(x.at); (days.get(day) || days.set(day, []).get(day)).push(r.li); return r; });
    fill(box, now.notices.length ? el("div", { className: "turn" }, el("div", { className: "sides", role: "group", "aria-label": "Quais avisos" }, turn("unread", "Não lidos", badge(fresh, "Ainda não vistos")), turn("all", "Todos")),
      el("button", { className: "bare", disabled: !fresh, onclick: readAll }, "Marcar tudo como lido")) : null,
      list.length ? [...days].map(([day, l]) => el("section", { "aria-label": day }, el("h3", {}, day), el("ol", {}, l)))
        : el("div", { className: "none" }, el("h3", {}, now.notices.length ? "Tudo lido" : "Nada chegou ainda"), el("p", { className: "hint" }, now.notices.length ? "O que chegar aparece aqui." : "O que o agente entregar, ou o recado que ele mandar, aparece aqui.")));
    for (const r of rows) r.measure(); scroller.scrollTop = top;
  };
  retell(); s.querySelector(".in").scrollTop = 0;
  // the words of the agent were in front of the person: they are read once the sheet closes
  // told without a word when it fails: the sheet also closes by itself, when the PC stops answering
  s.addEventListener("close", () => { retell = null; if (newWords()) gate.api("POST", "/api/read-notices", {}).then(load).catch(() => {}); }, { once: true });
}
function goTo(d) {
  if (now.nows.includes(d)) { toNow(d); return; }
  if (project && project !== d.project) project = d.project;
  if (d.main) { project = scope() === d.project ? project : d.project; view = "main"; draw(); $("#home").scrollTop = 0; return; }
  if (d.open) room.enter(d); else { view = "pages"; shown = keyOf(d); draw(); $("#home").scrollTop = 0; }
}

// ---- the list ----
const fromOf = d => `${project || names().length < 2 ? "" : `${d.project}, `}${when(d.at)}${d.n > 1 ? `, versão ${d.n}` : ""}`;
const begin = d => { shown = keyOf(d); if (d.open) room.enter(d); else { draw(); $("#home").scrollTop = 0; } };
const only = "Esta entrega é um programa. Ele só abre no PC.";
const old = d => room.waiting(d).filter(x => x.n !== d.n), left = d => room.waiting(d).map(x => room.left(x, x.n === d.n)), upper = t => t[0].toUpperCase() + t.slice(1);
function hero(d) {
  return el("section", { className: "show" },
    el("button", { className: "glass", disabled: !d.open, onclick: () => begin(d), "aria-label": `Abrir ${d.title}` }, pictureOf(d, true)),
    el("div", { className: "label" },
      el("div", { className: "from" }, d.isNew ? el("span", { className: "tag" }, d.first ? "Nova" : "Mudou") : null,
        el("span", {}, fromOf(d)), due(d) ? el("b", {}, due(d)) : null),
      sign(d.title), d.text ? el("p", {}, d.text) : null, d.open ? null : el("p", { className: "hint" }, only), left(d).length ? el("p", { className: "hint" }, `${upper(left(d).join(", "))}.`) : null,
      d.open ? el("div", { className: "row" }, el("button", { className: "act big", onclick: () => begin(d) }, "Abrir"),
        old(d).map(x => el("button", { onclick: () => room.enter(d, x.n) }, `Abrir a versão ${x.n}`))) : null));
}
function piece(d) {
  return el("button", { className: "piece", "data-key": keyOf(d), onclick: () => begin(d), "aria-label": `${d.open ? "Abrir" : "Ver"} ${d.title}` },
    el("span", { className: "pic" }, pictureOf(d)), el("span", { className: "say" }, el("strong", {}, d.title),
      el("span", { className: "from" }, d.isNew ? el("b", {}, d.first ? "Nova, " : "Mudou, ") : null, fromOf(d),
        due(d) ? el("b", {}, `, ${due(d)}`) : null, left(d).map(t => el("b", {}, `, ${t}`)), d.open ? null : ", só no PC")));
}
const emptyWall = () => now.shut ? el("div", { className: "empty" }, sign("A pasta das entregas não abre"),
  el("p", {}, "O PC respondeu, mas não consegue ler a pasta onde ficam as entregas: ela pode ter mudado de lugar, ou o disco dela não está ligado. Isso se resolve no Lume do PC.")) : el("div", { className: "empty" }, sign("Nada foi entregue ainda"),
  el("p", {}, "Quando o seu agente entregar uma página, ela aparece aqui sozinha."));

// What waits in the main pages is counted beside "Todos", and is not in this list: here is the way to it.
const several = (n, one, more) => (n ? `${n} ${n === 1 ? one : more}` : "");
function mains() {
  const l = scope() ? [] : now.list.filter(d => d.main && waiting(d)); if (!l.length) return null;
  return el("div", { className: "mains" }, ...l.map(d => { const q = d.questions.filter(q => !answerTo(d, q)).length; return el("button", { onclick: () => goTo(d) }, el("span", {}, `${d.project}: ${[several(q, "pergunta", "perguntas"), several(waiting(d) - q, "novidade", "novidades")].filter(Boolean).join(" e ")} na página principal`), icon("down")); }));
}
export function draw() {
  if (!now.read) return; if (!project && names().length > 1 && main.busy()) project = main.where(); // a second project came: this one stays in sight
  if (project && !names().includes(project)) project = "";
  retell?.(); rail(); const home = $("#home"), top = home.scrollTop; if (sight() === "now" && main.busy() && !mainNow() && pages().length) view = "pages"; // what was begun in a main page that is gone stands there
  if (sight() === "now") { main.cover(); agora.draw(nowNow()); return; } agora.leave();
  if (sight() === "main") { main.draw(mainNow(), { open: goTo, projectOf: () => project }); return; }
  if (main.busy()) note("A página principal saiu da lista. Nada foi salvo, e o que você escreveu está aqui, em “Texto seu guardado”.", 9000);
  main.cover(); home.className = ""; const mine = pages(), lost = main.section(main.gone(draw));
  if (!mine.length) { fill(home, lost, emptyWall()); letterAll(); paintFor(null); return; }
  const fresh = mine.filter(d => d.isNew).sort((a, b) => b.weight - a.weight || b.at.localeCompare(a.at));
  const owed = mine.filter(owes), old = mine.filter(d => !calls(d)), all = [...fresh, ...owed, ...old];
  // the one in the window is in no row, and may be an old one: without one chosen, the newest stands there
  const d = all.find(x => keyOf(x) === shown) || fresh[0] || owed[0] || old.reduce((a, b) => (a && a.at >= b.at ? a : b), null), rest = l => l.filter(x => x !== d), back = globalThis.holdFocus(home);
  const shelf = (name, l, className, more) => (l.length ? el("section", { className: "shelf" },
    el("header", {}, el("h2", {}, name), more), el("div", { className: `wall ${className}` }, ...l.map(piece))) : null);
  const seen = fresh.length > 1 ? el("button", { className: "bare", onclick: async () => {
    if (await call("seen", { list: fresh.map(ref) })) load().catch(() => {});
  } }, "Marcar tudo como visto") : null;
  fill(home, lost, nowRows(), hero(d), mains(), shelf("Desde a última vez que você olhou", rest(fresh), "rows", seen),
    shelf("Esperando a sua resposta", rest(owed), "rows"), globalThis.seenShelf(project, rest(old), scope()).draw({ el, card: piece, wall: "wall grid", title: fresh.length || owed.length ? "Já vistas" : "Todas já vistas" }));
  letterAll(); paintFor(d); home.scrollTop = top; back();
}
export const any = main.any;
// The session ended: the screen is emptied, and what was typed and where one was wait for the same device.
export function put() { main.put(); agora.forget(); clear(); }
export function reset() { project = view = shown = ""; globalThis.seenShelf.forget(); main.reset(); main.forget(); agora.forget(); clear(); }
function clear() { for (const q of ["#top", "#home", "#foot"]) fill($(q)); }
