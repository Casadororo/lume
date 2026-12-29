"use strict";
// The balloon of a choice that asks for words. Nothing of a page can be here, so what is typed was typed by the person. The press that saves the answer, here or in the strip, saves its words.
const box = document.querySelector("#note"), what = box.querySelector("b"), area = box.querySelector("textarea"), told = box.querySelector("p"); let slot = null;
const fit = () => { told.textContent = area.value.length >= 4000 ? "Cabem 4000 letras. O que passar disso não entra." : ""; strip.say("size", box.offsetWidth, box.offsetHeight); };
box.querySelector("button").onclick = () => strip.say("fold");
area.addEventListener("input", () => { strip.say("text", slot, area.value); fit(); });
addEventListener("keydown", e => { if (e.isComposing) return; if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey && e.target === area)) { e.preventDefault(); if (e.ctrlKey) strip.say("save"); else strip.say("fold"); } });
// The wheel over the balloon moves the page, but for a long text, which moves itself.
addEventListener("wheel", e => { if (e.target !== area || area.scrollHeight <= area.clientHeight) strip.say("wheel", e.clientX, e.clientY, e.deltaX, e.deltaY); }, { passive: true });
strip.on(({ slot: now, label, hint, text, focus, h, c }) => {
  if (h) { document.documentElement.style.setProperty("--h", h); document.documentElement.style.setProperty("--c", c); }
  what.textContent = label; area.placeholder = hint || "Escreva aqui o que você quer";
  if (slot !== now) { slot = now; area.value = text; if (!focus) area.blur(); /* other words above it, and not by the hand: nobody goes on typing under them */ } if (focus) area.focus(); fit();
});
document.fonts.load("600 15px Archivo").then(fit);
