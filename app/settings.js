"use strict";
// "Configurações": one window for all that is chosen about the app, with its sections at the left. What is pressed takes effect at once, and when the
// disk refuses, the control goes back and says so. A section is made when it is opened, and from then on only its words and its controls change, so
// nothing is taken from under the hand. "Atualizações" is where the newer version is told and taken.
// It uses el, fill, icon, tool, ICONS, several, projects, home, all, at, load, leave, rail and start of shell.js, and farOpen of far.js.
const setBox = document.querySelector("#settings"), WIN = navigator.platform.startsWith("Win"), SET_PC = WIN ? "Windows" : "computador";
// newer: the newer version, as the app tells it; null in a copy that was not installed. wants: the person said yes while the file was still coming,
// so it goes in as soon as it is here, unless they closed the window or went to another section.
let newer = null, wants = false, setName = "", setPart = null, setAbout = null, setClock = 0, setIds = 0, setFrame = null;

const SET_SECTIONS = [["general", "Geral", "sliders"], ["notices", "Avisos", "bell"], ["folder", "Entregas", "folder"], ["agent", "Agente", "prompt"], ["far", "Acesso de fora", "phone"], ["update", "Atualizações", "fetch"], ["about", "Sobre", "info"]];
const SET_ICONS = { sliders: "M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5", prompt: "M5 4.5h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2zM7 9l3 3-3 3M13 15h4", phone: "M8.5 2.5h7a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2zM11 18.5h2", fetch: "M12 4v11M7 10.5l5 5 5-5M5 20h14", info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 11v5.5M12 7.6v.2", close: "M6 6l12 12M18 6L6 18" };

// One kind of row everywhere: a name, a line that says what it does, and the control at the right.
function setRow(name, says, ...controls) {
  const id = `set-${++setIds}`, what = el("span", { className: "what", id: `${id}-what` }, says), wrong = el("span", { className: "wrong", role: "alert" });
  const row = el("div", { className: "set-row" }, el("div", { className: "words" }, el("b", { id }, name), what, wrong), controls.length ? el("div", { className: "control" }, ...controls) : null);
  for (const c of controls) { if (c.matches(".switch, .seg")) c.setAttribute("aria-labelledby", id); c.setAttribute("aria-describedby", `${id}-what`); }
  row.named = t => { row.querySelector("b").textContent = t; }; row.says = t => { if (what.textContent !== t) what.textContent = t; }; row.wrong = t => { wrong.textContent = t; };
  return row;
}
const setGroup = (...rows) => el("div", { className: "set-group" }, ...rows);
const setSwitch = change => { const i = el("input", { type: "checkbox", className: "switch", role: "switch", onchange: () => change(i.checked) }); return i; };
// A choice of few, side by side.
function setSeg(group, options, pick) {
  const inputs = options.map(([value]) => el("input", { type: "radio", name: group, value, onchange: () => pick(value) }));
  const box = el("div", { className: "seg", role: "radiogroup" }, ...options.map(([, name], i) => el("label", {}, inputs[i], el("span", { "data-name": name }, name))));
  box.show = value => { for (const i of inputs) i.checked = i.value === value; };
  return box;
}
// what: the choice; was: what stood there, which is put back when the disk refuses.
async function setPref(row, key, value, was) {
  row.wrong(""); let kept = false;
  try { kept = await app.prefs({ [key]: value }); if (!kept) await app.prefs({ [key]: was }); } catch { /* said below */ }
  if (!kept) row.wrong("Não consegui gravar no disco, então isso não mudou.");
  await load(); settingsSync();
}

// ---- Geral ----
function setGeneral() {
  const theme = setSeg("set-theme", [["system", "Sistema"], ["light", "Claro"], ["dark", "Escuro"]], v => setPref(look, "theme", v, home.theme));
  const boot = setSwitch(async on => { opens.wrong(""); try { await app.prefs({ boot: on }); } catch { /* said below */ } await load(); if (home.bell.boot !== on) opens.wrong(`O ${SET_PC} não aceitou. Isso só funciona no Lume instalado.`); settingsSync(); });
  const look = setRow("Aparência", `Clara, escura, ou como a do ${SET_PC}.`, theme), opens = setRow(`Abrir junto com o ${SET_PC}`, "O Lume começa ao lado do relógio, sem abrir a janela.", boot);
  const stays = setRow("Ao fechar a janela", "O Lume continua ao lado do relógio e avisa o que chega.", el("button", { onclick: () => app.quit() }, "Sair do Lume"));
  return { nodes: [setGroup(look, opens), setGroup(stays)], sync() { theme.show(home.theme); boot.checked = home.bell.boot; } };
}

// ---- Avisos ----
const setTomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d.getTime(); };
// Which of the three choices a pause is: the one until the morning ends at eight sharp, which an hour from a press hardly ever does.
const setPauseIs = t => { if (!(t > Date.now())) return "off"; const d = new Date(t); return d.getHours() === 8 && !d.getMinutes() && !d.getSeconds() && !d.getMilliseconds() ? "morning" : "hour"; };
const setTill = t => { const d = new Date(t), h = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); return d.toDateString() === new Date().toDateString() ? `até às ${h}` : `até amanhã às ${h}`; };
function setNotices() {
  const sound = setSwitch(on => setPref(rings, "sound", on, home.bell.sound));
  const rings = setRow("Som", "Toca quando chega uma entrega ou um recado.", el("button", { onclick: () => app.trySound() }, "Ouvir"), sound);
  const pause = setSeg("set-pause", [["off", "Desligado"], ["hour", "Por 1 hora"], ["morning", "Até amanhã às 8h"]], v => setPref(quiet, "pause", v === "off" ? 0 : v === "hour" ? Date.now() + 36e5 : setTomorrow(), home.bell.pause));
  const quiet = setRow("Silenciar", "", pause), list = el("div", { className: "set-group" }), title = el("h4", {}, "Som por projeto"), rows = new Map(); let drawn = "";
  const line = p => {
    const on = setSwitch(v => setPref(row, "muted", v ? home.bell.muted.filter(x => x !== p) : [...home.bell.muted, p], home.bell.muted)), row = setRow(p, "", on);
    rows.set(p, { row, on }); return row;
  };
  return { nodes: [setGroup(rings, quiet), title, list], sync() {
    const { bell } = home, names = [...new Set([...projects(), ...(home.notices || []).map(x => x.project), ...bell.muted])].sort(), now = JSON.stringify(names);
    sound.checked = bell.sound; pause.show(setPauseIs(bell.pause));
    quiet.says(bell.pause > Date.now() ? `Em silêncio ${setTill(bell.pause)}. O que chegar entra na lista.` : "Deixa tudo sem som por um tempo.");
    clearTimeout(setClock); if (bell.pause > Date.now()) setClock = setTimeout(settingsSync, Math.min(bell.pause - Date.now() + 200, 2 ** 31 - 1)); // the pause ends while this is in sight
    title.hidden = list.hidden = !home.folder;
    if (now !== drawn) { drawn = now; rows.clear(); fill(list, ...(names.length ? names.map(line) : [el("p", { className: "set-none" }, "Cada projeto aparece aqui quando entregar a primeira página.")])); }
    for (const [p, { row, on }] of rows) { on.checked = !bell.muted.includes(p); row.says(on.checked ? "Faz som quando chega algo." : "Sem som nem cartão. O que chega continua na lista."); }
  } };
}

