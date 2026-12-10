"use strict";

(() => {
  const storageKey = "tft-rank-lab-appearance";
  const root = document.documentElement;
  try {
    if (localStorage.getItem(storageKey) === "light") root.dataset.appearance = "light";
  } catch {
    // The default appearance also works with browser storage disabled.
  }

  document.addEventListener("DOMContentLoaded", () => {
    const toggle = document.querySelector(".appearance-toggle");
    const themeColor = document.querySelector('meta[name="theme-color"]');

    function syncControl() {
      const light = root.dataset.appearance === "light";
      toggle.setAttribute("aria-pressed", String(light));
      toggle.title = light ? "Switch to dark appearance" : "Switch to light appearance";
      themeColor.content = getComputedStyle(root).backgroundColor;
    }

    toggle.addEventListener("click", () => {
      root.dataset.appearance = root.dataset.appearance === "light" ? "dark" : "light";
      syncControl();
      try {
        localStorage.setItem(storageKey, root.dataset.appearance);
      } catch {
        // Keep the chosen appearance for this page when storage is unavailable.
      }
    });
    syncControl();
    toggle.hidden = false;
  }, {once: true});
})();
