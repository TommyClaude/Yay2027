/* ===========================================================================
   YayCommerce - Home

   The moving icons of the All Access section. The page lists the twelve once;
   this repeats them until they fill the row, adds the pale half that enters
   the card, and names the icon under the pointer or the finger.
   ======================================================================== */

(function () {
  "use strict";

  var stage = document.querySelector(".access__stage");
  if (!stage) return;

  var belt = stage.querySelector(".access__belt");
  var card = stage.querySelector(".access__card");
  var half = belt.querySelector(".access__half");

  /* Four of each: the widest row, plus the length it travels. */
  half.querySelectorAll(".access__row").forEach(function (row) {
    var icons = row.innerHTML;
    row.innerHTML = icons + icons + icons + icons;
  });

  /* Both halves are the same rows, started together, each cut off at the
     middle of the card. */
  var pale = half.cloneNode(true);
  pale.classList.add("access__half--pale");
  belt.insertBefore(pale, half);

  /* -----------------------------------------------------------------------
     Names

     Mouse: the row stops while the pointer is on it (home.css), and the icon
     under it is named. Touch: a tap stops the row and names the icon; a tap
     on it again, or anywhere else, lets it run on.
     -------------------------------------------------------------------- */

  var tip = document.createElement("div");
  tip.className = "access__tip";
  tip.hidden = true;
  tip.setAttribute("aria-hidden", "true");
  stage.appendChild(tip);

  var named = null;

  function hide() {
    named = null;
    tip.hidden = true;
    stage.classList.remove("is-paused");
  }

  function show(tile) {
    named = tile;
    stage.classList.add("is-paused");
    tip.textContent = tile.getAttribute("data-name");
    tip.hidden = false;

    /* Point at the part of the icon that is on show: the rest may be behind
       the card. The name itself stays inside the section. */
    var s = stage.getBoundingClientRect();
    var t = tile.getBoundingClientRect();
    var c = card.getBoundingClientRect();
    var left = t.left, right = t.right, top = t.top;

    if (t.top < c.bottom && t.bottom > c.top && c.width < s.width) {
      if (left < c.left) right = Math.min(right, c.left);
      else left = Math.max(left, c.right);
    } else if (top < c.bottom && t.bottom > c.bottom) {
      top = c.bottom;
    }

    var middle = (left + right) / 2 - s.left;
    var room = tip.offsetWidth / 2 + 8;
    var x = Math.max(room, Math.min(s.width - room, middle));

    tip.style.setProperty("--arrow", (middle - x) + "px");
    tip.style.transform = "translate(" + (x - tip.offsetWidth / 2) + "px, " + (top - s.top - tip.offsetHeight - 10) + "px)";
  }

  function tileAt(e) { return e.target.closest(".access__tile"); }

  belt.addEventListener("pointerover", function (e) {
    var tile = e.pointerType === "mouse" && tileAt(e);
    if (tile) show(tile);
  });

  belt.addEventListener("pointerout", function (e) {
    if (e.pointerType === "mouse") hide();
  });

  var touched = false;

  belt.addEventListener("pointerdown", function (e) { touched = e.pointerType !== "mouse"; });

  belt.addEventListener("click", function (e) {
    if (!touched) return;
    var tile = tileAt(e);
    if (tile && tile !== named) show(tile);
    else hide();
  });

  document.addEventListener("pointerdown", function (e) {
    if (named && !belt.contains(e.target)) hide();
  });

  window.addEventListener("resize", hide);
})();
