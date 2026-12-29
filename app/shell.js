"use strict";
const $ = q => document.querySelector(q);
// Everything that is shown is put in as text: a title from an agent is never read as HTML.
const el = (name, props = {}, ...kids) => { const e = document.createElement(name); for (const [k, v] of Object.entries(props)) { if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k in e && k !== "list") e[k] = v; else if (v != null && v !== false) e.setAttribute(k, v); } e.append(...kids.filter(k => k != null && k !== false)); return e; };
const fill = (e, ...kids) => e.replaceChildren(...kids.filter(k => k != null && k !== false && k !== ""));
let all = [], said = {}, home = {}, project = "", at = null, picking = false, pick = null, wide = false, page = { back: false }, shown = "", view = "", known = 0; // known: the newest version when this one was opened
const ICONS = { bell: "M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21.5h4", gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M19.4 13.5l1.8 1.4-2 3.4-2.1-.9a7.5 7.5 0 0 1-2.4 1.4l-.3 2.2h-4l-.3-2.2a7.5 7.5 0 0 1-2.4-1.4l-2.1.9-2-3.4 1.8-1.4a7.6 7.6 0 0 1 0-3l-1.8-1.4 2-3.4 2.1.9a7.5 7.5 0 0 1 2.4-1.4l.3-2.2h4l.3 2.2a7.5 7.5 0 0 1 2.4 1.4l2.1-.9 2 3.4-1.8 1.4a7.6 7.6 0 0 1 0 3z", left: "M15 5l-7 7 7 7", back: "M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2", again: "M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6", folder: "M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" };
const icon = name => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", ICONS[name]); s.append(p); return s; };
const tool = (name, title, onclick) => el("button", { className: "bare icon", title, "aria-label": title, onclick }, icon(name));

const when = iso => { const d = new Date(iso), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5), h = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); return days === 0 ? `hoje, ${h}` : days === 1 ? `ontem, ${h}` : `${d.toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}, ${h}`; };
let timer; const note = (t, long = 3200) => { const n = $("#note"); n.textContent = t; n.hidePopover(); n.showPopover(); clearTimeout(timer); timer = setTimeout(() => n.hidePopover(), long); }; // over an open panel too
const refused = () => note("Não consegui gravar no disco. O que você escreveu continua aqui: tente de novo.", 9000), erase = async (p, id) => { try { await app.remove(p, id); } catch { note("Não consegui apagar no disco. O comentário continua guardado: tente de novo.", 9000); } load(); };
const remarks = new Kept("remarks"); // the words for a comment, each under the version, and the page of a main page, that they were written beside
const unread = p => (said[p] || []).filter(l => !l.read).length;

const keyOf = d => `${d.project}/${d.id}`, srcOf = d => (d.cover ? `cover/${keyOf(d)}/${d.n}` : d.drawn ? `drawn/${keyOf(d)}/${d.n}` : null);
const ownHue = d => [...keyOf(d)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

// The paint of the wall: the hue the picture has most of, the strongest colours counting for most.
const paints = new Map();
function paintOf(img) {
  const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true }), bins = Array.from({ length: 36 }, () => [0, 0, 0]); c.width = 64; c.height = 36; g.drawImage(img, 0, 0, 64, 36);
  const px = g.getImageData(0, 0, 64, 36).data, line = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; let chroma = 0, w;
  for (let i = 0; i < px.length; i += 4) {
    const [r, y, b] = [line(px[i]), line(px[i + 1]), line(px[i + 2])], l = Math.cbrt(.4122214708 * r + .5363325363 * y + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * y + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * y + .6299787005 * b);
    const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s, bin = bins[Math.floor(((Math.atan2(B, A) * 18 / Math.PI) + 36) % 36)]; w = A * A + B * B; bin[0] += w; bin[1] += A * w; bin[2] += B * w; chroma += Math.sqrt(w);
  }
  const near = i => [0, 1, 2].map(k => bins[(i + 35) % 36][k] + bins[i][k] + bins[(i + 1) % 36][k]), best = bins.map((_, i) => near(i)).sort((a, b) => b[0] - a[0])[0];
  return { h: Math.round((Math.atan2(best[2], best[1]) * 180 / Math.PI + 360) % 360), c: +Math.min(.068, chroma / (64 * 36) * 1.55 + .006).toFixed(3) };
}
const paint = ({ h, c }) => { document.documentElement.style.setProperty("--h", h); document.documentElement.style.setProperty("--c", c); };
async function paintFor(d) {
  const src = d && srcOf(d); if (!src) { paint(d ? { h: ownHue(d), c: .05 } : { h: 190, c: .012 }); return; }
  if (!paints.has(src)) { const i = new Image(); i.src = src; try { await i.decode(); paints.set(src, paintOf(i)); } catch { return; } }
  if (!shown || shown === keyOf(d)) paint(paints.get(src));
}
async function paintWith(src, mine) { if (!paints.has(src)) { const i = new Image(); i.src = src; try { await i.decode(); paints.set(src, paintOf(i)); } catch { return; } } if (mine()) paint(paints.get(src)); }

