// Runs beside the page of a delivery. The page gets lume.answer(key, value), lume.answers() and lume.watch(f), and the marks of whatever
// carries data-lume. An answer waits in the app, marked in the page, until the person saves it or puts it back.
const { contextBridge, ipcRenderer, webFrame } = require("electron");
let { answers = {}, notes = [] } = ipcRenderer.sendSync("answers", devicePixelRatio) || {}, last = null; const watchers = [];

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
const groupsOf = key => { const short = key.split("/").at(-1); for (const k of [key, short]) for (const a of ["data-lume", "data-key", "data-id", "id", "name"]) { const l = [...document.querySelectorAll(`[${a}="${CSS.escape(k)}"]`)]; if (l.length) return l; } return []; };
// Several groups may carry the same key. The one that the person pressed last counts; in a page that has just opened, the one that asks what was answered (question).
const pressed = new Map(), pressedOf = (key, l = groupsOf(key)) => { const g = pressed.get(key); return l.includes(g) ? g : null; };
function spot(key, value, question) {
  const l = groupsOf(key), mine = pressedOf(key, l), at = g => (plain(value) && [...g.querySelectorAll("button,label,option,input,a,[data-value],[data-v]")].find(e => [...e.attributes].some(a => a.value === String(value)) || clean(e.innerText) === String(value))) || null;
  if (!l.length) return null; const all = (mine ? [mine, ...l.filter(g => g !== mine)] : l).map(g => ({ g, b: at(g) })), there = all.filter(s => s.b); return (!mine && question && there.length > 1 && there.find(s => questionOf(s.b) === question)) || there[0] || all[0];
}
const named = (key, value) => { const s = spot(key, value); return s && { question: questionOf(s.b || s.g.querySelector("button,input,select,textarea,[data-value]") || s.g), choice: s.b ? choiceOf(s.b) : "" }; };

