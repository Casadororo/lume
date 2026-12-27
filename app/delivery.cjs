// Runs beside the page of a delivery. The page gets lume.answer(key, value), lume.answers() and lume.watch(f), and the marks of whatever
// carries data-lume. An answer waits in the app, marked in the page, until the person saves it or puts it back.
const { contextBridge, ipcRenderer, webFrame } = require("electron");
let { answers = {}, texts = {} } = ipcRenderer.sendSync("answers") || {}, last = null, pressed = -1e9; const watchers = [];

const clean = (s, n = 160) => String(s || "").trim().replace(/\s+/g, " ").slice(0, n);
const near = el => { for (let e = el, i = 0; e && i < 4; e = e.parentElement, i++) { const t = clean(e.getAttribute?.("aria-label") || e.getAttribute?.("alt") || e.innerText, 120); if (t) return t; } return ""; };

// ---- what was asked and what was chosen, in the words of the page ----
const HEADS = "legend,h1,h2,h3,h4,h5,h6,dt,summary,[data-question]", TYPED = "select,textarea,input:not([type=radio],[type=checkbox],[type=button],[type=submit])";
function questionOf(el) {
  if (el.matches?.(TYPED)) { const own = clean(el.getAttribute("aria-label") || el.labels?.[0]?.innerText); if (own) return own; }
  for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
    if (e !== el && e.matches("fieldset,form,section,article,[role=group],[role=radiogroup],[data-lume]")) { const by = e.getAttribute("aria-labelledby"), name = clean(e.getAttribute("aria-label") || (by && document.getElementById(by)?.innerText)); if (name) return name; }
    const before = [...e.querySelectorAll(HEADS)].filter(h => !h.contains(el) && (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)).at(-1); if (before) return clean(before.dataset.question || before.innerText);
  }
  return "";
}
function choiceOf(el) {
  if (el.matches?.("select")) return clean([...el.selectedOptions].map(o => o.text).join(", ")); if (el.matches?.(TYPED)) return ""; if (el.matches?.("input")) return clean(el.labels?.[0]?.innerText || el.getAttribute("aria-label"));
  return near(el.closest?.("button,label,a,[role=button],[role=radio],[role=option],[data-value],[data-v]") || el);
}

// Many pages carry the key in an attribute of the group, and the value in one of the button.
const plain = v => ["string", "number"].includes(typeof v);
function spot(key, value) {
  const short = key.split("/").at(-1), g = [key, short].flatMap(k => ["data-lume", "data-key", "data-id", "id", "name"].map(a => `[${a}="${CSS.escape(k)}"]`)).map(q => document.querySelector(q)).find(Boolean); if (!g) return null;
  return { g, b: (plain(value) && [...g.querySelectorAll("button,label,option,input,a,[data-value],[data-v]")].find(e => [...e.attributes].some(a => a.value === String(value)) || clean(e.innerText) === String(value))) || null };
}
const named = (key, value) => { const s = spot(key, value); return s && { question: questionOf(s.b || s.g.querySelector("button,input,select,textarea,[data-value]") || s.g), choice: s.b ? choiceOf(s.b) : "" }; };

