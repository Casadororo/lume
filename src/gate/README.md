# The gate

A small library that lets the owner's own phone and laptop reach a desktop app, through Tailscale Serve.
It listens on 127.0.0.1, pairs devices, signs in, limits and logs. What is shown is the app's own.
Plain ESM for Node 22 and later, no packages. The folder is copied whole into each app; nothing is shared at run time.

## Server (`gate.mjs`)

```js
import { openGate, refuse } from "./gate/gate.mjs";

const gate = openGate({
  app: "lume",               // "lume" | "leme": part of every text that is signed
  file, seal, unseal,        // devices: seal(string) -> Buffer or string, unseal(Buffer) -> string. Both are needed
  mark,                      // a second file, in another folder: tells an older list that was put back. Without it nothing does
  port: 47610,
  levels: ["read", "say"],   // every level that exists; each one is granted by itself, none contains another
  passkeyOnly: ["decide"],   // levels that a device with a phrase never has (this is the default)
  now, run,                  // only for tests: the clock on the wall and the one that only goes forward, () => milliseconds
  stay: false,               // true: a device comes back by itself for a while, see `What it protects`
  tick, again,               // only for tests: milliseconds between two looks at what is on (5000), and between two tries of what waits (60000)
});
```

Before `start`:

- `gate.route(method, path, { level, proof, max, log }, async ctx => value)`. GET or POST. `path` has fixed parts, `:name` for one
  part and `*name` at the end for the rest. `level` is needed, or it throws. `proof: ctx => string` asks for a fresh passkey for this one
  request, bound to that string. `max`: bytes of the body (65536). `log`: whether calls are logged (POST yes, GET no).
  - `ctx`: `{ method, path, params, query, body, device: { id, name }, session, levels, signal }`. `query` is a URLSearchParams,
    `body` a plain object, `session` a public id that opens nothing, `signal` is aborted when the session ends.
  - The value is sent as JSON; `undefined` gives 204; `ctx.bytes(buffer, type)` gives bytes. `throw refuse(404, "gone")` sends that
    status and word; any other error is 500 `failed`, and its text goes to `gate.on("problem")` only.
  - `ctx.openPage(data)` → `{ src, key }` and `ctx.closePage(key)`: see `gate.pages`.
- `gate.files({ "/": file, "/app.js": file, "/x.json": { body, type } })`: a fixed list, read once. `/gate.js` is added by itself.
- `gate.pages({ port, serve })`: a second listener for pages that are strangers. `serve({ data, path })` → `null` or
  `{ type, body }` (Buffer or string) or `{ type, size, read: (start, end) => Readable, close }` (`end` included; `size` and bytes from one open file; `close` is called when nothing is read). The gate makes the key in the
  address, the ranges and all headers. A frame inside a page opens no `data:` and no `blob:` address, and a page that is SVG or XHTML runs no script. `path` is decoded, without `..`, `\`, `:` or empty parts; `""` is the address itself.

Running:

- `await gate.start({ host, until, login, wait })`. `host`: the full Tailscale name. `until`: ms, at most 14 days away. `login`: when given, the
  header `Tailscale-User-Login` has to say it too. For tests `host: "localhost"` serves `http://localhost:port`, and port 0 is allowed.
  `wait: true`: a choice that stays, for "until this day, also after a restart". It is kept in the list of devices, and is on only when it is on the disk.
  Without it the choice is for today: never on again after a restart, and over after 24 hours of running in any case. A choice of before stays until the new one is on.
- The time: open exactly while the clock on the wall stands between the moment of turning on and `until`. Outside of that, and while the port is taken, it is closed,
  `state().waiting` says why, and it looks again each minute. It is erased by `stop`, or when the clock has stood past `until` for 24 hours of running without a break. Every request, answer and push asks the clock itself; a stream that is open ends at the next look, within five seconds.
- `await gate.resume()` → whether it is on. Call it once at the start, whatever `state()` says: from then on the gate opens by itself what was chosen, as soon as it can.
  `await gate.stop()`: off, every session ended, and nothing waits any more. It holds from the call on, also against a `start`, `resume` or try that was still opening (that `start` throws); what is called after it counts. `await gate.close()`: the app quits; sessions end, but a choice that stays is remembered.
  A second `start` or `resume` while the first is on its way gets its answer.
