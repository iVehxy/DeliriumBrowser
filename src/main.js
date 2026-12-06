const {
  app, BrowserWindow, WebContentsView, ipcMain, Menu, dialog, session, shell
} = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");

let win;
let tabs = [];
let activeId = null;
let nextId = 1;

const HOME = "delirium://home";
const TOOLBAR_HEIGHT = 116;
const homePreload = path.join(__dirname, "home-preload.js");
const dataFile = () => path.join(app.getPath("userData"), "browser-data.json");
const homeSenders = new Set();

let data = {
  bookmarks: [],
  history: [],
  shortcuts: [],
  settings: { searchEngine: "Google" },
  downloads: [],
  extensions: []
};

function saveData() {
  try {
    fs.mkdirSync(path.dirname(dataFile()), { recursive: true });
    fs.writeFileSync(dataFile(), JSON.stringify(data, null, 2), "utf8");
  } catch (error) {
    console.error("Could not save browser data:", error);
  }
}

function loadData() {
  try {
    const saved = JSON.parse(fs.readFileSync(dataFile(), "utf8"));
    data = {
      ...data,
      ...saved,
      bookmarks: Array.isArray(saved.bookmarks) ? saved.bookmarks : [],
      history: Array.isArray(saved.history) ? saved.history : [],
      shortcuts: Array.isArray(saved.shortcuts) ? saved.shortcuts : [],
      downloads: Array.isArray(saved.downloads) ? saved.downloads : [],
      extensions: Array.isArray(saved.extensions) ? saved.extensions : [],
      settings: { searchEngine: "Google", ...(saved.settings || {}) }
    };
  } catch {}
}

function publicData() {
  return JSON.parse(JSON.stringify(data));
}

function broadcastData() {
  for (const tab of tabs) {
    if (!tab.view.webContents.isDestroyed() && isHomeTab(tab)) {
      tab.view.webContents.send("home:data-updated", publicData());
    }
  }
}

function isHomeTab(tab) {
  if (!tab || tab.view.webContents.isDestroyed()) return false;
  const url = tab.view.webContents.getURL();
  return url.startsWith("file:") && url.toLowerCase().endsWith("/home.html");
}

function validToolbarSender(event) {
  return !!win && !win.isDestroyed() && event.sender === win.webContents;
}

function validHomeSender(event) {
  return tabs.some(tab => tab.view.webContents === event.sender && isHomeTab(tab));
}

function searchUrl(query) {
  const q = encodeURIComponent(query);
  const engine = data.settings.searchEngine;
  if (engine === "Bing") return `https://www.bing.com/search?q=${q}`;
  if (engine === "DuckDuckGo") return `https://duckduckgo.com/?q=${q}`;
  return `https://www.google.com/search?q=${q}`;
}

function normalizeAddress(input) {
  const value = String(input || "").trim();
  if (!value || value === HOME) return HOME;
  if (/^https?:\/\//i.test(value)) return value;
  if (/^(localhost|[\w.-]+\.[a-z]{2,})(:\d+)?(\/.*)?$/i.test(value)) return `https://${value}`;
  return searchUrl(value);
}

function makeWindow() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600,
    backgroundColor: "#07030d", title: "DeliriumBrowser",
    frame: false, autoHideMenuBar: true, titleBarStyle: "hidden",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });

  win.loadFile(path.join(__dirname, "index.html"));
  win.on("resize", layoutActiveView);
  win.on("maximize", sendWindowState);
  win.on("unmaximize", sendWindowState);
  win.on("closed", () => {
    for (const tab of tabs) {
      if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close();
    }
    tabs = [];
    activeId = null;
    homeSenders.clear();
    win = null;
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    createTab(url);
    return { action: "deny" };
  });

  createTab(HOME);
}

function sendWindowState() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send("window-state", { maximized: win.isMaximized() });
}

function sendTabs() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send("tabs-changed", tabs.map(t => ({
    id: t.id, title: t.title || "New Tab", url: t.url || HOME, active: t.id === activeId
  })));
  sendNavigationState();
}