// ---- a choice that asks for words: "good, but change something". The app then opens a balloon at the option, with a field. The
// field does not stand in the page, because a page can write in whatever stands in it, and what is written there is told to the agent as the words of the person.
// The page says so with data-text on the choice (what it holds is the hint in the field). In a page that does not, the words of the choice tell.
const ASKS = /\b(i(['’]ll| will)? (write|say|explain|tell)|write (it|why|what|below)|something (else|different)|(change|fix) something|but (change|fix)|(eu )?(escrevo|escrever|explico|explicar)|outra coisa|algo diferente|(mudar?|mude|ajustar?|trocar?) (algo|alguma coisa|uma coisa)|mas (mud|ajust|troc)[a-z]+)\b|^(other|outr[oa])\W*$/i;
const OWN = "textarea,input[type=text],input:not([type]),[contenteditable]";
function asking(key, value, question) {
  for (const v of [value].flat()) {
    const s = plain(v) && spot(key, v, question); if (!s?.b) continue; const own = s.b.closest("[data-text]"); if (own && s.g.contains(own)) return { b: s.b, v, hint: clean(own.dataset.text) };
    if (ASKS.test(choiceOf(s.b)) && !s.g.querySelector(OWN) && !s.g.nextElementSibling?.matches(OWN)) return { b: s.b, v, hint: "" };
  }
  return null;
}
const asks = (key, value) => { const a = asking(key, value); return a && { v: a.v, hint: a.hint }; };

// ---- what the person wrote, at its option: a tag with the first words, or, while the balloon is open, its beak, its shade and a picture of it, right under it. ----
// They hang on the option by its anchor, so the browser moves them with the page and no script runs for it: that is why the balloon does not lag when the page
// scrolls. The words of the person do not come here: the app draws them in its own window and sends the finished picture (main.mjs, inked), which is put on a canvas
// in a closed shadow root. So it costs the same to put up any words, as often as the page may cause it. All that has a size there has one that is
// the same for any words, and nothing about them is written on the element that stands in the page.
const pins = new Map(); let open = null, room = { w: 300, h: 112 }, looks = 0, heard = "", moves = false, lain = { key: null, x: 0, y: 0 }, resting, movedAt = -1e9, glass = null, scale = devicePixelRatio, photo = null;
const inks = new Map(); // the finished pictures, by their number: they outlive the pins
const css = t => { const s = new CSSStyleSheet(); s.replaceSync(t); return s; }, HOST = "all: initial !important; position: fixed !important; position-anchor: auto !important; inset: auto !important; margin: 0 !important; padding: 0 !important; border: 0 !important; background: none !important; overflow: visible !important; position-visibility: anchors-visible !important;";
const WIDE = { some: 200, none: 80 }, HIGH = 25, AROUND = 44, TALL = 460, REST = 180; // of the tag; and around the balloon, the most it can be high, and what it needs under its option to open there
const TAG = Object.fromEntries(Object.entries(WIDE).map(([kind, wide]) => [kind, css(`:host { ${HOST} top: calc(anchor(bottom) - 9px) !important; left: calc(anchor(left) + 12px) !important; width: ${wide}px !important; height: ${HIGH}px !important; } :host([hidden]) { display: none !important; }
  button { display: block; width: ${wide}px; height: ${HIGH}px; margin: 0; padding: 0; border: 0; border-radius: 4px 12px 12px; background: #c23a10; overflow: hidden; box-shadow: 0 1px 3px rgb(0 0 0 / .3); cursor: pointer; forced-color-adjust: none; } button:hover { background: #a42f0b; } button.none { background: #1c1f1e; } button:focus-visible { outline: 2px solid #c23a10; outline-offset: 2px; } button canvas { display: block; } canvas.balloon { display: none; }`)]));
const seeing = new IntersectionObserver(l => { for (const x of l) for (const p of pins.values()) if (p.at === x.target) p.seen = x.isIntersecting; where(); });
function pin(key) {
  const host = document.createElement("div"), root = host.attachShadow({ mode: "closed" }), tag = document.createElement("button"), ink = document.createElement("canvas"), picture = document.createElement("canvas"); host.popover = "manual"; tag.type = "button"; picture.className = "balloon"; tag.append(ink); root.append(picture, tag);
  const p = { key, host, root, tag, ink, picture, sheet: css(""), at: null, seen: false, drawn: "", inked: 0 }; pins.set(key, p); return p;
}
// Nothing stays in an element that was taken out, for the page can put it back.
function unpin(p) { if (p.at) seeing.unobserve(p.at); p.ink.width = p.picture.width = 0; p.root.replaceChildren(); p.root.adoptedStyleSheets = [css(":host { display: none !important; }")]; p.host.remove(); pins.delete(p.key); }
// As large as the dots of the screen, so that it is sharp in every size. Gives the pen, which counts in the pixels of the page.
const paper = (c, w, h) => { c.width = Math.round(w * devicePixelRatio); c.height = Math.round(h * devicePixelRatio); c.style.width = `${c.width / devicePixelRatio}px`; c.style.height = `${c.height / devicePixelRatio}px`; const g = c.getContext("2d"); g.setTransform(c.width / w, 0, 0, c.height / h, 0, 0); return g; };
function ink(p, some, id) {
  const kind = some ? "" : "none"; if (p.tag.className !== kind || !p.tag.ariaLabel) { p.tag.className = kind; p.tag.ariaLabel = some ? "O que você escreveu, abrir" : "Escrever"; }
  const i = inks.get(id); if (!i || p.inked === id) return; p.inked = id; p.ink.width = i.data.width; p.ink.height = i.data.height; p.ink.style.width = `${i.data.width / i.scale}px`; p.ink.style.height = `${i.data.height / i.scale}px`; p.ink.getContext("2d").putImageData(i.data, 0, 0);
}
const lies = p => { const r = p.at.getBoundingClientRect(), wide = document.documentElement.clientWidth, z = webFrame.getZoomFactor(), w = room.w / z, h = room.h / z, up = r.bottom + REST / z + 19 > innerHeight && r.top > REST / z + 19, x = Math.max(8, Math.min(r.left, wide - w - 8)); return { z, w, h, up, x, y: up ? r.top - h - 11 : r.bottom + 11, beak: Math.max(14, Math.min(w - 14, r.left - x + Math.min(30, r.width / 2))) }; };
// The app puts the balloon elsewhere than right at its option where the page ends, or the strip stands: lain is how far. The picture goes along, or it would be seen beside the balloon.
// It is moved inside the closed root, so the page cannot tell from it how high the words are. The beak points at the option, and is left out when the balloon does not lie there.
function draw(p) {
  if (p.key !== open) { if (p.drawn) { p.drawn = ""; p.picture.width = 0; } const s = TAG[p.tag.className || "some"]; if (p.root.adoptedStyleSheets[0] !== s) p.root.adoptedStyleSheets = [s]; return; }
  const l = lies(p), W = l.w + 2 * AROUND, H = TALL + 2 * AROUND, to = `:host { ${HOST} ${l.up ? `bottom: calc(anchor(top) + ${11 - AROUND}px)` : `top: calc(anchor(bottom) + ${11 - AROUND}px)`} !important; left: calc(clamp(8px, anchor(left), 100% - ${l.w + 8}px) - ${AROUND}px) !important; width: ${W}px !important; height: ${H}px !important; pointer-events: none !important; } :host([hidden]) { display: none !important; } canvas.balloon { display: block; } button { display: none; }`;
  if (p.css !== to) p.sheet.replaceSync(p.css = to); if (p.root.adoptedStyleSheets[0] !== p.sheet) p.root.adoptedStyleSheets = [p.sheet];
  const [dx, dy] = lain.key === p.key ? [lain.x / l.z, lain.y / l.z].map(n => (Math.abs(n) < 1 ? 0 : n)) : [0, 0], moved = dx || dy ? `translate(${dx}px, ${dy}px)` : ""; if (p.picture.style.transform !== moved) p.picture.style.transform = moved;
  const now = JSON.stringify([l.w, l.h, l.up, l.beak, !moved, devicePixelRatio]); if (now === p.drawn) return; p.drawn = now;
  const g = paper(p.picture, W, H), d = devicePixelRatio, x = AROUND, y = l.up ? AROUND + TALL - l.h : AROUND, form = new Path2D(); form.roundRect(x, y, l.w, l.h, 8);
  if (!moved) { g.save(); g.translate(x + l.beak, l.up ? y + l.h : y); g.rotate(Math.PI / 4); g.fillStyle = "#454b49"; g.fillRect(-6, -6, 12, 12); g.fillStyle = "#1c1f1e"; g.fillRect(-5, -5, 10, 10); g.restore(); }
  g.fillStyle = "#1c1f1e"; for (const [down, soft, dark] of [[10, 24, .26], [2, 4, .22]]) { g.shadowColor = `rgb(0 0 0 / ${dark})`; g.shadowOffsetY = down * d; g.shadowBlur = soft * d; g.fill(form); } g.shadowColor = "transparent";
  if (photo?.key === p.key) { g.clip(form); g.drawImage(photo.image, x, y, l.w, l.h); }
}
function hang() {
  if (scale !== devicePixelRatio) ipcRenderer.send("scale", scale = devicePixelRatio); if (glass) return; const had = new Set(pins.keys()); for (const { key, some, ink: id, question } of notes) {
    const b = asking(key, answers[key], question)?.b || (plain(answers[key]) && spot(key, answers[key], question)?.b), at = b && (b.matches("input,option") ? b.labels?.[0] || b.closest("select") || b : b); if (!at) continue; had.delete(key);
    const p = pins.get(key) || pin(key); const r = at.getBoundingClientRect(); const none = !(r.width && r.height); if (p.host.hidden !== none) p.host.hidden = none; ink(p, some, id);
    if (p.at !== at || !p.host.isConnected || !p.host.matches(":popover-open")) { if (p.at !== at) { if (p.at) seeing.unobserve(p.at); p.seen = false; p.at = at; seeing.observe(at); } if (!p.host.isConnected) (document.documentElement || document).append(p.host); try { p.host.hidePopover(); p.host.showPopover({ source: at }); } catch { /* the page is not there yet */ } }
    draw(p);
  }
  for (const key of had) unpin(pins.get(key));
  clearInterval(looks); looks = open === null ? 0 : setInterval(where, 120); where(); // the page can move its option in many ways, so while the balloon is open this looks where it stands
}
// Tells the app where the balloon belongs, when that is another place than before.
function where() {
  if (open === null || moves) return; const p = pins.get(open), l = p && !p.host.hidden ? lies(p) : null; if (l) draw(p); const s = l && { x: l.x * l.z, y: l.y * l.z, seen: p.seen }, t = JSON.stringify([open, s]); if (t !== heard) { heard = t; ipcRenderer.send("spot", open, s); }
}
const rests = () => { clearTimeout(resting); if (moves) { moves = false; heard = ""; movedAt = -1e9; where(); } };
addEventListener("scroll", () => { if (open === null) return; moves = true; clearTimeout(resting); resting = setTimeout(rests, 160); if (performance.now() - movedAt > 200) { movedAt = performance.now(); ipcRenderer.send("spot", open, "moves"); } }, { capture: true, passive: true });
addEventListener("scrollend", rests, true);
ipcRenderer.on("notes", (_e, n) => { ({ notes, open } = n); if (photo && photo.key !== open) photo = null; room = { w: n.w, h: n.h }; heard = ""; hang(); });
ipcRenderer.on("ink", (_e, i) => { if (!i) { inks.clear(); return; } inks.set(i.id, { scale: i.scale, data: new ImageData(new Uint8ClampedArray(i.bits), i.w, i.h) }); for (const n of notes) if (n.ink === i.id && pins.has(n.key)) ink(pins.get(n.key), n.some, n.ink); });
ipcRenderer.on("lain", (_e, key, x, y) => { lain = { key, x, y }; const p = pins.get(key); if (p && key === open) draw(p); });
ipcRenderer.on("photo", async (_e, key, png) => { const image = await createImageBitmap(new Blob([png], { type: "image/png" })), p = pins.get(key); if (key !== open) return; photo = { key, image }; if (p) { p.drawn = ""; draw(p); } }); // drawn, and not an address: the page may allow no pictures
addEventListener("resize", e => { if (e.isTrusted) hang(); }); // also when the page is made larger, or goes to another screen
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
// What the hand itself did. Only a press, a key or typing begins it, for a script can cause a click, a change or a focus too. One press counts for one question: 1, when
// it was in the group of that question, or 2, when the page has no group for it and gives it in that very moment. It counts with the value that is given then, or within three tenths of a second. All else that the page gives is its own doing.
// Of typing only what stands in the field counts, and for one question as long as they type there.
let hard = null, down = false, sync = false;
for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "keydown", "beforeinput", "input", "click", "change"]) addEventListener(type, e => {
  if (!e.isTrusted) return; const t = performance.now(); if (type === "pointerdown") down = true; if (type === "pointermove" && !down) return; if (type === "pointerup" || type === "pointercancel") down = false;
  if (type === "pointerdown" || type === "keydown" || (type === "beforeinput" && !(hard && hard.el === e.target && t - hard.at < 1500))) hard = { at: t, el: e.target, keys: type !== "pointerdown", own: type !== "pointerdown" && hard?.el === e.target && writes(e.target) ? hard.own : null };
  else if (hard && t - hard.at < 1500) hard.at = t;
  if (type !== "pointerdown" && type !== "pointermove" && type !== "pointercancel") { sync = true; setTimeout(() => { sync = false; }); }
}, true);
const writes = e => e.nodeType === 1 && (typed(e) || e.isContentEditable), holds = (e, v) => { const t = (typed(e) ? e.value : e.innerText).trim(); return String(v ?? "").trim() === t || (typeof v === "number" && t !== "" && Number(t) === v); };
function credit(key, value) {
  const h = hard; if (!h || performance.now() - h.at > 300 || h.el?.nodeType !== 1 || (h.own !== null && h.own !== key) || (h.keys && writes(h.el) && !holds(h.el, value))) return 0; const l = groupsOf(key), kind = l.some(g => g.contains(h.el)) ? 1 : !l.length && sync && !h.el.closest("[data-lume]") ? 2 : 0; if (kind) h.own = key; return kind;
}
const touch = e => { if (e.type !== "keydown" || /^(Enter| |Arrow.*)$/.test(e.key)) last = { el: e.target, at: performance.now(), before: kept() }; };
for (const type of ["pointerdown", "keydown", "focusin"]) addEventListener(type, touch, true);
addEventListener("click", e => { if (!last || performance.now() - last.at > 1000) touch(e); else last = { ...last, el: e.target, at: performance.now(), given: 0 }; }, true);
addEventListener("change", e => { last = { before: null, ...last, el: e.target, at: performance.now(), given: 0 }; }, true);
addEventListener("input", e => { if (e.isTrusted) last = { before: null, given: 0, ...last, el: e.target, at: performance.now() }; }, true); // a slider that is drawn for long

// What the page gives, the app hears four times in a second at most, and the last of it always: a slider says many. What the person types (now) goes at once, for
// they may leave right after a letter; only far quicker than hands write, more than 400 letters ahead of six in a second, it waits like the rest.
const out = new Map(); let sent = -1000, going = 0, load = 0, quick = 400, filled = 0;
const send = () => { clearTimeout(going); going = load = 0; sent = performance.now(); const l = [...out]; out.clear(); for (const [k, [value, words, was]] of l) ipcRenderer.send("answer", k, value, words, was); };
const hurry = () => { const t = performance.now(); quick = Math.min(400, quick + (t - filled) * .006); filled = t; return quick >= 1 && quick--; };
const say = (key, value, words, was, now) => { const text = JSON.stringify(value ?? null) ?? "null", had = out.get(key), more = text.length - (had?.[3] || 0); was = { ...was, ...had?.[2] }; if (now && hurry()) { if (had) { out.delete(key); load -= had[3]; } ipcRenderer.send("answer", key, JSON.parse(text), words, was); return; } if (!now && ((!had && out.size >= 300) || load + more > 2e5)) return; load += more; out.set(key, [JSON.parse(text), words, was, text.length]); going ||= setTimeout(send, Math.max(0, 250 - (performance.now() - sent))); };
addEventListener("pagehide", () => { if (going) send(); });

// What is too large to be an answer never leaves the page. Of a text that the person typed the app hears so much that it can say so.
const turns = new Map(); let typing = null, long = -1e4;
function answer(key, value, words, now = !!typing) {
  key = String(key).slice(0, 200); try { if (JSON.stringify(value ?? null)?.length > 20000) { if (now && typeof value === "string" && performance.now() - long > 5000 && hurry()) { long = performance.now(); ipcRenderer.send("answer", key, value.padEnd(20001).slice(0, 20001)); } return; } } catch { return; } if (now) long = -1e4; const by = last && performance.now() - last.at < 1000 && last.el?.nodeType === 1 ? last : null; const own = credit(key, value); answers = { ...answers, [key]: value };
  if (by) { by.given = (by.given || 0) + 1; const g = groupsOf(key).find(g => g.contains(by.el)); if (g) pressed.set(key, g); }
  const nth = (turns.get(key) || 0) + 1, tell = now => {
    // one click that gives many answers ("take all") says nothing about each of them, but the page may have a name for the key
    const known = named(key, value), el = by?.given === 1 ? by.el : null; outline(key);
    say(key, value, { question: clean(words?.question) || known?.question || (el ? questionOf(el) : ""), choice: clean(words?.choice) || (plain(value) && (known?.choice || (el ? choiceOf(el) : ""))) || "", asks: value == null ? null : asks(key, value), own }, changed(by?.before), now);
  };
  turns.set(key, nth); if (now) tell(true); setTimeout(() => { if (turns.get(key) === nth) tell(); }); // again when the page has done its own part too
}
const api = { answer: (key, value, words) => answer(key, value, words), answers: () => answers, watch: f => { watchers.push(f); f(answers); } };
for (const name of ["lume", "vitrine"]) contextBridge.exposeInMainWorld(name, api); // vitrine: the name of before, in pages that exist

// ---- data-lume: the app does it all. A group holds things with data-value, or the fields of a form; data-many lets several stand. ----
// The name of an option, as the person reads it: not the words drawn inside its picture, and of an option with a title of its own on the first line only that title.
const said = b => {
  const drawn = b.querySelector("svg text"); if (!drawn && !b.querySelector("b,strong,h1,h2,h3,h4,h5,h6")) return b.innerText;
  let t = ""; if (!drawn) t = b.innerText; else { const l = document.createTreeWalker(b, NodeFilter.SHOW_TEXT), block = e => { while (e !== b && /^(inline|contents)/.test(getComputedStyle(e).display)) e = e.parentElement; return e; }; let last = null; for (let n; (n = l.nextNode());) { const e = n.parentElement; if (e.closest("svg,script,style") || !e.checkVisibility({ visibilityProperty: true })) continue; const at = block(e); if (last && at !== last) t += "\n"; last = at; t += n.data.replace(/\s+/g, " "); } }
  const first = t.split("\n").find(x => x.trim()) || "", own = [...b.querySelectorAll("b,strong,h1,h2,h3,h4,h5,h6")].find(e => clean(e.innerText)); return own && clean(own.innerText) === clean(first) ? first : t;
};
const FIELD = "input,select,textarea", text = b => clean(b.getAttribute("aria-label") || said(b) || b.querySelector("img")?.alt || b.dataset.value);
const many = g => g.hasAttribute("data-many"), boxes = g => [...g.querySelectorAll("input[type=checkbox]")], labelOf = i => clean((i.labels?.[0] && said(i.labels[0])) || i.value);
// all: also the field in which the person stands
function mark(g, all = false) {
  const v = answers[g.dataset.lume], mine = pressedOf(g.dataset.lume), here = !mine || mine === g, on = x => (Array.isArray(v) ? v.map(String).includes(x) : v != null && String(v) === x);
  if (!g.matches(FIELD) && !g.querySelector(`[data-value],${FIELD}`)) { g.setAttribute("aria-pressed", String(v === true)); return; }
  for (const b of g.querySelectorAll("[data-value]")) b.setAttribute("aria-pressed", String(here && on(b.dataset.value)));
  for (const i of g.matches(FIELD) ? [g] : g.querySelectorAll(FIELD)) {
    if (i.type === "radio") i.checked = v == null ? i.defaultChecked : on(i.value); else if (i.type === "checkbox") i.checked = v == null ? i.defaultChecked : i === g ? v === true : on(i.value);
    else { const to = v == null ? (i.matches("select") ? ([...i.options].find(o => o.defaultSelected) || i.options[0])?.value : i.defaultValue) : String(v); if (i.value !== to && (all || i !== document.activeElement)) { i.value = to; i.dispatchEvent(new Event("input", { bubbles: true })); } }
  }
}
const markAll = (all = false) => { for (const g of document.querySelectorAll("[data-lume]")) mark(g, all); };
addEventListener("click", e => {
  const b = e.target.closest?.("[data-value],[data-lume]"), g = b?.closest("[data-lume]"); if (!g || e.target.closest(FIELD + ",label") || (b === g && g.querySelector(`[data-value],${FIELD}`))) return; const key = g.dataset.lume, v = answers[key];
  if (b === g) answer(key, v !== true, { question: text(g) });
  else if (many(g)) { const all = [...g.querySelectorAll("[data-value]")], had = Array.isArray(v) ? v : [], next = all.filter(x => had.includes(x.dataset.value) !== (x === b)); answer(key, next.map(x => x.dataset.value), { choice: next.map(text).join(", ") }); }
  else { const mine = pressedOf(key), off = String(v) === b.dataset.value && (!mine || mine === g); answer(key, off ? null : b.dataset.value, off ? null : { choice: text(b) }); }
  for (const o of groupsOf(key)) if (o === g || o.querySelector("[data-value]")) mark(o);
});
// Words count while they are typed: whoever leaves the page from the field gives no "change". Typed and taken back where nothing was answered is no answer.
const fresh = new Set(), typed = i => i.matches("textarea") || (i.matches("input") && !/^(radio|checkbox|range|color|file|hidden|button|submit|reset|image)$/.test(i.type));
const write = (key, i) => { if (answers[key] == null) fresh.add(key); answer(key, fresh.has(key) && i.value === i.defaultValue ? null : i.type === "number" ? i.valueAsNumber : i.value, null); };
// a page that hears its own field, and gives what was typed there by itself, does it while this is set
addEventListener("input", e => { if (e.isTrusted && (typed(e.target) || e.target.isContentEditable)) { typing = e.target; setTimeout(() => { typing = null; }); } }, true);
addEventListener("input", e => {
  const i = e.target, g = i.closest?.("[data-lume]"); if (!e.isTrusted || !g || !typed(i)) return; // what mark() puts in a field was typed by nobody
  last = { before: null, ...last, el: i, at: performance.now(), given: 0 }; write(g.dataset.lume, i);
});
addEventListener("change", e => {
  const i = e.target, g = i.closest?.("[data-lume]"); if (!g || !i.matches(FIELD)) return; const key = g.dataset.lume;
  if (i.type === "checkbox" && i !== g) { const on = boxes(g).filter(x => x.checked); answer(key, on.map(x => x.value), { choice: on.map(labelOf).join(", ") }); }
  else if (typed(i)) write(key, i); else answer(key, i.type === "checkbox" ? i.checked : i.type === "range" ? i.valueAsNumber : i.value, i.type === "checkbox" ? { question: labelOf(i) } : null);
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
const renew = () => { markAll(true); dress(); for (const f of watchers) try { f(answers); } catch { /* the page's own trouble */ } };
ipcRenderer.on("answers", (_e, a) => { ({ answers } = a); fresh.clear(); });
ipcRenderer.on("discard", (_e, { answers: a, was, keys }) => {
  clearTimeout(going); going = load = 0; out.clear(); fresh.clear(); pressed.clear(); // what was on its way is put back too
  answers = a; for (const [k, v] of Object.entries(was)) try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* full, or not allowed */ }
  // a page that marks its choices by itself, and does not listen, shows the ones of before when it opens again
  if (watchers.length || keys.every(k => document.querySelector(`[data-lume="${CSS.escape(k)}"]`))) renew(); else location.reload();
});
// The words for answers that were given before the words were kept.
ipcRenderer.on("name", (_e, l) => ipcRenderer.send("named", l.map(({ key, value }) => ({ key, ...named(key, value) })).filter(x => x.question)));

// ---- pointing at a place ----
const selector = el => {
  const out = [];
  // the whole way, by the kinds of the elements only: what a page calls them is not told (see spotPath in src/store.mjs)
  for (let e = el; e && e.nodeType === 1 && e !== document.documentElement && out.length < 60; e = e.parentElement) {
    const same = e.parentElement ? [...e.parentElement.children].filter(c => c.localName === e.localName) : [];
    out.unshift(e.localName + (same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ""));
  }
  return out.join(" > ") || "body";
};
const off = () => { glass?.remove(); glass = null; removeEventListener("keydown", esc, true); hang(); };
const esc = e => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); off(); ipcRenderer.send("picked", null); } };

ipcRenderer.on("pick", (_e, on) => {
  off(); if (!on) return;
  // a sheet of glass over the page takes the click, so nothing on the page reacts to it
  glass = document.createElement("div"); glass.popover = "manual"; for (const p of [...pins.values()]) unpin(p); // the picture is of the page alone: what the app hangs in it is made anew afterwards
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
