// The frame that holds a delivered page, and the only door between the two. What comes through it was written by a
// stranger: it has to come from this very window, as text of a bounded length, not too often, and it is cleaned before
// anybody else sees it. It can suggest an answer; it can never save one.
import { LIMITS, answerOf, flat, placeOf, short } from "/words.js";

const RATE = 600; // messages in a minute; a slider says four in a second
const WIDE = 1100, WIDEST = 1920; // what a page made for a PC gets on a phone: its own width, drawn smaller, as phones do with a site. It is laid out at WIDE first, and gets more when it says that it is wider
let frame = null, heard = {}, budget = RATE, since = 0, asked = null, watched = null, steps = 0, count = 0, made = false, chosen = null, scale = 1, own = WIDE, said = 0, paced = 0, word = "", met = 0; const hands = new Map(); // hands: which questions were pressed, with which value, and when. word: see bridge.js. It is the one of the first hello of a page; when there is another before that page went, nobody knows whose it is, and none counts

addEventListener("message", e => {
  if (!frame || e.source !== frame.contentWindow || e.origin !== "null") return;
  if (typeof e.data !== "string" || e.data.length > LIMITS.value * 6) return;
  const now = Date.now(); let data = e.data;
  if (word && data.startsWith(word)) { // a press on a question, with the value that it gave, and then the answer as the page says it
    const s = data.slice(word.length); if (s === "-") { word = ""; met = 0; hands.clear(); return; } const [head, a, b] = /^\+(\d+) (\d+) /.exec(s) || []; if (!head) return;
    const from = head.length + +a, to = from + +b; if (hands.size > 300) hands.clear(); hands.set(s.slice(head.length, from), { is: s.slice(from, to), at: now }); data = s.slice(to);
  }
  if (now - since > 6e4) { since = now; budget = RATE; }
  if (now - paced > 1000) { paced = now; steps = 40; } const step = watched && data.length < 400 && data.includes('"spot"') && steps-- > 0; // where the option stands, while the page scrolls, takes nothing from the answers
  if (!step && budget-- <= 0) return;
  let m; try { m = JSON.parse(data); } catch { return; } if (!m || m.lume !== 1) return;
  if (m.say === "hello") { word = !met++ && typeof m.word === "string" && m.word.length > 20 ? m.word : ""; made = m.wide === true; heard.hello?.(fileOf(m)); fit(); }
  else if (m.say === "size") { if (isWide() && own === WIDE && m.at === WIDE && Number.isFinite(m.w) && m.w > WIDE) { own = Math.min(Math.round(m.w), WIDEST); fit(); } }
  else if (m.say === "moved") heard.moved?.(fileOf(m));
  else if (m.say === "link") heard.link?.(short(m.to, 300));
  else if (m.say === "place" && asked && m.id === asked.id) { asked.done(placeOf(m)); asked = null; }
  else if (m.say === "spot") { if (watched && m.key === watched.key) watched.on([m.x, m.y].every(Number.isFinite) ? { x: m.x * scale, y: m.y * scale, seen: m.seen === true } : { seen: true }); }
  else if (m.say === "answer") {
    const x = answerOf(m); if (!x) { if (m.value?.length > LIMITS.value) heard.long?.(String(m.key)); return; } const page = fileOf(m); if (page) x.page = page;
    if (m.asks && typeof m.asks === "object") x.asks = { v: short(m.asks.v, 160), hint: flat(short(m.asks.hint, 160)) };
    said = Date.now(); heard.answer?.(x, now - hands.get(x.key)?.at < 1000 && hands.get(x.key).is === JSON.stringify(x.value)); // own: the hand was on this very question, and gave this value
  }
});

// the file of the page, without the rest of the address, where a page writes what it likes
const fileOf = m => short(m.page, LIMITS.page).split(/[?#]/)[0];
const tell = m => frame?.contentWindow?.postMessage(JSON.stringify({ lume: 1, ...m }), "*"); // a page without an origin has no name to send to

// A new frame each time: nothing of the page before is left in it, and it adds no step to the way back.
export function open(stage, src, on) {
  close(); heard = on; budget = RATE; since = Date.now(); word = ""; met = 0; hands.clear();
  frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts allow-forms allow-pointer-lock");
  frame.setAttribute("allow", "fullscreen 'none'"); // the bar of the app always stands around a page
  frame.referrerPolicy = "no-referrer"; frame.title = "A página da entrega"; frame.name = "";
  frame.addEventListener("load", () => heard.load?.()); frame.src = src; made = false; chosen = null; own = WIDE; stage.append(frame); fit();
}
export const small = () => !!frame && frame.parentElement.clientWidth < 700;
export const isWide = () => small() && (chosen ?? made);
export const setWide = on => { chosen = on; fit(); };
function fit() {
  if (!frame) return; const { clientWidth: w, clientHeight: h } = frame.parentElement, s = frame.style;
  scale = isWide() ? w / own : 1; s.width = scale === 1 ? "" : `${own}px`; s.height = scale === 1 ? "" : `${h / scale}px`;
  s.transform = scale === 1 ? "" : `scale(${scale})`;
}
new ResizeObserver(fit).observe(document.querySelector("#stage"));
// A page says its answers a quarter of a second apart at most: right after one, the next may still be in it.
export const saying = () => !!frame && Date.now() - said < 300;
export function close() { frame?.remove(); frame = null; heard = {}; asked = watched = null; }
export const give = (answers, saved = false) => tell({ do: "answers", answers, saved });
export const discard = (answers, keys) => tell({ do: "discard", answers, keys });
// While the person types outside, the page can neither take the focus nor be pressed.
export const still = on => { if (frame) frame.inert = on; };
// Asks the page to say where an option stands, now and whenever it moves, and to leave room under it. It learns that something is written for it, and nothing else.
export function watch(key, value, room, on) { watched = key === null ? null : { key, on }; tell({ do: "watch", key, value, room: room / scale }); }
// What stands at a point of the page. The point is the finger of the person; only the words about it are the page's.
export function placeAt(x, y) {
  const [px, py, width, height] = [x / scale, y / scale, frame.clientWidth, frame.clientHeight].map(Math.round);
  const mine = { x: px, y: py, width, height };
  return new Promise(done => {
    const id = ++count; asked = { id, done: p => done({ ...p, ...mine }) }; tell({ do: "place", id, x: px, y: py });
    setTimeout(() => { if (asked?.id === id) { asked = null; done(placeOf(mine)); } }, 900);
  });
}