// The title is lettered to fill its board, as a sign painter does: the lines are cut where the words allow it, each one is made wider or narrower, and only then larger or smaller.
function cuts(words, each, gap) {
  const n = words.length, widest = Math.max(...each), out = [];
  if (n <= 10) for (let mask = 0; mask < 1 << (n - 1); mask++) { const l = [[0]]; for (let i = 1; i < n; i++) { if (mask >> (i - 1) & 1) l.push([]); l.at(-1).push(i); } if (l.length <= 7) out.push(l); }
  else for (let k = 0, all = each.reduce((a, b) => a + b + gap, 0); k < 60; k++) { const cap = widest + (all / 2 - widest) * k / 60, l = [[]]; let w = 0; each.forEach((x, i) => { if (l.at(-1).length && w + gap + x > cap) { l.push([]); w = 0; } w += (w ? gap : 0) + x; l.at(-1).push(i); }); if (l.length <= 9) out.push(l); }
  return out;
}
function letter(h, tall) {
  const words = h.dataset.text.split(/\s+/).filter(Boolean), W = h.clientWidth; if (!W || !words.length) return; if (words.length > 40) { h.style.fontSize = "26px"; return; }
  const probe = el("span"); h.replaceChildren(probe); probe.style.fontSize = "100px";
  const size = t => { probe.textContent = t; return probe.offsetWidth; }, each = words.map(size), gap = size("a a") - size("aa"), top = Math.min(230, W / 3.2);
  let best = null;
  for (const lines of cuts(words, each, gap)) {
    const full = lines.map(l => 100 * W / l.reduce((a, i) => a + each[i] + gap, -gap)), mid = Math.min(top, [...full].sort((a, b) => a - b)[Math.floor((full.length - 1) / 2)] * 1.05);
    const sizes = full.map(f => Math.min(top, mid * 1.45, Math.max(f / 1.18, Math.min(f / .76, mid)))), high = sizes.reduce((a, b) => a + b * .98, 0), least = Math.min(...sizes); if (high > tall) continue;
    // a line that runs on past a colon or a full stop reads badly, and so does one that ends in "de" or "no"
    const past = lines.flatMap(l => l.slice(0, -1)).filter(i => /[:;.!?]$/.test(words[i])).length, hangs = lines.slice(0, -1).filter(l => /^\p{L}{1,3}$/u.test(words[l.at(-1)])).length;
    const good = least * .7 ** past * .93 ** hangs * Math.min(1, 1.25 * least / Math.max(...sizes)); if (!best || good > best.good) best = { good, sizes, lines: lines.map(l => l.map(i => words[i]).join(" ")) };
  }
  if (!best || Math.min(...best.sizes) < 20) { h.replaceChildren(h.dataset.text); h.style.fontSize = "26px"; return; }
  const spans = best.lines.map((l, i) => { const s = el("span", {}, l + (i < best.lines.length - 1 ? " " : "")); s.style.fontSize = `${best.sizes[i]}px`; return s; }); h.style.fontSize = ""; h.replaceChildren(...spans);
  let lo = spans.map(() => 62), hi = spans.map(() => 125);
  for (let i = 0; i < 7; i++) { spans.forEach((s, j) => { s.style.fontStretch = `${(lo[j] + hi[j]) / 2}%`; }); const over = spans.map(s => s.offsetWidth > W); over.forEach((o, j) => { if (o) hi[j] = (lo[j] + hi[j]) / 2; else lo[j] = (lo[j] + hi[j]) / 2; }); }
  spans.forEach((s, j) => { s.style.fontStretch = `${lo[j]}%`; });
}
const sign = text => { const h = el("h2", { className: "sign" }, text); h.dataset.text = text; return h; };
function letterAll() { for (const h of document.querySelectorAll(".sign")) { const label = h.closest(".label"); letter(h, label ? Math.max(64, Math.min(label.clientHeight * .58, label.clientHeight - 126 - Math.min(130, label.querySelector("p")?.scrollHeight || 0))) : 260); } }

function rail() {
  const names = projects(), main = mainNow(), pages = all.filter(d => !d.main && (!scope() || d.project === scope())), news = p => all.filter(d => !p || d.project === p).reduce((n, d) => n + (d.main ? waiting(d) : calls(d) ? 1 : 0), 0);
  const side = (v, name, n, d) => el("button", { "aria-pressed": String(sight() === v), onclick: () => { if (sight() === v) return; if (d && !scope()) project = d.project; view = v; draw(); $("#home").scrollTop = 0; } }, name, typeof n === "number" ? (n ? el("span", { className: "count", title: "Para você ver ou responder" }, String(n)) : null) : n);
  // With all the projects in sight the same buttons stand there, and lead to the project whose page changed last.
  const l = scope() ? [nowNow()].filter(Boolean) : nows(), m = scope() ? [main].filter(Boolean) : all.filter(d => d.main), sides = [l.length && side("now", "Agora", dot(l.find(d => d.later) || l[0]), l[0]), m.length && side("main", "Principal", m.reduce((n, d) => n + waiting(d), 0), m[0]), pages.length && side("pages", "Páginas", pages.filter(calls).length)].filter(Boolean);
  const row = (p, name) => el("button", { "aria-current": project === p ? "page" : null, onclick: () => { project = p; shown = ""; view = ""; draw(); $("#home").scrollTop = 0; } }, name, news(p) ? el("span", { className: "count", title: "Para você ver ou responder" }, String(news(p))) : null);
  const item = (text, f, title) => el("button", { title, onclick: () => { $("#menu").hidePopover(); f(); } }, text);
  fill($("#top"), el("h1", {}, "Lume"), el("nav", { "aria-label": "Projetos" }, ...(names.length > 1 ? [row("", "Todos"), ...names.map(p => row(p, p))] : [])),
    sides.length > 1 ? el("div", { className: "sides", role: "group", "aria-label": "O que mostrar" }, ...sides) : null,
    farSign(),
    newer?.version ? el("button", { className: "bare", onclick: () => $("#update").showModal() }, `Atualizar para a ${newer.version}`) : null,
    home.folder ? el("button", { className: "bare", popovertarget: "news" }, "Avisos", home.notices.some(x => x.unread) ? el("span", { className: "count", title: "Ainda não vistos" }, String(home.notices.filter(x => x.unread).length)) : null) : null,
    home.folder ? el("button", { className: "bare", popovertarget: "menu" }, "Pasta e agente") : null,
    home.folder ? el("div", { id: "menu", popover: "auto" }, item("Copiar instruções do agente", async () => { await app.rules(); note("Instruções copiadas. Cole no CLAUDE.md do projeto."); }), item("Abrir a pasta", () => app.show(), home.folder), item("Trocar de pasta", () => start(true)), item("Acesso de fora", farOpen, "Ver o Lume no celular ou no notebook"), newer ? item("Procurar versão nova", () => { $("#update").showModal(); if (!newer.version) app.update("look"); }, `Você usa a ${newer.have}`) : null) : null); fitTop();
}

