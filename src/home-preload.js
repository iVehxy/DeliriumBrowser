const { contextBridge, ipcRenderer } = require("electron");

// This preload is attached to browser tabs, but the homepage API is exposed only
// to DeliriumBrowser's own local home.html page.
const isOwnHome = location.protocol === "file:" && location.pathname.toLowerCase().endsWith("/home.html");
if (isOwnHome) {
  contextBridge.exposeInMainWorld("deliriumHome", {
    getData: () => ipcRenderer.invoke("home:get-data"),
    addBookmark: item => ipcRenderer.invoke("home:add-bookmark", item),
    removeBookmark: id => ipcRenderer.invoke("home:remove-bookmark", id),
    clearHistory: () => ipcRenderer.invoke("home:clear-history"),
    addShortcut: item => ipcRenderer.invoke("home:add-shortcut", item),
    removeShortcut: id => ipcRenderer.invoke("home:remove-shortcut", id),
    saveSetting: (key, value) => ipcRenderer.invoke("home:save-setting", key, value),
    openUrl: url => ipcRenderer.invoke("home:open-url", url),
    openDownload: (id, reveal) => ipcRenderer.invoke("home:open-download", id, reveal),
    chooseExtension: () => ipcRenderer.invoke("home:choose-extension"),
    removeExtension: id => ipcRenderer.invoke("home:remove-extension", id),
    onDataUpdated: callback => ipcRenderer.on("home:data-updated", (_e, data) => callback(data)),
    onOpenPanel: callback => ipcRenderer.on("home:open-panel", (_e, panel) => callback(panel))
  });
}
