// node demo/deliver.mjs <empty folder>: a vault with a made-up project, to try the app and to take the pictures of the site.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Store } from "../src/store.mjs";

const here = path.dirname(fileURLToPath(import.meta.url)), to = process.argv[2]; if (!to || (fs.existsSync(to) && fs.readdirSync(to).length)) { console.error("name an empty folder"); process.exit(1); }
const s = new Store(to), project = "observatory", ago = h => new Date(Date.now() - h * 36e5), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lume-demo-"));
const give = (id, title, text, hours, more = {}) => {
  const from = path.join(tmp, id); fs.cpSync(path.join(here, id), from, { recursive: true }); if (!more.main) { fs.copyFileSync(path.join(here, "base.css"), path.join(from, "base.css")); fs.copyFileSync(path.join(here, "../app/archivo.woff2"), path.join(from, "archivo.woff2")); }
  s.deliver({ project, id, title, text, from, now: ago(hours), ...more });
};
give("programme", "The programme of March", "What is already in print, only to look at.", 73);
give("sign", "The sign over the door", "Neon, four metres wide. It goes dark by itself when the telescope opens.", 50);
give("dome", "Who sits where in the dome", "96 seats, families in front. Touch a seat to see what it sees.", 28);
give("hours", "Opening hours that follow the sunset", "Drag the line through the year. One question at the end.", 26);
give("main", "", "", 25, { main: true });
give("ticket", "Buying a ticket with one thumb", "Two ways, three taps each. I would go with the ticket itself.", 2);
give("posters", "Three posters for the night of the comet", "Same words in all three. Look only at which one makes you stop walking.", 1);
const say = (delivery, o) => s.say(project, { delivery, version: 1, page: "index.html", ...o });
say("sign", { kind: "answer", key: "sign", value: "yes", question: "Do we order it?", choice: "Order it" }); say("dome", { kind: "answer", key: "rows", value: "yes", question: "Families in front?", choice: "Yes, rows A and B" }); say("dome", { kind: "comment", text: "The wheelchair seats are perfect there, next to the door." }); s.take(project);
fs.rmSync(tmp, { recursive: true, force: true }); console.log(`delivered to ${path.resolve(to)}`);
