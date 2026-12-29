"use strict";
// "Acesso de fora": the panel where the person turns it on and off, lets a device in and takes it out, and the sign in both bars while it is on.
// What happens is decided in src/access.mjs and src/connect.mjs; here it is only shown. How a phone is let in stands in connect.js. It uses el, fill, $, note and when of shell.js.
// What was typed or picked and not sent yet. Each time the panel opens, the last choice is marked while its day is ahead (chosen, in src/connect.mjs), or else "only today", and all three rights.
const FAR_PC = navigator.platform.startsWith("Win") ? "Windows" : "computador"; let farIs = null, farDrawn = ""; const farNew = { host: null, other: false, again: null, day: "", say: true, phrase: false, sure: "", wrong: "", lines: null }, farForm = { ...farNew };

const farDay = t => new Date(t).toLocaleDateString("pt-BR", { day: "numeric", month: "long" }), farHour = t => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const farDate = t => { const d = new Date(t); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-"); };
// again: null as long as the person has not touched it.
const farAgain = () => farForm.again ?? !!farIs?.chosen, farPicked = () => farForm.day || farIs?.chosen || farDate(Date.now() + 5 * 864e5);
// The days in words, so no language of the computer turns the day and the month around.
const farDays = s => Array.from({ length: s.days + 1 }, (_, i) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + i); return el("option", { value: farDate(d), selected: farDate(d) === farPicked() }, d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })); });
const farUntil = s => (s.again ? `até o fim de ${farDay(s.until)}` : "só hoje");
const farOff = async () => { const w = await app.farDo("off"); note(w ? "O acesso está desligado, mas isso ainda não está gravado. O Lume continua tentando." : "Acesso de fora desligado"); };
const farSign = () => (home.far ? el("div", { className: "afar" }, home.far.cut ? el("button", { className: "bare cut", id: "far-cut", title: "Clique para ver por quê.", onclick: farOpen }, "O celular não chega") : el("button", { className: "bare lit", title: `Ligado ${farUntil(home.far)}. Clique para ver os aparelhos.`, onclick: farOpen }, "Acesso de fora ligado"), el("button", { onclick: farOff }, "Desligar agora")) : FAR_SHUT[home.farShut] ? el("button", { className: "shut", id: "far-shut", title: "Clique para ver por quê.", onclick: farOpen }, FAR_SHUT[home.farShut]) : null);
const FAR_SHUT = { funnel: "O Lume desligou o acesso de fora", waits: "Acesso de fora fechado por enquanto" };

async function farOpen() {
  if (at) await leave(); Object.assign(farForm, farNew); farDrawn = "";
  await farLoad(true); const box = $("#far"); if (!box.open) box.showModal(); box.scrollTop = 0; box.focus(); tripBeat();
}
async function farLoad(force) {
  if (!force && !$("#far").open) return; const s = await app.far(), was = farIs; farIs = s; if (was?.pairing?.stage !== "done" && s?.pairing?.stage === "done") { farForm.say = true; farForm.phrase = false; } // the next device is asked about anew
  if (!force && JSON.stringify(s) === farDrawn) return; farDrawn = JSON.stringify(s); farDraw();
}
app.on("far", open => { load(); if (open === true) farOpen(); else farLoad(); });

// A double click is one press: its second half would fall on what the first one has just drawn there. The same for a key that is held down.
document.querySelector("#far").addEventListener("click", e => { if (e.detail > 1 && e.target.closest("button, input, label")) { e.preventDefault(); e.stopPropagation(); } }, true);
document.querySelector("#far").addEventListener("keydown", e => { if (e.repeat && ["Enter", " "].includes(e.key) && !e.target.matches("input[type=text]")) e.preventDefault(); }, true);
const farDo = async (what, ...a) => { let r; try { r = await app.farDo(what, ...a); } catch { note("Não consegui gravar no disco, então isso não mudou."); } await farLoad(true); return r; };
const farCopy = (what, name) => el("button", { onclick: async () => { if (await app.farDo("copy", what)) note(name); } }, "Copiar");
const farRadio = (group, id, on, name, set, ...more) => el("div", { className: "pick" }, el("label", {}, el("input", { type: "radio", name: group, id: `${group}-${id}`, checked: on, onchange: () => { set(); farDraw(); } }), el("span", {}, name)), ...more);

