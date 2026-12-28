"use strict";
// What waits to be saved. Nothing of a page can be here, so what stands here is what will be saved.
const make = (name, text, more = {}) => Object.assign(document.createElement(name), { textContent: text }, more), box = document.querySelector("#strip"), says = make("span", "", { role: "status" });
const no = make("button", "Descartar", { onclick: () => strip.discard() }), yes = make("button", "Salvar", { className: "act", title: "Ctrl+S", onclick: () => strip.save() }), row = make("div", "", { className: "row" }), list = make("ul", "");
row.append(says, no, yes); box.append(list, row); let shown = false, listed = "", ready;
const fit = () => { const s = getComputedStyle(box); strip.size(Math.ceil(box.offsetWidth + parseFloat(s.marginLeft) + parseFloat(s.marginRight)), Math.ceil(box.offsetHeight + parseFloat(s.marginTop) + parseFloat(s.marginBottom))); };
// It takes no click in the first moment, nor while one follows the other, so that nothing a page does can put it under a finger that is already on its way.
const arm = () => { clearTimeout(ready); no.disabled = yes.disabled = true; ready = setTimeout(() => { no.disabled = yes.disabled = false; }, 500); };
addEventListener("pointerdown", () => { if (yes.disabled) arm(); }, true);
strip.on(({ count, state, all = [], fresh, h, c }) => {
  if (h) { document.documentElement.style.setProperty("--h", h); document.documentElement.style.setProperty("--c", c); }
  const done = { saved: "Salvo para o agente", failed: "Não consegui salvar. Tente de novo." }[state], was = shown; shown = !!(count || done); box.className = `${state === "saved" ? "done" : ""}${was ? "" : " in"}`;
  // with the comments hidden, all that would be saved stands here; the one whose balloon is open has its own words above it
  const now = JSON.stringify(all), other = now !== listed; listed = now; list.hidden = !all.length || !!done;
  if (other) { list.replaceChildren(...all.map(x => { const li = make("li", x.says, { className: x.on ? "on" : "" }); if (x.wrote) li.append(make("i", x.wrote)); return li; })); list.querySelector(".on")?.scrollIntoView({ block: "nearest" }); } // what has just changed is in sight
  says.textContent = done || `${count} por salvar`; no.hidden = yes.hidden = state === "saved"; if (fresh) arm(); fit();
});
document.fonts.load("600 15px Archivo").then(fit);
