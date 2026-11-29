(function () {
  var root = document.documentElement;
  root.classList.add("js");

  /* ---- Brand config: fills every [data-brand] etc. from site.config.js ---- */
  var S = window.SITE || {};
  var name = S.name || "noedu";
  var titleCase = name.charAt(0).toUpperCase() + name.slice(1);

  function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }

  each("[data-brand]", function (el) { el.textContent = name; });
  each("[data-wordmark]", function (el) { el.setAttribute("data-wordmark", name + "."); });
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

  var F = S.founder || {};
  if (F.name) {
    each("[data-founder]", function (el) {
      el.textContent = "Run by ";
      var who = document.createElement(F.url ? "a" : "span");
      who.textContent = F.name;
      who.className = "ink-1";
      if (F.url) { who.href = F.url; who.className = "inline"; who.rel = "noopener"; }
      el.appendChild(who);
      if (F.note) el.appendChild(document.createTextNode(", " + F.note));
      el.hidden = false;
    });
  }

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

  var hasIO = "IntersectionObserver" in window;

  /* ---- Credit squares: one square per $5 in each tranche ---- */
  each(".cells", function (box) {
    var n = parseInt(box.getAttribute("data-cells"), 10) || 0;
    var frag = document.createDocumentFragment();
    for (var i = 0; i < n; i++) {
      var c = document.createElement("i");
      c.style.setProperty("--n", String(i));
      frag.appendChild(c);
    }
    box.appendChild(frag);
    if (!hasIO) { box.classList.add("is-in"); return; }
    var o = new IntersectionObserver(function (en) {
      if (en[0].isIntersecting) { box.classList.add("is-in"); o.disconnect(); }
    }, { threshold: 0.3 });
    o.observe(box);
  });

  /* ---- Contents rail: mark the current section, flip tone over the paper band ---- */
  var toc = document.querySelector(".toc");
  if (toc && hasIO) {
    var links = {};
    each(".toc a", function (a) { links[a.getAttribute("href").slice(1)] = a; });
    var current = null;
    var secIO = new IntersectionObserver(function (en) {
      en.forEach(function (e) {
        if (!e.isIntersecting) return;
        if (current) current.classList.remove("is-current");
        current = links[e.target.id];
        if (current) current.classList.add("is-current");
      });
    }, { rootMargin: "-30% 0px -60% 0px" });
    Object.keys(links).forEach(function (id) {
      var s = document.getElementById(id);
      if (s) secIO.observe(s);
    });
    var paper = document.querySelector(".paper");
    if (paper) {
      new IntersectionObserver(function (en) {
        toc.classList.toggle("on-paper", en[0].isIntersecting);
      }, { rootMargin: "-140px 0px -55% 0px" }).observe(paper);
    }
  }

  /* ---- Hero review: checks resolve once, then the tranche releases ---- */
  var review = document.querySelector(".review");
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!review || reduce) return;

  var checks = review.querySelectorAll(".check");
  review.classList.remove("is-done", "is-approved");
  each(".review .check", function (c) { c.classList.remove("is-pass"); });

  function play() {
    var t = 300;
    Array.prototype.forEach.call(checks, function (c) {
      setTimeout(function () { c.classList.add("is-run"); }, t);
      t += 480;
      setTimeout(function () { c.classList.remove("is-run"); c.classList.add("is-pass"); }, t);
      t += 100;
    });
    setTimeout(function () { review.classList.add("is-approved"); }, t + 200);
    setTimeout(function () { review.classList.add("is-done"); }, t + 900);
  }

  if (!("IntersectionObserver" in window)) { play(); return; }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) { io.disconnect(); play(); }
    });
  }, { threshold: 0.6 });
  io.observe(review.querySelector(".release"));
})();
