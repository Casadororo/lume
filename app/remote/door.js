// The way in: a device that is new, one that waits for the PC, one that has to show the finger again, and a PC that
// does not answer. The gate does all of it (see src/gate); this only draws its states.
import * as gate from "/gate.js";
import * as install from "/install.js";
import { el, fill, letterAll, sign, $ } from "/look.js";

const WHY = {
  no: "Não foi aceito. Confira e tente de novo.", wait: "Muitas tentativas. Espere um pouco e tente de novo.",
  pc: "Este aparelho está bloqueado. Libere-o no Lume, no PC.", cancelled: "A confirmação foi cancelada.",
  off: "O PC não respondeu.", busy: "Já há um pedido em andamento.", proof: "Este aparelho não tem digital nem rosto cadastrado.",
};
const later = e => (e.retry ? ` Tente em ${e.retry > 90 ? `${Math.ceil(e.retry / 60)} min` : `${e.retry} s`}.` : "");
const guess = () => { // a first name for the device, which the person can change
  const u = navigator.userAgent;
  return /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? "Celular" : /Linux/.test(u) ? "Notebook" : "Computador";
};

let wrong = "", refused = false, busy = false, drawn = "", kept = {}, naming = false;
const again = () => draw(gate.state, last.info); const last = { info: {} };
async function run(f, why = {}) {
  if (busy) return; busy = true; wrong = ""; refused = false; again();
  try { await f(); } catch (e) { refused = e.code === "no"; wrong = why[e.code] || (WHY[e.code] || "Não deu certo. Tente de novo.") + later(e); }
  busy = false; if (gate.state !== "in") again();
}
const act = (text, props = {}) => el("button", { className: "act big", disabled: busy, ...props }, busy ? "Um momento…" : text);
const lamp = el("img", { src: "/icon.svg", alt: "", className: "lamp" }); // one for good: without a network it could not be asked for again
const field = (label, props) => el("label", {}, el("span", {}, label),
  el("input", { ...props, value: kept[props.name] ?? props.value ?? "", oninput: e => { kept[props.name] = e.target.value; props.oninput?.(e); } }));
const form = (onsubmit, ...kids) => el("form", { noValidate: true, onsubmit: e => { e.preventDefault(); onsubmit(); } }, ...kids);
const words = w => el("div", { className: "six", role: "img", "aria-label": String(w).split("").join(" ") },
  ...String(w).replace(/^(\d{3})(\d{3})$/, "$1 $2").split(" ").map(x => el("span", {}, x)));

