"use strict";
const box = document.querySelector("#strip"), make = (name, text, more = {}) => Object.assign(document.createElement(name), { textContent: text }, more); let shown = false;
strip.on(({ count, state, h, c }) => {
  if (h) { document.documentElement.style.setProperty("--h", h); document.documentElement.style.setProperty("--c", c); }
  const done = { saved: "Salvo para o agente", failed: "Não consegui salvar. Tente de novo." }[state], was = shown; shown = !!(count || done); box.className = `${state === "saved" ? "done" : ""}${was ? "" : " in"}`;
  box.replaceChildren(make("span", done || `${count} ${count === 1 ? "escolha" : "escolhas"} por salvar`), ...(state === "saved" ? [] : [make("button", "Descartar", { onclick: () => strip.discard() }), make("button", "Salvar", { className: "act", title: "Ctrl+S", onclick: () => strip.save() })]));
  const s = getComputedStyle(box); strip.size(Math.ceil(box.offsetWidth + parseFloat(s.marginLeft) + parseFloat(s.marginRight)), Math.ceil(box.offsetHeight + parseFloat(s.marginTop) + parseFloat(s.marginBottom)));
});
document.fonts.load("600 15px Archivo");
