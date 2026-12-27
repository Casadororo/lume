const { contextBridge, ipcRenderer } = require("electron");
const ask = n => (...a) => ipcRenderer.invoke(n, ...a);
contextBridge.exposeInMainWorld("app", {
  all: ask("all"), go: ask("go"), leave: ask("leave"), back: ask("back"), again: ask("again"), place: ask("place"), reveal: ask("reveal"), seenAll: ask("seen-all"), pass: ask("pass"), run: ask("run"),
  pick: ask("pick"), comment: ask("comment"), remove: ask("remove"), copy: ask("copy"), start: ask("start"), show: ask("show"), rules: ask("rules"), book: ask("book"), saw: ask("saw"), commentPiece: ask("comment-piece"), choose: ask("choose"), visited: ask("visited"), readNotices: ask("read-notices"), wanted: ask("wanted"), prefs: ask("prefs"), tryNotice: ask("try-notice"), windowsNotices: ask("windows-notices"),
  on: (what, f) => { if (["changed", "moved", "broke", "picked", "open", "sound", "named"].includes(what)) ipcRenderer.on(what, (_e, d) => f(d)); },
});