// In a narrow window the tabs of the projects have no room: then all of them stand in one field, instead of being cut.
function fitTop() {
  const nav = $("#top nav"); if (!nav || !nav.clientWidth && !nav.childElementCount || nav.scrollWidth <= nav.clientWidth + 1) return;
  nav.replaceWith(el("select", { "aria-label": "Projeto", onchange: e => { project = e.target.value; shown = ""; view = ""; draw(); $("#home").scrollTop = 0; } }, ...[...nav.children].map((b, i) => { const n = b.querySelector(".count")?.textContent, name = b.firstChild.textContent; return el("option", { value: i ? name : "", selected: b.hasAttribute("aria-current") }, n ? `${name} (${n})` : name); })));
}

// What arrived, the newest first, and the sound. The words of the agent are read when this opens; a delivery, when it is looked at.
let lit = new Set();
function news() {
  const id = x => `${x.key} ${x.n}`, box = $("#news"), top = box.querySelector("ol")?.scrollTop || 0, d = x => all.find(d => x.id && d.project === x.project && d.id === x.id);
  const row = x => { const on = x.unread || lit.has(id(x)), inside = [el("div", { className: "from" }, on ? el("b", {}, "Novo, ") : null, `${{ words: "recado de ", main: "página principal de " }[x.kind] || ""}${x.project}, ${when(x.at)}${x.kind !== "words" && x.n > 1 ? `, versão ${x.n}` : ""}`), x.title ? el("strong", {}, x.title) : null, x.text ? el("p", {}, x.text) : null];
    return el("li", {}, d(x) ? el("button", { onclick: () => { box.hidePopover(); goTo(`${x.project}/${x.id}`); } }, ...inside) : el("div", {}, ...inside)); };
  const check = (key, name) => { const i = el("input", { type: "checkbox", checked: home.bell[key], onchange: () => app.prefs({ [key]: i.checked }) }); return el("label", {}, i, name); };
  fill(box, home.notices.length ? el("ol", {}, ...home.notices.map(row)) : el("p", { className: "hint" }, "Nada chegou ainda. O que o agente entregar, ou o recado que ele mandar, aparece aqui."),
    el("div", { className: "how" }, check("sound", "Tocar um som quando chegar algo"), check("boot", `Abrir junto com o ${navigator.platform.startsWith("Win") ? "Windows" : "computador"}`), el("button", { className: "bare", onclick: () => app.trySound() }, "Ouvir o som"),
      el("p", {}, "Fechar a janela não desliga o Lume. Para desligar, clique com o botão direito no ícone ao lado do relógio e escolha Sair.")));
  if (box.querySelector("ol")) box.querySelector("ol").scrollTop = top;
}
$("#news").addEventListener("beforetoggle", e => { if (e.newState !== "open") return; lit = new Set(home.notices.filter(x => x.unread && x.kind === "words").map(x => `${x.key} ${x.n}`)); news(); if (lit.size) app.readNotices(); });

// The newer version. Its box is made once and only its words change, so a step that ends takes no button from under the hand. wants: the person said
// yes while the file was still coming, so it goes in as soon as it is here, unless they closed the box.
let newer = null, wants = false; const WIN = navigator.platform.startsWith("Win"), up = { title: el("h2", { id: "update-title" }), says: el("p", { role: "status" }), bar: el("progress", { max: 100, "aria-label": "Quanto já baixou" }), news: el("ul", { "aria-label": "O que mudou" }),
  auto: el("input", { type: "checkbox", onchange: () => app.prefs({ update: up.auto.checked }) }), page: el("button", { className: "bare", onclick: () => app.release() }, "Ver no GitHub"), later: el("button", { onclick: () => $("#update").close() }), act: el("button", { className: "act", onclick: () => { wants = !!newer.version && newer.step !== "ready"; app.update("go"); update(newer); } }) };
$("#update").append(up.title, up.says, up.bar, up.news, el("label", {}, up.auto, WIN ? "Atualizar sozinho: baixa a versão nova e a instala quando você sai do Lume" : "Baixar a versão nova sozinho. Para instalar, o Ubuntu pede a sua senha"), el("div", { className: "row" }, up.page, up.later, up.act));
$("#update").addEventListener("close", () => { wants = false; });
function update(s) {
  const other = s?.version !== newer?.version || !s !== !newer; newer = s; if (!s) return; if (other && !at) rail(); const { step, version, have } = s, how = `Você usa a ${have}. ${WIN ? "O Lume fecha, atualiza e abre de novo sozinho." : "O Ubuntu pede a sua senha, e o Lume fecha e abre de novo sozinho."} As entregas e os comentários ficam.`;
  if (step === "wrong") wants = false; if (step === "ready" && wants) { wants = false; app.update("go"); }
  up.title.textContent = version ? `Lume ${version}` : "Atualização"; up.says.textContent = { none: `A ${have}, que você usa, é a versão mais nova.`, looking: "Procurando uma versão nova…", there: how, fetching: "Baixando a versão nova…", ready: how, installing: WIN ? "Fechando para atualizar…" : "Digite a sua senha na janela do Ubuntu. O Lume fecha e abre de novo sozinho.", wrong: s.why }[step];
  up.bar.hidden = step !== "fetching"; up.bar.value = s.percent || 0; fill(up.news, ...(s.news || []).map(t => el("li", {}, t))); up.news.hidden = !s.news?.length; up.auto.checked = s.auto; up.page.hidden = !version && step !== "wrong";
  const busy = wants || step === "installing"; up.act.hidden = ["none", "looking"].includes(step); up.act.disabled = busy; up.act.textContent = step === "wrong" ? "Tentar de novo" : busy ? "Atualizando…" : "Atualizar agora"; up.later.disabled = step === "installing"; $("#update").closedBy = step === "installing" ? "none" : "closerequest"; /* the app is about to end: nothing is begun that would be lost */ up.later.textContent = version && !busy && step !== "wrong" ? "Depois" : "Fechar";
}