function farDraw() {
  const box = $("#far"), s = farIs, top = box.scrollTop, had = document.activeElement?.closest?.("#far") && document.activeElement.id, caret = had && document.activeElement.selectionStart;
  const trip = s && !s.problem && tripNow(s), head = el("header", {}, el("h2", { id: "far-name" }, trip ? (s.trip.pair ? "Conectar um celular" : "Ligar o acesso") : "Acesso de fora"), trip && s.pairing?.stage !== "done" ? el("button", { className: "bare", id: "trip-back", onclick: () => farDo("leave") }, "Voltar") : null, el("button", { className: "bare", id: "far-close", onclick: () => box.close() }, "Fechar"));
  if (!s) fill(box, head, el("p", {}, `O ${FAR_PC} não está oferecendo o cofre em que o Lume guarda os aparelhos autorizados. Sem ele o acesso de fora não liga.`));
  else if (s.problem) fill(box, head, farUnsaved(s), farBroken(s)); else if (trip) fill(box, head, ...trip); else fill(box, head, farUnsaved(s), farFunnel(s), farStuck(s), farLoose(s), s.renewed ? el("section", {}, el("p", {}, "O arquivo que avisa quando uma lista antiga volta tinha sumido, e o Lume fez outro: confira se todos os aparelhos autorizados ainda são seus.")) : null, ...(s.on ? farOnNow(s) : farOffNow(s)), s.on || s.devices.length ? farDevices(s) : null, farByHand(s), farLog(s));
  box.scrollTop = top; if (had && !document.getElementById(had)) box.focus({ preventScroll: true }); else if (had) { const e = document.getElementById(had); e?.focus({ preventScroll: true }); if (caret != null && e?.type === "text") e.setSelectionRange(caret, caret); }
}

