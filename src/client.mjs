// What a phone or another computer is given to show Lume from afar: the few files of the client, and the delivered pages
// made ready for an address of their own (pages.mjs). This is the only place that knows where they come from.
import { fileURLToPath } from "node:url";
import { addressOf, serve } from "./pages.mjs";

const at = f => fileURLToPath(new URL(f, import.meta.url));
// A fixed list: what is not named here is not given out.
const PARTS = ["remote.css", "remote.js", "words.js", "look.js", "state.js", "sent.js", "door.js", "install.js", "home.js", "main.js", "room.js", "frame.js"];
// answering, from afar: without these, the two lines of remote.js that join them and src/remote-answers.mjs, one looks and comments
const ANSWERS = { ...Object.fromEntries(["answers.css", "answers.js", "drafts.js", "questions.js"].map(f => [`/${f}`, at(`../app/remote/${f}`)])), "/entry.js": { file: at("./entry.mjs"), type: "text/javascript; charset=utf-8" } };

// what a phone asks for to put Lume on its home screen. Public, like the rest of this list, and the same on every PC
const HOME = Object.fromEntries(["app.webmanifest", "home-180.png", "home-192.png", "home-512.png"].map(f => [`/${f}`, at(`../app/remote/${f}`)]));

// store: gives the Store that is open now, or null.
//   files      a fixed list for gate.files
//   serve      for gate.pages: { data: { project, id, n }, path } -> null, { type, body } or { type, size, read }
//   addressOf  a page as a delivery names it ("sub/a.html?x#y"), as it stands in an address
export const client = ({ store }) => ({
  files: { "/": at("../app/remote/index.html"), "/archivo.woff2": at("../app/archivo.woff2"), "/now.js": at("../app/now.js"), "/now.css": at("../app/now.css"), "/seen.js": at("../app/seen.js"), "/seen.css": at("../app/seen.css"), "/icon.svg": at("../assets/icon.svg"), ...HOME,
    ...Object.fromEntries(PARTS.map(f => [`/${f}`, at(`../app/remote/${f}`)])), ...ANSWERS },
  serve: serve(store), addressOf,
});