// Where a notice leads: the page, open; the main page of its project; or, for words alone, the list of notices.
async function goTo(key) {
  await load(); if (key.endsWith("#")) { if (at) await leave(); $("#news").showPopover(); return; }
  const page = nows().find(d => keyOf(d) === key); if (page) { if (at) await leave(); project = scope() === page.project ? project : page.project; view = "now"; draw(); $("#home").scrollTop = 0; return; }
  const d = all.find(d => keyOf(d) === key); if (!d) return; if (project && project !== d.project) project = d.project;
  if (d.open) { if (!d.main) view = "pages"; await enter(d, d.n); return; }
  if (at) await leave(); if (d.main) { project = scope() === d.project ? project : d.project; view = "main"; } else { view = "pages"; shown = d.id && key; } draw(); $("#home").scrollTop = 0;
}

const start = async other => { const t = await app.start(other); if (t) { project = ""; note(t); } load(); };
const welcome = () => el("div", { className: "empty" }, sign("Onde ficam as entregas?"),
  home.lost ? el("p", { className: "lost" }, `A pasta de antes não está mais lá: ${home.lost}`) : null,
  el("p", {}, "Escolha uma pasta. Tudo fica nela: as páginas, as versões e os seus comentários. São arquivos comuns, que você pode copiar ou levar para outro computador."),
  el("div", { className: "row" }, el("button", { className: "act", onclick: () => start(false) }, `${home.exists ? "Abrir" : "Criar em"} ${home.usual}`), el("button", { onclick: () => start(true) }, "Escolher outra pasta")));

const plate = d => { const src = srcOf(d); if (src) return el("img", { src, alt: "" }); const b = el("span", { className: "blank" }, d.title); b.style.setProperty("--own", ownHue(d)); return b; };
const waits = d => (d.waits === 1 ? "1 escolha por salvar" : `${d.waits} escolhas por salvar`);
// Seen, and yet something in it waits for the person: a question without an answer, or a choice that was not saved.
// It leaves the ones that wait when the person marks it as seen, until there is a new version of it or a new choice in it that was not saved.
const owes = d => !d.main && !d.isNew && !!((d.waits && !d.left) || (d.lacks && !d.passed)), calls = d => d.isNew || owes(d);
const left = x => `${[x.waits ? waits(x) : "", x.words ? "texto seu guardado" : ""].filter(Boolean).join(" e ")} na versão ${x.n}`, wayTo = d => (d.older || []).map(x => el("button", { className: "bare", onclick: () => { clearTimeout(resting); enter(d, x.n); } }, `Abrir a versão ${x.n}`));
const due = d => [d.waits ? waits(d) : "", d.lacks && !(d.passed && !d.isNew) ? (d.lacks === 1 ? "falta 1 resposta" : `faltam ${d.lacks} respostas`) : "", ...(d.older || []).map(left)].filter(Boolean).join(", ");
const done = (d, then) => el("button", { className: "bare done", title: "Sai das que esperam a sua resposta, sem responder", "aria-label": `Marcar como visto: ${d.title}`, onclick: async () => { clearTimeout(resting); await app.pass({ project: d.project, id: d.id, n: d.n }, true); await then?.(); } }, "Marcar como visto");
// a picture never starts a program: it brings the delivery to the window, where the button that does so stands
const begin = (d, from) => { if (d.open) return enter(d, d.n, from); put(d); $("#home").scrollTop = 0; document.querySelector(".show .act")?.focus(); };
const fromOf = d => `${project || new Set(all.map(x => x.project)).size < 2 ? "" : `${d.project}, `}${when(d.at)}${d.n > 1 ? `, versão ${d.n}` : ""}`;

