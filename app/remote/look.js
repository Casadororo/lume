// What the client looks like: elements, signs, the paint of the wall and the lettering of a title. The paint and the
// lettering are those of app/shell.js, so a project has the same colour and the same board here and there.
import { blob } from "/gate.js";

export const $ = q => document.querySelector(q);
const yes = k => k != null && k !== false && k !== "";
// Everything that is shown is put in as text: a title from an agent is never read as HTML.
export function el(name, props = {}, ...kids) {
  const e = document.createElement(name);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== "list" && v != null) e[k] = v;
    else if (v != null && v !== false) e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(yes)); return e;
}
export const fill = (e, ...kids) => e.replaceChildren(...kids.flat().filter(yes));

const ICONS = {
  left: "M15 5l-7 7 7 7", down: "M6 9l6 6 6-6", more: "M5 12h.01M12 12h.01M19 12h.01", close: "M6 6l12 12M18 6L6 18",
  again: "M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6", point: "M12 3v4M12 17v4M3 12h4M17 12h4M12 12h.01",
  say: "M4 5h16v11H10l-5 4v-4H4z", bell: "M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4",
  wide: "M3 5h18v11H3zM9 20h6M12 16v4", phone: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2",
};
export function icon(name) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const p = document.createElementNS(s.namespaceURI, "path");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", name); p.setAttribute("d", ICONS[name]);
  s.append(p); return s;
}
export const tool = (name, title, onclick, more = {}) =>
  el("button", { className: "bare icon", title, "aria-label": title, onclick, ...more }, icon(name));

export function when(iso) {
  const d = new Date(iso), h = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5);
  if (days === 0) return `hoje, ${h}`; if (days === 1) return `ontem, ${h}`;
  return `${d.toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}, ${h}`;
}
// Said where the person writes: these words are in no file until they are sent. How long they are kept, and who could read them, stands in the sheet of "Sair" and in the manual.
// kept: whether this browser keeps them until then (state.js). When that changes, the sentence changes where it stands.
let kept = false; const where = () => (kept ? "Guardado neste navegador até você enviar"
  : "O que você escreve fica só nesta tela até você enviar. Se ela fechar ou recarregar, o texto se perde.");
const brief = () => (kept ? "Guardado neste navegador até você salvar" : "Só nesta tela até você salvar"); export const onlyHere = short => el("p", { className: `hint only-here${short ? " short" : ""}` }, short ? brief() : where());
export const keeps = on => { if (kept === on) return; kept = on; for (const e of document.querySelectorAll(".only-here")) e.textContent = e.classList.contains("short") ? brief() : where(); };
export const isKept = () => kept;
// Nothing is drawn anew under a finger: a row that moves is a wrong tap. For a moment after it, too.
let down = 0, up = 0; addEventListener("pointerdown", () => { down = Date.now(); }, true);
for (const type of ["pointerup", "pointercancel"]) addEventListener(type, () => { down = 0; up = Date.now(); }, true);
export const touched = () => Date.now() - down < 5000 || Date.now() - up < 300;
// For what is drawn after something was waited for: the finger may have come down meanwhile. It waits for that press to end and no longer: who taps
// again and again would otherwise never see what they tap for.
export async function rested() { while (Date.now() - down < 5000 || Date.now() - up < 50) await new Promise(go => setTimeout(go, 25)); }
let timer;
export function note(t, long = 3400) {
  const n = $("#note"); n.textContent = t; n.hidden = false;
  clearTimeout(timer); timer = setTimeout(() => { n.hidden = true; }, long);
}
export const unnote = t => { const n = $("#note"); if (n.textContent === t) n.hidden = true; };