// ---- on and off ----
const FAR_WRONG = { host: "Este não parece o nome completo do PC. Ele termina em .ts.net.", day: "Escolha um dia, de hoje até duas semanas.", port: "Outro programa deste PC está usando a porta do Lume. Feche esse programa e tente de novo.", start: "O Lume não conseguiu abrir a porta do acesso. Tente de novo.", disk: "Não consegui gravar no disco, então o acesso não ligou.", devices: "A lista de aparelhos não abre." };
const farMay = () => el("div", { className: "picks", role: "radiogroup", "aria-label": "O que o aparelho pode fazer" }, farRadio("far-may", "say", farForm.say, "Olhar, comentar e responder", () => { farForm.say = true; }, el("p", { className: "hint" }, "O agente trata o que vier deste aparelho como dito por você.")), farRadio("far-may", "read", !farForm.say, "Só olhar", () => { farForm.say = false; }));
function farOffNow(s) {
  const f = farForm, again = farAgain(), day = farPicked(), some = s.devices.length > 0;
  return [s.waiting ? farWaits(s.waiting) : null, el("p", { className: "lead" }, "Olhe as entregas, comente e responda pelo seu celular. Só entra o aparelho que você autorizar aqui. De fora ninguém executa programas, apaga nem muda configurações."),
    el("section", { className: "ask" }, el("div", {}, el("h3", {}, "Até quando"), el("div", { className: "picks", role: "radiogroup", "aria-label": "Até quando" },
      farRadio("far-until", "today", !again, "Só hoje", () => { f.again = false; }, el("p", { className: "hint" }, "Desliga à meia-noite, ou antes, se o Lume fechar ou o PC reiniciar.")),
      farRadio("far-until", "day", again, `Até ${farDay(`${day}T12:00`)}`, () => { f.again = true; }, el("p", { className: "hint" }, again ? "Se o PC reiniciar, o acesso volta a ligar sozinho, sem ninguém no PC para confirmar." : "Mesmo se o PC reiniciar. Você escolhe o dia."),
        again ? el("div", { className: "row" }, el("select", { id: "far-day", "aria-label": "Último dia", onchange: e => { f.again = true; f.day = e.target.value; farDraw(); } }, ...farDays(s)), el("span", { className: "hint" }, "Vale até o fim desse dia.")) : null,
        again && !s.boot ? el("div", { className: "row" }, el("span", {}, `Hoje o Lume não abre junto com o ${FAR_PC}, então ele não voltaria.`), el("button", { id: "far-boot", onclick: async () => { await app.prefs({ boot: true }); await farLoad(true); if (!farIs.boot) note(`O ${FAR_PC} não aceitou. Isso só funciona no Lume instalado.`); } }, `Abrir junto com o ${FAR_PC}`)) : null,
        again && s.boot ? el("p", { className: "hint" }, "O Lume abre depois que alguém entra na sua conta do Windows. Se o PC parar na tela de senha, o acesso espera por isso.") : null))),
      el("div", {}, el("h3", {}, some ? "Um celular novo pode" : "O celular pode"), farMay()),
      el("div", { className: "row go" }, some ? el("button", { className: "act", id: "far-go", onclick: () => tripBegin(false) }, "Ligar o acesso") : null, el("button", { className: some ? "" : "act", id: "far-connect", onclick: () => tripBegin(true) }, some ? "Conectar outro celular" : "Conectar um celular")))];
}
// Closed, and the choice stays: what is in the way, and what happens when it is not any more.
const FAR_WAITS = { port: () => "Outro programa deste PC está usando a porta do Lume.", clock: () => "O relógio deste PC marca uma hora anterior à de quando você ligou o acesso.", start: () => "O Lume não conseguiu abrir a porta do acesso.", over: w => `O acesso valia até o fim de ${farDay(w.until)}, e pelo relógio deste PC esse dia já passou.` };
const farWaits = w => el("section", { className: "on" }, el("div", {}, el("p", { className: "big" }, w.why === "over" ? "O prazo acabou" : "Fechado por enquanto"), el("p", { className: "wrong", role: "alert" }, (FAR_WAITS[w.why] || FAR_WAITS.start)(w)), el("p", { className: "hint" }, w.why === "over" ? "Se a hora do PC estiver errada, acerte o relógio e ligue de novo." : `Você ligou o acesso ${w.again ? `até ${farDay(w.until)}` : "só por hoje"}. O Lume tenta de novo a cada minuto e volta sozinho quando isso se resolver.`), farIs.taken && w.why !== "over" ? el("p", { className: "hint" }, "Até lá, o Lume tirou a ligação no Tailscale, para o celular não chegar a outro programa.") : null), el("button", { id: "far-off", onclick: async () => { await farOff(); farLoad(true); } }, "Desligar de vez"));
const farOnNow = s => [el("section", { className: "on" }, el("div", {}, el("p", { className: "big" }, s.cut ? "O celular não chega até aqui" : s.again ? `Ligado até ${farDay(s.until)}` : "Ligado só hoje"), el("p", { className: "hint" }, s.cut ? `Você ligou o acesso ${s.again ? `até o fim de ${farDay(s.until)}` : "só por hoje"}. O Lume tenta refazer a ligação no Tailscale a cada minuto.` : s.again ? "Vale até o fim desse dia. Se o PC reiniciar, volta sozinho. O PC precisa ficar ligado, sem entrar em suspensão." : "Desliga à meia-noite, ou antes, se o Lume fechar ou o PC reiniciar.")), el("button", { className: "act", id: "far-off", onclick: async () => { await farOff(); farLoad(true); } }, "Desligar agora")),
  farWay(s)];