function sendNavigationState() {
  const t = tabs.find(x => x.id === activeId);
  if (!t || !win || win.isDestroyed()) return;
  win.webContents.send("navigation-state", {
    url: t.url === HOME ? "" : t.url,
    canGoBack: t.view.webContents.navigationHistory.canGoBack(),
    canGoForward: t.view.webContents.navigationHistory.canGoForward(),
    title: t.title || "DeliriumBrowser"
  });
}

function layoutActiveView() {
  if (!win || win.isDestroyed()) return;
  const t = tabs.find(x => x.id === activeId);
  if (!t) return;
  const [width, height] = win.getContentSize();
  t.view.setBounds({ x: 0, y: TOOLBAR_HEIGHT, width, height: Math.max(0, height - TOOLBAR_HEIGHT) });
}

function addHistory(url, title) {
  if (!/^https?:\/\//i.test(url)) return;
  data.history.unshift({
    id: crypto.randomUUID(), url, title: title || url,
    visitedAt: new Date().toISOString()
  });
  data.history = data.history.slice(0, 1000);
  saveData();
  broadcastData();
}

function createTab(rawUrl = HOME) {
  if (!win) return;
  const id = nextId++;
  const view = new WebContentsView({
    webPreferences: {
      preload: homePreload,
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  const tab = { id, view, title: "New Tab", url: HOME };
  tabs.push(tab);
  win.contentView.addChildView(view);
  view.setBounds({ x: 0, y: TOOLBAR_HEIGHT, width: 1, height: 1 });

  view.webContents.on("page-title-updated", (_e, title) => {
    tab.title = title;
    sendTabs();
  });
  view.webContents.on("did-navigate", (_e, url) => {
    tab.url = url.startsWith("file:") ? HOME : url;
    if (/^https?:\/\//i.test(url)) addHistory(url, tab.title);
    if (id === activeId) sendNavigationState();
    sendTabs();
  });
  view.webContents.on("did-navigate-in-page", (_e, url) => {
    tab.url = url.startsWith("file:") ? HOME : url;
    if (id === activeId) sendNavigationState();
    sendTabs();
  });
  view.webContents.on("did-fail-load", (_e, code, description, validatedURL, isMainFrame) => {
    if (isMainFrame && code !== -3 && win && !win.isDestroyed()) {
      win.webContents.send("load-error", { description, url: validatedURL });
    }
  });
  view.webContents.on("destroyed", () => homeSenders.delete(view.webContents.id));

  activateTab(id);
  navigateTab(id, rawUrl);
  return id;
}

function activateTab(id) {
  const target = tabs.find(t => t.id === id);
  if (!target || !win) return;
  const previous = tabs.find(t => t.id === activeId);
  if (previous && previous.id !== id) previous.view.setBounds({ x: 0, y: TOOLBAR_HEIGHT, width: 0, height: 0 });
  activeId = id;
  layoutActiveView();
  sendTabs();
}

function navigateTab(id, input) {
  const tab = tabs.find(t => t.id === id);
  if (!tab) return;
  const url = normalizeAddress(input);
  if (url === HOME) {
    tab.url = HOME;
    tab.title = "DeliriumBrowser";
    tab.view.webContents.loadFile(path.join(__dirname, "home.html"));
  } else {
    tab.url = url;
    tab.view.webContents.loadURL(url);
  }
  sendTabs();
}

function openPanel(panel) {
  const tab = tabs.find(t => t.id === activeId);
  if (!tab) return;
  const send = () => {
    if (!tab.view.webContents.isDestroyed()) tab.view.webContents.send("home:open-panel", panel);
  };
  if (isHomeTab(tab)) send();
  else {
    const once = () => {
      tab.view.webContents.removeListener("did-finish-load", once);
      send();
    };
    tab.view.webContents.on("did-finish-load", once);
    navigateTab(tab.id, HOME);
  }
}

function setupDownloads() {
  session.defaultSession.on("will-download", (_event, item) => {
    const id = crypto.randomUUID();
    const record = {
      id, filename: item.getFilename(), path: item.getSavePath(),
      url: item.getURL(), state: "progressing", receivedBytes: 0,
      totalBytes: item.getTotalBytes(), startedAt: new Date().toISOString()
    };
    data.downloads.unshift(record);
    saveData();
    broadcastData();

    item.on("updated", () => {
      record.receivedBytes = item.getReceivedBytes();
      record.totalBytes = item.getTotalBytes();
      record.path = item.getSavePath();
      if (item.isPaused()) record.state = "paused";
      saveData();
      broadcastData();
    });
    item.once("done", (_e, state) => {
      record.state = state;
      record.path = item.getSavePath();
      record.receivedBytes = item.getReceivedBytes();
      record.totalBytes = item.getTotalBytes();
      saveData();
      broadcastData();
    });
  });
}

async function restoreExtensions() {
  for (const ext of data.extensions) {
    try {
      if (ext.path && fs.existsSync(path.join(ext.path, "manifest.json"))) {
        const loaded = await session.defaultSession.loadExtension(ext.path, { allowFileAccess: true });
        ext.id = loaded.id;
        ext.name = loaded.name || ext.name;
      }
    } catch (error) {
      console.warn("Could not restore extension:", ext.path, error.message);
    }
  }
  saveData();
}

function registerIpc() {
  ipcMain.handle("window-minimize", e => { if (validToolbarSender(e)) win.minimize(); });
  ipcMain.handle("window-maximize", e => {
    if (!validToolbarSender(e)) return;
    win.isMaximized() ? win.unmaximize() : win.maximize();
    sendWindowState();
  });
  ipcMain.handle("window-close", e => { if (validToolbarSender(e)) win.close(); });
  ipcMain.handle("window-is-maximized", e => validToolbarSender(e) ? win.isMaximized() : false);

  ipcMain.handle("get-tabs", e => validToolbarSender(e) ? tabs.map(t => ({
    id: t.id, title: t.title || "New Tab", url: t.url || HOME, active: t.id === activeId
  })) : []);
  ipcMain.handle("tab-new", (e, url) => validToolbarSender(e) ? createTab(url || HOME) : null);
  ipcMain.handle("tab-activate", (e, id) => { if (validToolbarSender(e)) activateTab(Number(id)); });
  ipcMain.handle("tab-close", (e, id) => {
    if (!validToolbarSender(e)) return;
    const index = tabs.findIndex(t => t.id === Number(id));
    if (index < 0) return;
    const [tab] = tabs.splice(index, 1);
    homeSenders.delete(tab.view.webContents.id);
    if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close();
    if (!tabs.length) createTab(HOME);
    else if (activeId === Number(id)) activateTab(tabs[Math.max(0, index - 1)].id);
    sendTabs();
  });
  ipcMain.handle("navigate", (e, input) => { if (validToolbarSender(e)) navigateTab(activeId, input); });
  ipcMain.handle("go-back", e => {
    if (!validToolbarSender(e)) return;
    const t = tabs.find(x => x.id === activeId);
    if (t?.view.webContents.navigationHistory.canGoBack()) t.view.webContents.navigationHistory.goBack();
  });
  ipcMain.handle("go-forward", e => {
    if (!validToolbarSender(e)) return;
    const t = tabs.find(x => x.id === activeId);
    if (t?.view.webContents.navigationHistory.canGoForward()) t.view.webContents.navigationHistory.goForward();
  });
  ipcMain.handle("reload", e => { if (validToolbarSender(e)) tabs.find(x => x.id === activeId)?.view.webContents.reload(); });
  ipcMain.handle("go-home", e => { if (validToolbarSender(e)) navigateTab(activeId, HOME); });

  ipcMain.handle("bookmark-current", e => {
    if (!validToolbarSender(e)) return { ok: false };
    const tab = tabs.find(t => t.id === activeId);
    if (!tab || !/^https?:\/\//i.test(tab.url)) return { ok: false, message: "Open a website first." };
    const exists = data.bookmarks.some(b => b.url === tab.url);
    if (!exists) {
      data.bookmarks.unshift({ id: crypto.randomUUID(), title: tab.title || tab.url, url: tab.url, addedAt: new Date().toISOString() });
      saveData(); broadcastData();
    }
    return { ok: true, exists };
  });
  ipcMain.handle("toolbar-open-panel", (e, panel) => {
    if (!validToolbarSender(e) || !["downloads", "extensions"].includes(panel)) return;
    openPanel(panel);
  });

  ipcMain.handle("home:get-data", e => validHomeSender(e) ? publicData() : null);
  ipcMain.handle("home:add-bookmark", (e, item) => {
    if (!validHomeSender(e)) return false;
    const url = normalizeAddress(item?.url);
    if (!/^https?:\/\//i.test(url)) return false;
    if (!data.bookmarks.some(b => b.url === url)) {
      data.bookmarks.unshift({ id: crypto.randomUUID(), title: String(item?.title || url).slice(0, 200), url, addedAt: new Date().toISOString() });
      saveData(); broadcastData();
    }
    return true;
  });
  ipcMain.handle("home:remove-bookmark", (e, id) => {
    if (!validHomeSender(e)) return;
    data.bookmarks = data.bookmarks.filter(x => x.id !== id); saveData(); broadcastData();
  });
  ipcMain.handle("home:clear-history", e => {
    if (!validHomeSender(e)) return;
    data.history = []; saveData(); broadcastData();
  });
  ipcMain.handle("home:add-shortcut", (e, item) => {
    if (!validHomeSender(e)) return false;
    const url = normalizeAddress(item?.url);
    if (!/^https?:\/\//i.test(url)) return false;
    if (!data.shortcuts.some(x => x.url === url)) {
      data.shortcuts.push({ id: crypto.randomUUID(), title: String(item?.title || new URL(url).hostname).slice(0, 40), url });
      saveData(); broadcastData();
    }
    return true;
  });
  ipcMain.handle("home:remove-shortcut", (e, id) => {
    if (!validHomeSender(e)) return;
    data.shortcuts = data.shortcuts.filter(x => x.id !== id); saveData(); broadcastData();
  });
  ipcMain.handle("home:save-setting", (e, key, value) => {
    if (!validHomeSender(e) || key !== "searchEngine" || !["Google", "Bing", "DuckDuckGo"].includes(value)) return;
    data.settings[key] = value; saveData(); broadcastData();
  });
  ipcMain.handle("home:open-url", (e, url) => {
    if (!validHomeSender(e)) return;
    const safe = normalizeAddress(url);
    if (/^https?:\/\//i.test(safe)) navigateTab(activeId, safe);
  });
  ipcMain.handle("home:open-download", async (e, id, reveal) => {
    if (!validHomeSender(e)) return;
    const item = data.downloads.find(x => x.id === id);
    if (!item?.path) return;
    if (reveal) shell.showItemInFolder(item.path);
    else {
      const result = await shell.openPath(item.path);
      if (result) console.warn("Open download:", result);
    }
  });
  ipcMain.handle("home:choose-extension", async e => {
    if (!validHomeSender(e)) return;
    const result = await dialog.showOpenDialog(win, { title: "Select an unpacked extension folder", properties: ["openDirectory"] });
    if (result.canceled || !result.filePaths[0]) return;
    const folder = result.filePaths[0];
    if (!fs.existsSync(path.join(folder, "manifest.json"))) {
      dialog.showMessageBox(win, { type: "error", message: "That folder does not contain manifest.json." });
      return;
    }
    try {
      const loaded = await session.defaultSession.loadExtension(folder, { allowFileAccess: true });
      data.extensions = data.extensions.filter(x => x.path !== folder);
      data.extensions.push({ id: loaded.id, name: loaded.name || path.basename(folder), path: folder });
      saveData(); broadcastData();
    } catch (error) {
      dialog.showMessageBox(win, { type: "error", message: "Could not load extension", detail: error.message });
    }
  });
  ipcMain.handle("home:remove-extension", async (e, id) => {
    if (!validHomeSender(e)) return;
    const ext = data.extensions.find(x => x.id === id);
    if (!ext) return;
    try { if (ext.id) session.defaultSession.removeExtension(ext.id); } catch {}
    data.extensions = data.extensions.filter(x => x.id !== id);
    saveData(); broadcastData();
  });
}

app.whenReady().then(async () => {
  loadData();
  registerIpc();
  setupDownloads();
  await restoreExtensions();
  makeWindow();
});
app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) makeWindow(); });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
