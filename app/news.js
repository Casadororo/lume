"use strict";
// "Avisos": what arrived. The button with the bell in both bars, the panel at the right, and the card that shows while the window is in sight.
// What is a notice is decided in src/notices.mjs, and what rings in app/bell.mjs. It uses $, el, fill, icon, note, all, home, at, srcOf, ownHue, goTo and load of shell.js, and settingsOpen of settings.js.

const GLYPHS = { bell: "M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21.5h4", slash: "M4 3.5l16.5 17", check: "M5 12.5l4.5 4.5L19 7.5", done: "M2.5 12.5L7 17l9-10M13 16l1 1 8.5-9.5",
  more: "M5 12h.01M12 12h.01M19 12h.01", moon: "M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1z", close: "M6.5 6.5l11 11M17.5 6.5l-11 11", speech: "M4 5h16v11H10l-5 4v-4H4z" };
// each path may come with a class of its own
function glyph(...paths) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "glyph");
  for (const [d, kind] of paths.map(p => [p].flat())) { const p = document.createElementNS(s.namespaceURI, "path"); p.setAttribute("d", GLYPHS[d]); if (kind) p.setAttribute("class", kind); s.append(p); }
  return s;
}
// the stroke across the bell has a gap of the colour behind it, so it reads at this size
const bellSign = quiet => (quiet ? glyph("bell", ["slash", "gap"], "slash") : glyph("bell"));

const quietUntil = () => (home.bell?.pause > Date.now() ? home.bell.pause : 0);
const hourOf = t => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const untilSays = t => (new Date(t).toDateString() === new Date().toDateString() ? `até às ${hourOf(t)}` : `até amanhã às ${hourOf(t)}`);
const tomorrowAt8 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d.getTime(); };
const dayOf = iso => {
  const d = new Date(iso), now = new Date(), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5);
  if (days <= 0) return "Hoje"; if (days === 1) return "Ontem";
  const s = d.toLocaleDateString("pt-BR", days < 7 ? { weekday: "long" } : { day: "numeric", month: "long", ...(d.getFullYear() !== now.getFullYear() && { year: "numeric" }) }); return s[0].toUpperCase() + s.slice(1);
};

const idOf = x => `${x.key} ${x.n}`, unreadOnes = () => (home.notices || []).filter(x => x.unread);
const pageOfNotice = x => (x.id ? all.find(d => d.project === x.project && d.id === x.id) : null);
const titleOf = x => x.title || pageOfNotice(x)?.title || "Página";
// The picture of a notice: that of its page, the coloured plate of the shelves, or a sign of speech for words of the agent. It is made again only when it becomes another one.
function picture(box, x) {
  const d = pageOfNotice(x), src = x.kind !== "words" && d && srcOf(d), is = x.kind === "words" ? "speech" : src || `plate ${titleOf(x)}`;
  if (box.dataset.is === is) return; box.dataset.is = is;
  if (x.kind === "words") { fill(box, glyph("speech")); return; }
  if (src) { fill(box, el("img", { src, alt: "" })); return; }
  const plate = el("span", { className: "blank" }, ([...titleOf(x).trim()][0] || "?").toUpperCase()); plate.style.setProperty("--own", ownHue(d || x)); fill(box, plate);
}
const openNotice = x => goTo(`${x.project}/${x.id}`);
// Read and seen are one state: a page that is marked here is seen, and the words of the agent are read one by one.
async function markRead(list) {
  const pages = list.filter(x => x.kind !== "words").map(({ project, id, n }) => ({ project, id, n })), words = list.filter(x => x.kind === "words").map(({ project, n }) => ({ project, n }));
  if (pages.length) await app.seenAll(pages); if (words.length) await app.readNotices(words); await load();
}

// ---- the panel ----
// Its parts are made once, and a row stays the same one for as long as its notice is in the list, so what arrives takes no focus and moves nothing.
let newsSide = "unread", newsParts = null, newsFor = null; const newsRows = new Map(), newsDays = new Map(); // newsFor: the notice whose small menu is open
const keepIn = (box, kids) => { const set = new Set(kids); for (const c of [...box.children]) if (!set.has(c)) c.remove(); kids.forEach((k, i) => { if (box.children[i] !== k) box.insertBefore(k, box.children[i] || null); }); };
// a choice that the disk refused holds all the same, until the app ends
const choose = async some => { if (!await app.prefs(some)) note("Não consegui gravar no disco: a escolha vale só até o Lume fechar.", 6000); };
const menuItem = (text, f) => el("button", { onclick: async e => { e.currentTarget.closest("[popover]").hidePopover(); await f(); } }, text);

