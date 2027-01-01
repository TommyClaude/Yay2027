/* ===========================================================================
   YayCommerce - an article: marks the part being read in the list beside it,
   and folds the phone's list away once a part is chosen.
   ======================================================================== */

(function () {
  "use strict";

  var links = Array.prototype.slice.call(document.querySelectorAll(".post__side a"));
  var heads = links.map(function (link) { return document.getElementById(link.hash.slice(1)); });
  var fold = document.querySelector(".post__toc-phone");
  var queued = false;

  function mark() {
    queued = false;
    var here = -1;
    heads.forEach(function (head, i) { if (head && head.getBoundingClientRect().top < 140) here = i; });
    links.forEach(function (link, i) {
      link.classList.toggle("is-here", i === here);
      if (i === here) link.setAttribute("aria-current", "true"); else link.removeAttribute("aria-current");
    });
  }

  addEventListener("scroll", function () {
    if (!queued) { queued = true; requestAnimationFrame(mark); }
  }, { passive: true });
  mark();

  if (fold) fold.addEventListener("click", function (event) {
    if (event.target.closest("a")) fold.open = false;
  });
})();