const VIEWS = {
  new: () => {
    if (install.wanted()) return install.view();
    const go = () => {
      const code = (kept.code || "").replace(/\D/g, ""), name = (kept.name || guess()).trim();
      if (code.length !== 8) { wrong = "O código tem 8 números."; again(); return; }
      run(() => gate.pair(code, name).catch(e => { if (e.code === "no") { kept.code = ""; kept.last = 0; } throw e; }), { no: "Não foi aceito. Veja o código que está agora no PC e digite de novo." });
    };
    return [sign("Digite o código"), el("p", {}, "São os 8 números que estão na tela do PC."),
      // it goes on by itself after the last digit; with the name open it waits for the button
      form(go, field("Código de 8 números", { name: "code", inputMode: "numeric", autocomplete: "one-time-code", maxLength: 40, readOnly: busy,
        className: "code", placeholder: "0000 0000", oninput: e => {
          const t = e.target.value.replace(/\D/g, "").slice(0, 8), more = t.length > (kept.last || 0); kept.last = t.length; e.target.value = kept.code = t.replace(/^(\d{4})(\d)/, "$1 $2");
          if (t.length === 8 && more && !naming) go();
        } }),
      naming ? field("Nome deste aparelho", { name: "name", value: guess(), maxLength: 40, autocomplete: "off" })
        : el("p", { className: "still named" }, `No PC este aparelho vai se chamar “${kept.name || guess()}”. `, el("button", { className: "bare", type: "button", onclick: () => { naming = true; again(); $("#door [name=name]")?.select(); } }, "Mudar o nome")),
      act("Continuar"))];
  },
  waiting: info => [sign("Confira no PC se os números são iguais"), words(info.words || ""),
    el("p", {}, "Se forem iguais, clique em “Sim, é este” no PC. Se forem diferentes, clique em “Não”."),
    el("p", { className: "still" }, "Esperando o PC…")],
  enrol: info => [sign("Quase pronto"),
    el("p", {}, info.phrase ? "Falta provar que é você. Use a digital ou o rosto deste aparelho, ou crie uma frase."
      : "Falta provar que é você. O aparelho pede a digital, o rosto ou o PIN: uma vez para guardar, outra para entrar."),
    // Some browsers want a press for each of the two: then the button "Entrar" is there.
    form(() => run(async () => { await gate.enrol(); await gate.signIn().catch(e => { if (e.code !== "cancelled") throw e; }); }), act("Usar digital ou rosto")),
    info.phrase ? form(() => {
      if ((kept.phrase || "").length < 12) { wrong = "A frase precisa de 12 letras ou mais."; again(); return; }
      run(() => gate.enrol(kept.phrase));
    }, field("Ou uma frase, com 12 letras ou mais", { name: "phrase", type: "password", autocomplete: "new-password" }),
    el("button", { className: "big", disabled: busy }, "Usar a frase")) : null],
  out: info => [sign(ended ? "A sessão terminou" : "Entrar no Lume"),
    ended ? el("p", {}, left() ? "O que você escolheu e não salvou continua aqui. Entre de novo para seguir de onde parou."
      : "Ela termina depois de uma hora sem uso, ou quando o acesso é desligado no PC. Entre de novo para seguir de onde parou.")
      : el("p", {}, "Só você entra: o aparelho confirma que é você."),
    info.how === "phrase" ? form(() => run(() => gate.signIn(kept.phrase || "")),
      field("Sua frase", { name: "phrase", type: "password", autocomplete: "current-password" }), act("Entrar"))
      : form(() => run(() => gate.signIn(), { no: "O PC não aceitou este aparelho." }), act("Entrar"))],
  again: () => [sign("Voltando ao Lume")], // it comes by itself, most times before this is seen (remote.css)
  off: () => [sign(navigator.onLine === false ? "Sem internet" : "O PC não responde"),
    el("p", {}, navigator.onLine === false ? "Este aparelho está sem rede. O Lume volta sozinho quando ela voltar."
      : "O acesso de fora pode estar desligado, o PC pode estar dormindo, ou o Tailscale deste aparelho está desconectado."),
    ended && left() ? el("p", {}, "O que você escolheu ou escreveu e não salvou continua aqui.") : null,
    ...(navigator.onLine === false ? [] : [el("p", { className: "still" }, "O acesso só se liga no PC."), form(() => run(() => gate.look()), act("Tentar de novo"))])],
};
// the PC never says why it refused, and a device that was removed there has no other way back
const anew = () => el("div", { className: "anew" }, el("p", {}, "Se este aparelho foi removido no PC, ele precisa ser conectado outra vez."),
  left() ? el("p", {}, "O que você escolheu ou escreveu e ainda não enviou se perde se você conectar de novo.") : null,
  el("button", { className: "big", disabled: busy, onclick: () => run(() => gate.forget()) }, "Conectar de novo"));
let ended = false, left = () => false;
// wasIn: the session ended by itself. waits: () => whether something chosen is not saved yet
export function draw(state, info = {}, { wasIn, waits } = {}) {
  if (waits) left = waits; if (state === "in") { kept = {}; naming = false; wrong = ""; ended = false; drawn = ""; fill($("#door")); return; }
  if (wasIn) { ended = true; if (state === "out") setTimeout(() => { if (gate.state === "out" && !busy) gate.look().catch(() => {}); }, 400); } // was it the access that was turned off? Then nobody answers any more, and that is told before the person presses "Entrar"
  if (state === "new") ended = false; last.info = info;
  if (state !== drawn.split(" ")[0]) { wrong = ""; refused = false; } // what went wrong belongs to the step where it happened
  const view = VIEWS[state]; if (!view) return;
  const at = document.activeElement?.name, fresh = !drawn.startsWith(`${state} `); drawn = `${state} `;
  delete (state === "out" || state === "enrol" ? {} : kept).phrase;
  fill($("#door"), el("div", { className: `card ${state}` }, el("div", { className: "brand" }, lamp, el("b", {}, "Lume")),
    ...view(info), el("p", { className: "wrong", role: "alert" }, wrong), refused && state === "out" ? anew() : null));
  letterAll(); if (!fresh && at) $(`#door [name="${at}"]`)?.focus(); else if (state === "new") setTimeout(() => { if (gate.state === "new" && !document.activeElement?.matches("input")) $("#door [name=code]")?.focus(); }, 200);
}
install.onOffer(() => { if (gate.state === "new") { again(); $("#door [name=code]")?.focus(); } });
// Without a network there is nothing to press: Lume looks by itself, and at first the way to the PC may need a moment longer than the network.
const lookAgain = () => { if (gate.state === "off" && !busy) gate.look().catch(() => {}); };
addEventListener("offline", () => { if (gate.state === "off") again(); });
addEventListener("online", () => { if (gate.state === "off") again(); for (const ms of [0, 2000, 5000, 10000]) setTimeout(lookAgain, ms); });
setInterval(() => { if (navigator.onLine === false && !document.hidden) lookAgain(); }, 5000);
