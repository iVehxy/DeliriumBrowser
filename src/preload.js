const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("delirium", {
  getTabs: () => ipcRenderer.invoke("get-tabs"),
  newTab: url => ipcRenderer.invoke("tab-new", url),
  activateTab: id => ipcRenderer.invoke("tab-activate", id),
  closeTab: id => ipcRenderer.invoke("tab-close", id),
  navigate: url => ipcRenderer.invoke("navigate", url),
  back: () => ipcRenderer.invoke("go-back"),
  forward: () => ipcRenderer.invoke("go-forward"),
  reload: () => ipcRenderer.invoke("reload"),
  home: () => ipcRenderer.invoke("go-home"),
  bookmarkCurrent: () => ipcRenderer.invoke("bookmark-current"),
  openPanel: panel => ipcRenderer.invoke("toolbar-open-panel", panel),
  minimize: () => ipcRenderer.invoke("window-minimize"),
  maximize: () => ipcRenderer.invoke("window-maximize"),
  closeWindow: () => ipcRenderer.invoke("window-close"),
  isMaximized: () => ipcRenderer.invoke("window-is-maximized"),
  onWindowState: callback => ipcRenderer.on("window-state", (_e, state) => callback(state)),
  onTabs: callback => ipcRenderer.on("tabs-changed", (_e, tabs) => callback(tabs)),
  onNavigation: callback => ipcRenderer.on("navigation-state", (_e, state) => callback(state)),
  onError: callback => ipcRenderer.on("load-error", (_e, error) => callback(error))
});
