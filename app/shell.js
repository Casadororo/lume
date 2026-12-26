"use strict";
const $ = q => document.querySelector(q);
// Everything that is shown is put in as text: a title from an agent is never read as HTML.
const el = (name, props = {}, ...kids) => { const e = document.createElement(name); for (const [k, v] of Object.entries(props)) { if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k in e && k !== "list") e[k] = v; else if (v != null && v !== false) e.setAttribute(k, v); } e.append(...kids.filter(k => k != null && k !== false)); return e; };
const fill = (e, ...kids) => e.replaceChildren(...kids.filter(k => k != null && k !== false && k !== ""));
let all = [], said = {}, home = {}, project = "", at = null, picking = false, pick = null, wide = false, page = { back: false };

const when = iso => { const d = new Date(iso), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5), h = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); return days === 0 ? `hoje, ${h}` : days === 1 ? `ontem, ${h}` : `${d.toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}, ${h}`; };
let timer; const note = t => { const n = $("#note"); n.textContent = t; n.hidden = false; clearTimeout(timer); timer = setTimeout(() => { n.hidden = true; }, 3200); };
const unread = p => (said[p] || []).filter(l => !l.read).length;

function rail() {
  const names = [...new Set(all.map(d => d.project))].sort(), news = p => all.filter(d => d.isNew && (!p || d.project === p)).length;
  const row = (p, name) => el("button", { "aria-current": project === p ? "page" : null, onclick: () => { project = p; draw(); $("#home").scrollTop = 0; } }, name, news(p) ? el("span", { className: "count", title: "Ainda não vistas" }, String(news(p))) : null);
  fill($("#rail"), el("h1", {}, "Vitrine"), row("", "Todos"), ...names.map(p => row(p, p)),
    home.folder ? el("div", { className: "foot" }, el("button", { onclick: async () => { await app.rules(); note("Instruções copiadas. Cole no CLAUDE.md do projeto."); } }, "Copiar instruções do agente"), el("button", { title: home.folder, onclick: () => app.show() }, "Abrir a pasta"), el("button", { onclick: () => start(true) }, "Trocar de pasta")) : null);
}

const start = async other => { const t = await app.start(other); if (t) { project = ""; note(t); } load(); };
const welcome = () => el("div", { className: "empty" }, el("h2", {}, "Onde ficam as entregas?"),
  home.lost ? el("p", { className: "lost" }, `A pasta de antes não está mais lá: ${home.lost}`) : null,
  el("p", {}, "Escolha uma pasta. Tudo fica nela: as páginas, as versões e os seus comentários. São arquivos comuns, que você pode copiar ou levar para outro computador."),
  el("div", { className: "row" }, el("button", { className: "act", onclick: () => start(false) }, `${home.exists ? "Abrir" : "Criar em"} ${home.usual}`), el("button", { onclick: () => start(true) }, "Escolher outra pasta")));

function piece(d) {
  const src = d.cover ? `cover/${d.project}/${d.id}/${d.n}` : d.drawn ? `drawn/${d.project}/${d.id}/${d.n}` : null, start = () => (d.open ? enter(d, d.n) : run(d));
  return el("article", { className: "piece" },
    el("button", { className: "pic", onclick: start, "aria-label": `${d.open ? "Abrir" : "Executar"} ${d.title}` }, src ? el("img", { src, alt: "" }) : el("span", { className: "blank" }, d.title)),
    el("h3", {}, d.title), d.text ? el("p", { title: d.text }, d.text) : null,
    el("div", { className: "from" }, d.isNew ? el("b", {}, d.first ? "Nova" : "Mudou") : null, `${d.isNew ? ", " : ""}${project ? "" : `${d.project}, `}${when(d.at)}${d.n > 1 ? `, versão ${d.n}` : ""}`),
    d.run ? el("button", { className: "run act", onclick: () => run(d), title: d.run }, "Executar") : null);
}

function draw() {
  rail(); const mine = all.filter(d => !project || d.project === project), fresh = mine.filter(d => d.isNew).sort((a, b) => b.weight - a.weight || b.at.localeCompare(a.at)), old = mine.filter(d => !d.isNew), wall = $("#home");
  if (!home.folder) { fill(wall, welcome()); return; }
  if (!all.length) { fill(wall, el("div", { className: "empty" }, el("h2", {}, "Nada foi entregue ainda"), el("p", {}, "Clique em “Copiar instruções do agente” e cole no CLAUDE.md do seu projeto. A partir daí, o que o agente entregar aparece aqui sozinho. O comando que ele usa:"), el("code", {}, 'vitrine deliver pasta-da-pagina --title "O que é"'))); return; }
  fill(wall, el("header", {}, el("h2", {}, fresh.length ? "Desde a última vez que você olhou" : "Você já viu tudo"),
      project && unread(project) ? el("button", { onclick: () => copy(project) }, `Copiar comentários (${unread(project)})`) : null,
      fresh.length ? el("button", { className: "bare", onclick: () => app.seenAll(fresh.map(({ project, id, n }) => ({ project, id, n }))) }, "Marcar tudo como visto") : null),
    ...(fresh.length ? [el("div", { className: "wall fresh" }, ...fresh.map(piece))] : []), ...(old.length ? [fresh.length ? el("h2", {}, "Já vistas") : null, el("div", { className: "wall" }, ...old.map(piece))] : []));
}

