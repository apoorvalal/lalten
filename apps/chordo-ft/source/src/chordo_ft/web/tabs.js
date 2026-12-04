"use strict";

const siteTabs = [...document.querySelectorAll(".site-tabs [role=tab]")];
let studioLoaded = false;

function showSiteTab() {
  const section = location.hash === "#how-it-runs" ? "how-it-runs" : "studio";
  for (const tab of siteTabs) {
    const panel = document.getElementById(tab.getAttribute("aria-controls"));
    const active = panel.id === section;
    panel.hidden = !active;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
  }
  if (section === "studio" && !studioLoaded) {
    studioLoaded = true;
    renderModes();
    loadInitialTrack();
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
window.addEventListener("hashchange", () => {
  const studio = document.getElementById("studio");
  const wasHidden = studio.hidden;
  showSiteTab();
  // A link to a hidden studio section needs a new scroll target after the tab opens.
  const target = document.getElementById(location.hash.slice(1));
  if (wasHidden && target !== studio && studio.contains(target)) target.scrollIntoView();
});
showSiteTab();
