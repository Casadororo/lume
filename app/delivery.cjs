// Runs beside the page of a delivery. The page gets lume.answer(key, value), lume.answers() and lume.watch(f), and the marks of whatever
// carries data-lume. An answer waits in the app, marked in the page, until the person saves it or puts it back.
const { contextBridge, ipcRenderer, webFrame } = require("electron");
let { answers = {}, notes = [] } = ipcRenderer.sendSync("answers") || {}, last = null; const watchers = [];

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

// ---- a choice that asks for words: "good, but change something". The app then opens a balloon at the option, with a field. The
// field does not stand in the page, because a page can write in whatever stands in it, and what is written there is told to the agent as the words of the person.
// The page says so with data-text on the choice (what it holds is the hint in the field). In a page that does not, the words of the choice tell.
const ASKS = /\b(i(['’]ll| will)? (write|say|explain|tell)|write (it|why|what|below)|something (else|different)|(change|fix) something|but (change|fix)|(eu )?(escrevo|escrever|explico|explicar)|outra coisa|algo diferente|(mudar?|mude|ajustar?|trocar?) (algo|alguma coisa|uma coisa)|mas (mud|ajust|troc)[a-z]+)\b|^(other|outr[oa])\W*$/i;
const OWN = "textarea,input[type=text],input:not([type]),[contenteditable]";
function asking(key, value) {
  for (const v of [value].flat()) {
    const s = plain(v) && spot(key, v); if (!s?.b) continue; const own = s.b.closest("[data-text]"); if (own && s.g.contains(own)) return { b: s.b, v, hint: clean(own.dataset.text) };
    if (ASKS.test(choiceOf(s.b)) && !s.g.querySelector(OWN) && !s.g.nextElementSibling?.matches(OWN)) return { b: s.b, v, hint: "" };
  }
  return null;
}
const asks = (key, value) => { const a = asking(key, value); return a && { v: a.v, hint: a.hint }; };

// ---- what the person wrote, at its option: a tag with the first words, or, while the balloon is open, its beak, its shade and a picture of it, right under it. ----
// They hang on the option by its anchor, so the browser moves them with the page and no script runs for it: that is why the balloon does not lag when the page
// scrolls. They stand in closed shadow roots made in the world of this file, where the page does not read them, and nothing is ever read from them.
const pins = new Map(); let open = null, room = { w: 300, h: 112 }, looks = 0, heard = "", moves = false, resting, movedAt = -1e9;
const css = t => { const s = new CSSStyleSheet(); s.replaceSync(t); return s; }, HOST = "all: initial !important; position: fixed !important; position-anchor: auto !important; inset: auto !important; margin: 0 !important; padding: 0 !important; border: 0 !important; background: none !important; overflow: visible !important; position-visibility: anchors-visible !important;";
const TAG = css(`:host { ${HOST} top: calc(anchor(bottom) - 9px) !important; left: calc(anchor(left) + 12px) !important; width: max-content !important; } :host([hidden]) { display: none !important; }
  button { display: block; max-width: 230px; height: 25px; margin: 0; padding: 0 10px; border: 0; border-radius: 4px 12px 12px; background: #c23a10; color: #fff; font: 600 13.5px/25px system-ui, sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 0 1px 3px rgb(0 0 0 / .3); cursor: pointer; } button:hover { background: #a42f0b; } button.none { background: #1c1f1e; } button:focus-visible { outline: 2px solid #c23a10; outline-offset: 2px; } canvas, i { display: none; }`);
const seeing = new IntersectionObserver(l => { for (const x of l) for (const p of pins.values()) if (p.at === x.target) p.seen = x.isIntersecting; where(); });
function pin(key) {
  const host = document.createElement("div"), root = host.attachShadow({ mode: "closed" }), tag = document.createElement("button"), beak = document.createElement("i"), picture = document.createElement("canvas"); host.popover = "manual"; tag.type = "button"; root.append(beak, picture, tag);
  const p = { key, host, root, tag, picture, sheet: css(""), at: null, seen: false }; pins.set(key, p); return p;
}
const lies = p => { const r = p.at.getBoundingClientRect(), wide = document.documentElement.clientWidth, z = webFrame.getZoomFactor(), w = room.w / z, h = room.h / z, up = r.bottom + h + 19 > innerHeight && r.top > h + 19, x = Math.max(8, Math.min(r.left, wide - w - 8)); return { z, w, h, up, x, y: up ? r.top - h - 11 : r.bottom + 11, beak: Math.max(14, Math.min(w - 14, r.left - x + Math.min(30, r.width / 2))) }; };
function draw(p) {
  if (p.key !== open) { p.root.adoptedStyleSheets = [TAG]; return; } const l = lies(p), to = `:host { ${HOST} ${l.up ? "bottom: calc(anchor(top) + 11px)" : "top: calc(anchor(bottom) + 11px)"} !important; left: clamp(8px, anchor(left), 100% - ${l.w + 8}px) !important; width: ${l.w}px !important; height: ${l.h}px !important; pointer-events: none !important; } :host([hidden]) { display: none !important; }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: 8px; background: #1c1f1e; box-shadow: 0 2px 4px rgb(0 0 0 / .22), 0 10px 24px rgb(0 0 0 / .26); } i { position: absolute; left: ${l.beak - 6}px; ${l.up ? "bottom" : "top"}: -6px; width: 12px; height: 12px; box-sizing: border-box; background: #1c1f1e; border: 1px solid #454b49; transform: rotate(45deg); } button { display: none; }`;
  if (p.css !== to) p.sheet.replaceSync(p.css = to); if (p.root.adoptedStyleSheets[0] !== p.sheet) p.root.adoptedStyleSheets = [p.sheet];
}
function hang() {
  const had = new Set(pins.keys()); for (const { key, text } of notes) {
    const b = asking(key, answers[key])?.b || (plain(answers[key]) && spot(key, answers[key])?.b), at = b && (b.matches("input,option") ? b.labels?.[0] || b.closest("select") || b : b); if (!at) continue; had.delete(key);
    const p = pins.get(key) || pin(key); const r = at.getBoundingClientRect(); p.host.hidden = !(r.width && r.height); p.tag.textContent = text || "Escrever"; p.tag.className = text ? "" : "none";
    if (p.at !== at || !p.host.isConnected) { if (p.at !== at) { if (p.at) seeing.unobserve(p.at); p.seen = false; p.at = at; seeing.observe(at); } if (!p.host.isConnected) (document.documentElement || document).append(p.host); try { p.host.hidePopover(); p.host.showPopover({ source: at }); } catch { /* the page is not there yet */ } }
    draw(p);
  }
  for (const key of had) { const p = pins.get(key); seeing.unobserve(p.at); p.host.remove(); pins.delete(key); }
  clearInterval(looks); looks = open === null ? 0 : setInterval(where, 120); where(); // the page can move its option in many ways, so while the balloon is open this looks where it stands
}
// Tells the app where the balloon belongs, when that is another place than before.
function where() {
  if (open === null || moves) return; const p = pins.get(open), l = p && !p.host.hidden ? lies(p) : null; if (l) draw(p); const s = l && { x: l.x * l.z, y: l.y * l.z, seen: p.seen }, t = JSON.stringify([open, s]); if (t !== heard) { heard = t; ipcRenderer.send("spot", open, s); }
}
const rests = () => { clearTimeout(resting); if (moves) { moves = false; heard = ""; movedAt = -1e9; where(); } };
addEventListener("scroll", () => { if (open === null) return; moves = true; clearTimeout(resting); resting = setTimeout(rests, 160); if (performance.now() - movedAt > 200) { movedAt = performance.now(); ipcRenderer.send("spot", open, "moves"); } }, { capture: true, passive: true });
addEventListener("scrollend", rests, true);
ipcRenderer.on("notes", (_e, n) => { ({ notes, open } = n); room = { w: n.w, h: n.h }; heard = ""; hang(); });
ipcRenderer.on("photo", async (_e, key, png) => { const p = pins.get(key), i = await createImageBitmap(new Blob([png], { type: "image/png" })); if (p) { p.picture.width = i.width; p.picture.height = i.height; p.picture.getContext("2d").drawImage(i, 0, 0); } }); // drawn, and not an address: the page may allow no pictures
ipcRenderer.on("show", (_e, key) => { const p = pins.get(key); if (p && !p.seen) p.at.scrollIntoView({ block: "center" }); });
addEventListener("click", e => {
  if (!e.isTrusted) return; const p = [...pins.values()].find(p => p.host === e.target); if (!p) { if (open !== null) ipcRenderer.send("away"); return; }
  e.stopImmediatePropagation(); e.preventDefault(); ipcRenderer.send("open", p.key, asks(p.key, answers[p.key]));
}, true);
// A page that does not show again what was chosen in it: the app does, with a line around the choice, until the page marks it by itself.
function outline(key) {
  const g = document.querySelector(`[data-lume="${CSS.escape(key)}"]`) ? null : spot(key, answers[key]); if (!g) return; for (const e of g.g.querySelectorAll("[data-lume-on]")) e.removeAttribute("data-lume-on");
  const b = g.b, like = e => `${e.className}|${e.getAttribute("style") || ""}`, rest = b ? [...b.parentElement.children].filter(e => e !== b && e.localName === b.localName) : [];
  if (b && !b.matches("input,option") && !b.matches("[aria-pressed=true],[aria-checked=true],[aria-selected=true]") && !b.querySelector("input:checked") && rest.length && rest.every(e => like(e) === like(b))) b.setAttribute("data-lume-on", "");
}
// The questions that stand in the page, for the app to know which of them wait for an answer.
let told = ""; const tellAsks = () => { const l = [...document.querySelectorAll("[data-lume],[data-key]")].filter(g => g.dataset.lume || g.querySelectorAll("button,input,[data-value],[data-v]").length > 1).map(g => g.dataset.lume || g.dataset.key), s = l.join("\n"); if (l.length && s !== told) { told = s; ipcRenderer.send("asks", [...new Set(l)].slice(0, 200).map(x => x.slice(0, 120))); } };
const dress = () => { for (const key of Object.keys(answers)) outline(key); hang(); };

// A page may keep its choices in localStorage by itself. What stood there before the click is kept with the answer, so it can be put back.
const kept = () => { try { if (localStorage.length > 200) return null; const all = { ...localStorage }; return Object.values(all).reduce((n, v) => n + v.length, 0) > 2e5 ? null : all; } catch { return null; } };
const changed = before => { const now = before && kept(), was = {}; if (now) for (const k of new Set([...Object.keys(before), ...Object.keys(now)])) if (before[k] !== now[k]) was[k] = before[k] ?? null; return was; };
const touch = e => { if (e.type !== "keydown" || /^(Enter| |Arrow.*)$/.test(e.key)) last = { el: e.target, at: performance.now(), before: kept() }; };
for (const type of ["pointerdown", "keydown", "focusin"]) addEventListener(type, touch, true);
addEventListener("click", e => { if (!last || performance.now() - last.at > 1000) touch(e); else last = { ...last, el: e.target, at: performance.now(), given: 0 }; }, true);
addEventListener("change", e => { last = { before: null, ...last, el: e.target, at: performance.now(), given: 0 }; }, true);

// The app hears of a key four times in a second at most, and the last of it always: a slider says many. What is too large to be an answer never leaves the page.
const out = new Map(); let sent = -1000, going = 0, load = 0;
const send = () => { clearTimeout(going); going = load = 0; sent = performance.now(); const l = [...out]; out.clear(); for (const [k, [value, words, was]] of l) ipcRenderer.send("answer", k, value, words, was); };
const say = (key, value, words, was) => { const text = JSON.stringify(value ?? null) ?? "null", had = out.get(key); more = text.length - (had?.[3] || 0); if ((!had && out.size >= 300) || load + more > 2e5) return; load += more; out.set(key, [JSON.parse(text), words, { ...was, ...had?.[2] }, text.length]); going ||= setTimeout(send, Math.max(0, 250 - (performance.now() - sent))); };
addEventListener("pagehide", () => { if (going) send(); });

function answer(key, value, words) {
  key = String(key).slice(0, 200); try { if (JSON.stringify(value ?? null)?.length > 20000) return; } catch { return; } const by = last && performance.now() - last.at < 1000 && last.el?.nodeType === 1 ? last : null; answers = { ...answers, [key]: value };
  if (by) by.given = (by.given || 0) + 1;
  setTimeout(() => { // when the page has done its own part too
    // one click that gives many answers ("take all") says nothing about each of them, but the page may have a name for the key
    const known = named(key, value), el = by?.given === 1 ? by.el : null; outline(key);
    say(key, value, { question: clean(words?.question) || known?.question || (el ? questionOf(el) : ""), choice: clean(words?.choice) || (plain(value) && (known?.choice || (el ? choiceOf(el) : ""))) || "", asks: value == null ? null : asks(key, value) }, changed(by?.before));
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
  markAll(); dress(); tellAsks(); let soon = 0, later = 0; new MutationObserver(l => {
    if (!later && l.some(m => [...m.addedNodes].some(n => n.nodeType === 1))) later = setTimeout(() => { later = 0; dress(); tellAsks(); }, 250);
    if (!soon && l.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.matches("[data-lume]") || n.querySelector("[data-lume]") || n.closest("[data-lume]"))))) soon = requestAnimationFrame(() => { soon = 0; markAll(); });
  }).observe(document.documentElement, { childList: true, subtree: true });
});
addEventListener("load", () => setTimeout(dress));
const renew = () => { markAll(); dress(); for (const f of watchers) try { f(answers); } catch { /* the page's own trouble */ } };
ipcRenderer.on("answers", (_e, a) => { ({ answers } = a); });
ipcRenderer.on("discard", (_e, { answers: a, was, keys }) => {
  clearTimeout(going); going = load = 0; out.clear(); // what was on its way is put back too
  answers = a; for (const [k, v] of Object.entries(was)) try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* full, or not allowed */ }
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
const off = () => { glass?.remove(); glass = null; for (const p of pins.values()) p.host.style.removeProperty("visibility"); removeEventListener("keydown", esc, true); };
const esc = e => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); off(); ipcRenderer.send("picked", null); } };

ipcRenderer.on("pick", (_e, on) => {
  off(); if (!on) return;
  for (const p of pins.values()) p.host.style.setProperty("visibility", "hidden", "important"); // the picture is of the page alone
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
