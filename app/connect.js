"use strict";
// "Conectar um celular", inside the panel "Acesso de fora" (far.js): one screen that goes by itself from the press to the finger. What happens is decided in
// src/connect.mjs; here it is only shown, and the window tells every few seconds whether it is in front, because only then there is a code.
// It uses el, $ and note of shell.js, and farIs, farForm, farAgain, farPicked, farDo, farSplit, farHour and FAR_WRONG of far.js.
const TRIP_SVG = "http://www.w3.org/2000/svg", tripSvg = (name, props, ...kids) => { const e = document.createElementNS(TRIP_SVG, name); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); e.append(...kids); return e; };
// Always dark on white, with its quiet edge: a camera reads that in both themes. Whole pixels for each module, so that the edges are sharp.
const tripSquare = (q, name) => tripSvg("svg", { class: "square", role: "img", "aria-label": name, viewBox: `0 0 ${q.n} ${q.n}`, width: q.n * Math.floor(246 / q.n), height: q.n * Math.floor(246 / q.n), "shape-rendering": "crispEdges" }, tripSvg("rect", { width: q.n, height: q.n, fill: "#fff" }), tripSvg("path", { d: q.path, fill: "#000" }));

const tripBegin = async pair => {
  const f = farForm, w = await farDo("begin", { pair, say: f.say, phrase: f.phrase, day: farAgain() ? farPicked() : null });
  if (w === "many") note("Já são vinte aparelhos. Remova um antes."); $("#far").scrollTop = 0; if (farIs?.trip) $("#far").focus();
};

// ---- the window is in front, or not ----
const tripFront = () => (document.visibilityState !== "visible" ? "hidden" : document.hasFocus() ? "front" : "behind"), tripBeat = () => { if ($("#far").open && farIs) app.farDo("here", tripFront()).catch(() => {}); };
setInterval(tripBeat, 4000); document.addEventListener("visibilitychange", tripBeat); for (const what of ["focus", "blur"]) addEventListener(what, tripBeat);
// A device that is ready is told of once, and not again each time the panel opens.
document.querySelector("#far").addEventListener("close", () => { app.farDo(farIs?.pairing?.stage === "done" ? "unpair" : "leave").catch(() => {}); });

