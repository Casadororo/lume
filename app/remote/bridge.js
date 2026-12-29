"use strict";
// Stands first in every delivered page that is seen from afar, and does there what app/delivery.cjs does in the app:
// lume.answer / answers / watch, the marks of data-lume, and the words of what was asked and chosen. It runs in the
// world of the page, so the page can change or imitate all of it. That is why nothing here decides anything: it
// suggests, and the client outside shows and asks. Only what it tells of a press cannot be imitated (word). It also gives back what a page without an origin does not have.
(function bridge(given) {
  const { up } = given, base = new URL(up, location.href).href, shell = window.parent;
  const own = u => new URL(u, document.baseURI).href.startsWith(base);
  // "/x.png" said by a script: from the root of the delivery, as in the app
  const rooted = u => {
    const s = String(u), root = location.origin, p = s.startsWith(root + "/") ? s.slice(root.length) : s;
    return /^\/(?!\/)/.test(p) && !(root + p).startsWith(base) ? base + p.slice(1) : u;
  };

  // Calls between browsers do not pass by the rules of the address, which let no other way out. So they are taken off
  // this window, and off the frames that the page makes from a text, before their own scripts run. A page of bad faith can still find a way
  // around the second part: it is a second layer only.
  const CALLS = ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "RTCSessionDescription",
    "RTCIceCandidate", "RTCIceTransport", "RTCDtlsTransport", "RTCSctpTransport", "RTCCertificate", "WebTransport"];
  const hang = w => { for (const k of CALLS) try { delete w[k]; } catch { /* not there */ } };
  hang(window);
  // A frame made of a text begins with this script too, so it also names files from the root of the delivery. One made of
  // a script in its address does not open.
  const setAttribute = Element.prototype.setAttribute, HEAD = `<script>(${bridge})(${JSON.stringify({ up: base, wide: false }).replace(/</g, "\\u003c")})<\/script>`;
  const begun = s => (String(s).includes(HEAD) ? String(s) : String(s).replace(/^\s*(?:<!doctype[^>]*>)?/i, d => d + HEAD));
  const coded = u => /^javascript:/i.test(String(u).replace(/[\0-\x20]+/g, ""));
  const tame = e => {
    const s = e.getAttribute("srcdoc"), u = e.getAttribute("src"); if (s !== null && begun(s) !== s) setAttribute.call(e, "srcdoc", begun(s));
    if (u !== null && coded(u)) setAttribute.call(e, "src", "about:blank");
  };
  const eyes = new MutationObserver(l => {
    for (const m of l) for (const e of m.type === "attributes" ? [m.target] : [...m.addedNodes].flatMap(n => (n.nodeType === 1 ? [n, ...n.querySelectorAll("iframe")] : [])))
      if (e.localName === "iframe") tame(e);
  }), watched = { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "srcdoc"] }; eyes.observe(document, watched);
  const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function (how) { const r = attach.call(this, how); eyes.observe(r, watched); return r; };
  { const p = HTMLIFrameElement.prototype, d = Object.getOwnPropertyDescriptor(p, "srcdoc");
    Object.defineProperty(p, "srcdoc", { ...d, get() { return d.get.call(this).replace(HEAD, ""); }, set(v) { d.set.call(this, begun(v)); } }); }

  // ---- what a page without an origin lacks ----
  // A memory that lives as long as the frame: the name of a window stays while its pages change.
  let kept = { local: {}, session: {} }, before = null;
  try { const m = JSON.parse(window.name); if (m && m.lume === 1) kept = m; } catch { /* the first page */ }
  const keep = () => { try { const t = JSON.stringify({ ...kept, lume: 1 }); if (t.length < 5e6) window.name = t; } catch { /* full */ } };
  const memory = which => {
    const all = () => kept[which], has = k => Object.hasOwn(all(), k);
    const api = {
      getItem: k => (has(String(k)) ? all()[String(k)] : null),
      setItem: (k, v) => { all()[String(k)] = String(v); keep(); },
      removeItem: k => { delete all()[String(k)]; keep(); },
      clear: () => { kept[which] = {}; keep(); },
      key: i => Object.keys(all())[i] ?? null,
    };
    return new Proxy(api, {
      get: (_t, k) => (k === "length" ? Object.keys(all()).length
        : typeof k === "symbol" ? undefined : Object.hasOwn(api, k) ? api[k] : has(k) ? all()[k] : undefined),
      set: (_t, k, v) => { api.setItem(k, v); return true; },
      deleteProperty: (_t, k) => { api.removeItem(k); return true; },
      has: (_t, k) => Object.hasOwn(api, k) || has(k),
      ownKeys: () => [...new Set([...Object.keys(all()), ...Object.keys(api)])],
      getOwnPropertyDescriptor: (_t, k) => (Object.hasOwn(api, k)
        ? { value: api[k], configurable: true, writable: true, enumerable: false }
        : has(k) ? { value: all()[k], configurable: true, writable: true, enumerable: true } : undefined),
    });
  };
  const put = (o, k, d) => { try { Object.defineProperty(o, k, { configurable: true, ...d }); } catch { /* as it is */ } };
  for (const w of ["local", "session"]) { const m = memory(w); put(window, `${w}Storage`, { get: () => m }); }
  put(document, "cookie", { get: () => "", set: () => {} });

  const { fetch: get, Worker: Work } = window, openCall = XMLHttpRequest.prototype.open;
  window.fetch = (u, ...rest) => get(rooted(u), ...rest);
  XMLHttpRequest.prototype.open = function (how, u, ...rest) { return openCall.call(this, how, rooted(u), ...rest); };
  // A worker has to come from the page's own origin, and there is none: a small one of its own fetches the real one.
  if (Work) window.Worker = class extends Work {
    constructor(u, how) {
      const full = new URL(rooted(String(u)), document.baseURI).href;
      if (/^(blob|data):/.test(full)) { super(full, how); return; }
      const at = JSON.stringify(full), code = how?.type === "module" ? `import ${at};`
        : `{ const at = ${at}, base = ${JSON.stringify(base)}, f = fetch, i = importScripts;
          const x = u => (/^\\/(?!\\/)/.test(u) ? base + u.slice(1) : new URL(u, at).href);
          self.fetch = (u, ...r) => f(typeof u === "string" ? x(u) : u, ...r);
          self.importScripts = (...l) => i(...l.map(x)); } importScripts(${at});`;
      super(URL.createObjectURL(new Blob([code], { type: "text/javascript" })), how);
    }
  };
  window.Audio = function (u) {
    const a = document.createElement("audio"); a.preload = "auto"; if (u !== undefined) a.src = u; return a;
  };
  // addresses that a script gives to an element
  for (const [type, k] of [["Image", "src"], ["Media", "src"], ["Script", "src"], ["Source", "src"], ["IFrame", "src"],
    ["Link", "href"], ["Anchor", "href"], ["Video", "poster"]]) {
    const p = window[`HTML${type}Element`]?.prototype, d = p && Object.getOwnPropertyDescriptor(p, k);
    // asked for so, a picture can be drawn on a canvas and read back, as in the app (see SHARED in src/pages.mjs)
    const open = k === "src" && (type === "Image" || type === "Media");
    if (d?.set) put(p, k, { ...d, set(v) { if (open && this.crossOrigin === null) this.crossOrigin = ""; d.set.call(this, type === "IFrame" && coded(v) ? "about:blank" : rooted(v)); } });
  }
  Element.prototype.setAttribute = function (k, v) {
    if (this.localName === "iframe") { if (/^srcdoc$/i.test(k)) v = begun(v); else if (/^src$/i.test(k) && coded(v)) v = "about:blank"; }
    return setAttribute.call(this, k, /^(src|href|poster)$/i.test(k) ? rooted(v) : v);
  };
  if (shell === window || shell !== window.top) return; // a frame inside the page has no voice, as in the app

  // ---- to the client and back ----
  // Text both ways: the client reads no object that the page made.
  const tell = m => { try { shell.postMessage(JSON.stringify({ lume: 1, ...m }), "*"); } catch { /* it cannot be told */ } };
 // What the hand of the person did is told apart from all that the page says. This script stands before the page, so it makes a word that the page never
  // learns, tells it first of all, and begins with it what it says of a press: text joined to text, in which the page has no part. A script can cause a click,
  // a change or a focus too, so only a press, a key or typing begins one, and one press counts for one question,
  // with the value that is given then, or within three tenths of a second. Of typing only what stands in the field counts, and for one question as long as they type there.
  const clock = performance.now.bind(performance), after = setTimeout.bind(window), word = [...crypto.getRandomValues(new Uint32Array(4))].map(n => n.toString(36).padStart(7, "0")).join("");
  let hard = null, down = false, sync = false; const vouched = Object.create(null); // { key: the value that was given at the press }, until the answer goes
  for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "keydown", "beforeinput", "input", "click", "change"]) addEventListener(type, e => {
    if (!e.isTrusted) return; const t = clock();
    if (type === "pointerdown") down = true;
    if (type === "pointermove" && !down) return;
    if (type === "pointerup" || type === "pointercancel") down = false;
    if (type === "pointerdown" || type === "keydown" || (type === "beforeinput" && !(hard && hard.el === e.target && t - hard.at < 1500))) hard = { at: t, el: e.target, keys: type !== "pointerdown", own: type !== "pointerdown" && hard?.el === e.target && writes(e.target) ? hard.own : null };
    else if (hard && t - hard.at < 1500) hard.at = t;
    if (type !== "pointerdown" && type !== "pointermove" && type !== "pointercancel") { sync = true; after(() => { sync = false; }); }
  }, true);
  const writes = e => e.nodeType === 1 && (typed(e) || e.isContentEditable);
  const holds = (e, v) => { const s = (typed(e) ? e.value : e.innerText).trim(); return String(v ?? "").trim() === s || (typeof v === "number" && s !== "" && Number(s) === v); };
  function credit(key, value) {
    const h = hard, t = clock(); if (!h || t - h.at > 300 || h.el?.nodeType !== 1 || (h.own !== null && h.own !== key) || (h.keys && writes(h.el) && !holds(h.el, value))) return;
    const l = groupsOf(key); if (!l.some(g => g.contains(h.el)) && (l.length || !sync || h.el.closest("[data-lume]"))) return;
    h.own = key; vouched[key] = `${JSON.stringify(value ?? null)}`;
  }
  let answers = given.answers, last = null; const watchers = [];
  // the name of the file, each part of it decoded by itself: decodeURI leaves a comma as it is written in an address
  const here = () => location.href.slice(base.length).split(/[?#]/)[0].split("/").map(decodeURIComponent).join("/") || "index.html";
  const at = () => { try { return here(); } catch { return ""; } };

  const clean = (s, n = 160) => String(s || "").trim().replace(/\s+/g, " ").slice(0, n);
  const plain = v => ["string", "number"].includes(typeof v);
  const nameOf = e => clean(e.getAttribute?.("aria-label") || e.getAttribute?.("alt") || e.innerText, 120);
  const near = el => {
    for (let e = el, i = 0; e && i < 4; e = e.parentElement, i++) { const t = nameOf(e); if (t) return t; }
    return "";
  };

  // ---- what was asked and what was chosen, in the words of the page ----
  const HEADS = "legend,h1,h2,h3,h4,h5,h6,dt,summary,[data-question]";
  const TYPED = "select,textarea,input:not([type=radio],[type=checkbox],[type=button],[type=submit])";
  const GROUP = "fieldset,form,section,article,[role=group],[role=radiogroup],[data-lume]";
  const PRESSED = "button,label,a,[role=button],[role=radio],[role=option],[data-value],[data-v]";
  const FIELD = "input,select,textarea", OWN = "textarea,input[type=text],input:not([type]),[contenteditable]";
  function questionOf(el) {
    if (el.matches?.(TYPED)) {
      const mine = clean(el.getAttribute("aria-label") || el.labels?.[0]?.innerText); if (mine) return mine;
    }
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      if (e !== el && e.matches(GROUP)) {
        const by = e.getAttribute("aria-labelledby");
        const name = clean(e.getAttribute("aria-label") || (by && document.getElementById(by)?.innerText));
        if (name) return name;
      }
      const head = [...e.querySelectorAll(HEADS)].filter(h => !h.contains(el)
        && (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)).at(-1);
      if (head) return clean(head.dataset.question || head.innerText);
    }
    return "";
  }
  function choiceOf(el) {
    if (el.matches?.("select")) return clean([...el.selectedOptions].map(o => o.text).join(", "));
    if (el.matches?.(TYPED)) return "";
    if (el.matches?.("input")) return clean(el.labels?.[0]?.innerText || el.getAttribute("aria-label"));
    return near(el.closest?.(PRESSED) || el);
  }
  // Many pages carry the key in an attribute of the group, and the value in one of the button.
  const pressed = new Map();
  function groupsOf(key) {
    for (const k of [key, key.split("/").at(-1)]) for (const a of ["data-lume", "data-key", "data-id", "id", "name"]) {
      const l = [...document.querySelectorAll(`[${a}="${CSS.escape(k)}"]`)]; if (l.length) return l;
    }
    return [];
  }
  // Several groups may carry the same key: the one that the person pressed last counts.
  const pressedOf = (key, l = groupsOf(key)) => { const g = pressed.get(key); return l.includes(g) ? g : null; };
  function spot(key, value) {
    const l = groupsOf(key), mine = pressedOf(key, l); if (!l.length) return null;
    const is = e => [...e.attributes].some(a => a.value === String(value)) || clean(e.innerText) === String(value);
    const at = g => (plain(value) && [...g.querySelectorAll(`${PRESSED},option,input`)].find(is)) || null;
    const all = (mine ? [mine, ...l.filter(g => g !== mine)] : l).map(g => ({ g, b: at(g) }));
    return all.find(s => s.b) || all[0];
  }
  function named(key, value) {
    const s = spot(key, value); if (!s) return null;
    const el = s.b || s.g.querySelector(`button,${FIELD},[data-value]`) || s.g;
    return { question: questionOf(el), choice: s.b ? choiceOf(s.b) : "" };
  }
  // A choice that asks for words. The page says so with data-text (what it holds is the hint in the field), or the words
  // of the choice tell. The field stands in the client, outside, where the page can neither write nor read.
  const ASKS = [
    /\b(i(['’]ll| will)? (write|say|explain|tell)|write (it|why|what|below)|something (else|different))\b/i,
    /\b((change|fix) something|but (change|fix)|(eu )?(escrevo|escrever|explico|explicar)|outra coisa|algo diferente)\b/i,
    /\b((mudar?|mude|ajustar?|trocar?) (algo|alguma coisa|uma coisa)|mas (mud|ajust|troc)[a-z]+)\b/i,
    /^(other|outr[oa])\W*$/i,
  ];
  function asks(key, value) {
    for (const v of [value].flat()) {
      const s = plain(v) && spot(key, v); if (!s?.b) continue;
      const mine = s.b.closest("[data-text]"); if (mine && s.g.contains(mine)) return { v: String(v), hint: clean(mine.dataset.text) };
      const field = s.g.querySelector(OWN) || s.g.nextElementSibling?.matches(OWN);
      if (!field && ASKS.some(r => r.test(choiceOf(s.b)))) return { v: String(v), hint: "" };
    }
    return null;
  }
  // A page that does not show again what was chosen in it: a line around the choice, until the page marks it by itself.
  function outline(key) {
    const g = document.querySelector(`[data-lume="${CSS.escape(key)}"]`) ? null : spot(key, answers[key]); if (!g) return;
    for (const e of g.g.querySelectorAll("[data-lume-on]")) e.removeAttribute("data-lume-on");
    const b = g.b; if (!b || b.matches("input,option") || b.querySelector("input:checked")) return;
    if (b.matches("[aria-pressed=true],[aria-checked=true],[aria-selected=true]")) return;
    const like = e => `${e.className}|${e.getAttribute("style") || ""}`;
    const rest = [...b.parentElement.children].filter(e => e !== b && e.localName === b.localName);
    if (rest.length && rest.every(e => like(e) === like(b))) b.setAttribute("data-lume-on", "");
  }
  const dress = () => { for (const key of Object.keys(answers)) outline(key); };

  // ---- an answer ----
  const touch = e => {
    if (e.type !== "keydown" || /^(Enter| |Arrow.*)$/.test(e.key)) last = { el: e.target, at: performance.now() };
    before ||= { ...kept.local }; // a page may keep its choices by itself: what stood there can be put back
  };
  for (const type of ["pointerdown", "keydown", "focusin"]) addEventListener(type, touch, true);
  for (const type of ["click", "change"])
    addEventListener(type, e => { last = { el: e.target, at: performance.now(), given: 0 }; }, true);

  // The client hears of a key four times in a second at most, and the last of it always: a slider says many.
  const out = new Map(); let sent = -1000, going = 0, load = 0;
  const send = () => {
    clearTimeout(going); going = load = 0; sent = performance.now(); const l = [...out.values()]; out.clear();
    for (const { text: _t, ...m } of l) {
      const { key } = m, is = typeof key === "string" ? vouched[key] : undefined; if (is === undefined) { tell({ say: "answer", ...m, page: at() }); continue; }
      delete vouched[key]; const all = `${JSON.stringify({ lume: 1, say: "answer", ...m, page: at() })}`; shell.postMessage(`${word}+${key.length} ${is.length} ${key}${is}${all}`, "*");
    }
  };
  function say(key, value, words) {
    const text = JSON.stringify(value ?? null) ?? "null", had = out.get(key), more = text.length - (had?.text || 0);
    if ((!had && out.size >= 300) || load + more > 2e5) return; load += more;
    out.set(key, { key, value: JSON.parse(text), ...words, text: text.length });
    going ||= setTimeout(send, Math.max(0, 250 - (performance.now() - sent)));
  }
  addEventListener("pagehide", e => { if (going) send(); if (e.isTrusted) shell.postMessage(`${word}-`, "*"); }); // the page that comes next has a word of its own
  // What is too large to be an answer never leaves the page. Of a text that the person typed the client hears so much that it can say so.
  let long = -1e4, typing = null;
  function answer(key, value, words, typed = !!typing) {
    key = String(key).slice(0, 200);
    try {
      if (JSON.stringify(value ?? null)?.length > 20000) {
        if (!typed || typeof value !== "string" || performance.now() - long < 5000) return;
        long = performance.now(); tell({ say: "answer", key, value: value.padEnd(20001).slice(0, 20001) }); return;
      }
    } catch { return; }
    if (typed) long = -1e4;
    const by = last && performance.now() - last.at < 1000 && last.el?.nodeType === 1 ? last : null;
    credit(key, value); answers = { ...answers, [key]: value }; if (by) by.given = (by.given || 0) + 1;
    const group = by && groupsOf(key).find(g => g.contains(by.el)); if (group) pressed.set(key, group);
    setTimeout(() => { // when the page has done its own part too
      // one press that gives many answers says nothing about each of them, but the page may have a name for the key
      const known = named(key, value), el = by?.given === 1 ? by.el : null; outline(key);
      say(key, value, {
        question: clean(words?.question) || known?.question || (el ? questionOf(el) : ""),
        choice: clean(words?.choice) || (plain(value) && (known?.choice || (el ? choiceOf(el) : ""))) || "",
        asks: value == null ? null : asks(key, value),
      });
    });
  }
  const api = Object.freeze({ answer: (key, value, words) => answer(key, value, words), answers: () => answers, watch: f => { watchers.push(f); f(answers); } });
  for (const name of ["lume", "vitrine"]) put(window, name, { value: api }); // vitrine: the name of before

  // ---- data-lume: a group holds things with data-value, or the fields of a form; data-many lets several stand ----
  // The name of an option, as the person reads it: not the words drawn inside its picture, and of an option with a title of its own on the first line only that title.
  const said = b => {
    const drawn = b.querySelector("svg text"); if (!drawn && !b.querySelector("b,strong,h1,h2,h3,h4,h5,h6")) return b.innerText;
    let t = ""; if (!drawn) t = b.innerText; else { const l = document.createTreeWalker(b, NodeFilter.SHOW_TEXT), block = e => { while (e !== b && /^(inline|contents)/.test(getComputedStyle(e).display)) e = e.parentElement; return e; }; let last = null; for (let n; (n = l.nextNode());) { const e = n.parentElement; if (e.closest("svg,script,style") || !e.checkVisibility({ visibilityProperty: true })) continue; const at = block(e); if (last && at !== last) t += "\n"; last = at; t += n.data.replace(/\s+/g, " "); } }
    const first = t.split("\n").find(x => x.trim()) || "", own = [...b.querySelectorAll("b,strong,h1,h2,h3,h4,h5,h6")].find(e => clean(e.innerText)); return own && clean(own.innerText) === clean(first) ? first : t;
  };
  const text = b => clean(b.getAttribute("aria-label") || said(b) || b.querySelector("img")?.alt || b.dataset.value);
  const labelOf = i => clean((i.labels?.[0] && said(i.labels[0])) || i.value), first = i => i.defaultChecked;
  const startOf = i => (i.matches("select")
    ? ([...i.options].find(o => o.defaultSelected) || i.options[0])?.value : i.defaultValue);
  // all: also the field in which the person stands
  function mark(g, all = false) {
    const v = answers[g.dataset.lume], mine = pressedOf(g.dataset.lume), here = !mine || mine === g;
    const on = x => (Array.isArray(v) ? v.map(String).includes(x) : v != null && String(v) === x);
    if (!g.matches(FIELD) && !g.querySelector(`[data-value],${FIELD}`)) {
      g.setAttribute("aria-pressed", String(v === true)); return;
    }
    for (const b of g.querySelectorAll("[data-value]")) b.setAttribute("aria-pressed", String(here && on(b.dataset.value)));
    for (const i of g.matches(FIELD) ? [g] : g.querySelectorAll(FIELD)) {
      if (i.type === "radio") i.checked = v == null ? first(i) : on(i.value);
      else if (i.type === "checkbox") i.checked = v == null ? first(i) : i === g ? v === true : on(i.value);
      else {
        const to = v == null ? startOf(i) : String(v); if (i.value === to || (!all && i === document.activeElement)) continue;
        i.value = to; i.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  }
  const markAll = (all = false) => { for (const g of document.querySelectorAll("[data-lume]")) mark(g, all); };
  addEventListener("click", e => {
    const b = e.target.closest?.("[data-value],[data-lume]"), g = b?.closest("[data-lume]");
    if (!g || e.target.closest(`${FIELD},label`) || (b === g && g.querySelector(`[data-value],${FIELD}`))) return;
    const key = g.dataset.lume, v = answers[key];
    if (b === g) answer(key, v !== true, { question: text(g) });
    else if (g.hasAttribute("data-many")) {
      const all = [...g.querySelectorAll("[data-value]")], had = Array.isArray(v) ? v : [];
      const next = all.filter(x => had.includes(x.dataset.value) !== (x === b));
      answer(key, next.map(x => x.dataset.value), { choice: next.map(text).join(", ") });
    } else {
      const mine = pressedOf(key), off = String(v) === b.dataset.value && (!mine || mine === g);
      answer(key, off ? null : b.dataset.value, off ? null : { choice: text(b) });
    }
    for (const o of groupsOf(key)) if (o === g || o.querySelector("[data-value]")) mark(o);
  });
  // Words count while they are typed: whoever leaves the page from the field gives no "change". Typed and taken back where
  // nothing was answered is no answer.
  const NOT_TYPED = /^(radio|checkbox|range|color|file|hidden|button|submit|reset|image)$/, fresh = new Set();
  const typed = i => i.matches("textarea") || (i.matches("input") && !NOT_TYPED.test(i.type));
  const write = (key, i) => {
    if (answers[key] == null) fresh.add(key);
    answer(key, fresh.has(key) && i.value === i.defaultValue ? null : i.type === "number" ? i.valueAsNumber : i.value, null, true);
  };
  // a page that hears its own field, and gives what was typed there by itself, does it while this is set
  addEventListener("input", e => {
    if (e.isTrusted && (typed(e.target) || e.target.isContentEditable)) { typing = e.target; setTimeout(() => { typing = null; }); }
  }, true);
  addEventListener("input", e => {
    const i = e.target, g = i.closest?.("[data-lume]");
    if (!e.isTrusted || !g || !typed(i)) return; // what mark() puts in a field was typed by nobody
    last = { el: i, at: performance.now(), given: 0 }; write(g.dataset.lume, i);
  });
  addEventListener("change", e => {
    const i = e.target, g = i.closest?.("[data-lume]"); if (!g || !i.matches(FIELD)) return; const key = g.dataset.lume;
    if (i.type === "checkbox" && i !== g) {
      const on = [...g.querySelectorAll("input[type=checkbox]")].filter(x => x.checked);
      answer(key, on.map(x => x.value), { choice: on.map(labelOf).join(", ") });
    } else if (i.type === "checkbox") answer(key, i.checked, { question: labelOf(i) });
    else if (typed(i)) write(key, i); else answer(key, i.type === "range" ? i.valueAsNumber : i.value, null);
  });

  // ---- links: one of the page's own opens here, one that leads outside is only told ----
  addEventListener("click", e => {
    const a = e.target.closest?.("a[href]"); if (!a || e.defaultPrevented || e.button) return; const u = a.href;
    if (own(u)) { if (a.target && a.target !== "_self") { e.preventDefault(); location.href = u; } return; }
    if (/^(https?|mailto|tel):/i.test(u)) { e.preventDefault(); tell({ say: "link", to: u.slice(0, 500) }); }
  });
  window.open = u => { if (u && own(rooted(String(u)))) location.href = rooted(String(u)); return null; };

  // ---- a place the person points at ----
  // by the kinds of the elements only, as in app/delivery.cjs; the PC drops all the rest (spotPath in src/store.mjs)
  const selector = el => {
    const l = [];
    for (let e = el; e && e.nodeType === 1 && e !== document.documentElement && l.length < 60; e = e.parentElement) {
      const same = e.parentElement ? [...e.parentElement.children].filter(c => c.localName === e.localName) : [];
      l.unshift(e.localName
        + (same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ""));
    }
    return l.join(" > ") || "body";
  };

  // ---- where the option stands for which the person writes, in the field of the client ----
  let held = null, where = "", soon = 0, foot = false, footed = "";
  const stands = () => {
    const s = held && spot(held.key, held.value), r = s && (s.b || s.g).getBoundingClientRect(); if (!held) return;
    const m = r && (r.width || r.height) ? { x: Math.round(r.x), y: Math.round(r.bottom), seen: r.bottom > 0 && r.top < innerHeight } : {}, t = JSON.stringify(m);
    if (t !== where) { where = t; tell({ say: "spot", key: held.key, ...m }); }
  };
  const moves = () => { if (held) soon ||= setTimeout(() => { soon = 0; stands(); }, 40); };
  addEventListener("scroll", moves, { capture: true, passive: true }); addEventListener("resize", moves); setInterval(moves, 300);
  function watch({ key, value, room }) {
    const again = held?.key === key; if (!again && foot) { foot = false; document.documentElement.style.paddingBottom = footed; } held = key === null ? null : { key, value }; where = ""; const s = held && spot(key, value), e = s && (s.b || s.g);
    if (e && !again) { const { scrollMarginBottom: had } = e.style; e.style.scrollMarginBottom = `${room}px`; e.scrollIntoView({ block: "nearest" });
      // at the end of a page there is nothing left to scroll: then it gets room at its foot, for as long as the field is open
      const lacks = e.getBoundingClientRect().bottom + room - innerHeight, root = document.documentElement;
      if (lacks > 1 && lacks < innerHeight && e.offsetHeight + room < innerHeight) { foot = true; footed = root.style.paddingBottom; root.style.paddingBottom = `${Math.ceil(parseFloat(getComputedStyle(root).paddingBottom) + lacks + 8)}px`; e.scrollIntoView({ block: "nearest" }); }
      e.style.scrollMarginBottom = had; } stands();
  }

  // ---- what the client says ----
  const renew = (all = false) => {
    markAll(all); dress(); for (const f of watchers) try { f(answers); } catch { /* the page's own trouble */ }
  };
  addEventListener("message", e => {
    if (e.source !== shell) return; let m; try { m = JSON.parse(e.data); } catch { return; } if (m?.lume !== 1) return;
    e.stopImmediatePropagation();
    if (m.do === "answers") { answers = m.answers; if (m.saved) { before = null; fresh.clear(); } renew(); }
    if (m.do === "discard") {
      clearTimeout(going); going = load = 0; out.clear(); fresh.clear(); pressed.clear(); answers = m.answers; // what was on its way is put back too
      if (before) { kept.local = before; before = null; keep(); }
      // a page that marks its choices by itself, and does not listen, shows the ones of before when it opens again
      if (watchers.length || m.keys.every(k => document.querySelector(`[data-lume="${CSS.escape(k)}"]`))) renew(true);
      else location.reload();
    }
    if (m.do === "watch") watch(m);
    if (m.do === "place") {
      const el = document.elementFromPoint(m.x, m.y) || document.body;
      tell({ say: "place", id: m.id, selector: selector(el), near: near(el) });
    }
  });
  addEventListener("DOMContentLoaded", () => {
    // weaker than any rule of the page, for one that forgets to show what is chosen
    const s = document.createElement("style"), on = "[data-lume] [aria-pressed=true],[data-lume][aria-pressed=true],[data-lume-on]";
    s.textContent = `:where(${on}) { outline: 3px solid currentColor; outline-offset: 2px; }`; document.head.prepend(s);
    markAll(); dress(); let soon = 0, later = 0;
    const holds = n => n.matches("[data-lume]") || n.querySelector("[data-lume]") || n.closest("[data-lume]");
    new MutationObserver(l => {
      const came = l.flatMap(m => [...m.addedNodes]).filter(n => n.nodeType === 1); if (!came.length) return;
      for (const n of came) for (const e of [n, ...n.querySelectorAll("[src^='/'],[href^='/'],[poster^='/']")])
        for (const k of ["src", "href", "poster"]) {
          const v = e.getAttribute(k), to = v && rooted(v); if (v && to !== v) setAttribute.call(e, k, to);
        }
      later ||= setTimeout(() => { later = 0; dress(); }, 250);
      if (!soon && came.some(holds)) soon = requestAnimationFrame(() => { soon = 0; markAll(); });
    }).observe(document.documentElement, { childList: true, subtree: true });
  });
  addEventListener("load", () => setTimeout(dress));
  // How wide the page is by itself, for the client that draws it smaller. One that hides what stands out at the side has no more to show.
  // Told once for each width: the frame also changes its height, each time that the strip comes or goes.
  let sized = 0; const size = () => { const r = document.documentElement, b = document.body; if (innerWidth === sized || !b || document.readyState !== "complete") return; sized = innerWidth; if (r.scrollWidth > innerWidth && ![r, b].some(e => /hidden|clip/.test(getComputedStyle(e).overflowX))) tell({ say: "size", w: r.scrollWidth, at: innerWidth }); };
  addEventListener("load", size); addEventListener("resize", () => setTimeout(size, 60));
  const hello = () => tell({ say: "hello", page: at(), wide: given.wide, word });
  hello(); for (const type of ["hashchange", "popstate"]) addEventListener(type, () => tell({ say: "moved", page: at() }));
})("GIVEN");