function parts() {
  if (newsParts) return newsParts;
  const side = (v, ...kids) => el("button", { onclick: () => { newsSide = v; newsParts.list.scrollTop = 0; newsDraw(); } }, ...kids);
  const p = { number: el("span", { className: "count" }), list: el("div", { className: "list" }), says: el("span"), hushSign: el("span"),
    hush: el("button", { className: "bare icon", popovertarget: "news-hush", "aria-haspopup": "true" }, glyph("moon")),
    gear: el("button", { className: "bare icon", title: "Configurações dos avisos", "aria-label": "Configurações dos avisos", onclick: () => { $("#news").hidePopover(); settingsOpen("notices"); } }, icon("gear")),
    markAll: el("button", { className: "bare all", onclick: async () => { await app.seenAll(unreadOnes().filter(x => x.kind !== "words").map(({ project, id, n }) => ({ project, id, n }))); await app.readNotices(); await load(); } }, "Marcar tudo como lido"),
    hushMenu: el("div", { id: "news-hush", className: "pop", popover: "auto", "aria-label": "Silenciar" }), rowMenu: el("div", { id: "news-row", className: "pop", popover: "auto" }) };
  p.unread = side("unread", "Não lidos", p.number); p.every = side("all", "Todos");
  p.turn = el("div", { className: "turn" }, el("div", { className: "sides", role: "group", "aria-label": "Quais avisos" }, p.unread, p.every), p.markAll);
  p.hushed = el("div", { className: "hushed" }, glyph("bell", ["slash", "gap"], "slash"), p.says, el("button", { onclick: () => choose({ pause: 0 }) }, "Voltar a tocar"));
  $("#news").append(el("header", {}, el("h2", {}, "Avisos"), p.hush, p.gear), p.turn, p.hushed, p.list, p.hushMenu, p.rowMenu);
  return newsParts = p;
}

function newsRow(id) {
  const r = { point: el("span", { className: "point", "aria-hidden": "true" }), pic: el("span", { className: "pic" }), go: el("button", { className: "go" }), spoke: el("p", { className: "spoke" }), from: el("span"), muted: el("span", { className: "muted", role: "img", "aria-label": "projeto silenciado", title: "Este projeto está silenciado" }),
    visit: el("button", { className: "link", onclick: async () => { const x = r.x; $("#news").hidePopover(); if (x.unread) await markRead([x]); openNotice(x); } }, "Abrir a página"), whole: el("span", { className: "link whole", "aria-hidden": "true" }),
    mark: el("button", { className: "icon", title: "Marcar como lido", "aria-label": "Marcar como lido", onclick: () => markRead([r.x]) }, glyph("check")),
    more: el("button", { className: "icon", title: "Mais", "aria-label": "Mais", "aria-haspopup": "true", onpointerdown: () => { r.was = parts().rowMenu.matches(":popover-open") && newsFor === id; }, onclick: () => { if (!r.was) rowMenu(id, r); r.was = false; } }, glyph("more")) };
  r.li = el("li", {}, r.point, r.pic, el("div", { className: "body" }, r.go, r.spoke, el("div", { className: "meta" }, r.from, r.muted), el("div", { className: "does" }, r.whole, r.visit)), el("div", { className: "acts" }, r.mark, r.more));
  r.muted.append(glyph("bell", ["slash", "gap"], "slash"));
  r.go.addEventListener("click", () => {
    const x = r.x; if (x.kind !== "words") { $("#news").hidePopover(); openNotice(x); return; }
    if (r.li.classList.contains("open") || r.li.classList.contains("long")) { r.li.classList.toggle("open"); measure(); }
  });
  r.set = x => {
    r.x = x; const words = x.kind === "words"; r.li.classList.toggle("unread", x.unread); r.li.classList.toggle("spoken", words); picture(r.pic, x);
    const is = JSON.stringify([x.title, x.text, x.unread]);
    if (r.is !== is) {
      r.is = is; const unread = x.unread ? el("span", { className: "unseen" }, "Não lido. ") : null;
      if (words) { fill(r.go, el("span", { className: "unseen" }, `${x.unread ? "Não lido. " : ""}Recado de ${x.project}: ${x.text}`)); r.spoke.textContent = x.text; } else fill(r.go, unread, el("strong", {}, titleOf(x)), x.text ? el("span", { className: "text" }, x.text) : null);
    }
    r.spoke.hidden = !words; r.mark.hidden = !x.unread;
    r.from.textContent = [x.project, x.kind === "main" ? "página principal" : "", hourOf(x.at), !words && x.n > 1 ? `versão ${x.n}` : ""].filter(Boolean).join(", ");
    r.muted.hidden = !home.bell.muted.includes(x.project); r.visit.hidden = !words || !pageOfNotice(x);
  };
  return r;
}
// Which words are longer than the two lines that they have: those open whole in place.
function measure() {
  for (const r of newsRows.values()) {
    if (r.x.kind !== "words" || !r.li.isConnected) { r.li.classList.remove("long"); r.whole.textContent = ""; if (r.x.kind !== "words") r.go.removeAttribute("aria-expanded"); continue; }
    const open = r.li.classList.contains("open"), long = open || r.spoke.scrollHeight > r.spoke.clientHeight + 1; r.li.classList.toggle("long", long); r.whole.textContent = long ? (open ? "Recolher" : "Ler tudo") : "";
    if (long) r.go.setAttribute("aria-expanded", String(open)); else r.go.removeAttribute("aria-expanded");
  }
}
// The small menu of one row, beside its button.
function rowMenu(id, r) {
  const m = parts().rowMenu, x = r.x, muted = home.bell.muted.includes(x.project); newsFor = id; m.setAttribute("aria-label", `Aviso de ${x.project}`);
  fill(m, x.unread ? menuItem("Marcar como lido", () => markRead([x])) : null, menuItem(muted ? `Voltar a tocar ${x.project}` : `Silenciar ${x.project}`, () => choose({ muted: muted ? home.bell.muted.filter(p => p !== x.project) : [...home.bell.muted, x.project] })));
  m.showPopover(); const b = r.more.getBoundingClientRect(), below = b.bottom + 4 + m.offsetHeight <= innerHeight - 8;
  m.style.top = `${below ? b.bottom + 4 : b.top - 4 - m.offsetHeight}px`; m.style.left = `${Math.max(8, b.right - m.offsetWidth)}px`; m.querySelector("button").focus({ preventScroll: true });
}

