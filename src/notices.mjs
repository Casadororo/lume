// What there is to tell the person: a page or a main page whose last version was not seen yet, and the words the agent sent with
// `lume notify`. The number on the icon is how many of these are not seen.
// `seen` is what the app remembers of the folder: { "project/id": the version that was seen, words: { project: how many were read } }.
export const keyOf = d => `${d.project}/${d.id}`;

export function notices(store, seen) {
  const out = store.list().map(d => ({ key: keyOf(d), n: d.n, kind: d.main ? "main" : "page", project: d.project, id: d.id, at: d.at, title: d.title, text: d.text, quiet: !!d.quiet, unread: (seen[keyOf(d)] || 0) < d.n }));
  for (const project of store.projects()) store.notes(project).forEach((m, i) => out.push({ key: `${project}#`, n: i + 1, kind: "words", project, id: m.delivery || null, at: m.at, title: "", text: m.text, quiet: false, unread: (seen.words?.[project] || 0) <= i }));
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
