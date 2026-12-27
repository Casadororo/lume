const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("strip", { save: () => ipcRenderer.send("strip", "save"), discard: () => ipcRenderer.send("strip", "discard"), size: (w, h) => ipcRenderer.send("strip", "size", w, h), on: f => { ipcRenderer.on("strip", (_e, d) => f(d)); ipcRenderer.send("strip", "ready"); } });