const emptyNews = never => el("div", { className: "none", "data-is": never ? "never" : "read" }, glyph(never ? "bell" : "done"), el("h3", {}, never ? "Nada chegou ainda" : "Tudo lido"),
  el("p", {}, never ? "O que o agente entregar, ou o recado que ele mandar, aparece aqui." : "O que chegar aparece aqui."), never ? null : el("button", { onclick: () => { parts().every.click(); parts().every.focus(); } }, "Ver todos"));

function newsDraw() {
  const p = parts(), notices = home.notices || [], unread = unreadOnes(), until = quietUntil(), box = p.list;
  const says = until ? `Silenciado ${untilSays(until)}` : "Silenciar"; p.hush.title = says; p.hush.setAttribute("aria-label", says); p.hush.classList.toggle("held", !!until);
  p.turn.hidden = !notices.length; p.number.textContent = unread.length || ""; p.number.hidden = !unread.length; p.unread.setAttribute("aria-pressed", String(newsSide === "unread")); p.every.setAttribute("aria-pressed", String(newsSide === "all")); p.markAll.disabled = !unread.length;
  p.hushed.hidden = !until; p.says.textContent = until ? says : "";
  const hushes = JSON.stringify(until); if (p.hushMenu.dataset.is !== hushes) { p.hushMenu.dataset.is = hushes; fill(p.hushMenu, el("p", {}, "Silenciar o som e os cartões"), menuItem("Por 1 hora", () => choose({ pause: Date.now() + 36e5 })), menuItem("Até amanhã às 8h", () => choose({ pause: tomorrowAt8() })), until ? menuItem("Voltar a tocar", () => choose({ pause: 0 })) : null); }
  const list = newsSide === "unread" ? unread : notices;
  // where one is, so that what arrives moves nothing: the first row in sight stays where it is, and the focus with its row
  const before = [...box.querySelectorAll("li")], top = box.getBoundingClientRect().top, anchor = box.scrollTop > 0 && before.find(li => li.getBoundingClientRect().bottom > top + 40), from = anchor && anchor.getBoundingClientRect().top;
  const held = box.contains(document.activeElement) ? document.activeElement : null, heldAt = held ? before.indexOf(held.closest("li")) : -1;
  const days = new Map();
  for (const x of list) {
    const id = idOf(x), day = dayOf(x.at); if (!newsRows.has(id)) newsRows.set(id, newsRow(id)); const r = newsRows.get(id); r.set(x); (days.get(day) || days.set(day, []).get(day)).push(r.li);
  }
  const sections = [...days].map(([day, rows]) => {
    if (!newsDays.has(day)) newsDays.set(day, el("section", { "aria-label": day }, el("h3", {}, day), el("ol")));
    const s = newsDays.get(day); keepIn(s.lastChild, rows); return s;
  });
  if (!list.length) { const never = !notices.length, old = box.querySelector(".none"); keepIn(box, [old?.dataset.is === (never ? "never" : "read") ? old : emptyNews(never)]); } else keepIn(box, sections);
  for (const [id, r] of newsRows) if (!r.li.isConnected) newsRows.delete(id);
  if (held && document.activeElement !== held) {
    if (held.isConnected && held.checkVisibility()) held.focus({ preventScroll: true });
    else { const rows = [...box.querySelectorAll("button.go")]; (rows[Math.min(Math.max(heldAt, 0), rows.length - 1)] || box.querySelector("button") || $("#news")).focus(); }
  }
  if (anchor?.isConnected) box.scrollTop += anchor.getBoundingClientRect().top - from;
  if ($("#news").matches(":popover-open")) measure();
}