// ---- what is missing: one sentence, and one button ----
// auto: Lume looks tripAgain by itself, and goes on when it is there.
const tripAgain = () => farDo("again"), tripPage = (name, what) => ({ name, go: () => app.farDo("page", what) }), tripTyped = what => ({ typed: what, name: "Copiar", go: async () => { if (await app.farDo("copy", what)) note("Copiado. Cole no Terminal."); } }), tripRetry = { name: "Tentar de novo", go: tripAgain };
const TRIP_LACKS = {
  install: () => ({ big: "Falta o Tailscale neste PC", text: "É ele que leva o Lume até o seu celular, só entre os seus aparelhos. Instale e entre com a sua conta.", act: tripPage("Baixar o Tailscale", "download"), auto: true }),
  asleep: s => ({ big: "O Tailscale deste PC está desligado", text: s.linux ? "Ligue-o com este comando no Terminal:" : "Abra o Tailscale e ligue a conexão.", act: s.linux ? tripTyped("up") : tripPage("Abrir o Tailscale", "app"), auto: true }),
  login: s => ({ big: "O Tailscale deste PC está sem conta", text: s.linux ? "Entre com este comando no Terminal:" : "Abra o Tailscale e entre com a sua conta.", act: s.linux ? tripTyped("up") : tripPage("Abrir o Tailscale", "app"), auto: true }),
  https: () => ({ big: "Falta ligar algo na sua conta do Tailscale", text: "Na página que vai abrir, ligue “MagicDNS” e “HTTPS Certificates”, o que estiver desligado. Sem isso o celular não abre o endereço.", act: tripPage("Abrir essa página", "dns"), auto: true }),
  phone: s => ({ big: "Agora o celular", text: "Instale o Tailscale no celular e entre com a mesma conta.", more: "A câmera do celular abre a página dele por este quadrado. Se já está instalado, abra o Tailscale no celular e ligue.", shop: s.shop, act: { name: "Já está ligado no celular", go: () => farDo("anyway") }, auto: true }),
  foreign: s => ({ big: "Outro programa já usa este caminho", text: `No Tailscale deste PC, a porta ${s.trip.port} leva a outro programa. O Lume não mexe no que não é dele: tire essa ligação e tente de novo.`, act: tripRetry }),
  funnel: s => ({ big: "O acesso não liga assim", text: `O Tailscale está abrindo a porta ${s.trip.port} para a internet inteira (a opção Funnel). Desligue essa opção e tente de novo.`, act: tripRetry }),
  rights: s => (s.linux ? { big: "O Ubuntu pede uma permissão", text: "Cole este comando no Terminal, uma vez só, e depois tente de novo:", act: tripTyped("rights"), then: tripRetry } : { big: "O Tailscale recusou o pedido", text: "Abra o Tailscale neste PC, confira se ele está com a sua conta e tente de novo.", act: tripRetry }),
  slow: () => ({ big: "O Tailscale demorou demais", text: "Ele não respondeu a tempo.", act: tripRetry }),
  failed: () => ({ big: "O Tailscale não aceitou", text: "Tente de novo. Se continuar assim, volte e use “Fazer à mão”.", act: tripRetry }),
  address: () => ({ big: "O endereço ainda não responde", text: "O Tailscale pode estar terminando de prepará-lo. Espere um pouco e tente de novo.", act: tripRetry }),
};
function tripLacks(s) {
  const t = s.trip, m = TRIP_LACKS[t.why]?.(s) || { big: "Não deu certo", text: FAR_WRONG[t.why] || (t.why === "many" ? "Já são vinte aparelhos. Remova um antes." : "Tente de novo."), act: tripRetry };
  const words = el("div", { className: "say", role: "alert" }, el("p", { className: "big" }, m.big), el("p", {}, m.text), m.act.typed ? el("code", {}, s.typed[m.act.typed]) : null, m.more ? el("p", { className: "hint" }, m.more) : null, t.press && !s.on ? el("p", { className: "hint" }, "O acesso continua desligado.") : null,
    el("div", { className: "row" }, el("button", { className: "act", id: "trip-act", onclick: m.act.go }, m.act.name), m.then ? el("button", { id: "trip-then", onclick: m.then.go }, m.then.name) : null), m.auto ? el("p", { className: "hint" }, "Quando estiver pronto, o Lume continua sozinho.") : null);
  return el("div", { className: "trip" }, m.shop ? tripSquare(m.shop, "Quadrado com o endereço da página do Tailscale") : null, words);
}

// ---- the way, as four words ----
const TRIP_STEPS = ["Preparar", "Código", "Conferir", "Digital"], tripAt = s => { const p = s.pairing?.stage; return s.trip && s.trip.step !== "ready" ? 0 : { asks: 2, enrol: 3, done: 4 }[p] ?? 1; };
const tripWay = s => { const at = tripAt(s); return el("ol", { className: "steps", "aria-label": "Etapas" }, ...TRIP_STEPS.map((name, i) => el("li", { className: i < at ? "past" : "", "aria-current": i === at ? "step" : null }, name))); };

// The question at the PC, and what comes after it. The same with a code that was made by hand.
const farAsks = p => el("div", { className: "say", role: "alert" }, el("h4", {}, `É este aparelho? “${p.name}”`), el("p", { className: "digits", "aria-label": `Números ${p.words}` }, farSplit(p.words, 3)), el("p", {}, "Só diga sim se o aparelho que está na sua mão mostra estes mesmos números."), el("div", { className: "row" }, el("button", { className: "act", id: "far-yes", onclick: async () => { if (await farDo("answer", p.id, true) === false && farIs?.pairing?.stage === "asks") note("Confira os números e clique de novo."); } }, "Sim, é este"), el("button", { id: "far-no", onclick: async () => { if (await farDo("answer", p.id, false)) note("Recusado. O aparelho não entra."); } }, "Não")));
const farEnrol = p => el("div", { className: "say", role: "status" }, el("h4", {}, `“${p.name}” foi aceito`), el("p", {}, `Termine no aparelho: ele pede a digital, o rosto ou o PIN${p.phrase ? ", ou uma frase" : ""}.`), el("div", { className: "row" }, el("span", { className: "hint" }, `Espera até ${farHour(p.until)}.`), el("button", { id: "far-unpair", onclick: farUnpair }, "Cancelar")));

