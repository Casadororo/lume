// Lume, seen from the phone or from the browser of a laptop: look, comment and answer, nothing else. The gate (src/gate)
// says who is in; this puts the right thing on the screen, and takes it off when the session ends.
import * as gate from "/gate.js";
import * as door from "/door.js";
import * as home from "/home.js";
import * as room from "/room.js";
import * as answers from "/answers.js";
import * as questions from "/questions.js";
import { $, fill, forget, note, touched, unnote } from "/look.js";
import * as main from "/main.js";
import * as sent from "/sent.js";
import { empty, join, leftBehind, load, meet, now, onChange, part, rest, returned, stir, stored, sweep, take, wipe } from "/state.js";

room.join(answers); main.join(answers, questions); // the one place where answering comes in
join([answers, questions, room, main, sent]); // what this browser keeps until it is sent
const waits = () => answers.any() || questions.any() || home.any() || room.any() || sent.any() || leftBehind();
const forget_ = () => { answers.clear(); questions.clear(); room.forget(); home.reset(); sent.clear(); };
let stop = null, was = null, state = "", mine = 0, leaving = false, back = false, begun = false, told = ""; // back: what was kept has just been taken in. told: what there is to say about it, once the PC has said what it has

function draw() { let say = ""; if (back && now.read) { back = false; answers.settle(); questions.settle(); say = [returned(main.gone(draw).length > 0), sent.told(), told].filter(Boolean).join(" "); } if (room.isOpen()) room.refresh(); else if (state === "in") { $("#app").hidden = false; home.draw(); } if (say) note(say, 12000); }
let soon = 0; const arrived = () => { clearTimeout(soon); if (touched()) soon = setTimeout(arrived, 100); else draw(); };
onChange(arrived); room.onClose(() => { home.draw(); });
home.onLeave(async keep => { part(keep); forget_(); was = null; leaving = true; await gate.leave().catch(() => {}); leaving = false; }, waits);

async function begin(info, turn) {
  now.can = new Set(info.levels || []); now.device = info.name || ""; const said = await take(); if (turn !== mine) return; back = true; told = said;
  try { await load(); } catch { if (turn === mine && state === "in") note("A lista não chegou. Tentando de novo."); }
  if (turn !== mine) return; if (was) { const back = was; was = null; await room.back(back); }
  if (turn !== mine) return; draw();
  stop = gate.stream(what => { if (what === "open" || what === "changed") load().catch(() => {}); });
}
gate.onState((next, info = {}) => {
  const from = state; state = next; const turn = ++mine; if (next === "out" || next === "again") meet();
  // the network went for a moment: what was open is only covered, and stands there again when the PC answers
  if (next === "off" && from === "in") {
    if ($("#sheet").open) $("#sheet").close(); document.body.classList.add("away"); $("#door").hidden = false; door.draw(next, info); return;
  }
  const covered = document.body.classList.contains("away"); document.body.classList.remove("away");
  if (next === "in") {
    door.draw("in"); $("#door").hidden = true; if (covered && now.read) load().catch(() => {}); else begin(info, turn); return;
  }
  // nothing of what was shown stays on the screen; what was chosen and not saved stays in memory and in this browser, for the same device
  const wasIn = from === "in" || covered; if (wasIn) rest(); stop?.(); stop = null; if ($("#sheet").open) $("#sheet").close(); fill($("#sheet"));
  was = room.put() || was; $("#app").hidden = true; if (wasIn) { home.put(); empty(); forget(); $("#note").hidden = true; $("#note").textContent = ""; }
  if (next === "new") { was = null; if (begun) wipe(); forget_(); } // another device from here on, or the same one let in anew. The first call only says that nothing is known yet
  $("#door").hidden = false; door.draw(next, info, { wasIn: wasIn && (next === "out" || next === "again") && !leaving, waits: () => waits() || stored() });
}); begun = true;

// The way back of the phone: from a delivery to the list. The address never says where one is.
// Going back takes a moment. Until it is done nothing else is asked of the history: twice would lead out of Lume.
let inRoom = false, going = false;
function step() {
  const there = history.state?.at === "room"; if (going || inRoom === there) return;
  if (inRoom) history.pushState({ at: "room" }, ""); else { going = true; history.back(); }
}
new MutationObserver(() => { inRoom = document.body.classList.contains("in"); step(); }).observe(document.body, { attributeFilter: ["class"] });
addEventListener("popstate", e => { if (going) { going = false; step(); return; } if (room.isOpen() && e.state?.at !== "room") room.goOut(); });
// Awake again: what is new is fetched at once, and until it is here what stands on the screen is not called new.
const OLD = "Buscando o que há de novo. O que está na tela pode estar desatualizado."; const STALE = "Não consegui buscar o que há de novo. O que está na tela pode estar desatualizado."; let slept = 0, wakes = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { slept = Date.now(); return; } if (state !== "in") return;
  const tell = setTimeout(() => { if (state === "in") note(OLD, 60000); }, Date.now() - slept > 20000 ? 0 : 800);
  const mine = ++wakes, fetch = () => load().then(() => { unnote(OLD); unnote(STALE); }, () => { if (mine !== wakes || state !== "in") return; note(STALE, 60000); setTimeout(() => { if (mine === wakes && state === "in" && !document.hidden) fetch(); }, 5000); }).finally(() => clearTimeout(tell));
  fetch();
});

sweep(); gate.start({ app: "lume" }).catch(() => {});

// With the on-screen keyboard open, a tap on a button of the page leaves the field in peace: the keyboard would close, the page would move, and the tap
// would land beside the button.
for (const q of ["#home", "#talk"]) $(q).addEventListener("mousedown", e => { if (e.target.closest("button") && document.activeElement?.matches(`${q} textarea`)) e.preventDefault(); });