// What Tailscale says now, and not what it said when the access was turned on.
const FAR_WAY = { install: "O Tailscale não está mais neste PC, então nenhum aparelho chega até aqui.", asleep: "O Tailscale deste PC está desligado, então nenhum aparelho chega até aqui.", login: "O Tailscale deste PC está sem conta, então nenhum aparelho chega até aqui.", https: "A opção HTTPS da sua conta do Tailscale está desligada, então nenhum aparelho chega até aqui.", lines: "O Tailscale não está apontando para o Lume, então nenhum aparelho chega até aqui.", slow: "O Tailscale não está respondendo.", foreign: "No Tailscale, uma das portas do Lume leva agora a outro programa." };
const farWay = s => (s.way?.why ? el("section", { className: "way" }, el("p", { className: "wrong", role: "alert" }, FAR_WAY[s.way.why] || FAR_WAY.lines), el("button", { id: "far-mend", onclick: () => tripBegin(false) }, "Resolver")) : null);
// What Lume could not take away at Tailscale, and the way out. The first word says how the access itself stands: closed in any case.
const FAR_STUCK = {
  changed: { text: "Alguém mudou a ligação do Lume no Tailscale, e o Lume não mexe no que não reconhece. Para tirar essa ligação, cole no Terminal os comandos de “Para desfazer”, em “Fazer à mão”.", hand: true },
  failed: { text: "O Tailscale não tirou a ligação do Lume. O Lume tenta de novo a cada minuto. Se continuar assim, cole no Terminal os comandos de “Para desfazer”, em “Fazer à mão”.", hand: true, again: true },
  install: { text: "O Tailscale não está mais neste PC, e a ligação do Lume ficou nele. Se o Tailscale voltar, o Lume a tira sozinho." },
}, FAR_SLOW = { text: "Falta o Tailscale soltar as portas do Lume: ele ainda não respondeu. O Lume tenta de novo a cada minuto.", again: true };
const farHand = () => { farForm.lines = true; farDraw(); const b = $("#far-undo"); b.scrollIntoView({ block: "center" }); b.querySelector("button").focus({ preventScroll: true }); };
function farStuck(s) {
  if (!s.stuck || s.on) return null; const m = FAR_STUCK[s.stuck] || FAR_SLOW;
  return el("section", { className: "way" }, el("p", { role: "alert" }, `O acesso está ${s.waiting ? "fechado" : "desligado"}. ${m.text}`), m.again || m.hand ? el("div", { className: "row" }, m.hand ? el("button", { id: "far-undo-go", onclick: farHand }, "Mostrar os comandos") : null, m.again ? el("button", { id: "far-release", onclick: () => farDo("release") }, "Tentar agora") : null) : null);
}
// Lines like those of Lume that it does not know, while it is off: its note was lost, somebody typed them, or another user of this PC has a Lume too.
const farLoose = s => (s.loose && !s.stuck ? el("section", { className: "way" }, el("p", { role: "alert" }, "O acesso está desligado, mas no Tailscale ainda há uma ligação para a porta do Lume. Se ninguém mais usa o Lume neste PC, tire-a: outro programa poderia usar essa porta."), el("button", { id: "far-take", onclick: async () => { await farDo("take"); } }, "Tirar a ligação")) : null);
// Lume turned it off by itself, also when nobody was there to see it.
const farFunnel = s => (s.funnel && !s.on ? el("section", { className: "on" }, el("div", {}, el("p", { className: "big" }, "O Lume desligou o acesso"), el("p", { className: "wrong", role: "alert" }, `No Tailscale, a porta ${s.funnel} foi aberta para a internet inteira (a opção Funnel). Não foi o Lume que fez isso.`), el("p", { className: "hint" }, "Desligue essa opção no Tailscale e depois ligue o acesso de novo aqui. Ele não volta sozinho.")), el("button", { id: "far-calm", onclick: () => farDo("calm") }, "Entendi")) : null);
// the disk refused it, or the list could not be read when it was made
const farUnsaved = s => (s.unsaved ? el("p", { className: "wrong", role: "alert" }, "A sua última mudança já vale, mas ainda não está gravada. O Lume continua tentando. Se ele fechar antes disso, confira aqui os aparelhos e se o acesso está desligado quando abrir de novo.") : null);
const farBroken = s => el("section", {}, el("p", {}, s.unread ? "O Lume não conseguiu ler os arquivos do acesso. Outro programa pode estar com eles abertos agora: tente de novo antes de começar uma lista vazia. Enquanto isso, o acesso não liga. O Lume também tenta sozinho a cada minuto, e o que você tinha ligado até uma data volta quando eles abrirem." : s.gone ? "A lista de aparelhos autorizados sumiu: o arquivo dela não está mais no disco. Se ele voltar, o Lume percebe sozinho, porque procura a cada minuto. Enquanto isso, o acesso não liga." : s.older ? "Esta lista de aparelhos é mais antiga do que a última mudança que você fez: algum programa, ou uma cópia de segurança, pôs uma lista velha no lugar, ou o disco não aceitou gravar aquela mudança. Nela pode haver um aparelho que você já removeu. Por segurança, o acesso não liga com ela." : "A lista de aparelhos autorizados não abre. Pode ser que o arquivo dela esteja estragado ou foi mudado por outro programa. Ou pode ser que falte a chave que abre a lista: ela fica no arquivo “Local State”, na pasta de configurações do Lume. Por segurança, o acesso não liga assim."),
  s.unread || s.gone || s.older ? null : el("p", {}, "Se você tem uma cópia desse “Local State”, tente isto antes de começar uma lista vazia: feche o Lume em “Sair”, no ícone ao lado do relógio, ponha a cópia na pasta ", el("code", {}, s.folder), " e abra o Lume de novo. Se a chave for a certa, a lista volta."),
  el("div", { className: "row" }, s.unread ? el("button", { className: "act", onclick: async () => { note(await farDo("reopen") ? "Os arquivos do acesso abriram" : "Ainda não abriu. Tente de novo daqui a pouco."); } }, "Tentar de novo") : null, el("button", { className: s.unread ? "" : "act", onclick: async () => { const w = await farDo("reset"); if (w !== undefined) note(w ? "Não consegui gravar no disco, então nada mudou." : "Lista vazia começada"); } }, "Começar uma lista vazia")), el("p", { className: "hint" }, "Os aparelhos precisam ser autorizados de novo."));

