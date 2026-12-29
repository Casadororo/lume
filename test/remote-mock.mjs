// node test/remote-mock.mjs [folder]: Lume from afar with a made-up project, on this computer only, to work on the client.
// The gate, the calls (src/remote.mjs) and the files of the client are the real ones, on a test folder. Only what
// app/main.mjs remembers of the person (what was seen) is played here, in the memory of this run.
// A code for pairing is printed, and each device that types it is let in by itself: that is for tests only, in the
// app it takes a click of the person.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { client } from "../src/client.mjs";
import { openGate } from "../src/gate/gate.mjs";
import { keyOf, notices, nowsOf, sawNow } from "../src/notices.mjs";
import { typeOf } from "../src/pages.mjs";
import { answerCalls } from "../src/remote.mjs";
import { asWritten, asked as askedIn } from "../src/say.mjs";
import { Store } from "../src/store.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

// The window at the PC, as answerCalls asks for it. seen: what was looked at.
function played(store, seen, changed) {
  const drawing = d => path.join(store.own, "capas", d.project, `${d.id}-${d.n}.jpg`);
  const news = d => {
    const b = store.book(d.project, d.id, d.n), was = seen.main?.[keyOf(d)]; if (!b) return { broken: true, marks: {}, questions: [] };
    const marks = was ? Object.entries(b.marks).filter(([id, w]) => was[id] !== w).map(([id]) => [id, was[id] ? "changed" : "new"]) : [];
    return { isNew: !was, marks: Object.fromEntries(marks), questions: askedIn(b.book) };
  };
  const saw = (d, ids) => {
    if (store.head(d.project, d.id, d.n)?.now) { if (sawNow(store, seen, d)) changed(); return; }
    const b = store.book(d.project, d.id, d.n), was = ((seen.main ||= {})[keyOf(d)] ||= {});
    for (const id of ids || Object.keys(b?.marks || {})) if (Object.hasOwn(b.marks, id)) was[id] = b.marks[id]; changed();
  };
  const listed = d => {
    if (d.main) return { ...d, ...news(d), later: (seen[keyOf(d)] || 0) < d.n };
    const asked = store.asked(d.project, d.id, d.n), given = [...store.answers(d.project, d.id, d.n)].filter(([, l]) => l.value !== null);
    const passed = seen.passed?.[keyOf(d)] === d.n;
    return { ...d, drawn: fs.existsSync(drawing(d)), isNew: (seen[keyOf(d)] || 0) < d.n, first: !seen[keyOf(d)], waits: 0,
      lacks: asked.some || asked.keys.length ? Store.unanswered(asked, given.map(([k]) => k)) : 0, passed, left: passed };
  };
  const looked = l => { for (const d of l) seen[keyOf(d)] = Math.max(seen[keyOf(d)] || 0, d.n); changed(); };
  return {
    store: () => store, type: typeOf, drawing, saw, looked, changed, visited: d => looked([d]), list: () => store.list().map(listed), nows: () => nowsOf(store, seen),
    said: () => Object.fromEntries(store.projects().map(p => [p, store.feedback(p).map(l => asWritten(store, p, l))])), notices: () => notices(store, seen).filter((x, i) => x.unread || i < 30),
    book: d => { const b = store.book(d.project, d.id, d.n); if (b && !seen.main?.[keyOf(d)] && !store.head(d.project, d.id, d.n).now) saw(d); return b?.book || null; },
    readNotices() { seen.words = Object.fromEntries(store.projects().map(p => [p, store.notes(p).length])); changed(); },
    pass(d, on) { seen.passed ||= {}; if (on) seen.passed[keyOf(d)] = d.n; else delete seen.passed[keyOf(d)]; changed(); },
  };
}

// root: a test folder. store: what is shown. Gives the running gate, and what it takes to let a device in.
export async function start({ root, store, port = 0, pagesPort = 0, seen = {}, yes = true, now, stay = false }) {
  const plain = s => Buffer.from(s), back = b => b.toString();
  const gate = openGate({ app: "lume", file: path.join(root, "gate.json"), port, levels: ["read", "say"], seal: plain, unseal: back, now, stay });
  const problems = []; gate.on("problem", e => problems.push(e)); const view = client({ store: () => store });
  const changed = () => gate.push("changed", null, { level: "read" });
  gate.files(view.files); gate.pages({ port: pagesPort, serve: view.serve }); answerCalls(gate, played(store, seen, changed), view.addressOf); if (yes) gate.on("asks", x => setTimeout(() => gate.answer(x.id, true), yes === true ? 1200 : yes));
  await gate.start({ host: "localhost", until: Date.now() + 864e5 });
  return { gate, problems, changed, seen, ...gate.state(), code: (levels = ["read", "say"]) => gate.pair({ levels, phrase: true }).code };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = process.argv[2] ? path.resolve(process.argv[2]) : fs.mkdtempSync(path.join(os.tmpdir(), "lume-remote-")), vault = path.join(root, "vault");
  if (!fs.existsSync(vault)) { const { execFileSync } = await import("node:child_process"); execFileSync(process.execPath, [path.join(here, "../demo/deliver.mjs"), vault]); }
  const m = await start({ root, store: new Store(vault), port: 47610, pagesPort: 47611 }); m.gate.on("problem", e => console.error(e));
  const code = () => { try { console.log(`${m.origin}  code ${m.code()}`); } catch { /* somebody is pairing */ } }; code(); setInterval(code, 125e3);
}
