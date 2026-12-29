"use strict";
// The shelf "Já vistas", parted by the day each page last arrived, the old ones folded. The window at the PC and the phone draw the same one.

// The days are those of the calendar where the person is, not spans of 24 hours, and the week begins on Monday. A page dated ahead of now, by a clock
// that was put back, is one of today. near: what stands open; far: what is folded; titled: whether the open parts say their names.
const seenParts = (list, now = new Date()) => {
  const day = t => new Date(t).setHours(0, 0, 0, 0), today = day(now), since = (new Date(now).getDay() + 6) % 7; // days since Monday
  const name = at => {
    const ago = Math.round((today - day(at)) / 864e5); // a day with a change of the clock is not 24 hours long
    if (ago <= 3) return ago <= 0 ? "Hoje" : ago === 1 ? "Ontem" : "Últimos 3 dias";
    if (ago <= since) return "Esta semana";
    const d = new Date(at), month = d.toLocaleDateString("pt-BR", { month: "long" });
    return month[0].toUpperCase() + month.slice(1) + (d.getFullYear() === new Date(now).getFullYear() ? "" : ` de ${d.getFullYear()}`);
  };
  const near = [], far = [];
  for (const d of [...list].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
    const n = name(d.at), into = ["Hoje", "Ontem", "Últimos 3 dias"].includes(n) ? near : far;
    if (into.at(-1)?.name !== n) into.push({ name: n, list: [] }); into.at(-1).list.push(d);
  }
  const lent = !near.length; if (lent && far.length) near.push(far.shift()); // the shelf never looks empty
  return { near, far, titled: near.length > 1 || (lent && far.length > 0) };
};

// The shelf as it is drawn. What a person opened stays open, for each project, until the app or the page ends.
const seenShelf = (() => {
  const unfolded = new Set();
  const chevron = () => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "chevron"); p.setAttribute("d", "M6 9l6 6 6-6"); s.append(p); return s; };
  // project: the one chosen, "" for all of them. sole: the only one there is, whose name what is opened is kept under too, so that it stays open when a second one arrives
  const make = (project, list, sole = project) => {
    const { near, far, titled } = seenParts(list), pages = parts => parts.flatMap(p => p.list);
    return {
      // what is in sight, in the order it stands
      sight: () => [...pages(near), ...(unfolded.has(project) ? pages(far) : [])],
      // el: as in shell.js and look.js; card(d); wall: the classes of a row of cards; moved(): something was folded or unfolded
      draw({ el, card, wall, title, moved }) {
        if (!list.length) return null;
        const part = named => p => [named ? el("h3", { className: "age" }, p.name) : null, el("div", { className: wall }, ...p.list.map(card))];
        const older = el("div", { id: "older" });
        const fold = el("button", { className: "fold", "aria-controls": "older", onclick: () => { const way = unfolded.has(project) ? "delete" : "add"; for (const key of [project, sole]) unfolded[way](key); set(); moved?.(); } },
          el("span", {}, "Mais antigas"), el("span", { className: "many" }, String(pages(far).length)), chevron());
        // a folded card is not built, so it loads no picture
        const set = () => { const open = unfolded.has(project); fold.setAttribute("aria-expanded", String(open)); older.hidden = !open; older.replaceChildren(...(open ? far.flatMap(part(true)) : []).filter(Boolean)); };
        set();
        return el("section", { className: list.length > 6 ? "shelf seen full" : "shelf seen" }, el("header", {}, el("h2", {}, title)),
          ...near.flatMap(part(titled)).filter(Boolean), ...(far.length ? [fold, older] : []));
      },
    };
  };
  make.forget = () => unfolded.clear();
  return make;
})();

// Before a screen is drawn anew: gives back the keyboard to the card or the fold that had it.
const holdFocus = home => {
  const a = document.activeElement; if (!a || !home.contains(a)) return () => {};
  const key = a.closest("[data-key]")?.dataset.key, inside = x => [x, ...x.querySelectorAll("button")].filter(b => b.matches("button")), n = key ? inside(a.closest("[data-key]")).indexOf(a) : -1;
  const fold = a.classList.contains("fold"), ring = a.matches(":focus-visible");
  return () => {
    const card = key && [...home.querySelectorAll("[data-key]")].find(x => x.dataset.key === key);
    const to = fold ? home.querySelector(".fold") : card && (inside(card)[n] || inside(card)[0]);
    to?.focus({ preventScroll: true, focusVisible: ring });
  };
};

Object.assign(globalThis, { seenParts, seenShelf, holdFocus });
