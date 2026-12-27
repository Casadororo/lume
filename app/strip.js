"use strict";
// What waits to be saved, and the field for a choice that asks for words. Nothing of a page can be here, so what is typed was typed by the person.
const make = (name, text, more = {}) => Object.assign(document.createElement(name), { textContent: text }, more), box = document.querySelector("#strip"), says = make("span", "", { role: "status" });
const no = make("button", "Descartar", { onclick: () => strip.discard() }), yes = make("button", "Salvar", { className: "act", title: "Ctrl+S", onclick: () => strip.save() }), what = make("b", ""), area = make("textarea", "", { maxLength: 4000, rows: 2 }), field = make("label", ""), row = make("div", "", { className: "row" });
field.append(what, area); row.append(says, no, yes); box.append(field, row); let shown = false, slot = null, key = null, ready;
const fit = () => { const s = getComputedStyle(box); strip.size(Math.ceil(box.offsetWidth + parseFloat(s.marginLeft) + parseFloat(s.marginRight)), Math.ceil(box.offsetHeight + parseFloat(s.marginTop) + parseFloat(s.marginBottom))); };
area.addEventListener("input", () => { strip.write(key, area.value); fit(); });
// It takes no click in the first moment, nor while one follows the other, so that nothing a page does can put it under a finger that is already on its way.
const arm = () => { clearTimeout(ready); no.disabled = yes.disabled = true; ready = setTimeout(() => { no.disabled = yes.disabled = false; }, 500); };
addEventListener("pointerdown", e => { if (yes.disabled && e.target !== area) arm(); }, true);
strip.on(({ count, state, last, fresh, write, focus, h, c }) => {
  if (h) { document.documentElement.style.setProperty("--h", h); document.documentElement.style.setProperty("--c", c); }
  const done = { saved: "Salvo para o agente", failed: "Não consegui salvar. Tente de novo." }[state], was = shown; shown = !!(count || done); box.className = `${state === "saved" ? "done" : ""}${was ? "" : " in"}`;
  says.replaceChildren(done || `${count} ${count === 1 ? "escolha" : "escolhas"} por salvar`); if (!done && last && last !== write?.label) says.append(make("small", last, { title: last }));
  no.hidden = yes.hidden = state === "saved"; field.hidden = !write; if (!write) { slot = key = null; what.textContent = ""; }
  else { what.textContent = what.title = write.label; area.placeholder = write.hint || "Escreva aqui o que você quer"; key = write.key; if (slot !== write.slot) { slot = write.slot; area.value = write.text; } if (focus) area.focus(); }
  if (fresh) arm(); fit();
});
document.fonts.load("600 15px Archivo").then(fit);
