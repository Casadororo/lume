// Answering, from afar: the two calls that write an answer, one given in a delivered page and one to the questions of a main page, joined to the
// others by one line of remote.mjs. What the client has for it stands in app/remote/answers.js, drafts.js and questions.js.
import { refuse } from "./gate/gate.mjs";
import { stood } from "./entry.mjs";
import { LIMITS, answerOf, choiceNow, chose, fits, newest, prose, room, sayAnswers, sayChoices, stands, wrote } from "./say.mjs";

export function answering(say, { must, some, pageIn, isPage }) {
  // was: the id of the saved line that the person had in front of the eyes, or null for none. When another one stands there now, nothing is written.
  const isId = was => must(was === null || typeof was === "string"), still = (now, was) => { isId(was); if ((now?.id ?? null) !== was) throw refuse(409, "changed"); };

  say("answers", (d, body, from, store) => {
    must(Array.isArray(body.items) && body.items.length && body.items.length <= LIMITS.answers); const given = new Map(), had = store.answers(d.project, d.id, d.n);
    for (const x of body.items) {
      const { key, ...a } = must(answerOf(x?.key, x?.value, { question: some(x?.question), choice: some(x?.choice) })), words = prose(some(x.text)), page = pageIn(d, x.page), line = had.get(key); must(some(x.text).trim().length <= LIMITS.text, 413, "large");
      // the main page itself is no page that a device answers, only the ones that open from it are
      must(!store.head(d.project, d.id, d.n).main || isPage(d, page));
      // the answer to the last request may have been lost on its way: what stands there by now is this very answer
      if (!stands(line, { ...a, text: words, page }, d.n)) still(line, x.was); must(room([...given], key, a), 413, "large"); given.set(key, Object.assign(a, words && { text: words }, page && { page }));
    }
    return { saved: sayAnswers(store, d, [...given], from) };
  }, 2 * 1024 ** 2);

  // stood: the whole question that the person had in front of the eyes, as entry.mjs writes it down. Nothing is written unless it is asked in these
  // very words by the version that is the last one now, and over the answer that they saw. When one of several does not hold, none is written.
  say("choose", (d, body, from, store) => {
    must(Array.isArray(body.items) && body.items.length && body.items.length <= LIMITS.answers); const all = must(store.book(d.project, d.id, d.n), 404, "gone").book.questions, given = new Map();
    for (const x of body.items) {
      must(typeof x?.question === "string" && typeof x.stood === "string" && (x.pick === null || typeof x.pick === "string") && !given.has(x.question)); isId(x.was); const text = wrote(some(x.text)); must(fits(text), 413, "large");
      const q = all.find(q => q.id === x.question); if (!q || stood(q) !== x.stood) throw refuse(409, "asked"); const o = q.options.find(o => o.id === x.pick); must(x.pick === null ? text : o);
      given.set(q.id, { question: q.id, pick: o?.id, text, o, now: choiceNow(store, d, q.id), was: x.was });
    }
    // the answer to the last request may have been lost on its way: what stands there by now is this very answer, and a version that came after it takes nothing back
    const l = [...given.values()].filter(x => !chose(x.now, x.o, x.text, d.n)); if (l.length && !newest(store, d)) throw refuse(409, "newer"); for (const x of l) still(x.now, x.was);
    must(sayChoices(store, d, l, from)); return { saved: l.length };
  }, 2 * 1024 ** 2);
}
