// Before the code: Lume becomes an icon on the phone. Chrome on Android offers that to the page (beforeinstallprompt); where nothing is offered, the way through
// the menu of the browser is told. An iPhone has only its own way, and keeps what the icon holds apart from Safari. A computer goes to the code at once.
import { el, sign } from "/look.js";

const agent = navigator.userAgent, inIcon = () => navigator.standalone === true || ["standalone", "fullscreen", "minimal-ui"].some(m => matchMedia(`(display-mode: ${m})`).matches);
// In the app itself standalone is true, and other browsers do not have it.
const kind = navigator.standalone === false && navigator.maxTouchPoints > 0 && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\//.test(agent) ? "iphone" : /Android/.test(agent) ? "android" : "";
const PATIENCE = 2500; // a browser that offers it does so in a moment
let offer = null, late = false, done = false, past = false, tell = () => {};
addEventListener("beforeinstallprompt", e => { e.preventDefault(); offer = e; if (wanted()) tell(); });
addEventListener("appinstalled", () => { done = true; offer = null; if (wanted()) tell(); });
setTimeout(() => { late = true; if (wanted()) tell(); }, PATIENCE);

export const onOffer = f => { tell = f; };
export const wanted = () => !!kind && !past && !inIcon();
const skip = () => el("button", { className: "bare skip", type: "button", onclick: () => { past = true; tell(); } }, "Continuar sem instalar");
const steps = (...l) => el("ol", { className: "todo" }, ...l.map(x => el("li", {}, x)));

async function install() {
  const mine = offer; offer = null; if (!mine) return; late = true;
  try { mine.prompt(); if ((await mine.userChoice).outcome === "accepted") done = true; } catch { /* the menu of the browser is still there */ } tell();
}
export function view() {
  if (kind === "iphone") return [sign("Coloque o Lume na Tela de Início"), steps("No Safari, toque em Compartilhar.", "Toque em “Adicionar à Tela de Início”.", "Abra o Lume pelo ícone e digite o código que está no PC."), el("p", { className: "still" }, "O código vale só onde você digitar, e o ícone e o Safari são dois lugares."), skip()];
  if (done) return [sign("Abra pelo ícone"), el("p", {}, "O Lume foi para a tela inicial do celular. Abra por lá e digite o código que está no PC."), el("p", { className: "still" }, "O ícone pode levar alguns segundos para aparecer."), skip()];
  if (offer || !late) return [sign("Instale o Lume neste celular"), el("p", {}, "Ele vira um ícone na tela inicial. Depois é só digitar o código que está no PC."), el("button", { className: "act big", type: "button", disabled: !offer, onclick: install }, offer ? "Instalar" : "Um momento…"), skip()];
  return [sign("Instale o Lume neste celular"), steps("Abra o menu do navegador, no canto da tela.", "Toque em “Instalar aplicativo” ou “Adicionar à tela inicial”.", "Abra o Lume pelo ícone e digite o código que está no PC."), el("p", { className: "still" }, "Se o ícone do Lume já está no celular, abra por ele."), skip()];
}