// ---- a choice that asks for words: "good, but change something". While it is the chosen one, a field to write in stands under it. ----
// The page says so with data-text on the choice (what it holds is the hint in the field). In a page that does not, the words of the choice tell.
const ASKS = /\b(i(['’]ll| will)? (write|say|explain|tell)|write (it|why|what|below)|something (else|different)|(change|fix) something|but (change|fix)|(eu )?(escrevo|escrever|explico|explicar)|outra coisa|algo diferente|(mudar?|mude|ajustar?|trocar?) (algo|alguma coisa|uma coisa)|mas (mud|ajust|troc)[a-z]+)\b|^(other|outr[oa])\W*$/i;
const OWN = "textarea,input[type=text],input:not([type]),[contenteditable]", fields = new Map(), typed = new Map(); let sheet;
const slotOf = (key, v) => `${key}\n${v}`, learn = () => { typed.clear(); for (const [k, t] of Object.entries(texts)) for (const v of [answers[k]].flat()) typed.set(slotOf(k, v), t); for (const f of fields.values()) f.slot = null; };
function asks(key, value) {
  for (const v of [value].flat()) {
    const s = plain(v) && spot(key, v); if (!s?.b) continue; const own = s.b.closest("[data-text]"); if (own && s.g.contains(own)) return { ...s, v, hint: clean(own.dataset.text) };
    if (ASKS.test(choiceOf(s.b)) && !s.g.querySelector(OWN) && !s.g.nextElementSibling?.matches(OWN)) return { ...s, v, hint: "" };
  }
  return null;
}
function make(key) {
  if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync("textarea { all: unset; display: block; box-sizing: border-box; width: 100%; min-height: 76px; max-height: 320px; padding: 11px 13px; border: 1.5px solid; border-radius: 4px; font: inherit; line-height: 1.45; text-align: left; white-space: pre-wrap; overflow-wrap: anywhere; overflow-y: auto; cursor: text; field-sizing: content; } textarea::placeholder { color: inherit; opacity: .62; } textarea:focus { outline: 2px solid; outline-offset: 1px; }"); }
  const host = document.createElement("lume-text"), root = host.attachShadow({ mode: "closed" }), area = document.createElement("textarea"), f = { host, area, slot: null }; root.adoptedStyleSheets = [sheet]; root.append(area); area.maxLength = 4000;
  host.style.cssText = "display:block;grid-column:1/-1;width:100%;margin:10px 0 0;font-weight:400;font-size:max(16px,1em);scroll-margin:24px 0 120px";
  area.addEventListener("input", () => { typed.set(f.slot, area.value); ipcRenderer.send("text", key, area.value); });
  for (const t of ["keydown", "keyup", "keypress", "input", "click", "pointerdown", "mousedown", "paste"]) host.addEventListener(t, e => e.stopPropagation()); // the page has keys of its own
  fields.set(key, f); return f;
}
// Puts the field where it belongs, or takes it away. Gives what is written in it.
function field(key, focus) {
  const v = answers[key], a = v == null ? null : asks(key, v); let f = fields.get(key); if (!a) { f?.host.remove(); return ""; } f ||= make(key);
  if (f.slot !== slotOf(key, a.v)) { f.slot = slotOf(key, a.v); f.area.value = typed.get(f.slot) || ""; }
  f.area.placeholder = a.hint || "Escreva aqui o que você quer"; f.area.setAttribute("aria-label", f.area.placeholder);
  const inside = !a.g.matches("input,select,textarea") && /^(block|flow-root|grid)$/.test(getComputedStyle(a.g).display); if (inside ? f.host.parentElement !== a.g : f.host.previousElementSibling !== a.g) if (inside) a.g.append(f.host); else a.g.after(f.host);
  if (focus) { f.area.focus(); f.host.scrollIntoView({ block: "nearest" }); } return f.area.value.trim();
}

// A page that does not show again what was chosen in it: the app does, with a line around the choice, until the page marks it by itself.
function outline(key) {
  const g = document.querySelector(`[data-lume="${CSS.escape(key)}"]`) ? null : spot(key, answers[key]); if (!g) return; for (const e of g.g.querySelectorAll("[data-lume-on]")) e.removeAttribute("data-lume-on");
  const b = g.b, like = e => `${e.className}|${e.getAttribute("style") || ""}`, rest = b ? [...b.parentElement.children].filter(e => e !== b && e.localName === b.localName) : [];
  if (b && !b.matches("input,option") && !b.matches("[aria-pressed=true],[aria-checked=true],[aria-selected=true]") && !b.querySelector("input:checked") && rest.length && rest.every(e => like(e) === like(b))) b.setAttribute("data-lume-on", "");
}
// The questions that stand in the page, for the app to know which of them wait for an answer.
let told = ""; const tellAsks = () => { const l = [...document.querySelectorAll("[data-lume],[data-key]")].filter(g => g.dataset.lume || g.querySelectorAll("button,input,[data-value],[data-v]").length > 1).map(g => g.dataset.lume || g.dataset.key), s = l.join("\n"); if (l.length && s !== told) { told = s; ipcRenderer.send("asks", [...new Set(l)]); } };
const dress = () => { for (const key of Object.keys(answers)) { outline(key); field(key); } };

// A page may keep its choices in localStorage by itself. What stood there before the click is kept with the answer, so it can be put back.
const kept = () => { try { if (localStorage.length > 200) return null; const all = { ...localStorage }; return Object.values(all).reduce((n, v) => n + v.length, 0) > 2e5 ? null : all; } catch { return null; } };
const changed = before => { const now = before && kept(), was = {}; if (now) for (const k of new Set([...Object.keys(before), ...Object.keys(now)])) if (before[k] !== now[k]) was[k] = before[k] ?? null; return was; };
const touch = e => { if (e.type !== "keydown" || /^(Enter| |Arrow.*)$/.test(e.key)) last = { el: e.target, at: performance.now(), before: kept() }; if (e.type === "pointerdown") pressed = performance.now(); };
for (const type of ["pointerdown", "keydown", "focusin"]) addEventListener(type, touch, true);
addEventListener("click", e => { if (!last || performance.now() - last.at > 1000) touch(e); else last = { ...last, el: e.target, at: performance.now(), given: 0 }; }, true);
addEventListener("change", e => { last = { before: null, ...last, el: e.target, at: performance.now(), given: 0 }; }, true);

function answer(key, value, words) {
  key = String(key); const by = last && performance.now() - last.at < 1000 && last.el?.nodeType === 1 ? last : null; answers = { ...answers, [key]: value };
  if (by) by.given = (by.given || 0) + 1;
  setTimeout(() => { // when the page has done its own part too
    // one click that gives many answers ("take all") says nothing about each of them, but the page may have a name for the key
    const known = named(key, value), el = by?.given === 1 ? by.el : null; outline(key); const text = field(key, el && performance.now() - pressed < 1000) || String(words?.text || "").trim();
    ipcRenderer.send("answer", key, value, { question: clean(words?.question) || known?.question || (el ? questionOf(el) : ""), choice: clean(words?.choice) || (plain(value) && (known?.choice || (el ? choiceOf(el) : ""))) || "", text }, changed(by?.before));
  });
}
const api = { answer, answers: () => answers, watch: f => { watchers.push(f); f(answers); } };
for (const name of ["lume", "vitrine"]) contextBridge.exposeInMainWorld(name, api); // vitrine: the name of before, in pages that exist

// ---- data-lume: the app does it all. A group holds things with data-value, or the fields of a form; data-many lets several stand. ----
const FIELD = "input,select,textarea", text = b => clean(b.getAttribute("aria-label") || b.innerText || b.querySelector("img")?.alt || b.dataset.value);
const many = g => g.hasAttribute("data-many"), boxes = g => [...g.querySelectorAll("input[type=checkbox]")], labelOf = i => clean(i.labels?.[0]?.innerText || i.value);
function mark(g) {
  const v = answers[g.dataset.lume], on = x => (Array.isArray(v) ? v.map(String).includes(x) : v != null && String(v) === x);
  if (!g.matches(FIELD) && !g.querySelector(`[data-value],${FIELD}`)) { g.setAttribute("aria-pressed", String(v === true)); return; }
  for (const b of g.querySelectorAll("[data-value]")) b.setAttribute("aria-pressed", String(on(b.dataset.value)));
  for (const i of g.matches(FIELD) ? [g] : g.querySelectorAll(FIELD)) {
    if (i.type === "radio") i.checked = v == null ? i.defaultChecked : on(i.value); else if (i.type === "checkbox") i.checked = v == null ? i.defaultChecked : i === g ? v === true : on(i.value);
    else { const to = v == null ? (i.matches("select") ? ([...i.options].find(o => o.defaultSelected) || i.options[0])?.value : i.defaultValue) : String(v); if (i.value !== to && i !== document.activeElement) { i.value = to; i.dispatchEvent(new Event("input", { bubbles: true })); } }
  }
}
const markAll = () => { for (const g of document.querySelectorAll("[data-lume]")) mark(g); };
addEventListener("click", e => {
  const b = e.target.closest?.("[data-value],[data-lume]"), g = b?.closest("[data-lume]"); if (!g || e.target.closest(FIELD + ",label") || (b === g && g.querySelector(`[data-value],${FIELD}`))) return; const key = g.dataset.lume, v = answers[key];
  if (b === g) answer(key, v !== true, { question: text(g) });
  else if (many(g)) { const all = [...g.querySelectorAll("[data-value]")], had = Array.isArray(v) ? v : [], next = all.filter(x => had.includes(x.dataset.value) !== (x === b)); answer(key, next.map(x => x.dataset.value), { choice: next.map(text).join(", ") }); }
  else { const off = String(v) === b.dataset.value; answer(key, off ? null : b.dataset.value, off ? null : { choice: text(b) }); }
  mark(g);
});
addEventListener("change", e => {
  const i = e.target, g = i.closest?.("[data-lume]"); if (!g || !i.matches(FIELD)) return; const key = g.dataset.lume;
  if (i.type === "checkbox" && i !== g) { const on = boxes(g).filter(x => x.checked); answer(key, on.map(x => x.value), { choice: on.map(labelOf).join(", ") }); }
  else answer(key, i.type === "checkbox" ? i.checked : i.type === "range" || i.type === "number" ? i.valueAsNumber : i.value, i.type === "checkbox" ? { question: labelOf(i) } : null);
});
// weaker than any rule of the page, so a page that forgets to show what is chosen shows it all the same
webFrame.insertCSS("[data-lume] [aria-pressed=true], [data-lume][aria-pressed=true], [data-lume-on] { outline: 3px solid currentColor; outline-offset: 2px; }", { cssOrigin: "user" });
addEventListener("DOMContentLoaded", () => {
  markAll(); learn(); dress(); tellAsks(); let soon = 0, later = 0; new MutationObserver(l => {
    if (!later && l.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && n.localName !== "lume-text"))) later = setTimeout(() => { later = 0; dress(); tellAsks(); }, 250);
    if (!soon && l.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.matches("[data-lume]") || n.querySelector("[data-lume]") || n.closest("[data-lume]"))))) soon = requestAnimationFrame(() => { soon = 0; markAll(); });
  }).observe(document.documentElement, { childList: true, subtree: true });
});
addEventListener("load", () => setTimeout(dress));
const renew = () => { markAll(); dress(); for (const f of watchers) try { f(answers); } catch { /* the page's own trouble */ } };
ipcRenderer.on("answers", (_e, a) => { ({ answers, texts } = a); });
ipcRenderer.on("discard", (_e, { answers: a, texts: t, was, keys }) => {
  const had = Object.keys(answers); answers = a; texts = t; learn(); for (const k of had) if (!(k in answers)) field(k); for (const [k, v] of Object.entries(was)) try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* full, or not allowed */ }
  // a page that marks its choices by itself, and does not listen, shows the ones of before when it opens again
  if (watchers.length || keys.every(k => document.querySelector(`[data-lume="${CSS.escape(k)}"]`))) renew(); else location.reload();
});
// The words for answers that were given before the words were kept.
ipcRenderer.on("name", (_e, l) => ipcRenderer.send("named", l.map(({ key, value }) => ({ key, ...named(key, value) })).filter(x => x.question)));

