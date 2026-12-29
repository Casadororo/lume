"use strict";
// What waits to be saved. Nothing of a page can be here. turn: the drawing that a press belongs to; the app saves what that one stood for, and nothing newer.
const make = (name, text, more = {}) => Object.assign(document.createElement(name), { textContent: text }, more), box = document.querySelector("#strip"), says = make("span", "", { role: "status" });
const no = make("button", "Descartar", { onclick: () => strip.say("discard", turn) }), yes = make("button", "Salvar", { className: "act", title: "Ctrl+S", onclick: () => strip.say("save", turn) }), row = make("div", "", { className: "row" }), list = make("ul", "");
row.append(says, no, yes); box.append(list, row); let shown = false, listed = "", ready, turn = 0;
const fit = () => { const s = getComputedStyle(box); strip.say("size", Math.ceil(box.offsetWidth + parseFloat(s.marginLeft) + parseFloat(s.marginRight)), Math.ceil(box.offsetHeight + parseFloat(s.marginTop) + parseFloat(s.marginBottom))); };
// It takes no click in the first moment, so that nothing a page does can put it under a finger that is already on its way, and none before what the page changed
// has been in sight: the end of its row, where nothing else lies. gate: which looking this is; the app hears when it is done, and Ctrl+S waits for the same.
let gate = 0, rows = [], met = new Set(), more = ""; const lock = on => { no.disabled = yes.disabled = on; }; lock(true);
const look = () => {
  for (const x of rows) if (x.must && !met.has(x.key)) { const r = x.li.getBoundingClientRect(); if (x.li.contains(document.elementFromPoint(r.x + 3, r.bottom - 3)) || r.bottom < list.getBoundingClientRect().top) met.add(x.key); } // or scrolled past: only the person does that
  no.disabled = false; const left = rows.some(x => x.must && !met.has(x.key)); more = left && list.scrollHeight > list.clientHeight + 2 ? ". Veja a lista até o fim" : ""; tell(); if (left) { ready = setTimeout(look, 150); return; } lock(false); strip.say("seen", gate);
};
// one that presses it in a hurry begins the moment anew
addEventListener("pointerdown", () => { if (no.disabled && ready && !hidden_) { clearTimeout(ready); lock(true); ready = setTimeout(look, 500); } }, true); let hidden_ = false;
let words = ""; const tell = () => { if (says.textContent !== words + more) { says.textContent = words + more; fit(); } };
strip.on(({ count, state, all = [], gate: g, open, covered, most, unkept, turn: t, h, c }) => {
  turn = t;
  if (h) { document.documentElement.style.setProperty("--h", h); document.documentElement.style.setProperty("--c", c); }
  const done = { saved: "Salvo para o agente", failed: "Não consegui salvar. Tente de novo.", moved: "Outra resposta foi salva enquanto isso. Veja e salve de novo." }[state], was = shown; shown = !!(count || done); box.className = `${state === "saved" ? "done" : ""}${was ? "" : " in"}`;
  // with the comments hidden, all that would be saved stands here; the one whose balloon is open has its own words above it
  const now = JSON.stringify(all.map(({ must, ...x }) => x)), other = now !== listed; listed = now; list.hidden = !all.length || state === "saved";
  if (most) list.style.maxHeight = `${most}px`;
  if (other) { const top = list.scrollTop; list.replaceChildren(...all.map(x => { const li = make("li", x.says, { className: x.on ? "on" : "" }); if (x.wrote) li.append(make("i", x.wrote)); if (x.was) li.append(make("i", x.was)); return li; })); list.scrollTop = gate === g ? top : 0; } // what has just changed stands first
  rows = all.map((x, i) => ({ key: x.key, must: x.must, li: list.children[i] }));
  words = `${done || `${count} por salvar`}${unkept && state !== "saved" ? " (o disco não aceitou guardar)" : ""}`; no.hidden = yes.hidden = state === "saved";
  if (state === "saved") more = ""; if (g !== gate || covered) { gate = g; met = new Set(); more = ""; clearTimeout(ready); lock(true); hidden_ = covered || !count || state === "saved"; if (!covered && count && state !== "saved") ready = setTimeout(look, 500); } else if (open) lock(false); tell(); fit();
});
document.fonts.load("600 15px Archivo").then(fit);
