// The deliveries: what is new first, then what waits for an answer, then the ones that were seen. A project may have a
// main page beside them (main.js). On a phone the controls lie at the bottom, where the thumb is.
import * as main from "/main.js";
import * as room from "/room.js";
import { $, blank, el, fill, hueOf, icon, image, isKept, letterAll, note, paintWith, sheet, sign, tool, when } from "/look.js";
import { answerTo, call, calls, coverOf, due, keyOf, load, now, owes, ref, waiting } from "/state.js";

let project = "", view = "", shown = "", leaveGate = () => {}, waits = () => false;
// w: () => whether the person chose or wrote something that is not sent yet
export const onLeave = (f, w) => { leaveGate = f; waits = w; };
const names = () => [...new Set(now.list.map(d => d.project))].sort();
const scope = () => project || (names().length === 1 ? names()[0] : "");
const mainNow = () => (scope() ? now.list.find(d => d.main && d.project === scope()) : null);
const pages = () => now.list.filter(d => !d.main && (!scope() || d.project === scope()));
const news = p => now.list.filter(d => !p || d.project === p).reduce((n, d) => n + (d.main ? waiting(d) : calls(d) ? 1 : 0), 0);
function sight() {
  if (!mainNow()) return "pages"; if (!pages().length) return "main";
  return view ||= pages().some(calls) ? "pages" : "main";
}
const badge = (n, what = "Para você ver ou responder") => (n ? el("span", { className: "count", title: what }, String(n)) : null);
const pictureOf = (d, now) => (coverOf(d) ? image(coverOf(d), { now }) : blank(d.title, keyOf(d)));
const paintFor = d => paintWith(d && coverOf(d), d ? { h: hueOf(keyOf(d)), c: .05 } : undefined);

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
  const several = names().length > 1, sides = mainNow() && pages().length, fresh = now.notices.filter(x => x.unread).length;
  const side = (v, name, n) => el("button", { "aria-pressed": String(sight() === v), onclick: () => {
    if (sight() !== v) { view = v; draw(); $("#home").scrollTop = 0; }
  } }, name, badge(n));
  const choose = several ? el("button", { className: "bare where", onclick: projects }, el("span", {}, project || "Todos"),
    project ? null : badge(news("")), icon("down")) : null;
  const both = sides ? el("div", { className: "sides", role: "group", "aria-label": "O que mostrar" },
    side("main", "Principal", waiting(mainNow())), side("pages", "Páginas", pages().filter(calls).length)) : null;
  const bell = el("button", { className: "bare bell", onclick: notices, "aria-label": fresh ? `Avisos, ${fresh} novos` : "Avisos" },
    icon("bell"), el("span", {}, "Avisos"), badge(fresh, "Ainda não vistos"));
  fill($("#top"), el("h1", {}, "Lume"), choose, tool("more", "Este aparelho", about)); fill($("#foot"), both, bell);
}

// ---- what arrived ----
function notices() {
  const lit = new Set(now.notices.filter(x => x.unread).map(x => `${x.key} ${x.n}`));
  const row = x => {
    const d = x.id && now.list.find(d => d.project === x.project && d.id === x.id);
    const kind = { words: "recado de ", main: "página principal de " }[x.kind] || "", v = x.kind !== "words" && x.n > 1 ? `, versão ${x.n}` : "";
    const inside = [el("span", { className: "from" }, lit.has(`${x.key} ${x.n}`) ? el("b", {}, "Novo, ") : null, `${kind}${x.project}, ${when(x.at)}${v}`),
      x.title ? el("strong", {}, x.title) : null, x.text ? el("span", { className: "text" }, x.text) : null];
    return el("li", {}, d ? el("button", { onclick: () => { s.close(); goTo(d); } }, ...inside) : el("div", {}, ...inside));
  };
  const s = sheet("Avisos", now.notices.length ? el("ol", { className: "told" }, ...now.notices.map(row))
    : el("p", { className: "hint" }, "Nada chegou ainda. O que o agente entregar, ou o recado que ele mandar, aparece aqui."));
  if (now.notices.some(x => x.unread && x.kind === "words")) call("read-notices").then(() => load()).catch(() => {});
}
function goTo(d) {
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
  return el("button", { className: "piece", onclick: () => begin(d), "aria-label": `${d.open ? "Abrir" : "Ver"} ${d.title}` },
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
  rail(); const home = $("#home"), top = home.scrollTop;
  if (sight() === "main") { main.draw(mainNow(), { open: goTo, projectOf: () => project }); return; }
  if (main.busy()) note("A página principal saiu da lista. Nada foi salvo, e o que você escreveu está aqui, em “Texto seu guardado”.", 9000);
  main.cover(); home.className = ""; const mine = pages(), lost = main.section(main.gone(draw));
  if (!mine.length) { fill(home, lost, emptyWall()); letterAll(); paintFor(null); return; }
  const fresh = mine.filter(d => d.isNew).sort((a, b) => b.weight - a.weight || b.at.localeCompare(a.at));
  const owed = mine.filter(owes), old = mine.filter(d => !calls(d)), all = [...fresh, ...owed, ...old];
  const d = all.find(x => keyOf(x) === shown) || all[0], rest = l => l.filter(x => x !== d);
  const shelf = (name, l, className, more) => (l.length ? el("section", { className: "shelf" },
    el("header", {}, el("h2", {}, name), more), el("div", { className: `wall ${className}` }, ...l.map(piece))) : null);
  const seen = fresh.length > 1 ? el("button", { className: "bare", onclick: async () => {
    if (await call("seen", { list: fresh.map(ref) })) load().catch(() => {});
  } }, "Marcar tudo como visto") : null;
  fill(home, lost, hero(d), mains(), shelf("Desde a última vez que você olhou", rest(fresh), "rows", seen),
    shelf("Esperando a sua resposta", rest(owed), "rows"), shelf(fresh.length || owed.length ? "Já vistas" : "Todas já vistas", rest(old), "grid"));
  letterAll(); paintFor(d); home.scrollTop = top;
}
export const any = main.any;
// The session ended: the screen is emptied, and what was typed and where one was wait for the same device.
export function put() { main.put(); clear(); }
export function reset() { project = view = shown = ""; main.reset(); main.forget(); clear(); }
function clear() { for (const q of ["#top", "#home", "#foot"]) fill($(q)); }