- `gate.state()` → `{ on, host, since, until, origin, pages, stays, last, waiting, problem, unread, older, gone, renewed, unsaved }`. `since`: when what is on was turned on. `stays`: what is chosen stays after a restart. `last`: the host that was turned on last.
  `waiting`: null or `{ why, host, until }`. `why` is `"port"`, `"start"` (it does not open for another reason), `"clock"` (the clock is before the moment of turning on) or `"over"` (it is past `until`).
  `problem`: a file cannot be read, or is not sound. It is closed then, `start` refuses, nothing is erased, and the files are read again each minute; `gate.reopen()` does it at once → whether they open.
  `unread`: that is because the disk did not give one of them. `older`: because the list is from before the last change of a device, a right or the choice.
  `gone`: because there is no list, but `mark` is there. When the list comes back it opens again; or the person begins with an empty one, by `reset`. When neither file is there it is a first start, and no problem.
  `gate.reset()` begins with no device and keeps the list of before as `.broken`; a list from before it opens nothing any more. It throws when the disk refuses, and both files are as they were.
  `unsaved`: a removal, a right less, a `leave` or "off" counts here already, but the disk has not taken it, or the list cannot be read. It is tried again every five seconds and by `close`, and could come back if the app ended now; tell the person.
  `renewed`: `mark` was gone or empty beside a sound list, and was written anew when the gate opened; tell the person.
- `gate.pair({ name, levels, phrase })` → `{ code, until }`. `gate.on("asks", ({ id, name, words }) => …)`, `gate.answer(id, true | false)`,
  `gate.unpair()`. `words` are six digits: the person compares them with the ones on the device.
  `name` is made plain: at most 40 letters, digits, spaces and `- _ . ' +`; a word with letters of two alphabets, or of one that is written from right to left,
  becomes `?`; a name that is there already, or looks like one, gets a number behind it.
- `gate.devices()`, `gate.remove(id)`, `gate.setLevels(id, levels)`, `gate.unblock(id)` (after ten wrong phrases), `gate.sessions()`,
  `gate.endAll()` (also a sign-in that is still being checked; with `stay` the devices come back by themselves at once), `gate.log(n)`, `gate.push(what, data, { level })`.
- Only what gives a right waits for the disk: a new device, a level more, a choice that stays. It throws when the disk refuses. Everything else counts at once and is written when it can be.
- `gate.on("change" | "asks" | "problem", fn)` → a function that takes it off again.

## Browser (`web/gate.js`, served as `/gate.js`)

```js
import * as gate from "/gate.js";
gate.onState((state, info) => draw(state, info));   // called at once, and at each change
await gate.start({ app: "lume", ask });
```

| `gate.state` | means | what to draw |
|---|---|---|
| `"new"` | this browser is not paired | code and name, then `pair(code, name)` |
| `"waiting"` | the PC has to say yes; `info.words` is on both screens | the words, large |
| `"enrol"` | the PC said yes; `info.phrase` tells whether a phrase is allowed | a button that calls `enrol()`, or a field and `enrol(phrase)` |
| `"again"` | only with `stay`: it comes back by itself, as soon as the page is seen | "coming back"; what was shown is off the screen |
| `"out"` | paired, no session; `info.how` is `"passkey"` or `"phrase"` | a button that calls `signIn()`, or a field and `signIn(phrase)` |
| `"in"` | signed in; `info.levels`, `info.name` | the app |
| `"off"` | the PC does not answer; `info.was` is the state before | "off at the PC", a button that calls `look()` |

- `start({ app, ask })`. `ask({ method, path, what })` → true or false, optional: called before each fresh proof, to show what is being
  approved. `what` comes from the PC: compare it with what the person sees.
- `pair(code, name)` resolves when the PC said yes. `enrol(phrase?)` and `signIn(phrase?)` resolve when done: after `enrol` with a phrase or `signIn` the state is `"in"`, after `enrol` with a passkey it is `"out"` and a second press signs in.
  Call `enrol`, `signIn` and an `api` that needs a proof from a click: some browsers show the passkey only then.
- `api(method, path, body, { signal, within })` → the JSON, or null. `within`: how many ms may pass without a byte of the answer (30000); after that the PC counts as not answering. `blob(path)` → Blob. The fresh proof is made inside.
- `stream((what, data) => …)` → a function that stops it. It connects again by itself; `what` is `"open"` each time it is connected: read
  everything again then. When the PC ends the session (off, removed, too long), the state becomes `"out"` at once.
- `leave()` ends the session; with `stay` all of this device, in every tab. When the PC does not hear it, the browser notes it and tells it later. `look()` asks whether the PC answers. `forget()` removes key and pairing from this browser.
- `touch()`: the person is there. Presses and keys on the page count by themselves; what happens inside a frame does not.
  Without `stay` the page signs itself out after 30 idle minutes, after 5 minutes hidden or asleep, and when the PC has not answered for 60 seconds.
  A request that no touch came before does not prolong the session, so a page that only refreshes itself still ends after 30 minutes.
  With `stay` it is one hour without a touch, in all tabs together. Hidden, asleep or without a network does not count for itself. After 60 seconds of silence it goes off the screen, and comes back by itself when the PC answers: state `"again"`, then `"in"`, or `"out"` when the person is wanted.
- Errors are `GateError` with `code`, `status`, `retry` (seconds): `"no"` (not accepted; never says why), `"out"` (no session), `"level"`, `"wait"`,
  `"pc"` (go to the PC: `unblock`), `"off"`, `"proof"` (needs a passkey, and this device has a phrase), `"cancelled"`, `"short"` (a phrase needs 12 characters), `"missing"`, `"large"`, `"bad"`, `"failed"`, or the word of the app.

