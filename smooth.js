/* Light Lenis smoothing. Skipped for reduced motion or if the CDN fails. */
(function () {
  if (!window.Lenis) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var lenis = new window.Lenis({ lerp: 0.11, wheelMultiplier: 0.9 });
  window.lenis = lenis;
  function raf(t) { lenis.raf(t); requestAnimationFrame(raf); }
  requestAnimationFrame(raf);

  // in-page links glide instead of jumping, and clear the fixed nav
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a) return;
    var id = a.getAttribute("href");
    if (id.length < 2) return;
    var el = document.querySelector(id);
    if (!el) return;
    e.preventDefault();
    lenis.scrollTo(el, { offset: -96 });
    history.pushState(null, "", id);
  });
})();
