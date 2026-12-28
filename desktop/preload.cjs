const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktop", {
  display: () => ipcRenderer.invoke("display:get"),
  apply: (value) => ipcRenderer.invoke("display:set", value),
  quit: () => ipcRenderer.invoke("app:quit"),
  store: () => ipcRenderer.invoke("app:store"),
});
