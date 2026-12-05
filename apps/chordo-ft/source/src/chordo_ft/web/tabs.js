"use strict";

const siteTabs = [...document.querySelectorAll(".site-tabs [role=tab]")];
let studioLoaded = false, labLoaded = false;

function showSiteTab() {
  const target = document.getElementById(location.hash.slice(1));
  const section = target?.closest("[role=tabpanel]")?.id || "studio";
  document.querySelector(".cover").hidden = section === "learn";
  document.querySelector(".study-nav").hidden = section !== "learn";
  for (const tab of siteTabs) {
    const panel = document.getElementById(tab.getAttribute("aria-controls"));
    const active = panel.id === section;
    panel.hidden = !active;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
  }
  if (section === "studio" && !studioLoaded) {
    studioLoaded = true;
    loadInitialTrack();
  }
  if (section === "learn" && !labLoaded) {
    labLoaded = true;
    renderModes();
    loadLesson();
    compare();
  }
}

function activateSiteTab(tab) {
  if (location.hash !== tab.hash) history.pushState(null, "", tab.hash);
  showSiteTab();
  tab.focus();
}
for (const [index, tab] of siteTabs.entries()) {
  tab.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    activateSiteTab(tab);
  });
  tab.addEventListener("keydown", event => {
    const count = siteTabs.length;
    const target = {ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count,
      Home: 0, End: count - 1, " ": index}[event.key];
    if (target === undefined) return;
    event.preventDefault();
    activateSiteTab(siteTabs[target]);
  });
}
function openHash() {
  showSiteTab();
  const target = document.getElementById(location.hash.slice(1));
  if (target?.parentElement.closest("[role=tabpanel]")) target.scrollIntoView();
}
window.addEventListener("hashchange", openHash);
openHash();