const run = async d => { const wrong = await app.run({ project: d.project, id: d.id, n: d.n }); note(wrong || `Abrindo ${d.title}`); load(); };
const copy = async p => { const n = await app.copy(p); note(n ? `${n} ${n === 1 ? "comentário copiado" : "comentários copiados"}. Cole no chat do agente.` : "Não há comentário novo para copiar."); };

async function enter(d, n) {
  at = { project: d.project, id: d.id, n }; picking = false; pick = null; page = { back: false };
  document.body.classList.add("in"); $("#room").hidden = false; $("#stage").replaceChildren(); bar(); talk();
  if (!await app.go(at)) { $("#stage").replaceChildren("Esta versão não existe mais."); return; }
  place(); load();
}
async function leave() { at = null; picking = false; await app.leave(); document.body.classList.remove("in"); $("#room").hidden = true; await load(); }

const current = () => all.find(x => at && x.project === at.project && x.id === at.id);
function bar() {
  const d = current(); if (!d) return;
  const last = d.versions.at(-1).n;
  fill($("#bar"), el("button", { onclick: leave }, "Todas as entregas"), el("button", { className: "bare", disabled: !page.back, onclick: () => app.back() }, "Voltar página"), el("button", { className: "bare", onclick: () => { $("#stage").replaceChildren(); app.again(); } }, "Recarregar"),
    el("h2", { title: d.text }, d.versions.find(v => v.n === at.n)?.title || d.title),
    d.versions.length > 1 ? el("select", { "aria-label": "Versão", onchange: e => enter(d, +e.target.value) }, ...[...d.versions].reverse().map(v => el("option", { value: v.n, selected: v.n === at.n }, `Versão ${v.n}${v.n === last ? " (atual)" : ""}, ${when(v.at)}`))) : null,
    el("button", { className: "bare", onclick: () => app.show(at) }, "Abrir a pasta"),
    d.run && at.n === last ? el("button", { className: "act", onclick: () => run(d) }, "Executar") : null,
    el("button", { "aria-pressed": String(!wide), onclick: () => { wide = !wide; $("#room").classList.toggle("wide", wide); bar(); } }, wide ? "Mostrar comentários" : "Esconder comentários"));
}

function talk() {
  const box = $("#talk"), kept = box.querySelector("textarea")?.value || "", l = (said[at.project] || []).filter(x => x.delivery === at.id).reverse();
  const area = el("textarea", { value: kept, placeholder: pick ? "O que você achou deste ponto?" : "O que você achou?", "aria-label": "Comentário", onkeydown: e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save(); } });
  const save = async () => { if (!area.value.trim()) { area.focus(); return; } if (await app.comment(area.value)) { area.value = ""; pick = null; await load(); note("Comentário guardado para o agente"); } };
  fill(box, el("div", { className: "write" }, picking ? el("p", { className: "hint" }, "Clique no ponto da página que você quer comentar. Esc cancela.") : null, pick ? (pick.image ? el("img", { src: pick.image, alt: "O ponto escolhido" }) : el("p", { className: "hint" }, `Ponto escolhido${pick.near ? `: ${pick.near}` : ""}`)) : null, area,
      el("div", { className: "row" }, el("button", { onclick: () => { pick = null; picking = !picking; app.pick(picking); talk(); } }, picking ? "Cancelar" : pick ? "Escolher outro ponto" : "Apontar na página"), el("button", { className: "act", onclick: save }, "Comentar"))),
    l.length ? el("ol", {}, ...l.map(x => el("li", {}, x.kind === "answer" ? el("p", {}, `${x.key}: ${typeof x.value === "string" ? x.value : JSON.stringify(x.value)}`) : el("p", {}, x.text), x.shot ? el("img", { src: `shot/${at.project}/${x.shot}`, alt: "O ponto comentado", loading: "lazy" }) : null,
      el("div", { className: "from" }, `${x.kind === "answer" ? "resposta na página, " : ""}versão ${x.version}, ${x.read ? "lido pelo agente" : "ainda não lido"}`, x.kind === "comment" && !x.read ? el("button", { className: "bare", onclick: async () => { await app.remove(at.project, x.id); load(); } }, "Apagar") : null)))) : el("ol", {}, el("li", { className: "hint" }, "Nenhum comentário nesta entrega. O agente lê o que você escrever aqui quando você pedir no chat.")));
}

const place = () => { if (at) { const { x, y, width, height } = $("#stage").getBoundingClientRect(); app.place({ x, y, width, height }); } };
new ResizeObserver(place).observe($("#stage"));
// Only what changed is drawn again, so a delivery that arrives does not take the words you are writing.
let last = ""; async function load() { const s = await app.all(); const now = JSON.stringify(s) + JSON.stringify(at); if (now === last) return; last = now; all = s.list; said = s.said; home = s; if (at && !home.folder) { leave(); return; } if (project && !all.some(d => d.project === project)) project = ""; if (at) { bar(); const f = document.activeElement?.matches?.("#talk textarea"); talk(); if (f) $("#talk textarea").focus(); } else draw(); }
app.on("changed", load);
app.on("moved", p => { page = p; if (at) bar(); });
app.on("broke", why => { $("#stage").replaceChildren(`A página não abriu: ${why}`); app.place({ x: 0, y: 0, width: 0, height: 0 }); });
app.on("picked", p => { picking = false; pick = p; if (!at) return; if (p && wide) { wide = false; $("#room").classList.remove("wide"); bar(); } talk(); if (p) $("#talk textarea").focus(); });
load();
