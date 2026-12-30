/* ===========================================================================
   YayCommerce - All Access

   The moving icons of the hero. The page lists the fourteen once;
   this repeats them until they fill the row, adds the pale half that enters
   the card, and names the icon under the pointer or the finger.
   ======================================================================== */

(function () {
  "use strict";

  var stage = document.querySelector(".pass");
  if (!stage) return;

  var belt = stage.querySelector(".pass__belt");
  var card = stage.querySelector(".pass__card");
  var words = stage.previousElementSibling;   /* the buttons */
  var half = belt.querySelector(".pass__half");

  /* Six of each: the widest row, or on a phone the tallest pair of columns,
     plus the length it travels. */
  half.querySelectorAll(".pass__row").forEach(function (row) {
    var icons = row.innerHTML;
    row.innerHTML = new Array(7).join(icons);
  });

  /* Both halves are the same rows, started together, each cut off at the
     middle of the card. */
  var pale = half.cloneNode(true);
  pale.classList.add("pass__half--pale");
  belt.insertBefore(pale, half);

  /* -----------------------------------------------------------------------
     Names

     Mouse: the row stops while the pointer is on it (all-access.css), and the icon
     under it is named. Touch: a tap stops the row and names the icon; a tap
     on it again, or anywhere else, lets it run on.
     -------------------------------------------------------------------- */

  var tip = document.createElement("div");
  tip.className = "pass__tip";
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

    var s = stage.getBoundingClientRect();
    var b = belt.getBoundingClientRect();
    var c = card.getBoundingClientRect();
    var t = tile.getBoundingClientRect();
    var w = tip.offsetWidth, h = tip.offsetHeight;
    var beside = t.top < c.bottom && t.bottom > c.top && c.width < s.width - 60;

    /* The part of the icon that is on show: the rest is behind the card, or
       past the edge of the belt. */
    var left = Math.max(t.left, b.left), right = Math.min(t.right, b.right);
    var top = Math.max(t.top, b.top), bottom = Math.min(t.bottom, b.bottom);

    /* The name keeps clear of the card and stays inside the section. */
    var min = s.left + 8, max = s.right - 8 - w;

    if (beside && t.left < c.left) {
      right = Math.min(right, c.left);
      max = Math.min(max, c.left - 6 - w);
    } else if (beside) {
      left = Math.max(left, c.right);
      min = Math.max(min, c.right + 6);
    } else if (t.top < c.top) {
      bottom = Math.min(bottom, c.top);
    } else {
      top = Math.max(top, c.bottom);
    }

    var middle = (left + right) / 2;
    var x = Math.max(s.left + 8, Math.min(s.right - 8 - w, Math.max(min, Math.min(max, middle - w / 2))));

    /* Above the icon; below it where the name would cover the sentence over
       the icons, or the price on the card. */
    var y = top - 10 - h;
    var under = y < words.getBoundingClientRect().bottom + 2 ||
      (!beside && t.bottom > c.bottom && y < c.bottom + 2);
    if (under) y = bottom + 10;

    /* The arrow points at the icon, but never leaves the name. */
    var reach = w / 2 - 14;
    var arrow = Math.max(-reach, Math.min(reach, middle - x - w / 2));

    tip.classList.toggle("is-under", under);
    tip.style.setProperty("--arrow", arrow + "px");
    tip.style.transform = "translate(" + (x - s.left) + "px, " + (y - s.top) + "px)";
  }

  function tileAt(e) { return e.target.closest(".pass__tile"); }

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
