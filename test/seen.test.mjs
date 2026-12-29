// The shelf "Já vistas" (app/seen.js): the days at the borders, and how a phone folds the old ones. BROWSER, LUME_TEST as in now.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Store, sweep } from "../src/store.mjs";
import { browse, limit, signIn, until, wait } from "./browser.mjs";
import { start } from "./remote-mock.mjs";
import "../app/seen.js";

// a time of the calendar where the test runs, as "2026-12-19 23:59"
const t = s => new Date(s.replace(" ", "T") + ":00"), page = s => ({ id: s, at: t(s).toISOString() });
const told = (now, ...days) => { const { near, far, titled } = globalThis.seenParts(days.map(page), t(now)), row = p => `${p.name}: ${p.list.map(d => d.id.slice(5)).join(" | ")}`; return [near.map(row), far.map(row), titled]; };

test("the days are those of the calendar: a minute before midnight was yesterday", () => {
  assert.deepEqual(told("2026-12-19 00:01", "2026-12-18 23:59", "2026-12-19 00:00"), [["Hoje: 12-19 00:00", "Ontem: 12-18 23:59"], [], true]);
  assert.deepEqual(told("2026-12-19 23:59", "2026-12-16 00:00", "2026-12-15 23:59"), [["Últimos 3 dias: 12-16 00:00"], ["Esta semana: 12-15 23:59"], false], "a part alone says no name");
});
test("what is older is parted by this week, which begins on Monday, and then by month", () => {
  assert.deepEqual(told("2026-12-19 12:00", "2026-12-19 08:00", "2026-12-15 08:00", "2026-12-14 08:00", "2026-12-13 08:00", "2026-11-30 08:00", "2026-11-02 08:00"),
    [["Hoje: 12-19 08:00"], ["Esta semana: 12-15 08:00 | 12-14 08:00", "Dezembro: 12-13 08:00", "Novembro: 11-30 08:00 | 11-02 08:00"], false]);
  // on a Monday the whole week is in sight: last Thursday is of the month, not of the week
  assert.deepEqual(told("2026-12-14 09:00", "2026-12-14 08:00", "2026-12-13 08:00", "2026-12-11 08:00", "2026-12-10 08:00")[1], ["Dezembro: 12-10 08:00"]);
  // a week that began in another month is still this week
  assert.deepEqual(told("2026-12-04 09:00", "2026-11-30 08:00", "2026-11-29 08:00")[0], ["Esta semana: 11-30 08:00"]);
});
test("the year is told only when it is not this one", () => {
  assert.deepEqual(told("2027-01-02 12:00", "2026-12-31 08:00", "2026-12-28 08:00", "2026-12-27 08:00"), [["Últimos 3 dias: 12-31 08:00"], ["Esta semana: 12-28 08:00", "Dezembro de 2026: 12-27 08:00"], false]);
});
test("a clock that was put back, or a page dated ahead: it is of today, and the newest", () => {
  assert.deepEqual(told("2026-12-19 10:00", "2026-12-19 09:00", "2026-12-19 11:00", "2027-01-05 09:00"), [["Hoje: 01-05 09:00 | 12-19 11:00 | 12-19 09:00"], [], false]);
});
test("with nothing of the last days the newest part of the old ones stands open: the shelf never looks empty", () => {
  assert.deepEqual(told("2026-12-19 10:00", "2026-11-20 09:00", "2026-11-02 09:00", "2026-10-07 09:00"), [["Novembro: 11-20 09:00 | 11-02 09:00"], ["Outubro: 10-07 09:00"], true]);
  assert.deepEqual(told("2026-12-19 10:00", "2026-11-20 09:00"), [["Novembro: 11-20 09:00"], [], false]); assert.deepEqual(told("2026-12-19 10:00"), [[], [], false]);
});
test("a day on which the clock changes is one day", () => {
  const was = process.env.TZ; process.env.TZ = "Europe/Lisbon"; // there the night of 29 March 2026 has 23 hours
  try { assert.deepEqual(told("2026-03-30 00:30", "2026-03-29 00:30", "2026-03-28 23:30")[0], ["Ontem: 03-29 00:30", "Últimos 3 dias: 03-28 23:30"]); } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
});