// Words of the agent are read when the panel closes, if they stood in it whole and in sight. Until then they are new here, as the number on the bell says.
function readInSight() {
  const b = parts().list.getBoundingClientRect(), l = [...newsRows.values()].filter(r => { if (r.x.kind !== "words" || !r.x.unread || !r.li.isConnected || (r.li.classList.contains("long") && !r.li.classList.contains("open"))) return false; const t = r.spoke.getBoundingClientRect(); return t.height > 0 && t.top >= b.top && t.bottom <= b.bottom + 1; }).map(r => r.x);
  if (l.length) markRead(l);
}
let newsHeld = false;
document.querySelector("#news").addEventListener("beforetoggle", e => {
  if (e.target !== e.currentTarget) return; // its two small menus are popovers too
  if (e.newState === "open") {
    newsSide = unreadOnes().length ? "unread" : "all"; for (const r of newsRows.values()) r.li.classList.remove("open"); clearCards();
    // beside an open page: the page lies over the window, so it gives up the room that the panel takes
    $("#room").classList.toggle("noticing", !!at); newsDraw(); return;
  }
  newsHeld = e.currentTarget.contains(document.activeElement); readInSight();
});
document.querySelector("#news").addEventListener("toggle", e => {
  if (e.target !== e.currentTarget) return;
  if (e.newState === "open") { newsParts.list.scrollTop = 0; measure(); (newsParts.list.querySelector("button.go") || e.currentTarget).focus({ preventScroll: true }); return; }
  $("#room").classList.remove("noticing");
  if (newsHeld && (document.activeElement === document.body || e.currentTarget.contains(document.activeElement))) $(at ? "#bar .belled" : "#top .belled")?.focus();
});
// The arrows walk the rows, or the lines of a small menu. Enter presses, and Esc closes: both are the browser's own.
document.querySelector("#news").addEventListener("keydown", e => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], menu = e.target.closest(".pop");
  if (menu) { if (!step) return; e.preventDefault(); const l = [...menu.querySelectorAll("button")]; l[(l.indexOf(e.target) + step + l.length) % l.length].focus(); return; }
  if (!step && e.key !== "Home" && e.key !== "End") return;
  const rows = [...parts().list.querySelectorAll("button.go")]; if (!rows.length) return; e.preventDefault();
  const i = rows.indexOf(e.target.closest("li")?.querySelector(".go")), to = e.key === "Home" ? rows[0] : e.key === "End" ? rows.at(-1) : i < 0 ? rows[0] : rows[Math.max(0, Math.min(rows.length - 1, i + step))];
  to.focus({ focusVisible: true, preventScroll: true }); to.closest("li").scrollIntoView({ block: "nearest" });
});

