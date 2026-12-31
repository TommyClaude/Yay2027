/* ===========================================================================
   YayCommerce - Docs search

   Filters the per-plugin cards. Each card carries hidden keywords so the
   "Popular" chips (license activation, countdown timer…) always land on
   something - a suggestion that returns an empty page is worse than no
   suggestion at all.

   The page is complete without this file: every card is in the HTML, and
   the search field and chips, which could do nothing, are hidden by the
   stylesheet while script is off.
   ======================================================================== */

(function () {
  "use strict";

  var cards = Array.prototype.slice.call(document.querySelectorAll("[data-doc]"));
  var field = document.querySelector("[data-docs-search]");
  if (!cards.length || !field) return;

  var grid = document.getElementById("docs-results");
  var empty = document.querySelector("[data-docs-empty]");
  var emptyTerm = document.querySelector("[data-docs-empty-term]");
  var clearButton = document.querySelector("[data-docs-clear]");
  var status = document.querySelector("[data-docs-status]");
  var tally = document.querySelector("[data-docs-tally]");
  var chips = Array.prototype.slice.call(document.querySelectorAll("[data-docs-chip]"));
  var start = document.querySelector(".docs-start");
  var statusTimer = 0;

  /* What a card can be found by, worked out once: its plugin's name, its
     hidden keywords, and each article title. Each is matched on its own, so
     a search never matches across the seam between two of them. */
  var index = cards.map(function (card) {
    var parts = [card.dataset.doc || "", card.dataset.keywords || ""];
    Array.prototype.forEach.call(card.querySelectorAll(".docs-card__links a"), function (a) {
      parts.push(a.textContent);
    });
    return parts.map(function (part) { return part.trim().toLowerCase(); });
  });

  function chipQuery(chip) {
    return chip.textContent.trim().toLowerCase();
  }

  /* Show the cards that match. `announce` is off for the first pass, when
     nobody has asked for anything yet. */
  function apply(query, announce) {
    var shown = query.trim();
    var q = shown.toLowerCase();
    var count = 0;

    cards.forEach(function (card, i) {
      var match = !q || index[i].some(function (part) { return part.indexOf(q) !== -1; });
      card.hidden = !match;
      if (match) count += 1;
    });

    /* With nothing found the design shows the message in place of the grid. */
    if (grid) {
      grid.hidden = count === 0;
      grid.setAttribute("data-rest", count % 3);
      grid.toggleAttribute("data-odd", count % 2 === 1);
    }
    if (tally) {
      tally.hidden = !q || count === 0;
      tally.textContent = count + (count === 1 ? " plugin matches \"" : " plugins match \"") + shown + "\"";
    }
    /* While a search is showing, a phone sets the Getting started tiles
       aside (in the stylesheet): they sat between the field and its results. */
    if (start) start.classList.toggle("is-set-aside", q !== "");
    if (empty) {
      if (emptyTerm) emptyTerm.textContent = shown;
      empty.hidden = count !== 0;
    }

    /* A chip is pressed while its own search is the one showing. */
    chips.forEach(function (chip) {
      chip.setAttribute("aria-pressed", String(q !== "" && chipQuery(chip) === q));
    });

    /* Said once the typing pauses, not once a letter. */
    clearTimeout(statusTimer);
    if (status && announce) {
      statusTimer = setTimeout(function () {
        status.textContent = !q
          ? "Showing all " + cards.length + " plugins."
          : count === 0
            ? "No docs match \"" + shown + "\"."
            : count + (count === 1 ? " plugin matches \"" : " plugins match \"") + shown + "\".";
      }, 350);
    }

    remember(shown);
  }

  /* Keep the search in the address, so a reload, a bookmark or a shared link
     opens on the same results. Replaced, not pushed: Back should leave the
     page, not replay the search letter by letter. */
  function remember(shown) {
    if (!window.history || !history.replaceState || !window.URL) return;
    try {
      var url = new URL(window.location.href);
      if (shown) url.searchParams.set("q", shown);
      else url.searchParams.delete("q");
      if (url.href !== window.location.href) history.replaceState(history.state, "", url.href);
    } catch (e) { /* an address that cannot be rewritten is not worth an error */ }
  }

  function set(value, announce) {
    field.value = value;
    apply(value, announce);
  }

  field.addEventListener("input", function () { apply(field.value, true); });

  field.addEventListener("keydown", function (event) {
    /* Escape empties the field, as a search field does. Left alone when the
       field is already empty, so the key keeps whatever else it does. */
    if (event.key === "Escape" && field.value) {
      event.preventDefault();
      set("", true);
    }
    /* The results are already on the page. On a touch screen Enter (the
       keyboard's Search key) puts the keyboard away so they can be seen. */
    if (event.key === "Enter" && window.matchMedia && window.matchMedia("(pointer: coarse)").matches) {
      field.blur();
    }
  });

  /* A chip searches for its label (in lower case, as the design does), and
     takes its search away again when pressed a second time. Focus stays on
     the chip: moving it to the field would raise a phone's keyboard over
     the results the chip was pressed to see. */
  chips.forEach(function (chip) {
    chip.addEventListener("click", function () {
      set(chip.getAttribute("aria-pressed") === "true" ? "" : chipQuery(chip), true);
    });
  });

  if (clearButton) {
    clearButton.addEventListener("click", function () {
      set("", true);
      /* The button has just gone with its message; focus goes to the field
         rather than nowhere. */
      field.focus();
    });
  }

  /* The design's placeholder is a sentence of examples that a phone's field
     cuts off mid-word. There it is the short form. */
  var long = field.getAttribute("placeholder");
  var short = field.getAttribute("data-short-placeholder");
  if (short && window.matchMedia) {
    var narrow = window.matchMedia("(max-width: 660px)");
    var fit = function () { field.setAttribute("placeholder", narrow.matches ? short : long); };
    if (narrow.addEventListener) narrow.addEventListener("change", fit);
    else if (narrow.addListener) narrow.addListener(fit);
    fit();
  }

  /* Open on the search the address names; failing that, on whatever the
     browser put back in the field (a reload keeps what was typed). */
  var asked = "";
  try { asked = new URL(window.location.href).searchParams.get("q") || ""; } catch (e) { /* no query */ }
  set(asked || field.value, false);

  /* A page brought back by the Back button has its field restored by the
     browser after this script ran: filter to match it. */
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) apply(field.value, false);
  });
})();