// ---- Entregas ----
function setFolder() {
  // start() of shell.js, as the menu of before did: the box of the system asks where, and a message tells what came of it
  const open = el("button", { onclick: () => app.show() }, "Abrir a pasta"), pick = el("button", { onclick: () => start(true) }, "Trocar de pasta"), first = el("button", { className: "act", onclick: () => start(true) }, "Escolher pasta");
  const where = setRow("Pasta das entregas", "", open), holds = setRow("Nesta pasta", ""), move = setRow("Trocar de pasta", "Nada é movido: o que já foi entregue continua na pasta de antes, e o Lume passa a mostrar a nova.", pick);
  const none = setRow("Nenhuma pasta escolhida", "Tudo fica numa pasta: as páginas, as versões e os seus comentários.", first);
  where.querySelector(".what").classList.add("path");
  const has = setGroup(where, holds, move), lacks = setGroup(none);
  return { nodes: [has, lacks], sync() {
    has.hidden = !home.folder; lacks.hidden = !!home.folder; if (!home.folder) { none.says(home.lost ? `A pasta de antes não está mais lá: ${home.lost}` : "Tudo fica numa pasta: as páginas, as versões e os seus comentários."); return; }
    where.says(home.folder);
    const main = all.filter(d => d.main).length, there = [several(projects().length, "projeto", "projetos"), several(all.length - main, "página", "páginas"), several(main, "página principal", "páginas principais")].filter(Boolean);
    holds.says(there.length ? there.join(", ") : "Nada foi entregue aqui ainda.");
  } };
}