// The one in the window. The mouse resting on another one of the shelf, or the arrows, put that one there.
function hero(d) {
  const said = unread(d.project), picture = plate(d);
  return [el("button", { className: "glass", onclick: () => begin(d, picture), "aria-label": `${d.open ? "Abrir" : "Ver"} ${d.title}` }, picture),
    el("div", { className: "label" }, el("div", { className: "from" }, d.isNew ? el("span", { className: "tag" }, d.first ? "Nova" : "Mudou") : null, el("span", {}, fromOf(d)), due(d) ? el("b", {}, due(d)) : null), sign(d.title), d.text ? el("p", {}, d.text) : null,
      el("div", { className: "row" }, d.open ? el("button", { className: "act", onclick: () => begin(d, picture) }, "Abrir") : null, d.run ? el("button", { className: d.open ? null : "act", onclick: () => run(d), title: d.run }, "Executar") : null, said ? el("button", { className: "bare", onclick: () => copy(d.project) }, said === 1 ? "Copiar 1 comentário" : `Copiar ${said} comentários`) : null,
        owes(d) ? done(d) : d.passed && d.lacks ? el("button", { className: "bare", title: "A página volta para as que esperam a sua resposta", onclick: () => app.pass({ project: d.project, id: d.id, n: d.n }, false) }, "Quero responder") : null, ...wayTo(d)))];
}
let resting; const rest = d => { clearTimeout(resting); resting = setTimeout(() => put(d), 160); };
function put(d) {
  if (at || !d || shown === keyOf(d)) return; shown = keyOf(d);
  document.querySelector(".show")?.replaceChildren(...hero(d)); letterAll(); paintFor(d);
  for (const p of document.querySelectorAll(".piece")) { if (p.dataset.key === shown) p.setAttribute("aria-current", "true"); else p.removeAttribute("aria-current"); };
}
function piece(d) {
  const picture = plate(d), e = el("article", { className: "piece", "aria-current": keyOf(d) === shown ? "true" : null, onpointerenter: () => rest(d), onpointerleave: () => clearTimeout(resting) },
    el("button", { className: "pic", onclick: () => { clearTimeout(resting); begin(d, picture); }, onfocus: e => { if (e.target.matches(":focus-visible")) put(d); }, "aria-label": `${d.open ? "Abrir" : "Ver"} ${d.title}` }, picture),
    el("h3", { title: d.title }, d.title), el("div", { className: "from" }, d.isNew ? el("b", {}, d.first ? "Nova, " : "Mudou, ") : null, fromOf(d), due(d) ? el("b", {}, `, ${due(d)}`) : null), owes(d) ? done(d) : null, ...wayTo(d));
  e.dataset.key = keyOf(d); return e;
}

// A project may have a main page beside its deliveries. It is what one sees first, unless a delivery is waiting.
const nows = () => home.nows || [], projects = () => [...new Set([...all, ...nows()].map(d => d.project))].sort();
const scope = () => project || (projects().length === 1 ? projects()[0] : ""), nowNow = () => (scope() ? nows().find(d => d.project === scope()) : null), mainNow = () => (scope() ? all.find(d => d.main && d.project === scope()) : null);
// A question is answered when the last answer under its id was given to the same words: another version may ask something else under it.
const lastTo = (d, id) => (said[d.project] || []).find(l => l.kind === "choice" && l.delivery === d.id && l.key === id), plain = t => String(t ?? "").replace(/\s+/g, " ").trim();
const answerTo = (d, q) => { const l = lastTo(d, q.id); return l && plain(l.question) === plain(q.title) && (!l.value || q.options.some(o => o.id === l.value.pick && plain(o.name) === plain(l.value.name))) ? l : undefined; }, waiting = d => (d.isNew ? 1 : Object.keys(d.marks).length) + d.questions.filter(q => !answerTo(d, q)).length;
function sight() { const pages = all.filter(d => !d.main && (!scope() || d.project === scope())); const l = [nowNow() && "now", mainNow() && "main", pages.length && "pages"].filter(Boolean); if (l.length < 2) return l[0] || "pages"; return l.includes(view) ? view : view = pages.some(calls) ? "pages" : l[0]; }

// What waits in the main pages is counted beside "Todos", and is not in this list: here is the way to it.
const several = (n, one, more) => (n ? `${n} ${n === 1 ? one : more}` : "");
const dot = d => (d.later ? el("span", { className: "dot", role: "img", "aria-label": "mudou", title: "Mudou desde a última vez que você olhou" }) : null);
const agora = nowView({ el, fill, when, book: d => app.book(ref(d)), seen: d => app.saw(ref(d), null), there: () => !at && sight() === "now" && !document.hidden && document.hasFocus(),
  picture: (d, f) => { const i = el("img", { src: `file/${keyOf(d)}/${d.n}/${f.split("/").map(encodeURIComponent).join("/")}`, alt: "" }); return el("button", { className: "zoom", "aria-label": "Ampliar a imagem", onclick: () => enlarge(i.src, "") }, i); },
  paint(d, page) { const f = page.cover || page.parts.flatMap(p => p.items).find(i => i.picture)?.picture; if (page.color) paint(paintOf(solid(page.color))); else if (f && !/\.svg$/i.test(f)) paintWith(`file/${keyOf(d)}/${d.n}/${f.split("/").map(encodeURIComponent).join("/")}`, () => sight() === "now" && nowNow()?.project === d.project); else paint({ h: ownHue(d), c: .05 }); } });