// ---- devices ----
function farDevices(s) {
  const row = d => {
    const sure = farForm.sure === d.id, rights = el("select", { id: `far-may-${d.id}`, "aria-label": `O que ${d.name} pode fazer`, onchange: async e => { const say = e.target.value === "say"; if (await farDo("allow", d.id, say)) note(`Agora “${d.name}” ${say ? "olha, comenta e responde" : "só olha"}`); } }, el("option", { value: "read", selected: !d.say }, "Só olha"), el("option", { value: "say", selected: d.say }, "Olha, comenta e responde"));
    const used = d.there ? "aberto agora" : d.last ? `último uso: ${when(d.last)}` : "ainda não usado";
    return el("li", {}, el("div", {}, el("b", {}, d.name), el("div", { className: "hint" }, `autorizado ${when(d.since)}, ${used}, entra com ${d.how === "phrase" ? "uma frase" : "digital, rosto ou PIN"}`), d.blocked ? el("div", { className: "row" }, el("span", { className: "wrong" }, "Parado depois de dez frases erradas."), el("button", { onclick: async () => { if (await farDo("unblock", d.id)) note(`“${d.name}” pode tentar de novo`); } }, "Liberar")) : null),
      rights, el("button", { id: `far-out-${d.id}`, className: sure ? "act" : "bare", "aria-label": `${sure ? "Remover mesmo" : "Remover"} ${d.name}`, onclick: () => { if (!sure) { farForm.sure = d.id; farDraw(); } else { farForm.sure = ""; farDo("remove", d.id).then(r => { if (r) note(`“${d.name}” não entra mais`); }); } } }, sure ? "Remover mesmo" : "Remover"));
  };
  return el("section", {}, el("h3", {}, "Aparelhos autorizados"), s.devices.length ? el("ul", { className: "devices" }, ...s.devices.map(row)) : el("p", { className: "hint" }, "Nenhum ainda."), s.on ? farPair(s) : null);
}
const farHourly = p => `Muitos códigos errados em uma hora. O Lume só gera outro depois das ${farHour(p.until)}. Se não foi você, desligue o acesso.`;
const farUnpair = async () => { await farDo("unpair"); note("Pedido cancelado"); };
const farSplit = (t, n) => t.match(new RegExp(`.{${n}}`, "g")).join(" ");
function farPair(s) {
  const p = s.pairing;
  if (p?.stage === "code") return el("div", { className: "pair" }, el("p", {}, "No aparelho, abra o endereço que está em “Fazer à mão” e digite este código:"), el("p", { className: "digits", "aria-label": `Código ${p.code}` }, farSplit(p.code, 4)), el("div", { className: "row" }, el("span", { className: "hint" }, `Vale até ${farHour(p.until)}, para um aparelho só.`), el("button", { id: "far-unpair", onclick: farUnpair }, "Cancelar")));
  if (p?.stage === "asks") return el("div", { className: "pair" }, farAsks(p)); if (p?.stage === "enrol") return el("div", { className: "pair" }, farEnrol(p));
  return el("div", { className: "pair" }, p?.stage === "done" ? el("p", { role: "status" }, el("b", {}, `“${p.name}” está pronto. `), "Ele já pode entrar.") : null,
    p?.stage === "over" ? el("p", { className: "wrong", role: "alert" }, p.why === "codes" ? "Cinco códigos errados, então aquele não vale mais. Se não foi você, não gere outro agora." : p.why === "hour" ? farHourly(p) : "O tempo acabou e nada foi autorizado.") : null,
    el("h4", {}, s.devices.length ? "Conectar outro aparelho" : "Conectar um aparelho"), farMay(), el("div", { className: "row" }, el("button", { className: s.devices.length ? "" : "act", id: "far-connect", onclick: () => tripBegin(true) }, s.devices.length ? "Conectar outro celular" : "Conectar um celular")));
}