// ---- Agente ----
function setAgent() {
  let back = 0; const says = "Ensinam o agente a entregar páginas no Lume, a ler o que você escreveu e a pedir escolhas.";
  const copy = el("button", { className: "act set-copy", onclick: async () => { await app.rules(); clearTimeout(back); copy.textContent = "Copiado"; done.textContent = "Instruções copiadas"; back = setTimeout(() => { copy.textContent = "Copiar instruções"; done.textContent = ""; }, 3500); } }, "Copiar instruções");
  const done = el("span", { className: "unseen", role: "status" });
  return { nodes: [setGroup(setRow("Instruções para o agente", says, copy), setRow("Onde colar", "No arquivo CLAUDE.md do projeto em que o agente trabalha.")), done], sync() {} };
}

// ---- Acesso de fora ----
// The state in one line. The rest, and all that can be done, stands in the panel of far.js.
function setFarSays(s) {
  if (!s) return { name: "Não disponível", says: `O ${SET_PC} não oferece o cofre em que o Lume guarda os aparelhos autorizados.` };
  const n = s.devices?.length || 0, who = !n ? "Nenhum aparelho autorizado." : n === 1 ? "1 aparelho autorizado." : `${n} aparelhos autorizados.`, day = t => new Date(t).toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
  if (s.problem) return { name: "Com problema", says: "A lista de aparelhos não abre, e o acesso fica desligado." };
  if (s.on) return { name: s.again ? `Ligado até ${day(s.until)}` : "Ligado só hoje", says: who, lit: !s.cut && !s.way?.why, wrong: s.cut || s.way?.why ? "O celular não chega até aqui." : "" };
  if (s.waiting) return { name: s.waiting.why === "over" ? "O prazo acabou" : "Fechado por enquanto", says: who, wrong: "Algo impede o acesso de ligar." };
  return { name: "Desligado", says: who, wrong: s.funnel ? "O Lume desligou o acesso: a porta foi aberta para a internet." : s.stuck || s.loose ? "Ficou uma ligação no Tailscale para tirar." : "" };
}
function setAfar() {
  const row = setRow("Acesso de fora", "", el("button", { onclick: async () => { await farOpen(); if (document.querySelector("#far").open) setBox.classList.add("behind"); } }, "Gerenciar")), lead = el("p", { className: "lead" }, "Olhe as entregas, comente e responda pelo seu celular, pela sua rede do Tailscale. Só entra o aparelho que você autorizar.");
  row.classList.add("set-far"); let turn = 0;
  return { nodes: [lead, setGroup(row)], async sync() {
    const mine = ++turn, s = await app.far(); if (mine !== turn) return; const f = setFarSays(s);
    row.named(f.name); row.says(f.says); row.wrong(f.wrong || ""); row.classList.toggle("lit", !!f.lit);
  } };
}

