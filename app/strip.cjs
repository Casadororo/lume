const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("strip", { say: (what, ...a) => ipcRenderer.send("strip", what, ...a), on: f => { ipcRenderer.on("strip", (_e, d) => f(d)); ipcRenderer.send("strip", "ready"); } });