function tripCode(s) {
  const p = s.pairing, more = el("button", { className: "act", id: "far-new", onclick: () => farDo("another") }, "Gerar outro código");
  if (p?.stage === "code") return [el("p", { className: "digits", "aria-label": `Código ${p.code}` }, farSplit(p.code, 4)), el("p", { className: "hint" }, `Vale até ${farHour(p.until)}. Depois aparece outro sozinho.`)];
  if (s.trip.due || (p?.stage === "over" && p.why === "late" && p.from === "code")) return [el("p", { className: "digits none", "aria-hidden": "true" }, "···· ····"), el("p", { className: "hint", role: "status" }, "O código volta quando esta janela estiver na frente.")];
  if (p?.why === "hour") return [el("p", { className: "wrong", role: "alert" }, farHourly(p)), el("div", { className: "row" }, more)];
  return [el("p", { className: "wrong", role: "alert" }, p?.why === "codes" ? "Cinco códigos errados, então aquele não vale mais. Se não foi você, não gere outro agora." : p?.why === "late" ? "Ninguém confirmou a tempo, e nada foi autorizado." : "Nenhum aparelho foi autorizado."), el("div", { className: "row" }, more)];
}
function tripReady(s) {
  const p = s.pairing; if (p?.stage === "asks") return el("div", { className: "trip" }, farAsks(p)); if (p?.stage === "enrol") return el("div", { className: "trip" }, farEnrol(p));
  if (p?.stage === "done") return el("div", { className: "trip" }, el("div", { className: "say", role: "status" }, el("p", { className: "big" }, `“${p.name}” está pronto`), el("p", {}, "Ele já pode entrar. Você pode mudar o que ele faz, ou removê-lo, em “Aparelhos autorizados”."), el("div", { className: "row" }, el("button", { className: "act", id: "trip-act", onclick: () => $("#far").close() }, "Concluir"), el("button", { id: "far-new", onclick: () => farDo("another") }, "Conectar outro"))));
  return el("div", {}, el("div", { className: "trip" }, tripSquare(s.trip.square, `Quadrado com o endereço ${s.address}`),
    el("ol", { className: "do" }, el("li", {}, "Aponte a câmera do celular para o quadrado e abra o endereço."), el("li", {}, "No celular, toque em ", el("b", {}, "Instalar"), " e abra o Lume pelo ícone."), el("li", {}, "Digite lá este código:", ...tripCode(s)))),
  el("div", { className: "row other" }, el("span", { className: "hint" }, "Num notebook, abra:"), el("code", {}, s.address), farCopy("address", "Endereço copiado")));
}
const TRIP_WAITS = { looking: ["Conferindo o Tailscale…", ""], opening: ["Ligando o acesso…", ""], preparing: ["Preparando o endereço…", "Na primeira vez isso leva até meio minuto. O quadrado aparece aqui assim que o endereço responder."] };
const tripWaits = t => el("div", { className: "trip" }, t.pair ? el("div", { className: "square blank", "aria-hidden": "true" }) : null, el("div", { className: "say", role: "status" }, el("p", { className: "big" }, TRIP_WAITS[t.step][0]), el("p", { className: "hint" }, TRIP_WAITS[t.step][1])));
// The panel while a phone is being let in. null: nothing of that kind goes on.
const tripNow = s => (s.trip ? [s.trip.pair ? tripWay(s) : null, s.trip.step === "missing" ? tripLacks(s) : s.trip.step === "ready" ? tripReady(s) : tripWaits(s.trip)] : null);
