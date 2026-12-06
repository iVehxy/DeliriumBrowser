const api = window.deliriumHome;
const searchForm = document.getElementById("search");
const queryInput = document.getElementById("query");
const overlay = document.getElementById("panelOverlay");
const title = document.getElementById("panelTitle");
const body = document.getElementById("panelBody");
let browserData = { bookmarks: [], history: [], shortcuts: [], settings: { searchEngine: "Google" }, downloads: [], extensions: [] };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function actionButton(text, action, className = "action") {
  const button = el("button", className, text);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}
function openUrl(url) { api.openUrl(url); }
function showPanel(key) {
  document.querySelectorAll(".nav-item").forEach(x => x.classList.toggle("active", x.dataset.panel === key));
  if (key === "home") { overlay.classList.add("hidden"); return; }
  const names = { bookmarks: "Bookmarks", history: "History", downloads: "Downloads", extensions: "Extensions", settings: "Settings", more: "More Tools" };
  title.textContent = names[key] || "DeliriumBrowser";
  body.replaceChildren();
  if (key === "bookmarks") renderBookmarks();
  else if (key === "history") renderHistory();
  else if (key === "downloads") renderDownloads();
  else if (key === "extensions") renderExtensions();
  else if (key === "settings") renderSettings();
  else if (key === "more") renderMore();
  overlay.classList.remove("hidden");
}
function row(titleText, detailText, actions = []) {
  const wrap = el("div", "db-item-row");
  const info = el("div", "db-item-info");
  info.append(el("strong", "", titleText), el("small", "", detailText || ""));
  const buttons = el("div", "db-item-actions");
  actions.forEach(button => buttons.append(button));
  wrap.append(info, buttons);
  return wrap;
}
function empty(message) { body.append(el("p", "db-empty", message)); }

function renderBookmarks() {
  if (!browserData.bookmarks.length) return empty("No bookmarks yet. Use the star in the browser toolbar to save a website.");
  browserData.bookmarks.forEach(item => body.append(row(item.title, item.url, [
    actionButton("Open", () => openUrl(item.url)),
    actionButton("Remove", async () => { await api.removeBookmark(item.id); })
  ])));
}
function renderHistory() {
  body.append(actionButton("Clear history", () => api.clearHistory()));
  if (!browserData.history.length) return empty("Websites you visit will appear here.");
  browserData.history.slice(0, 100).forEach(item => body.append(row(item.title, `${item.url} · ${new Date(item.visitedAt).toLocaleString()}`, [
    actionButton("Open", () => openUrl(item.url))
  ])));
}
function renderDownloads() {
  if (!browserData.downloads.length) return empty("Your downloaded files will appear here.");
  browserData.downloads.forEach(item => {
    const size = item.totalBytes ? `${(item.receivedBytes / 1048576).toFixed(1)} / ${(item.totalBytes / 1048576).toFixed(1)} MB` : "";
    body.append(row(item.filename, `${item.state} ${size}`, [
      actionButton("Open", () => api.openDownload(item.id, false)),
      actionButton("Show", () => api.openDownload(item.id, true))
    ]));
  });
}
function renderExtensions() {
  body.append(el("p", "db-help", "Load an unpacked Chromium extension folder that contains manifest.json. Chrome Web Store installation is not built into this version."));
  body.append(actionButton("Load extension folder", () => api.chooseExtension()));
  if (!browserData.extensions.length) return empty("No extensions loaded.");
  browserData.extensions.forEach(item => body.append(row(item.name, item.path, [
    actionButton("Remove", () => api.removeExtension(item.id))
  ])));
}
function renderSettings() {
  body.append(el("p", "db-help", "Choose which search engine is used when you enter search terms."));
  const label = el("label", "db-label", "Search engine");
  const select = el("select", "db-select");
  ["Google", "Bing", "DuckDuckGo"].forEach(name => {
    const option = el("option", "", name); option.value = name; select.append(option);
  });
  select.value = browserData.settings.searchEngine || "Google";
  select.addEventListener("change", () => api.saveSetting("searchEngine", select.value));
  body.append(label, select, el("p", "db-help", "Your selection is saved automatically."));
}
function renderMore() {
  const links = [
    ["Speedtest", "https://www.speedtest.net"],
    ["DNS Checker", "https://dnschecker.org"],
    ["IP Information", "https://ipinfo.io"],
    ["Browserling", "https://www.browserling.com"],
    ["Photopea", "https://www.photopea.com"]
  ];
  links.forEach(([name, url]) => body.append(row(name, url, [actionButton("Open", () => openUrl(url))])));
}

