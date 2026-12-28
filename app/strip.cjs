const { contextBridge, ipcRenderer } = require("electron");
const say = what => (...a) => ipcRenderer.send("strip", what, ...a);
contextBridge.exposeInMainWorld("strip", { save: say("save"), discard: say("discard"), write: say("text"), fold: say("fold"), wheel: say("wheel"), size: say("size"), on: f => { ipcRenderer.on("strip", (_e, d) => f(d)); ipcRenderer.send("strip", "ready"); } });
