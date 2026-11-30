(function () {
  var root = document.documentElement;
  root.classList.add("js");

  /* ---- Brand config: fills every [data-brand] etc. from site.config.js ---- */
  var S = window.SITE || {};
  var name = S.name || "noedu";
  var titleCase = name.charAt(0).toUpperCase() + name.slice(1);

  function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }

  each("[data-brand]", function (el) { el.textContent = name; });
  each("[data-brand-title]", function (el) { el.textContent = titleCase; });
  if (S.email) {
    each("[data-email]", function (el) { el.textContent = S.email; });
    each("[data-email-link]", function (el) { el.setAttribute("href", "mailto:" + S.email); });
  }
  if (S.applyUrl) each("[data-apply]", function (el) { el.setAttribute("href", S.applyUrl); });
  if (S.github) each("[data-github]", function (el) { el.setAttribute("href", S.github); });
  if (S.twitter) each("[data-twitter]", function (el) { el.setAttribute("href", S.twitter); });
  if (S.lastUpdated) each("[data-updated]", function (el) { el.textContent = S.lastUpdated; });
  document.title = document.title.replace(/noedu/gi, name);

  /* ---- Founder link: shown only once a URL is set in site.config.js ---- */
  var F = S.founder || {};
  each("[data-founder-link]", function (el) {
    if (!F.url) return;
    el.href = F.url;
    el.rel = "noopener";
    el.hidden = false;
  });
  each("[data-founder-name]", function (el) {
    if (F.name) el.textContent = F.name;
    if (F.url) { el.href = F.url; el.rel = "noopener"; }
    else {
      var span = document.createElement("span");
      span.className = "ink-2";
      span.textContent = el.textContent;
      el.replaceWith(span);
    }
  });

  /* ---- Mobile menu ---- */
  var nav = document.querySelector(".nav");
  var btn = document.querySelector(".menu-btn");
  if (nav && btn) {
    var setOpen = function (open) {
      nav.classList.toggle("open", open);
      btn.setAttribute("aria-expanded", String(open));
      btn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    };
    btn.addEventListener("click", function () { setOpen(!nav.classList.contains("open")); });
    each(".nav-links a", function (a) { a.addEventListener("click", function () { setOpen(false); }); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") setOpen(false); });
  }
})();