When the state leaves `"in"`, take what was shown off the screen. The page runs under a CSP without inline script or style, and with
Trusted Types: `innerHTML` throws. Use `textContent`. Pictures: `URL.createObjectURL(await blob(path))`.

## Wire

All under `/gate/`, JSON, base64url. Signed texts are `JSON.stringify(["gate/1", purpose, app, origin, …])` in UTF-8.
Device signatures are ECDSA P-256 with SHA-256, 64 bytes; the challenge of a passkey is SHA-256 of the text.

| Call | Body → answer | Text after `origin` |
|---|---|---|
| POST `pair` | `{ code, name, key: { x, y }, sig }` → `{ ticket, salt }` | `"pair"`: code, name, x, y |
| POST `wait` | `{ ticket }` → `{ state: "waiting" }` or `{ state: "yes", phrase }` | |
| POST `enrol` | `{ ticket, sig, passkey: { client, object } }` or `{ ticket, sig, phrase }` → `{ device }` | `"enrol"`: ticket |
| POST `begin` | `{ device }` → `{ nonce }` | |
| POST `enter` | `{ device, nonce, sig, passkey: { id, client, auth, sig } }` or `{ …, phrase }` → `{ token, name, levels, how, idle, stays }` | `"enter"`: device, nonce |
| POST `back` | `{ device, nonce, sig }` → as `enter`; only with `stay`, else 401 | `"back"`: device, nonce |
| POST `quit` | `{ device, nonce, sig }` → `{}`: `leave` without a session | `"quit"`: device, nonce |
| POST `alive`, `leave` | `{}` → 204 | |
| GET `stream` | → one `{ what, data }` per line; `beat` each 20 s; `out` is the last one, when the session ended at the PC | |
| GET `here` | → 204, without a session | |

`words` = first four bytes of SHA-256 of `["gate/1", "words", app, origin, x, y, salt]`, modulo 1,000,000, six digits.
A session is `Authorization: Bearer <token>`. `gate-touched: 1` prolongs it.
A route with `proof` answers 428 `{ error: "proof", nonce, what }`. The same request is sent again with the header `gate-proof`: base64url of
`{ nonce, id, client, auth, sig }`, over `"prove"`: device, nonce, method, path with query, base64url SHA-256 of the body (`""` when none), what.

## What it protects

- Nothing is open without a session except the static files and the calls of pairing and signing in, and `here`.
- A session needs the device key (made in the browser, cannot be exported, bound to name and port) and the person (passkey with fingerprint,
  face or PIN; or a phrase, when the PC allowed it). No cookies, no secret in an address, nothing kept by the browser's cache.
- With `stay` the person is asked for once, and again after an hour without a touch or twelve hours in all. In between the device key alone opens a
  session (`back`), also after the page was closed or the PC began anew, until `until`, `stop`, `leave` at the device, or its removal. With other rights set at the PC it comes back with those. A `leave` that the PC could not hear
  counts there only when that browser reaches it again. The price: whoever holds that device unlocked
  is in. A phrase that was tried too often shuts this way too. A route with `proof` asks for the person each time all the same.
- Without `stay` a session lasts 30 idle minutes and 12 hours at most, by a clock that only goes forward. `until` goes by the clock on the wall.
  Only that clock counts for everything that is slowed or runs out, but for `until`.
- Many connections do not keep the owner out: above 200 without a request, the one that is quiet for the longest time is cut, never the newest.
  Above 1000 in all, the oldest request of nobody known is cut. A connection that says nothing is cut after 3 seconds.
- When a session ends, what is on its way to it stops. An answer that nobody reads is cut after 20 seconds in which nothing left.
- Exact Host and Origin, no CORS, nothing from another site except `GET /` as a page of its own (a link, or the app on the home screen), requests that came through Tailscale Funnel are refused.
- A fresh proof is good for one request with that method, address, body and text, once, for 60 seconds.

## What it does not protect

- A program that runs as the same user of the computer can change the app itself, or put back the list of devices and take `mark` away. `mark` is there for a list that comes back by accident, from a backup.
- The clock on the wall is believed. One that is put back within the span makes the access last that much longer. Nobody from afar can do that.
- A device that was removed while the disk refuses to write is back if the app ends before it could be written, and so is a choice that was turned off while the list could not be read: `unsaved`.
- What already left for the network when a device is removed can still be read there.
- Whoever holds an open session can use it until it ends, within its levels: in Lume, whoever holds a device while its session is open can comment.
- The lowest level is not always only looking: in Lume, a device with `read` can also mark things as seen.
- Headers of Tailscale are never a proof: any program on the computer can write them.
- `seal` has to be real encryption. On Linux, Electron's `safeStorage` may have only `basic_text`: the app has to refuse that.