// only what the shelf asks of a page, to press its fold without a browser
const el = (name, props = {}, ...kids) => ({ ...props, kids, setAttribute() {}, replaceChildren() {} }), none = () => ({ setAttribute() {}, append() {} });
test("what was opened with one project alone stays open when a second one arrives", () => {
  globalThis.document = { createElementNS: none };
  const list = [page("2026-01-10 09:00"), { id: "today", at: new Date().toISOString() }], inSight = (...of) => globalThis.seenShelf(...of).sight().length;
  const press = (...of) => globalThis.seenShelf(...of).draw({ el, card: d => d.id, wall: "", title: "" }).kids.find(k => k?.className === "fold").onclick();
  try {
    assert.equal(inSight("", list, "p"), 1); press("", list, "p"); assert.equal(inSight("", list, "p"), 2);
    assert.equal(inSight("", list, ""), 2, "with all the projects in sight"); assert.equal(inSight("p", list, "p"), 2, "and in the tab of that one"); assert.equal(inSight("q", list, "q"), 1, "the other one is folded");
    press("", list, ""); assert.equal(inSight("", list, ""), 1); assert.equal(inSight("p", list, "p"), 2, "what is folded where all are in sight leaves the project as it was");
  } finally { globalThis.seenShelf.forget(); delete globalThis.document; }
});

const { BROWSER, LUME_TEST } = process.env;
limit(120000);
test("on a phone", { skip: !BROWSER && "BROWSER names no browser", timeout: 100000 }, async x => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lume-seen-phone-")), s = new Store(path.join(root, "vault")), d = path.join(root, "page"), seen = {}; fs.mkdirSync(d); fs.writeFileSync(path.join(d, "index.html"), "<p>one");
  const give = (id, days) => { s.deliver({ project: "p", id, title: id, from: d, now: new Date(Date.now() - days * 864e5) }); seen[`p/${id}`] = 1; }; give("morning", 0); give("latest", 0); give("aged", 40); give("older", 80);
  const m = await start({ root, store: s, seen, yes: 50 }), b = await browse(path.join(LUME_TEST || root, "seen")); x.after(async () => { await b.close(); await m.gate.close(); sweep(root); });
  const p = await b.page({ scale: 1 }); await signIn(p, m); const cards = () => p.eval('[...document.querySelectorAll("#home .piece")].map(e => e.dataset.key.slice(2)).sort()'), fold = 'document.querySelector("#home .fold")';
  await until(() => p.eval(`!!${fold}`), "the old ones are folded"); assert.deepEqual([await cards(), await p.eval(`[${fold}.getAttribute("aria-expanded"), ${fold}.querySelector(".many").textContent]`)], [["morning"], ["false", "2"]], "one stands in the window, and a folded card is not built");
  await p.eval(`${fold}.focus(); ${fold}.click()`); assert.deepEqual([await cards(), await p.eval(`${fold}.getAttribute("aria-expanded")`)], [["aged", "morning", "older"], "true"]);
  s.deliver({ project: "q", id: "new", title: "new", from: d }); m.changed(); // a second project: what was opened with one alone stays open await until(async () => (await cards()).includes("new") || p.eval('document.querySelector("#home .show").innerText.includes("new")'), "it arrived"); await wait(300);
  assert.deepEqual(await p.eval(`[${fold}.getAttribute("aria-expanded"), document.activeElement === ${fold}]`), ["true", true], "what was open stays open, and keeps the keyboard"); assert.ok((await cards()).includes("aged"));
  await p.eval(`${fold}.click()`); assert.equal((await cards()).includes("aged"), false);
});