function renderShortcuts() {
  const container = document.querySelector(".shortcuts");
  const addButton = document.getElementById("addShortcut");
  container.querySelectorAll(".custom-shortcut").forEach(node => node.remove());
  browserData.shortcuts.forEach(item => {
    const link = el("a", "shortcut custom-shortcut");
    link.href = item.url;
    link.addEventListener("click", e => { e.preventDefault(); openUrl(item.url); });
    const icon = el("i", "", "✦");
    const label = el("span", "", item.title);
    link.append(icon, label);
    const remove = el("button", "shortcut-remove", "×");
    remove.type = "button"; remove.title = "Remove shortcut";
    remove.addEventListener("click", async e => { e.preventDefault(); e.stopPropagation(); await api.removeShortcut(item.id); });
    link.append(remove);
    container.insertBefore(link, addButton);
  });
}
async function refreshData() {
  const fresh = await api.getData();
  if (fresh) browserData = fresh;
  renderShortcuts();
  if (!overlay.classList.contains("hidden")) {
    const active = document.querySelector(".nav-item.active")?.dataset.panel;
    if (active && active !== "home") showPanel(active);
  }
}
searchForm.addEventListener("submit", e => {
  e.preventDefault();
  const value = queryInput.value.trim();
  if (!value) return;
  const url = /^https?:\/\//i.test(value) ? value :
    (/^[\w.-]+\.[a-z]{2,}([/:?#].*)?$/i.test(value) ? `https://${value}` :
      (browserData.settings.searchEngine === "Bing" ? `https://www.bing.com/search?q=${encodeURIComponent(value)}` :
       browserData.settings.searchEngine === "DuckDuckGo" ? `https://duckduckgo.com/?q=${encodeURIComponent(value)}` :
       `https://www.google.com/search?q=${encodeURIComponent(value)}`));
  openUrl(url);
});
function tick() {
  const d = new Date();
  document.getElementById("clock").textContent = d.toLocaleTimeString([], { hour12: false });
  document.getElementById("date").textContent = d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}
tick(); setInterval(tick, 1000);

document.querySelectorAll(".nav-item").forEach(btn => btn.addEventListener("click", () => showPanel(btn.dataset.panel)));
document.getElementById("closePanel").addEventListener("click", () => overlay.classList.add("hidden"));
overlay.addEventListener("click", e => { if (e.target === overlay) overlay.classList.add("hidden"); });

document.getElementById("addShortcut").addEventListener("click", async () => {
  const site = prompt("Enter a website address:");
  if (!site?.trim()) return;
  let url;
  try { url = /^https?:\/\//i.test(site.trim()) ? new URL(site.trim()).href : new URL(`https://${site.trim()}`).href; }
  catch { alert("Please enter a valid website address."); return; }
  await api.addShortcut({ url, title: new URL(url).hostname.replace(/^www\./, "") });
});

let quickMenu;
const menuButton = document.getElementById("quickToolsMenu");
if (menuButton) {
  quickMenu = document.getElementById("quickToolsDropdown");
  menuButton.addEventListener("click", e => { e.stopPropagation(); quickMenu.classList.toggle("hidden"); });
  document.addEventListener("click", e => { if (!quickMenu.contains(e.target) && e.target !== menuButton) quickMenu.classList.add("hidden"); });
  quickMenu.querySelectorAll("[data-menu-url]").forEach(button => button.addEventListener("click", () => {
    quickMenu.classList.add("hidden"); openUrl(button.dataset.menuUrl);
  }));
}

document.querySelectorAll(".quick-tools button[data-url]").forEach(button => button.addEventListener("click", e => {
  e.preventDefault(); openUrl(button.dataset.url);
}));

let playing = false;
document.getElementById("playMusic").addEventListener("click", e => {
  playing = !playing;
  e.currentTarget.textContent = playing ? "Ⅱ" : "▶";
  document.getElementById("musicStatus").textContent = playing ? "Player ready — add your music source" : "Now Playing: Dreamscape";
});
document.getElementById("prevTrack").addEventListener("click", () => document.getElementById("musicStatus").textContent = "Previous track");
document.getElementById("nextTrack").addEventListener("click", () => document.getElementById("musicStatus").textContent = "Next track");
document.getElementById("checkUpdates").addEventListener("click", () => alert("DeliriumBrowser 0.1.0 — automatic updates are not configured yet."));

api.onDataUpdated(newData => { browserData = newData; renderShortcuts(); if (!overlay.classList.contains("hidden")) showPanel(document.querySelector(".nav-item.active")?.dataset.panel || "home"); });
api.onOpenPanel(panel => showPanel(panel));
refreshData();
