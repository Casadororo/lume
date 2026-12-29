// What there is to tell the person: a page or a main page whose last version was not seen yet, and the words the agent sent with
// `lume notify`. The number on the icon is how many of these are not seen.
// `seen` is what the app remembers of the folder: { "project/id": the version that was seen, words: { project: how many were read, from the first on },
// one: { project: { n: 1 } }, the words that were read on their own, out of that order }.
export const keyOf = d => `${d.project}/${d.id}`;

export function notices(store, seen) {
  const out = store.list().map(d => ({ key: keyOf(d), n: d.n, kind: d.main ? "main" : "page", project: d.project, id: d.id, at: d.at, title: d.title, text: d.text, quiet: !!d.quiet, unread: (seen[keyOf(d)] || 0) < d.n }));
  for (const project of store.projects()) store.notes(project).forEach((m, i) => out.push({ key: `${project}#`, n: i + 1, kind: "words", project, id: m.delivery || null, at: m.at, title: "", text: m.text, quiet: false, unread: (seen.words?.[project] || 0) <= i && !seen.one?.[project]?.[i + 1] }));
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

// Words of the agent become read: all of them, or only those in `list` ([{ project, n }]). Gives whether there is something to remember.
export function readWords(store, seen, list) {
  let some = false;
  for (const project of store.projects()) {
    const n = store.notes(project).length, before = seen.words?.[project] || 0;
    if (!list) { if (n > before) { (seen.words ||= {})[project] = n; delete seen.one?.[project]; some = true; } continue; }
    for (const x of list) if (x.project === project && x.n > before && x.n <= n && !seen.one?.[project]?.[x.n]) { ((seen.one ||= {})[project] ||= {})[x.n] = 1; some = true; }
  }
  return some;
}

// The page "Agora" of each project, with what is new or changed in it since the person last looked. The first time all of it is, so nothing is marked.
// It is in no notice and in no number: it is there when the person wants to read. seen.now: { "project/now": { n, marks } }.
export const nowsOf = (store, seen) => store.nows().map(d => {
  const marks = store.book(d.project, d.id, d.n)?.marks || {}, was = seen.now?.[keyOf(d)], had = was?.marks || {};
  return { ...d, later: was?.n !== d.n, marks: was ? Object.fromEntries(Object.keys(marks).filter(id => !Object.hasOwn(had, id) || had[id] !== marks[id]).map(id => [id, Object.hasOwn(had, id) ? "changed" : "new"])) : {} };
});
// Gives whether there is something to remember. An older version that a device still shows says nothing about the last one.
export function sawNow(store, seen, d) {
  const b = store.book(d.project, d.id, d.n); if (!b || store.versions(d.project, d.id).at(-1) !== d.n || seen.now?.[keyOf(d)]?.n === d.n) return false;
  (seen.now ||= {})[keyOf(d)] = { n: d.n, marks: b.marks }; return true;
}