// ---- pictures: they need the session, so each one is fetched and held here, and shown from memory ----
const held = new Map(), MOST = 160; let going = 0; const queue = [];
const next = () => { while (going < 4 && queue.length) { going++; queue.shift()().finally(() => { going--; next(); }); } };
export function picture(src) {
  if (held.has(src)) { const p = held.get(src); held.delete(src); held.set(src, p); return p; }
  const p = new Promise((done, no) => {
    queue.push(() => blob(src).then(b => done(URL.createObjectURL(b)), no)); next();
  });
  held.set(src, p); p.catch(() => { if (held.get(src) === p) held.delete(src); });
  for (const [k, old] of held) {
    if (held.size <= MOST) break; held.delete(k); old.then(u => URL.revokeObjectURL(u), () => {});
  }
  return p;
}
export function forget() {
  queue.length = 0; paints.clear();
  for (const p of held.values()) p.then(u => URL.revokeObjectURL(u), () => {}); held.clear();
}
const eyes = new IntersectionObserver(l => {
  for (const x of l) if (x.isIntersecting) { eyes.unobserve(x.target); show(x.target); }
}, { rootMargin: "400px" });
async function show(i) {
  try { i.src = await picture(i.dataset.src); await i.decode(); } catch { i.dataset.gone = ""; return; }
  i.dataset.there = "";
}
// now: it is in front of the person, so it does not wait to be scrolled to
export function image(src, { now = false, alt = "", className = "" } = {}) {
  const i = el("img", { alt, className, draggable: false }); i.dataset.src = src;
  if (now) show(i); else eyes.observe(i);
  return i;
}