// ---- Atualizações ----
function setUpdates() {
  const title = el("h4", {}), says = el("p", { role: "status" }), bar = el("progress", { max: 100, "aria-label": "Quanto já baixou" }), much = el("span", { className: "much", "aria-hidden": "true" }), coming = el("div", { className: "coming" }, bar, much);
  const what = el("ul", { "aria-label": "O que mudou" }), news = el("div", { className: "news" }, el("h5", {}, "O que mudou"), what);
  const page = el("button", { className: "bare", onclick: () => app.release() }, "Ver no GitHub"), act = el("button", { className: "act", onclick: () => { wants = !!newer.version && newer.step !== "ready"; app.update("go"); update(newer); } });
  const acts = el("div", { className: "acts" }, page, act), card = el("div", { className: "set-card" }, title, says, coming, news, acts);
  const again = el("button", { onclick: () => app.update("look") }, "Procurar versão nova"), auto = setSwitch(on => setPref(alone, "update", on, newer.auto));
  const have = setRow("Versão em uso", "", again), alone = setRow("Atualizar sozinho", WIN ? "Baixa a versão nova e a instala quando você sai do Lume." : "Baixa a versão nova sozinho. Para instalar, o Ubuntu pede a sua senha.", auto);
  const box = el("div", { id: "update" }, card, setGroup(have, alone)); let drawn = "";
  return { nodes: [box], sync() {
    const s = newer; have.says(s?.have || setAbout.version); again.hidden = alone.hidden = acts.hidden = !s; title.hidden = !s;
    if (!s) { says.textContent = "Esta cópia do Lume não foi instalada, então ela não se atualiza por aqui."; says.classList.remove("wrong"); coming.hidden = news.hidden = true; return; }
    const { step, version } = s, how = `Você usa a ${s.have}. ${WIN ? "O Lume fecha, atualiza e abre de novo sozinho." : "O Ubuntu pede a sua senha, e o Lume fecha e abre de novo sozinho."} As entregas e os comentários ficam.`;
    title.textContent = version ? `Lume ${version}` : step === "none" ? "O Lume está em dia" : "Atualização";
    const words = { none: `A ${s.have}, que você usa, é a versão mais nova.`, looking: "Procurando uma versão nova…", there: how, fetching: "Baixando a versão nova…", ready: how, installing: WIN ? "Fechando para atualizar…" : "Digite a sua senha na janela do Ubuntu. O Lume fecha e abre de novo sozinho.", wrong: s.why }[step];
    if (says.textContent !== words) says.textContent = words; says.classList.toggle("wrong", step === "wrong");
    coming.hidden = step !== "fetching"; bar.value = s.percent || 0; much.textContent = `${s.percent || 0}%`;
    const list = JSON.stringify(s.news || []); if (list !== drawn) { drawn = list; fill(what, ...(s.news || []).map(t => el("li", {}, t))); } news.hidden = !s.news?.length;
    auto.checked = s.auto; page.hidden = !version && step !== "wrong";
    const busy = wants || step === "installing"; act.hidden = ["none", "looking"].includes(step); act.disabled = busy; act.textContent = step === "wrong" ? "Tentar de novo" : busy ? "Atualizando…" : "Atualizar agora"; acts.hidden = act.hidden && page.hidden;
    again.hidden = step === "wrong"; /* "Tentar de novo" is that button then */ again.disabled = busy || ["looking", "fetching"].includes(step); again.textContent = step === "looking" ? "Procurando…" : "Procurar versão nova";
  } };
}

// ---- Sobre ----
function setSobre() {
  const go = (where, name) => el("button", { onclick: () => app.page(where) }, name);
  const hero = el("div", { className: "set-hero" }, el("img", { src: "icon.svg", alt: "", width: 72, height: 72 }), el("div", {}, el("h4", {}, "Lume"), el("p", {}, `Versão ${setAbout.version}`), el("p", { className: "what" }, "Onde o agente entrega e você olha.")));
  return { nodes: [hero, setGroup(setRow("Manual", "Como usar o Lume.", go("manual", "Abrir o manual")), setRow("GitHub", "O código, as versões e onde contar um problema.", go("github", "Abrir o GitHub")),
    setRow("Registros", "O que dá errado dentro do Lume fica anotado em erros.log.", el("button", { onclick: () => app.logs() }, "Abrir a pasta de registros")), setRow("Licença", setAbout.license))], sync() {} };
}

const SET_BUILD = { general: setGeneral, notices: setNotices, folder: setFolder, agent: setAgent, far: setAfar, update: setUpdates, about: setSobre };

