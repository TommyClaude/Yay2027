/* ===========================================================================
   YayCommerce - Policy pages

   The list of parts: folded on a narrow screen, where it stands above the
   text, and open beside it on a wide one; there it also marks the part being
   read. Without script it is simply open.
   ======================================================================== */

(function () {
  "use strict";

  var toc = document.querySelector(".policy__toc");
  if (!toc) return;

  var narrow = window.matchMedia("(max-width: 860px)");

  function fit() { toc.open = !narrow.matches; }
  fit();
  narrow.addEventListener("change", fit);

  var links = Array.prototype.slice.call(toc.querySelectorAll("a"));
  var parts = links.map(function (link) { return document.getElementById(link.hash.slice(1)); });

  /* Folding the list moves the text up, so it folds before the jump. */
  toc.addEventListener("click", function (e) {
    if (narrow.matches && e.target.closest("a")) toc.open = false;
  });

  /* The part being read is the last one whose heading has passed the upper
     third of the screen; at the very foot of the page, the last of all. */
  var waiting = false;
  function mark() {
    waiting = false;
    var line = window.innerHeight / 3;
    var now = 0;
    parts.forEach(function (part, i) { if (part.getBoundingClientRect().top <= line) now = i; });
    links.forEach(function (link, i) {
      if (i === now) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
  }

  window.addEventListener("scroll", function () {
    if (!waiting) { waiting = true; window.requestAnimationFrame(mark); }
  }, { passive: true });
  mark();
})();
