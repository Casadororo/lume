// What there is to tell the person: a page or a main page whose last version was not seen yet, and the words the agent sent with
// `lume notify`. The number on the icon is how many of these are not seen.
// `seen` is what the app remembers of the folder: { "project/id": the version that was seen, words: { project: how many were read } }.
export const keyOf = d => `${d.project}/${d.id}`;

export function notices(store, seen) {
  const out = store.list().map(d => ({ key: keyOf(d), n: d.n, kind: d.main ? "main" : "page", project: d.project, id: d.id, at: d.at, title: d.title, text: d.text, quiet: !!d.quiet, unread: (seen[keyOf(d)] || 0) < d.n }));
  for (const project of store.projects()) store.notes(project).forEach((m, i) => out.push({ key: `${project}#`, n: i + 1, kind: "words", project, id: m.delivery || null, at: m.at, title: "", text: m.text, quiet: false, unread: (seen.words?.[project] || 0) <= i }));
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

const some = (n, one, many) => (n ? `${n} ${n === 1 ? one : many}` : "");
// The words of one notice in Windows. `more`, for a main page: how many pieces changed and how many questions wait.
export function wording(l, more = {}) {
  if (l.length > 1) { const from = [...new Set(l.map(x => x.project))]; return { title: `${l.length} novidades em ${from.join(", ")}`, text: l.map(x => x.title || x.text).join(" · ").slice(0, 200), from: "" }; }
  const [x] = l; if (x.kind === "words") return { title: `Recado de ${x.project}`, text: x.text, from: "" };
  if (x.kind === "page") return { title: x.title, text: x.text || "Está pronta para olhar.", from: x.n > 1 ? `${x.project}, versão ${x.n}` : `${x.project}, entrega nova` };
  const what = [some(more.pieces, "peça mudou", "peças mudaram"), some(more.questions, "pergunta espera você", "perguntas esperam você")].filter(Boolean).join(" e ");
  return { title: x.n > 1 ? `${x.title}: a página principal mudou` : `${x.title}: a página principal chegou`, text: what ? `${what}.` : x.text || "Está pronta para olhar.", from: x.project };
}