// ---- the window ----
function setMake() {
  Object.assign(ICONS, SET_ICONS);
  const tabs = new Map(SET_SECTIONS.map(([id, name, sign]) => [id, el("button", { "data-section": id, onclick: () => setShow(id) }, icon(sign), el("span", {}, name))]));
  const walk = e => { const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!step) return; e.preventDefault(); const l = [...tabs.values()].filter(b => !b.hidden && !b.disabled), next = l[(l.indexOf(document.activeElement) + step + l.length) % l.length]; next?.focus(); next?.click(); };
  const version = el("p", { className: "version" }), title = el("h3", { id: "settings-title" }), body = el("div", { className: "set-body" }), close = tool("close", "Fechar", () => setBox.close());
  setBox.append(el("nav", { "aria-label": "Seções", onkeydown: walk }, el("h2", { id: "settings-name" }, "Configurações"), ...tabs.values(), version), el("section", { "aria-labelledby": "settings-title" }, el("header", {}, title, close), body));
  setFrame = { tabs, version, title, body, close };
}
const setFarHere = () => !!(home.folder || home.far || home.farShut); // without a folder there is nothing to see from afar, unless the access is on all the same
function setShow(name) {
  if (!SET_BUILD[name] || (name === "far" && !setFarHere())) name = "general";
  if (name !== setName) {
    if (name !== "update") wants = false; clearTimeout(setClock); setName = name; setPart = SET_BUILD[name]();
    setFrame.body.replaceChildren(...setPart.nodes); setFrame.body.scrollTop = 0; setFrame.title.textContent = SET_SECTIONS.find(s => s[0] === name)[1];
    for (const [id, b] of setFrame.tabs) { if (id === name) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); }
    app.section(name);
  }
  settingsSync();
}
// What changed, in the window as it stands. While a new version is being put in, the app is about to end: nothing is begun that would be lost.
function settingsSync() {
  if (!setBox.open || !setPart) return; const busy = newer?.step === "installing", far = setFarHere();
  if (busy && setName !== "update") { setShow("update"); return; }
  setFrame.tabs.get("far").hidden = !far; if (!far && setName === "far") { setShow("general"); return; }
  for (const b of setFrame.tabs.values()) b.disabled = busy; setFrame.close.disabled = busy; setBox.closedBy = busy ? "none" : "closerequest";
  setFrame.tabs.get("update").classList.toggle("waits", !!newer?.version); setFrame.version.textContent = `Lume ${setAbout.version}`;
  setPart.sync();
}

// section: general, notices, folder, agent, far, update or about. None: the one that was open, until the app ends.
async function settingsOpen(section) {
  if (at) await leave(); // the page of a delivery lies over the window
  while (!("folder" in home)) await new Promise(y => setTimeout(y, 20)); // a window that was just made does not know the folder yet
  const name = section || setName || await app.section(); setAbout ||= await app.about(); if (!setFrame) setMake();
  if (!setBox.open) { setBox.showModal(); setBox.focus(); }
  setShow(name);
}
const settingsShut = () => { if (newer?.step !== "installing") setBox.close(); }; // something else is to be looked at
setBox.addEventListener("close", () => { if (setBox.open) return; /* opened again before this was heard */ wants = false; setName = ""; setPart = null; clearTimeout(setClock); setBox.classList.remove("behind"); });
// A double click is one press: its second half would fall on what the first one has just drawn there. The same for a key that is held down.
setBox.addEventListener("click", e => { if (e.detail > 1 && e.target.closest("button, input, label")) { e.preventDefault(); e.stopPropagation(); } }, true);
setBox.addEventListener("keydown", e => { if (e.repeat && ["Enter", " "].includes(e.key)) e.preventDefault(); }, true);
document.querySelector("#far").addEventListener("close", () => { setBox.classList.remove("behind"); settingsSync(); });
app.on("far", () => settingsSync()); app.on("settings", () => settingsOpen());

// The newer version, told by the app. A step that ends changes words, and takes no button from under the hand.
function update(s) {
  const other = s?.version !== newer?.version || !s !== !newer; newer = s;
  if (s?.step === "wrong") wants = false; if (s?.step === "ready" && wants) { wants = false; app.update("go"); }
  if (other && !at) rail(); settingsSync();
}
