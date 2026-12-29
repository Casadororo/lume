// The words of answers and comments: how they are cleaned, cut and shown. The client shows with these functions what
// the PC will keep, and the PC cleans with the same ones, so what is saved is what was seen. No imports: it runs in
// the browser and in Node.

export const LIMITS = { key: 120, words: 160, page: 300, text: 4000, comment: 8000, value: 20000, answers: 300, all: 5e5 };

// One line, without letters that are not drawn or that turn the order of the others around (the same as in store.mjs).
const UNSEEN = /[[\s\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{DI}]--[\u200d\ufe0f]]+/gv;
export const flat = s => String(s ?? "").replace(UNSEEN, " ").trim();
export const short = (s, n) => flat(String(s ?? "").slice(0, n * 4)).slice(0, n).trim();

// What the person typed keeps its lines.
export const prose = (s, n = LIMITS.text) =>
  String(s ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f]+/g, " ").trim().slice(0, n);

// An answer in words, for a person (the same as in store.mjs).
export const chosen = x => {
  if (x.choice) return x.choice;
  if (x.value === null || (Array.isArray(x.value) && !x.value.length)) return "Nenhuma";
  if (typeof x.value === "boolean") return x.value ? "Sim" : "Não";
  if (Array.isArray(x.value) && x.value.every(v => ["string", "number"].includes(typeof v))) return x.value.join(", ");
  return typeof x.value === "string" ? x.value : JSON.stringify(x.value);
};
export const cut = (s, n) => flat(s.slice(0, n)) + (s.length > n ? `… (mais ${s.length - n} letras)` : "");

// One answer as a page suggests it, or as it comes to the PC: checked and cleaned, or null. A key is told to the
// agent too, so it is one line like all the rest.
export function answerOf(x) {
  if (!x || typeof x !== "object" || typeof x.key !== "string") return null;
  const key = short(x.key, LIMITS.key); if (!key) return null;
  let text; try { text = JSON.stringify(x.value ?? null); } catch { return null; }
  if (text === undefined || text.length > LIMITS.value) return null;
  const out = { key, value: JSON.parse(text) };
  for (const k of ["question", "choice"]) { const t = typeof x[k] === "string" && short(x[k], LIMITS.words); if (t) out[k] = t; }
  return out;
}

// A place in a page: numbers, the way to the element, which the PC cleans, and the words of the page about it, which are shown.
const num = x => (Number.isFinite(x) ? Math.max(-1e6, Math.min(1e6, x)) : 0);
export const placeOf = p => ({
  x: num(p?.x), y: num(p?.y), width: num(p?.width), height: num(p?.height),
  selector: flat(String(p?.selector ?? "").slice(-6000)), near: short(p?.near, 120),
});
