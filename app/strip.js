"use strict";
const box = document.querySelector("#strip"), make = (name, text, more = {}) => Object.assign(document.createElement(name), { textContent: text }, more); let shown = false;
let ready;
strip.on(({ count, state, last, fresh, h, c }) => {
  if (h) { document.documentElement.style.setProperty("--h", h); document.documentElement.style.setProperty("--c", c); }
  const done = { saved: "Salvo para o agente", failed: "Não consegui salvar. Tente de novo." }[state], was = shown; shown = !!(count || done); box.className = `${state === "saved" ? "done" : ""}${was ? "" : " in"}`;
  const says = make("span", done || `${count} ${count === 1 ? "escolha" : "escolhas"} por salvar`); if (!done && last) says.append(make("small", last, { title: last }));
  box.replaceChildren(says, ...(state === "saved" ? [] : [make("button", "Descartar", { onclick: () => strip.discard() }), make("button", "Salvar", { className: "act", title: "Ctrl+S", onclick: () => strip.save() })]));
  // it takes no click in the first moment, so that nothing the page does can put it under a finger that is already on its way
  clearTimeout(ready); const act = box.querySelector(".act"); if (act && fresh) { act.disabled = true; ready = setTimeout(() => { act.disabled = false; }, 500); }
  const s = getComputedStyle(box); strip.size(Math.ceil(box.offsetWidth + parseFloat(s.marginLeft) + parseFloat(s.marginRight)), Math.ceil(box.offsetHeight + parseFloat(s.marginTop) + parseFloat(s.marginBottom)));
});
document.fonts.load("600 15px Archivo");