// ---- pointing at a place ----
let glass;
const selector = el => {
  const out = [];
  for (let e = el; e && e.nodeType === 1 && e !== document.documentElement && out.length < 5; e = e.parentElement) {
    if (e.id) { out.unshift("#" + CSS.escape(e.id)); break; }
    const same = e.parentElement ? [...e.parentElement.children].filter(c => c.localName === e.localName) : [];
    out.unshift(e.localName + (e.classList.length ? "." + CSS.escape(e.classList[0]) : "") + (same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ""));
  }
  return out.join(" > ") || "body";
};
const off = () => { glass?.remove(); glass = null; removeEventListener("keydown", esc, true); };
const esc = e => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); off(); ipcRenderer.send("picked", null); } };

ipcRenderer.on("pick", (_e, on) => {
  off(); if (!on) return;
  // a sheet of glass over the page takes the click, so nothing on the page reacts to it
  glass = document.createElement("div"); glass.popover = "manual";
  glass.style.cssText = "all:initial;position:fixed;inset:0;width:100vw;height:100vh;margin:0;border:0;padding:0;background:transparent;cursor:crosshair;z-index:2147483647;overflow:hidden";
  document.documentElement.append(glass); try { glass.showPopover(); } catch { /* it still lies on top */ }
  addEventListener("keydown", esc, true);
  glass.addEventListener("click", e => {
    if (!e.isTrusted || glass.dataset.done) return; glass.dataset.done = "1";
    const { clientX: x, clientY: y } = e; glass.style.pointerEvents = "none";
    const el = document.elementsFromPoint(x, y).find(n => n !== glass) || document.body;
    const ring = document.createElement("div"); ring.style.cssText = `position:absolute;box-sizing:border-box;left:${x - 30}px;top:${y - 30}px;width:60px;height:60px;border:5px solid #ff5a36;border-radius:50%;box-shadow:0 0 0 2px #fff,inset 0 0 0 2px #fff`; glass.append(ring);
    const p = { x, y, width: innerWidth, height: innerHeight, selector: selector(el), near: near(el) };
    requestAnimationFrame(() => requestAnimationFrame(() => ipcRenderer.send("picked", p)));
  });
});