// ---- by hand: for a notebook, for another name, and for when Tailscale does not take it from Lume ----
function farByHand(s) {
  const f = farForm, host = f.host ?? s.host, field = !s.host || f.other;
  const send = async () => { f.lines = true; const w = await app.farDo("on", { host: f.host ?? s.host, day: farAgain() ? farPicked() : null }); if (w === "off") { f.wrong = ""; await farLoad(true); return note("Acesso de fora desligado"); } const ok = !w || w === "on"; f.wrong = ok ? "" : FAR_WRONG[w] || "Não deu certo. Tente de novo."; await farLoad(true); if (!ok && farIs?.waiting) { f.wrong += " A escolha de antes continua valendo."; farDraw(); } if (ok) note("Acesso de fora ligado"); if (w === "host") $("#far-host")?.focus(); };
  const code = async () => { const w = await farDo("pair", { say: f.say, phrase: f.phrase }); if (w === "many") note("Já são vinte aparelhos. Remova um antes."); else if (w && w !== "hour") note("O acesso está desligado."); /* "hour" stands in the panel */ };
  return el("details", { id: "far-lines", open: !!f.lines, ontoggle: e => { if (e.target.isConnected) f.lines = e.target.open; } }, el("summary", { id: "far-lines-name" }, "Fazer à mão"), el("p", {}, "Para um notebook, para usar outro nome, ou se o Lume não conseguir falar com o Tailscale sozinho."),
    s.on ? el("div", { className: "cmd" }, el("div", {}, el("b", {}, "O endereço no aparelho"), farCopy("address", "Endereço copiado")), el("code", {}, s.address), el("p", { className: "hint" }, "Abra no navegador, com o Tailscale ligado no aparelho e na mesma conta.")) : el("div", { className: "cmd" }, el("div", {}, el("b", {}, "O nome deste PC no Tailscale"), field ? null : el("button", { id: "far-other", onclick: () => { f.other = true; farDraw(); $("#far-host").focus(); } }, "Outro nome")),
      field ? el("label", { className: "field" }, el("input", { type: "text", id: "far-host", "aria-label": "Nome deste PC no Tailscale", value: host, placeholder: "meu-pc.minha-rede.ts.net", spellcheck: false, autocomplete: "off", oninput: e => { f.host = e.target.value; }, onkeydown: e => { if (e.key === "Enter") send(); } }), el("span", { className: "hint" }, "No site do Tailscale, em Machines, clique neste PC e copie o nome completo, que termina em .ts.net.")) : el("code", {}, s.host),
      f.wrong ? el("p", { className: "wrong", role: "alert" }, f.wrong) : null, el("div", { className: "row" }, el("button", { id: "far-hand", onclick: send }, "Ligar à mão"), el("span", { className: "hint" }, "O Lume tenta fazer a ligação. Se não conseguir, cole os comandos abaixo."))),
    el("label", { className: "check" }, el("input", { type: "checkbox", id: "far-phrase", checked: f.phrase, onchange: e => { f.phrase = e.target.checked; farDraw(); } }), el("span", {}, "Aceitar uma frase, se o aparelho não tiver digital, rosto nem PIN")), f.phrase ? el("p", { className: "hint" }, "É mais fraco: quem tiver o aparelho e souber a frase entra.") : null,
    s.on ? el("div", { className: "row" }, el("button", { id: "far-new", onclick: code }, "Gerar um código")) : null,
    el("div", { className: "cmd" }, el("div", {}, el("b", {}, "Para começar, no Terminal"), farCopy("on", "Comandos copiados. Cole no Terminal.")), el("code", {}, s.commands.on.join("\n"))),
    el("div", { className: "cmd", id: "far-undo" }, el("div", {}, el("b", {}, "Para desfazer"), farCopy("off", "Comandos copiados. Cole no Terminal.")), el("code", {}, s.commands.off.join("\n"))),
    el("p", { className: "hint" }, "Ao desligar, o Lume desfaz isso sozinho. Só use se ele avisar que não conseguiu."));
}