const solid = color => { const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = c.height = 1; g.fillStyle = color; g.fillRect(0, 0, 1, 1); return c; };
const nowRows = () => (scope() || !nows().length ? null : el("div", { className: "nows" }, ...nows().map(d => el("button", { onclick: () => goTo(keyOf(d)) }, el("span", { className: "from" }, `Agora em ${d.project}, ${when(d.at)}`), el("strong", {}, d.title), dot(d)))));
function mains() {
  const l = scope() ? [] : all.filter(d => d.main && waiting(d)); if (!l.length) return null;
  return el("div", { className: "mains" }, ...l.map(d => { const q = d.questions.filter(q => !answerTo(d, q)).length; return el("button", { onclick: () => goTo(keyOf(d)) }, `${d.project}: ${[several(q, "pergunta", "perguntas"), several(waiting(d) - q, "novidade", "novidades")].filter(Boolean).join(" e ")} na página principal`); }));
}
let order = [];
function draw() {
  rail(); const side = home.folder ? sight() : ""; if (side !== "now") agora.leave(); if (side !== "main") leaveMain();
  if (side === "now") { order = []; agora.draw(nowNow()); return; } if (side === "main") { order = []; drawMain(mainNow()); return; }
  const mine = all.filter(d => !d.main && (!project || d.project === project)), fresh = mine.filter(d => d.isNew).sort((a, b) => b.weight - a.weight || b.at.localeCompare(a.at)), owed = mine.filter(owes), old = mine.filter(d => !calls(d)), wall = $("#home");
  if (!home.folder) { fill(wall, welcome()); letterAll(); paintFor(null); return; }
  if (!mine.length) { fill(wall, el("div", { className: "empty" }, sign("Nada foi entregue ainda"), el("p", {}, "No alto da janela, em “Pasta e agente”, copie as instruções do agente e cole no CLAUDE.md do seu projeto. A partir daí, o que o agente entregar aparece aqui sozinho. O comando que ele usa:"), el("code", {}, 'lume deliver pasta-da-pagina --title "O que é"'))); letterAll(); paintFor(null); return; }
  const seen = seenShelf(scope(), old), walk = () => { order = [...fresh, ...owed, ...seen.sight()]; }, every = [...fresh, ...owed, ...old]; walk();
  const d = every.find(x => keyOf(x) === shown) || order[0], several = every.length > 1, back = holdFocus(wall); shown = keyOf(d); // the one in the window may be a folded one
  const shelf = (name, list, className, ...more) => (list.length && several ? el("section", { className: "shelf" }, el("header", {}, el("h2", {}, name), ...more), el("div", { className }, ...list.map(piece))) : null);
  fill(wall, el("section", { className: several ? "show" : "show alone" }, ...hero(d)), nowRows(), mains(),
    shelf("Desde a última vez que você olhou", fresh, "wall fresh", el("button", { className: "bare", onclick: () => app.seenAll(fresh.map(({ project, id, n }) => ({ project, id, n }))) }, "Marcar tudo como visto")), shelf("Esperando a sua resposta", owed, "wall"), several ? seen.draw({ el, card: piece, wall: "wall", title: fresh.length || owed.length ? "Já vistas" : "Todas já vistas", moved: walk }) : null);
  letterAll(); paintFor(d); back();
}
addEventListener("keydown", e => {
  if (at || !home.folder || e.target.matches?.("textarea, select, input") || e.ctrlKey || e.altKey || e.metaKey || document.querySelector("#menu:popover-open, #news:popover-open, dialog[open]")) return; const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!step) return;
  if (sight() === "now") return; if (sight() === "main") { stepChapter(step); return; } const here = order.findIndex(d => keyOf(d) === shown), next = order[(here < 0 ? order.length : here) + step]; /* a folded one in the window stands after the last */ if (!next) return; e.preventDefault(); document.querySelector(`.piece[data-key="${keyOf(next)}"] .pic`)?.focus({ focusVisible: true, preventScroll: true }); put(next);
});
document.fonts.load("800 40px Archivo").then(letterAll); let wideness = 0; addEventListener("resize", () => { cancelAnimationFrame(wideness); wideness = requestAnimationFrame(() => { letterAll(); if (at) fitBar(); else if (!$("#menu:popover-open")) rail(); }); });

// One press at a time: a second one that comes while the first is on its way does nothing.
const once = f => { let going = false; return async (...a) => { if (going) return; going = true; try { return await f(...a); } finally { going = false; } }; };
const run = async d => { const wrong = await app.run({ project: d.project, id: d.id, n: d.n }); note(wrong || `Abrindo ${d.title}`); load(); };
const copy = async p => { const n = await app.copy(p); note(n ? `${n} ${n === 1 ? "comentário copiado" : "comentários copiados"}. Cole no chat do agente.` : "Não há comentário novo para copiar."); };

// Changes what is on the screen while the picture travels from where it was to where it will be.
const still = matchMedia("(prefers-reduced-motion: reduce)");
async function travel(from, change) {
  if (!from || still.matches || !document.startViewTransition) { change(); return; }
  from.classList.add("going"); const t = document.startViewTransition(() => { from.classList.remove("going"); change()?.classList.add("going"); });
  try { await t.finished; } catch { /* it is there all the same */ } document.querySelectorAll(".going").forEach(e => e.classList.remove("going"));
}
const say = text => $("#stage").replaceChildren(el("p", {}, text));

async function enter(d, n, from, open) {
  at = { project: d.project, id: d.id, n, ...(open && { page: open.open, name: open.name }) }; known = d.versions.at(-1).n; picking = false; pick = null; page = { back: false }; if (!d.main) { shown = keyOf(d); paintFor(d); } const mine = at, src = !d.main && n === d.n && srcOf(d);
  const there = travel(from, () => { document.body.classList.add("in"); $("#room").hidden = false; const cover = src ? el("img", { src, alt: "" }) : null; fill($("#stage"), cover); bar(); talk(); return cover; });
  if (!await app.go(at)) { await there; say("Esta versão não existe mais."); return; }
  await there; if (at !== mine) return; place(); await app.reveal(); load();
}
async function leave() {
  stash(); at = null; picking = false; await app.leave(); take(await app.all());
  await travel($("#stage img"), () => { document.body.classList.remove("in"); $("#room").hidden = true; draw(); return sight() === "main" ? null : $("#home").scrollTop > 200 ? document.querySelector(`.piece[data-key="${shown}"] .pic img`) : $(".glass img"); });
}

