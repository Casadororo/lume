// Runs beside the page of a delivery. The page gets one thing: lume.answer(key, value).
const { contextBridge, ipcRenderer } = require("electron");
for (const name of ["lume", "vitrine"]) contextBridge.exposeInMainWorld(name, { answer: (key, value) => ipcRenderer.send("answer", String(key), value) }); // vitrine: the name of before, in pages that exist

let glass;
const selector = el => {
  const out = [];
  for (let e = el; e && e.nodeType === 1 && e !== document.documentElement && out.length < 5; e = e.parentElement) {
    if (e.id) { out.unshift("#" + CSS.escape(e.id)); break; }
    const same = e.parentElement ? [...e.parentElement.children].filter(c => c.localName === e.localName) : [];
    out.unshift(e.localName + (e.classList.length ? "." + CSS.escape(e.classList[0]) : "") + (same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ""));
  }
  return out.join(" > ") || "body";
};
const near = el => { for (let e = el, i = 0; e && i < 4; e = e.parentElement, i++) { const t = (e.getAttribute?.("aria-label") || e.getAttribute?.("alt") || e.innerText || "").trim().replace(/\s+/g, " "); if (t) return t.slice(0, 120); } return ""; };
const off = () => { glass?.remove(); glass = null; removeEventListener("keydown", esc, true); };
const esc = e => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); off(); ipcRenderer.send("picked", null); } };

ipcRenderer.on("pick", (_e, on) => {
  off(); if (!on) return;
  // a sheet of glass over the page takes the click, so nothing on the page reacts to it
  glass = document.createElement("div"); glass.popover = "manual";
  glass.style.cssText = "all:initial;position:fixed;inset:0;width:100vw;height:100vh;margin:0;border:0;padding:0;background:transparent;cursor:crosshair;z-index:2147483647;overflow:hidden";
  document.documentElement.append(glass); try { glass.showPopover(); } catch { /* it still lies on top */ }
  addEventListener("keydown", esc, true);
  glass.addEventListener("click", e => {
    if (!e.isTrusted || glass.dataset.done) return; glass.dataset.done = "1";
    const { clientX: x, clientY: y } = e; glass.style.pointerEvents = "none";
    const el = document.elementsFromPoint(x, y).find(n => n !== glass) || document.body;
    const ring = document.createElement("div"); ring.style.cssText = `position:absolute;box-sizing:border-box;left:${x - 30}px;top:${y - 30}px;width:60px;height:60px;border:5px solid #ff5a36;border-radius:50%;box-shadow:0 0 0 2px #fff,inset 0 0 0 2px #fff`; glass.append(ring);
    const p = { x, y, width: innerWidth, height: innerHeight, selector: selector(el), near: near(el) };
    requestAnimationFrame(() => requestAnimationFrame(() => ipcRenderer.send("picked", p)));
  });
});