// ---- the log ----
const FAR_DID = { "gate on": "Acesso ligado", "gate off": "Acesso desligado", "gate closed": "O Lume fechou", "gate waits: over": "Fechado: a data passou, pelo relógio do PC", "gate waits: clock": "Fechado: o relógio do PC está atrasado", "gate waits: port": "Fechado: a porta está com outro programa", "gate waits: start": "Fechado: a porta não abriu", "pair asks": "Digitou o código e pediu para entrar", "pair accepted": "Aceito por você", "pair refused": "Recusado por você", "pair no": "Código errado, ou sem pedido aberto", "pair too many wrong codes": "Cinco códigos errados, o código foi cancelado",
  "enrol passkey": "Autorizado, com digital, rosto ou PIN", "enrol phrase": "Autorizado, com uma frase", "enrol no": "Não terminou a autorização", "enter ok": "Entrou", "enter back": "Voltou, sem pedir a digital de novo", "enter no": "Tentou entrar e não conseguiu", "session ended": "A sessão terminou", "session left": "Saiu", "session off": "A sessão terminou: acesso desligado", "session removed": "A sessão terminou: aparelho removido", "session levels": "A sessão terminou: mudou o que ele pode", "session ended at the PC": "A sessão terminou: outra pasta foi aberta",
  "device removed": "Aparelho removido", "levels read": "Agora só olha", "levels read say": "Agora olha, comenta e responde", "devices begun again": "Lista de aparelhos começada de novo" };
const FAR_CALLS = { open: "Abriu uma entrega", seen: "Marcou como visto", "read-notices": "Leu os avisos", answers: "Salvou respostas", comment: "Comentou", "comment-piece": "Comentou uma peça", pass: "Marcou se espera resposta" };
const FAR_NOT = { level: "não tem permissão", gone: "não existe mais", bad: "pedido inválido", large: "grande demais", failed: "deu erro no Lume" };
function farDid(l) {
  const known = FAR_DID[`${l.what} ${l.result}`]; if (known) return known; if (l.what === "request") return `Pedido estranho, recusado (${l.result})`;
  const call = /^(?:GET|POST) \/api\/([\w-]+)/.exec(l.what)?.[1], name = FAR_CALLS[call] || (call ? "Pediu algo" : l.what); return l.result === "ok" ? name : `${name}: ${FAR_NOT[l.result] || l.result}`;
}
const farLog = s => el("details", { id: "far-said", open: !!$("#far-said")?.open }, el("summary", { id: "far-log" }, "Registro do que aconteceu"), s.log.length ? el("ol", {}, ...s.log.map(l => el("li", {}, el("time", {}, when(l.at)), el("span", {}, l.device ? el("b", {}, `${l.device}: `) : null, `${farDid(l)}${l.before ? ` (mais ${l.before} iguais antes)` : ""}`)))) : el("p", { className: "hint" }, "Nada ainda."));
