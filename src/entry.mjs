// One answer of a page, in the words that stand before the person who saves it. A question or an answer
// in which nobody sees a letter is told as such.
// Made without imports, so it runs in Node and in a browser alike: flat and chosen are given (store.mjs has them).
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{DI}\u2800]/gv, LETTER = /[[\p{L}\p{N}\p{P}\p{S}]--[\p{DI}\u2800]]/v;
const line = s => String(s).replace(/[\t\r\n ]+/g, " ").trim();
// the same text with its unseen signs written out, but for the two that join the parts of a picture letter
const plain = s => line(s).replace(UNSEEN, c => (/[\u200d\ufe0f]/.test(c) ? c : `{U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}}`));
const seen = (s, what) => (LETTER.test(s) ? s : `${what} sem nenhuma letra visível`);
const text = x => (typeof x.value === "string" ? x.value : JSON.stringify(x.value));

// x: { key, value, question?, choice?, page? }. saved: the line that stands in the store for that key, or nothing.
// Gives { asked, given, was: what is saved today }.
export function entry(x, saved, { flat, chosen }) {
  const asked = flat(x.question || x.key), given = flat(chosen(x));
  const s = saved && entry({ ...saved, key: x.key }, null, { flat, chosen }), other = s && plain(text(saved)).toLowerCase() !== s.given.toLowerCase() && saved.choice;
  return { asked: seen(asked, "Pergunta"), given: seen(given, "Resposta"), was: s ? `Hoje está salvo: ${flat(saved.question || x.key) === asked ? "" : `“${s.asked}” `}“${s.given}”${other ? `, com o valor “${plain(text(saved))}”` : ""}${saved.text ? `, com o seu texto “${saved.text}”` : ""}` : "" };
}

// ---- a question of a main page (see book.mjs) ----
// The whole question as it stands before a person: another letter, option or picture in it makes it another one. A device sends this along
// with an answer, and the PC compares.
export const stood = q => JSON.stringify([q.id, q.title, q.text || "", q.meanwhile || "", q.open || "", q.options.map(o => [o.id, o.name, o.text || "", o.picture || "", !!o.ours])]);
