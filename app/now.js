"use strict";
// The page "Agora" of a project (its now.json is described in src/book.mjs): where the product is, for a person who only reads. The window at the PC
// and the phone draw the same one, each with its own kit:
//   el, fill, when      as in shell.js and look.js
//   book(d)             what a version holds, or null. It throws when the PC did not answer
//   picture(d, file)    an <img>
//   paint(d, page)      the wall takes the colour of the project
//   seen(d)             this version stood in front of the person
//   there()             whether it is what the person has on the screen
//   rested()            waits until no finger is on the screen
//   lost()              the PC did not answer
const nowView = kit => {
  const { el, fill, when } = kit, WORDS = { new: "Novo", changed: "Mudou" }, STAGES = { done: "Feito", now: "Agora", next: "Depois" }, books = new Map(), lit = new Map();
  let d = null, past = 0, built = "", turn = 0, timer = 0;
  const home = () => document.querySelector("#home"), key = x => `${x.project}/${x.n}/${x.at}`, paras = t => (t || "").split(/\n\s*\n/).filter(Boolean).map(p => el("p", {}, p));

  // Of a version that is not the last one nothing is new: it is only looked at.
  const mark = i => (!past && lit.has(i.id) ? el("span", { className: "tag" }, WORDS[lit.get(i.id)]) : null);
  function item(i) {
    return el(i.picture ? "article" : "li", {}, i.picture ? kit.picture(d, i.picture) : null, el("h3", {}, i.title, ...(mark(i) ? [" ", mark(i)] : [])), ...paras(i.text));
  }
  // What has a picture stands large; the rest are lines under it. A part without items is a word to end with.
  function part(p) {
    const large = p.items.filter(i => i.picture), lines = p.items.filter(i => !i.picture);
    return el("section", { className: p.items.length ? "part" : "part word" }, el("div", { className: "in" }, el("h2", {}, p.name), ...paras(p.text),
      large.length ? el("div", { className: "cards" }, ...large.map(item)) : null, lines.length ? el("ul", { className: "lines" }, ...lines.map(item)) : null));
  }
  function versions() {
    const l = d.versions; if (l.length < 2) return el("span", {}, `Atualizado ${when(d.at)}`);
    return el("label", {}, past ? "Como estava " : "Atualizado ", el("select", { "aria-label": "Ver como estava antes", onchange: e => { past = +e.target.value === l.at(-1).n ? 0 : +e.target.value; draw(d.newest || d); } },
      ...[...l].reverse().map(v => el("option", { value: String(v.n), selected: v.n === d.n }, when(v.at)))));
  }
  function page(b) {
    const n = past ? 0 : lit.size;
    return [el("header", { className: "sign-board" }, el("div", { className: "in" }, el("div", { className: "from" }, el("b", {}, d.project), versions(), past ? el("button", { onclick: () => { past = 0; draw(d.newest || d); } }, "Voltar para a de agora") : null),
      el("h2", { className: "state" }, b.title), ...paras(b.text), n ? el("p", { className: "since" }, `${n} ${n === 1 ? "novidade" : "novidades"} desde a última vez que você olhou.`) : null,
      b.path.length ? el("ol", { className: "way" }, ...b.path.map(s => el("li", { className: s.at || "next" }, el("b", {}, el("span", { className: "unseen" }, `${STAGES[s.at || "next"]}: `), s.name), s.text ? el("span", {}, s.text) : null))) : null)),
    ...b.parts.filter(p => p.items.length || p.text).map(part)];
  }

  // May be called at any time: only another version builds the page again, and it stays where the person was reading.
  async function draw(x) {
    if (d && d.project !== x.project) { past = 0; lit.clear(); built = ""; }
    if (past && !x.versions.some(v => v.n === past)) past = 0;
    const last = x.n; for (const [id, w] of Object.entries(x.marks || {})) if (lit.get(id) !== "new") lit.set(id, w);
    const mine = ++turn, shown = past && past !== last ? { ...x, n: past, at: x.versions.find(v => v.n === past).at, newest: x } : x, k = key(shown), look = JSON.stringify([k, past, past ? 0 : [...lit], x.versions.length]);
    if (!books.has(k)) { let b; try { b = await kit.book(shown); } catch { if (mine === turn) kit.lost?.(); return; } books.set(k, b); }
    await kit.rested?.(); if (mine !== turn) return; const b = books.get(k), stay = built && d?.n === shown.n || (built && !past && !d?.newest); d = shown;
    if (built !== look) {
      const h = home(), top = h.scrollTop; h.className = "agora"; built = look;
      fill(h, ...(b ? page(b) : [el("div", { className: "empty" }, el("h2", { className: "state" }, "Esta página não abre"), el("p", {}, "O arquivo now.json desta versão não está inteiro. Peça ao agente para entregar a página Agora de novo."))])); h.scrollTop = stay ? top : 0;
    }
    if (b) kit.paint(shown, b); visit();
  }
  // Seen when it stood in front of the person for a moment. The marks stay until the person goes elsewhere.
  function visit() {
    clearTimeout(timer); if (!d || past || !d.later) return;
    timer = setTimeout(() => { if (built && !past && d.later && kit.there()) kit.seen(d); }, 1200);
  }
  addEventListener("focus", visit); document.addEventListener("visibilitychange", visit);
  return { draw, leave() { turn++; clearTimeout(timer); if (built) home().className = ""; built = ""; past = 0; lit.clear(); }, forget() { this.leave(); d = null; books.clear(); } };
};
globalThis.nowView = nowView;