const current = () => all.find(x => at && x.project === at.project && x.id === at.id);
function bar() {
  const d = current(); if (!d) return;
  const last = d.versions.at(-1).n;
  fill($("#bar"), el("button", { className: "bare home", onclick: leave }, icon("left"), el("span", {}, sight() === "main" ? "Principal" : "Todas as entregas")),
    el("h2", { title: d.main ? d.title : d.text }, at.name || d.versions.find(v => v.n === at.n)?.title || d.title), farSign(),
    last > known && !d.main ? el("button", { className: "came", title: "Abrir. A página que você está lendo só muda quando você clicar", onclick: () => enter(d, last) }, `Chegou a versão ${last}`) : null,
    d.versions.length > 1 && !d.main ? el("select", { "aria-label": "Versão", onchange: e => enter(d, +e.target.value) }, ...[...d.versions].reverse().map(v => el("option", { value: v.n, selected: v.n === at.n }, `Versão ${v.n}${v.n === last ? " (atual)" : ""}, ${when(v.at)}`))) : null,
    page.back ? tool("back", "Voltar à página anterior", () => app.back()) : null, tool("again", "Recarregar a página", () => { $("#stage").replaceChildren(); place(); app.again(); }), tool("folder", "Abrir a pasta desta versão", () => app.show(at)),
    d.run && at.n === last ? el("button", { className: "act", title: d.run, onclick: () => run(d) }, "Executar") : null, at.n === last && owes(d) ? done(d, leave) : null, ...(d.main ? [] : (d.older || []).filter(x => x.n !== at.n)).map(x => el("button", { className: "older", title: `${left(x)}. Abrir`, onclick: () => enter(d, x.n) }, left(x))),
    el("button", { "aria-pressed": String(!wide), onclick: () => { wide = !wide; $("#room").classList.toggle("wide", wide); bar(); } }, wide ? "Mostrar comentários" : "Esconder comentários")); fitBar();
}
// The last button is always within reach, beside those of the window. When the title and the version have given what they can, the way back keeps only its arrow.
function fitBar() { const b = $("#bar"), over = () => b.lastElementChild && b.lastElementChild.getBoundingClientRect().right > b.getBoundingClientRect().right - parseFloat(getComputedStyle(b).paddingRight) + 1; b.classList.remove("tight"); if (over()) b.classList.add("tight"); }