// ---- the button in both bars ----
function newsButton() {
  const n = unreadOnes().length, quiet = !!quietUntil(), says = ["Avisos", n ? `${n} não ${n === 1 ? "lido" : "lidos"}` : "", quiet ? "silenciado" : ""].filter(Boolean).join(", ");
  const b = el("button", { className: "bare belled", popovertarget: "news", title: "Avisos", "aria-label": says }, bellSign(quiet), n ? el("span", { className: "count" }, String(n)) : null);
  // the bars are drawn anew, and the keyboard that stood on the bell stays on it
  if (document.activeElement?.matches(".belled")) queueMicrotask(() => { if (b.isConnected && document.activeElement === document.body) b.focus({ preventScroll: true }); });
  return b;
}

// ---- the card ----
// cardTime: how long one stays. It stays while the pointer or the focus is on it, three at most stand at once, and the others are only counted.
let cardTime = 7000, cardsMore = 0; const cards = [];
const cardKey = x => (x.kind === "words" ? idOf(x) : x.key);
function drawCards() {
  if (!cards.length) cardsMore = 0;
  const box = $("#cards"); let more = box.querySelector(".more");
  if (cardsMore) { more ||= el("button", { className: "more", onclick: () => $("#news").showPopover() }); more.textContent = `mais ${cardsMore} ${cardsMore === 1 ? "aviso" : "avisos"}`; }
  keepIn(box, [...(cardsMore ? [more] : []), ...cards.map(c => c.node)]);
}
function dropCard(c) { clearTimeout(c.timer); const i = cards.indexOf(c); if (i < 0) return; cards.splice(i, 1); drawCards(); }
function clearCards() { for (const c of cards) clearTimeout(c.timer); cards.length = 0; drawCards(); }
function holdCard(c, what, on) { c[what] = on; clearTimeout(c.timer); if (!c.over && !c.focus) c.timer = setTimeout(() => dropCard(c), cardTime); }
function addCard(x) {
  const old = cards.find(c => c.key === cardKey(x)); if (old) dropCard(old);
  const c = { key: cardKey(x), x }, words = x.kind === "words", pic = el("span", { className: "pic" }); picture(pic, x);
  c.node = el("article", { className: words ? "arrived spoken" : "arrived", onpointerenter: () => holdCard(c, "over", true), onpointerleave: () => holdCard(c, "over", false), onfocusin: () => holdCard(c, "focus", true), onfocusout: () => holdCard(c, "focus", false) },
    pic, el("div", {}, el("span", { className: "from" }, words ? `Recado de ${x.project}` : x.kind === "main" ? `${x.project}, página principal` : x.project), words ? el("p", {}, x.text) : el("strong", {}, titleOf(x)),
      el("button", { className: "open", onclick: async () => { dropCard(c); if (words && x.id) await markRead([x]); goTo(x.id ? `${x.project}/${x.id}` : x.key); } }, "Abrir")),
    el("button", { className: "bare icon close", title: "Fechar", "aria-label": "Fechar o aviso", onclick: () => dropCard(c) }, glyph("close")));
  cards.push(c); holdCard(c, "over", false);
  // one more than fit: the oldest that nobody holds gives its place
  while (cards.length > 3) { const gone = cards.find(o => !o.over && !o.focus) || cards[0]; cardsMore++; dropCard(gone); }
  drawCards();
}
// Where a page covers the window the card cannot be seen, and the bell of the bar tells. With the panel open, or a box in front, it would only be in the way.
app.on("arrived", async list => {
  await load(); if (at || document.hidden || $("#news").matches(":popover-open") || document.querySelector("dialog[open]")) return;
  const l = list.map(c => home.notices.find(x => x.key === c.key && x.n === c.n)).filter(x => x?.unread); if (!l.length) return;
  for (const x of [...l].reverse()) addCard(x); // the newest at the bottom, by the corner
  $("#heard").textContent = l.length === 1 ? `Novo em ${l[0].project}: ${l[0].title || l[0].text}` : `${l.length} novidades no Lume`;
});

// Called each time the app says how things are.
let pauseEnds;
function newsTake() {
  clearTimeout(pauseEnds); const until = quietUntil();
  // a pause ends by itself, and nothing else changes then
  if (until) pauseEnds = setTimeout(() => { if (at) bar(); else rail(); newsTake(); }, Math.min(until - Date.now() + 50, 2 ** 31 - 1));
  for (const c of [...cards]) { const x = home.notices?.find(x => idOf(x) === idOf(c.x)); if (!x?.unread || at) dropCard(c); else picture(c.node.querySelector(".pic"), x); }
  if ($("#news").matches(":popover-open")) newsDraw();
}
