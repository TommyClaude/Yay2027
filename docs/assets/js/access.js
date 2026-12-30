/* ===========================================================================
   YayCommerce - the All Access panel

   The icons on the license card show their name under the pointer
   (components.css). A finger has no pointer: here a tap shows the name, and a tap
   on the icon again, or anywhere else, puts it away.
   ======================================================================== */

(function () {
  "use strict";

  var icons = document.querySelector(".access .license__icons");
  if (!icons) return;

  var named = null;
  var touched = false;

  function name(icon) {
    if (named) named.classList.remove("is-named");
    named = icon;
    if (named) named.classList.add("is-named");
  }

  icons.addEventListener("pointerdown", function (e) { touched = e.pointerType !== "mouse"; });

  icons.addEventListener("click", function (e) {
    if (!touched) return;
    var icon = e.target.closest("li");
    name(icon === named ? null : icon);
  });

  document.addEventListener("pointerdown", function (e) {
    if (named && !icons.contains(e.target)) name(null);
  });
})();
