const tabsEl = document.getElementById("tabs");
const address = document.getElementById("address");
let activeTabId = null;

function renderTabs(tabs) {
  tabsEl.replaceChildren();
  for (const tab of tabs) {
    const el = document.createElement("button");
    el.className = `tab ${tab.active ? "active" : ""}`;
    el.title = tab.title;
    const label = document.createElement("span");
    label.textContent = tab.title.length > 23 ? tab.title.slice(0, 23) + "…" : tab.title;
    const close = document.createElement("b");
    close.textContent = "×";
    close.title = "Close tab";
    close.addEventListener("click", e => { e.stopPropagation(); window.delirium.closeTab(tab.id); });
    el.append(label, close);
    el.addEventListener("click", () => window.delirium.activateTab(tab.id));
    tabsEl.append(el);
    if (tab.active) activeTabId = tab.id;
  }
}

window.delirium.onTabs(renderTabs);
window.delirium.getTabs().then(renderTabs);
window.delirium.onNavigation(state => {
  address.value = state.url || "";
  document.title = `${state.title} — DeliriumBrowser`;
  document.getElementById("back").disabled = !state.canGoBack;
  document.getElementById("forward").disabled = !state.canGoForward;
});
window.delirium.onError(error => console.warn("Page load failed:", error));

document.getElementById("newTab").addEventListener("click", () => window.delirium.newTab());
document.getElementById("addressForm").addEventListener("submit", e => {
  e.preventDefault(); window.delirium.navigate(address.value); address.blur();
});
document.getElementById("back").addEventListener("click", () => window.delirium.back());
document.getElementById("forward").addEventListener("click", () => window.delirium.forward());
document.getElementById("reload").addEventListener("click", () => window.delirium.reload());
document.getElementById("home").addEventListener("click", () => window.delirium.home());
document.getElementById("bookmark").addEventListener("click", async () => {
  const result = await window.delirium.bookmarkCurrent();
  if (!result?.ok) alert(result?.message || "Open a website before bookmarking.");
  else {
    const button = document.getElementById("bookmark");
    button.textContent = "★";
    setTimeout(() => { button.textContent = "☆"; }, 900);
  }
});
document.getElementById("downloads").addEventListener("click", () => window.delirium.openPanel("downloads"));
document.getElementById("extensions").addEventListener("click", () => window.delirium.openPanel("extensions"));
document.getElementById("minimize").addEventListener("click", () => window.delirium.minimize());
document.getElementById("maximize").addEventListener("click", () => window.delirium.maximize());
document.getElementById("closeWindow").addEventListener("click", () => window.delirium.closeWindow());

function updateMaximize(state) {
  const button = document.getElementById("maximize");
  button.textContent = state.maximized ? "❐" : "□";
  button.title = state.maximized ? "Restore" : "Maximize";
}
window.delirium.onWindowState(updateMaximize);
window.delirium.isMaximized().then(maximized => updateMaximize({ maximized }));
