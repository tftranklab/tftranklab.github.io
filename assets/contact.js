"use strict";

(() => {
  const email = window.RANK_LAB_SITE?.contactEmail?.trim() ?? "";
  const valid = /^[a-z0-9.!#$%&'*+/=_^~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email);
  for (const target of document.querySelectorAll("[data-contact]")) {
    if (valid) {
      const link = document.createElement("a");
      link.href = "mailto:" + encodeURIComponent(email).replace("%40", "@");
      link.textContent = target.dataset.label;
      target.replaceChildren(link);
    } else if (target.dataset.fallback) {
      target.textContent = target.dataset.fallback;
    } else {
      target.hidden = true;
    }
  }
})();