// ---- the paint of the wall: the hue the picture has most of, the strongest colours counting for most ----
const paints = new Map();
const line = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
export function paintOf(img) {
  const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
  c.width = 64; c.height = 36; g.drawImage(img, 0, 0, 64, 36);
  const px = g.getImageData(0, 0, 64, 36).data, bins = Array.from({ length: 36 }, () => [0, 0, 0]); let chroma = 0;
  for (let i = 0; i < px.length; i += 4) {
    const [r, y, b] = [line(px[i]), line(px[i + 1]), line(px[i + 2])];
    const l = Math.cbrt(.4122214708 * r + .5363325363 * y + .0514459929 * b);
    const m = Math.cbrt(.2119034982 * r + .6806995451 * y + .1073969566 * b);
    const s = Math.cbrt(.0883024619 * r + .2817188376 * y + .6299787005 * b);
    const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s;
    const B = .0259040371 * l + .7827717662 * m - .808675766 * s, w = A * A + B * B;
    const bin = bins[Math.floor(((Math.atan2(B, A) * 18 / Math.PI) + 36) % 36)];
    bin[0] += w; bin[1] += A * w; bin[2] += B * w; chroma += Math.sqrt(w);
  }
  const near = i => [0, 1, 2].map(k => bins[(i + 35) % 36][k] + bins[i][k] + bins[(i + 1) % 36][k]);
  const best = bins.map((_, i) => near(i)).sort((a, b) => b[0] - a[0])[0];
  return {
    h: Math.round((Math.atan2(best[2], best[1]) * 180 / Math.PI + 360) % 360),
    c: +Math.min(.068, chroma / (64 * 36) * 1.55 + .006).toFixed(3),
  };
}
export const CALM = { h: 190, c: .012 };
export function paint({ h, c }) {
  const s = document.documentElement.style; s.setProperty("--h", h); s.setProperty("--c", c);
}
let wanted = "";
// other: the paint when there is no picture to take it from
export async function paintWith(src, other = CALM) {
  wanted = src || ""; if (!src) { paint(other); return; }
  if (!paints.has(src)) {
    const i = new Image(); try { i.src = await picture(src); await i.decode(); paints.set(src, paintOf(i)); } catch { return; }
  }
  if (wanted === src) paint(paints.get(src));
}
export const hueOf = key => [...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
export function blank(name, key) {
  const b = el("span", { className: "blank" }, name); b.style.setProperty("--own", hueOf(key)); return b;
}

// ---- a title is lettered to fill its board, as a sign painter does: the lines are cut where the words allow it, each
// one is made wider or narrower, and only then larger or smaller ----
function cuts(words, each, gap) {
  const n = words.length, widest = Math.max(...each), out = [];
  if (n <= 9) {
    for (let mask = 0; mask < 1 << (n - 1); mask++) {
      const l = [[0]]; for (let i = 1; i < n; i++) { if (mask >> (i - 1) & 1) l.push([]); l.at(-1).push(i); }
      if (l.length <= 6) out.push(l);
    }
    return out;
  }
  const all = each.reduce((a, b) => a + b + gap, 0);
  for (let k = 0; k < 48; k++) {
    const cap = widest + (all / 2 - widest) * k / 48, l = [[]]; let w = 0;
    each.forEach((x, i) => {
      if (l.at(-1).length && w + gap + x > cap) { l.push([]); w = 0; }
      w += (w ? gap : 0) + x; l.at(-1).push(i);
    });
    if (l.length <= 9) out.push(l);
  }
  return out;
}
export function letter(h, tall) {
  const words = h.dataset.text.split(/\s+/).filter(Boolean), W = h.clientWidth; if (!W || !words.length) return;
  const plain = () => { h.replaceChildren(h.dataset.text); h.classList.add("plain"); };
  h.classList.remove("plain"); if (words.length > 24) { plain(); return; }
  const probe = el("span"); h.replaceChildren(probe); probe.style.fontSize = "100px";
  const size = t => { probe.textContent = t; return probe.offsetWidth; };
  const each = words.map(size), gap = size("a a") - size("aa"), top = Math.min(200, W / 3); let best = null;
  for (const lines of cuts(words, each, gap)) {
    const full = lines.map(l => 100 * W / l.reduce((a, i) => a + each[i] + gap, -gap));
    const mid = Math.min(top, [...full].sort((a, b) => a - b)[Math.floor((full.length - 1) / 2)] * 1.05);
    const sizes = full.map(f => Math.min(top, mid * 1.45, Math.max(f / 1.18, Math.min(f / .76, mid))));
    if (sizes.reduce((a, b) => a + b * .98, 0) > tall) continue;
    // a line that runs on past a colon or a full stop reads badly, and so does one that ends in "de" or "no"
    const past = lines.flatMap(l => l.slice(0, -1)).filter(i => /[:;.!?]$/.test(words[i])).length;
    const hangs = lines.slice(0, -1).filter(l => /^\p{L}{1,3}$/u.test(words[l.at(-1)])).length;
    const least = Math.min(...sizes);
    const good = least * .7 ** past * .93 ** hangs * Math.min(1, 1.25 * least / Math.max(...sizes));
    if (!best || good > best.good) best = { good, sizes, lines: lines.map(l => l.map(i => words[i]).join(" ")) };
  }
  if (!best || Math.min(...best.sizes) < 21) { plain(); return; }
  const spans = best.lines.map((l, i) => {
    const s = el("span", {}, l + (i < best.lines.length - 1 ? " " : "")); s.style.fontSize = `${best.sizes[i]}px`; return s;
  });
  h.replaceChildren(...spans); const lo = spans.map(() => 62), hi = spans.map(() => 125);
  for (let i = 0; i < 7; i++) {
    spans.forEach((s, j) => { s.style.fontStretch = `${(lo[j] + hi[j]) / 2}%`; });
    spans.map(s => s.offsetWidth > W).forEach((o, j) => { if (o) hi[j] = (lo[j] + hi[j]) / 2; else lo[j] = (lo[j] + hi[j]) / 2; });
  }
  spans.forEach((s, j) => { s.style.fontStretch = `${lo[j]}%`; });
}
export function sign(text) { const h = el("h2", { className: "sign plain" }, text); h.dataset.text = text; return h; }
export function letterAll() {
  for (const h of document.querySelectorAll(".sign")) {
    const label = h.closest(".show .label"), wide = innerWidth >= 900;
    letter(h, label && wide ? Math.max(90, label.clientHeight - 190) : wide ? 240 : Math.min(230, innerHeight * .28));
  }
}
document.fonts.load("800 40px Archivo").then(letterAll);
let turn = 0, width = innerWidth;
addEventListener("resize", () => {
  if (innerWidth === width) return; width = innerWidth; // the keyboard of a phone changes only the height
  cancelAnimationFrame(turn); turn = requestAnimationFrame(letterAll);
});

// ---- a sheet from below, for what is chosen or read in a moment ----
export function sheet(title, ...kids) {
  const s = $("#sheet"); if (!s.open) s.showModal();
  fill(s, el("header", {}, el("h2", {}, title), tool("close", "Fechar", () => s.close())), el("div", { className: "in" }, ...kids));
  s.querySelector(".in").scrollTop = 0; return s;
}
$("#sheet").addEventListener("click", e => { if (e.target === e.currentTarget) e.currentTarget.close(); });