// The choices of one version as one card: what was asked, in the words of the page, and what was chosen.
const called = new Map(), spell = k => { const t = k.split("/").at(-1).replace(/[-_]+/g, " ").trim() || k; return t[0].toUpperCase() + t.slice(1); };
const chosen = (x, by) => x.choice || by?.choice || (x.value === null ? "Nenhuma" : x.value === true ? "Sim" : x.value === false ? "Não" : typeof x.value === "object" ? (Array.isArray(x.value) ? x.value.join(", ") || "Nenhuma" : JSON.stringify(x.value)) : String(x.value));
function choices(l) {
  const n = l[0].version, fresh = l.filter(x => !x.read).length, by = x => called.get(`${at.project}/${at.id}/${n}/${x.key}`);
  return el("li", { className: "picks" }, el("h3", {}, l.length === 1 ? "1 escolha" : `${l.length} escolhas`), el("dl", {}, ...l.map(x => el("div", {}, el("dt", {}, x.question || by(x)?.question || spell(x.key)), el("dd", {}, chosen(x, by(x))), ...(x.text ? [el("dd", { className: "wrote" }, x.text)] : [])))),
    el("div", { className: "from" }, `versão ${n}, ${!fresh ? "lidas pelo agente" : fresh === l.length ? "ainda não lidas" : fresh === 1 ? "1 ainda não lida" : `${fresh} ainda não lidas`}`));
}
// the file that goes along with a comment, when it is not the first page
const spotOf = () => (page.page && page.page !== "index.html" ? `O agente recebe também o nome da página: “${page.page}”` : "");
const besides = () => `${at.project}/${at.id}/${at.n}/${at.page || ""}`, stash = () => { const a = $("#talk textarea"); if (a?.beside && a.value !== (remarks.get(a.beside) || "")) remarks.set(a.beside, a.value); };
function talk() {
  stash(); const box = $("#talk"), key = besides(), here = { project: at.project, id: at.id, n: at.n }, l = (said[at.project] || []).filter(x => x.delivery === at.id && x.kind !== "choice" && !x.piece && (!at.page || x.page?.split(/[?#]/)[0] === at.page.split(/[?#]/)[0])).reverse(), given = new Map(); for (const x of [...l].reverse()) if (x.kind === "answer") given.set(x.version, [...(given.get(x.version) || []), x]);
  // a card stands where the last of its choices was made
  const rows = l.filter(x => { if (x.kind !== "answer") return true; const mine = given.get(x.version); if (mine.shown) return false; return mine.shown = true; });
  const area = el("textarea", { value: remarks.get(key) || "", oninput: () => remarks.set(key, area.value), placeholder: pick ? "O que você achou deste ponto?" : "O que você achou?", "aria-label": "Comentário", onkeydown: e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save(); } });
  const save = once(async () => { if (!area.value.trim()) { area.focus(); return; } if (!fits(area.value)) return; const text = area.value, ok = await app.comment(text, here).catch(() => "refused"); if (ok === "refused") { refused(); return; }
    if (!ok) { note("Esta página não está mais aberta. O que você escreveu continua guardado nela: abra de novo e tente outra vez.", 9000); return; }
    // what was typed while it was on its way stays
    const a = $("#talk textarea"); if (a?.beside === key) { pick = null; if (a.value === text) a.value = ""; stash(); } else if (remarks.get(key) === text) remarks.delete(key); await load(); if (at) talk(); note("Comentário guardado para o agente"); });
  area.beside = key;
  fill(box, el("div", { className: "write" }, picking ? el("p", { className: "hint" }, "Clique no ponto da página que você quer comentar. Esc cancela.") : null, pick ? (pick.image ? el("img", { src: pick.image, alt: "O ponto escolhido" }) : null) : null, pick && (pick.near || !pick.image) ? el("p", { className: "hint" }, `Ponto escolhido${pick.near ? `: “${pick.near}”` : ""}`) : null, area, el("p", { className: "hint", id: "spot" }, spotOf()),
      el("div", { className: "row" }, el("button", { onclick: () => { pick = null; picking = !picking; app.pick(picking); talk(); } }, picking ? "Cancelar" : pick ? "Escolher outro ponto" : "Apontar na página"), el("button", { className: "act", onclick: save }, "Comentar"))),
    home.pending.length ? el("ol", { className: "pending" }, el("li", { className: "picks" }, el("h3", {}, waits({ waits: home.pending.length })), el("dl", {}, ...home.pending.map(x => el("div", { "data-waits": x.id }, el("dt", {}, x.question || spell(x.key)), el("dd", {}, chosen(x)), ...(x.text ? [el("dd", { className: "wrote" }, x.text)] : []), ...(x.asks ? [el("dd", {}, el("button", { className: "bare", onclick: () => app.write(x.id) }, x.text ? "Mudar o texto" : "Escrever"))] : [])))), el("div", { className: "from" }, "O agente só recebe depois que você salvar"))) : null,
    home.left?.length ? el("ol", { className: "pending left" }, el("li", { className: "picks" }, el("h3", {}, "Texto seu guardado"), el("dl", {}, ...home.left.map(x => el("div", {}, el("dt", {}, x.about), el("dd", { className: "wrote" }, x.text), el("dd", {}, el("button", { className: "bare", onclick: () => app.drop(x.slot) }, "Descartar este texto"))))))) : null,
    l.length ? el("ol", {}, ...rows.map(x => (x.kind === "answer" ? choices(given.get(x.version)) : el("li", {}, el("p", {}, x.text), x.shot ? el("img", { src: `shot/${at.project}/${x.shot}`, alt: "O ponto comentado", loading: "lazy" }) : null,
      el("div", { className: "from" }, `versão ${x.version}, ${typeof x.from === "string" ? `do aparelho “${x.from.slice(0, 40)}”, ` : ""}${x.read ? "lido pelo agente" : "ainda não lido"}`, !x.read ? el("button", { className: "bare", onclick: () => erase(at.project, x.id) }, "Apagar") : null))))) : home.pending.length ? null : el("ol", {}, el("li", { className: "hint" }, `Nenhum comentário nesta ${at.page ? "página" : "entrega"}. O agente lê o que você escrever aqui quando você pedir no chat.`)));
  inSight();
}
// Which answers that wait stand in sight here: of the one that the person gave last the strip under the page tells, when it does not.
let rowsAt = "[]"; function inSight() {
  const b = $("#talk").getBoundingClientRect(), top = Math.max(b.top, 0), low = Math.min(b.bottom, innerHeight), l = [...$("#talk").querySelectorAll("[data-waits]")].map(e => { const r = e.getBoundingClientRect(); return [e.dataset.waits, r.height > 0 && r.top >= top && r.bottom <= low]; }), s = JSON.stringify([at && besides(), l]); if (s !== rowsAt) { rowsAt = s; app.beside(l); }
}
$("#talk").addEventListener("scroll", inSight, { capture: true, passive: true }); new ResizeObserver(inSight).observe($("#talk"));

const place = () => { if (at) { const { x, y, width, height } = $("#stage").getBoundingClientRect(); const s = document.documentElement.style; app.place({ x, y, width, height, round: !wide, h: +s.getPropertyValue("--h") || 0, c: +s.getPropertyValue("--c") || 0 }); } };
new ResizeObserver(place).observe($("#stage"));
// Only what changed is drawn again, so a delivery that arrives does not take the words you are writing.
let last = ""; const take = s => { const was = new Set(all.filter(d => d.isNew).map(d => keyOf(d) + d.n)); last = JSON.stringify(s) + JSON.stringify(at); all = s.list; said = s.said; home = s; if ($("#news").matches(":popover-open")) news(); for (const [k] of books) if (!all.some(d => d.main && k.startsWith(`${keyOf(d)}/`))) books.delete(k); if (project && !projects().includes(project)) project = ""; if (!document.hasFocus() && all.some(d => d.isNew && !was.has(keyOf(d) + d.n))) shown = ""; };
let kept = null; // the folder whose words are in the hand
async function load() { const s = await app.all(); if (!s.folder) kept = null; else if (s.folder !== kept) { const h = await app.halves(); kept = s.folder; fill($("#talk")); for (const m of [drafts, picks, remarks]) m.read(h[m.kind]); } if (JSON.stringify(s) + JSON.stringify(at) === last) return; take(s); if (at && !home.folder) { leave(); return; } if (at) { bar(); const f = document.activeElement?.matches?.("#talk textarea"); talk(); if (f) { const back = () => $("#talk textarea")?.focus(); if (document.hasFocus()) back(); else addEventListener("focus", back, { once: true }); } } else draw(); } // taken while the person writes elsewhere, the keyboard would cut an accent from its letter
app.on("changed", load); app.on("update", update); app.update().then(update); app.on("named", ({ place, names }) => { if (!at || place !== `${at.project}/${at.id}/${at.n}`) return; for (const x of names) called.set(`${place}/${x.key}`, x); talk(); }); app.on("sound", () => { new Audio("sound.wav").play().catch(e => console.error("no sound:", e.message)); });
app.on("moved", p => { const had = page.back; page = p; if (at && had !== p.back) bar(); if ($("#spot")) $("#spot").textContent = spotOf(); }); // drawn again only when it changes, or a page that keeps moving would take the button from under the mouse
// A message lies over the buttons of the bar: a click takes it away. A window that nobody sees, because only its button is there, tells when it is opened.
$("#note").addEventListener("click", e => e.currentTarget.hidePopover());
const warn = t => { if (document.hidden) document.addEventListener("visibilitychange", () => warn(t), { once: true }); else note(t, Math.max(9000, t.length * 60)); };
app.on("trouble", warn); app.on("broke", why => { say(why); app.place({ x: 0, y: 0, width: 0, height: 0 }); });
app.on("picked", p => { picking = false; pick = p; if (!at) return; if (p && wide) { wide = false; $("#room").classList.remove("wide"); bar(); } talk(); if (p) $("#talk textarea").focus(); });
load();
