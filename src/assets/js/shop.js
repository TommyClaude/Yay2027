/* ===========================================================================
   YayCommerce - Shop filtering

   Runs the Shop and the list of YayMail's addons (yaymail-addons.html), whose
   grid says what it holds (data-noun) and how many cards it shows before a
   visitor searches, filters or asks for all (data-limit).

   All the cards ship in the HTML, so the catalogue is complete without
   JavaScript and readable by crawlers. This layer hides the ones that don't
   match and moves the rest into their sorted order, so nothing is rebuilt
   and the cards keep their markup.

   The view lives in the address, so a link, a reload or the Back button
   brings it back:  shop.html?cat=Marketing%20%26%20Sales&q=mail&sort=rating
   ======================================================================== */

(function () {
  "use strict";

  var grid = document.querySelector("[data-shop-grid]");
  if (!grid) return;

  var ask = grid.querySelector(".ask");
  var cards = Array.prototype.slice.call(grid.querySelectorAll("[data-plugin]"));
  var tabStrip = document.querySelector(".shop-tabs");
  var tabs = Array.prototype.slice.call(document.querySelectorAll(".shop-tab[data-cat]"));
  var searchField = document.querySelector("[data-shop-search]");
  var sortField = document.querySelector("[data-shop-sort]");
  var empty = document.querySelector("[data-shop-empty]");
  var emptyTerm = document.querySelector("[data-shop-empty-term]");
  var clearButton = document.querySelector("[data-shop-clear]");
  var status = document.querySelector("[data-shop-status]");

  var CATEGORIES = tabs.map(function (tab) { return tab.dataset.cat; });
  var noun = grid.dataset.noun || "plugin";
  var limit = Number(grid.dataset.limit) || Infinity;
  var more = document.querySelector("[data-shop-more]");
  var showAll = document.querySelector("[data-shop-all]");

  /* Sorting -------------------------------------------------------------
     Ties fall back to the order the design lists the plugins in
     (data-featured), which is what its own sort did: the plugins without installs or a
     rating yet, and those of the same price ($49 and $59), reach it. */

  function num(card, key) { return parseFloat(card.dataset[key]) || 0; }
  function featured(a, b) { return num(a, "featured") - num(b, "featured"); }

  var COMPARATORS = {
    popular: function (a, b) { return num(b, "installs") - num(a, "installs") || featured(a, b); },
    rating: function (a, b) {
      return num(b, "rating") - num(a, "rating") || num(b, "installs") - num(a, "installs") || featured(a, b);
    },
    priceAsc: function (a, b) { return num(a, "price") - num(b, "price") || featured(a, b); },
  };

  /* State ---------------------------------------------------------------
     `q` is kept as typed (it is shown back in the empty state); matching
     uses it trimmed and in lower case. */

  var state = { cat: "All", q: "", sort: "popular", all: false };

  function readAddress() {
    try {
      var params = new URLSearchParams(location.search);
      var cat = params.get("cat");
      var sort = params.get("sort");
      state.cat = cat && CATEGORIES.indexOf(cat) !== -1 ? cat : "All";
      state.sort = sort && COMPARATORS[sort] ? sort : "popular";
      state.q = (params.get("q") || "").slice(0, 80);
    } catch (error) { /* an address we cannot read is the default view */ }
  }

  // replaceState, not pushState: a filter is not a page, and a shopper who
  // tried four categories should leave with one press of Back.
  function writeAddress() {
    try {
      var params = new URLSearchParams(location.search);
      if (state.cat === "All") params.delete("cat"); else params.set("cat", state.cat);
      if (state.q.trim()) params.set("q", state.q.trim()); else params.delete("q");
      if (state.sort === "popular") params.delete("sort"); else params.set("sort", state.sort);
      var query = params.toString();
      history.replaceState(history.state, "", location.pathname + (query ? "?" + query : "") + location.hash);
    } catch (error) { /* file:// in some browsers, or a sandbox: the view still works */ }
  }

  function matches(card, needle) {
    if (state.cat !== "All" && card.dataset.cat !== state.cat) return false;
    if (!needle) return true;
    return card.dataset.plugin.toLowerCase().indexOf(needle) !== -1 ||
      card.dataset.tag.toLowerCase().indexOf(needle) !== -1;
  }

  function apply() {
    var needle = state.q.trim().toLowerCase();
    var visible = cards.filter(function (card) { return matches(card, needle); });

    // The first ones of a long list, until someone looks for something.
    var cut = !state.all && state.cat === "All" && !needle && visible.length > limit;
    if (cut) visible = visible.slice(0, limit);
    if (more) more.hidden = !cut;
    if (ask) ask.hidden = cut;

    // The cards are moved in the document rather than reordered with CSS
    // `order`, so the Tab key and a screen reader meet them in the order
    // they are seen. (All are sorted; the hidden ones take no part.)
    var sorted = cards.slice().sort(COMPARATORS[state.sort]);
    var arranged = sorted.every(function (card, index) { return grid.children[index] === card; });
    if (!arranged) {
      var held = grid.contains(document.activeElement) ? document.activeElement : null;
      sorted.forEach(function (card) { grid.insertBefore(card, ask); });
      if (held) held.focus();
    }

    cards.forEach(function (card) {
      card.hidden = visible.indexOf(card) === -1;
    });

    grid.hidden = visible.length === 0;
    grid.setAttribute("data-rest", visible.length % 3);
    grid.toggleAttribute("data-odd", visible.length % 2 === 1);

    if (empty) {
      empty.hidden = visible.length !== 0;
      if (emptyTerm) emptyTerm.textContent = state.q.trim();
    }

    tabs.forEach(function (tab) {
      var on = tab.dataset.cat === state.cat;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-pressed", String(on));
    });

    // The fields follow the state too: the address or the Back button can
    // set it without anyone typing.
    if (searchField && searchField.value !== state.q) searchField.value = state.q;
    if (sortField && sortField.value !== state.sort) sortField.value = state.sort;

    return visible.length;
  }

  /* The count is announced only after something the visitor did, and after
     a pause, so typing a word is one announcement rather than five. */
  var announceTimer;

  function announce(count) {
    if (!status) return;
    clearTimeout(announceTimer);
    announceTimer = setTimeout(function () {
      var where = state.cat === "All" ? "" : " in " + state.cat;
      var term = state.q.trim();
      status.textContent = count === 0
        ? "No " + noun + "s match \"" + term + "\"" + where + "."
        : (count === 1 ? "1 " + noun : count + " " + noun + "s") + (term ? (count === 1 ? " matches \"" : " match \"") + term + "\"" : "") + where + ".";
    }, 350);
  }

  function update() {
    var count = apply();
    writeAddress();
    announce(count);
  }

  /* Below the design width the tabs are a strip that scrolls sideways. The
     chosen one is brought into view inside the strip without moving the
     page (scrollIntoView would scroll the page as well). */
  function revealActiveTab(smooth) {
    if (!tabStrip || tabStrip.scrollWidth <= tabStrip.clientWidth) return;
    var tab = tabStrip.querySelector(".is-active");
    if (!tab) return;

    var strip = tabStrip.getBoundingClientRect();
    var box = tab.getBoundingClientRect();
    var room = 24;
    var left = tabStrip.scrollLeft;
    if (box.left < strip.left + room) left += box.left - strip.left - room;
    else if (box.right > strip.right - room) left += box.right - strip.right + room;
    else return;

    var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (smooth && !calm && tabStrip.scrollTo) tabStrip.scrollTo({ left: left, behavior: "smooth" });
    else tabStrip.scrollLeft = left;
  }

  /* Wiring --------------------------------------------------------------- */

  tabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      state.cat = tab.dataset.cat;
      update();
      revealActiveTab(true);
    });
  });

  if (searchField) {
    searchField.addEventListener("input", function () {
      state.q = searchField.value;
      update();
    });

    // Enter has nothing left to do (results follow each keystroke); on a
    // phone it puts the keyboard away so the results can be seen.
    searchField.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && window.matchMedia && window.matchMedia("(pointer: coarse)").matches) searchField.blur();
    });
  }

  if (sortField) {
    sortField.addEventListener("change", function () {
      if (COMPARATORS[sortField.value]) state.sort = sortField.value;
      update();
    });
  }

  if (showAll) {
    showAll.addEventListener("click", function () {
      var next = cards[limit];
      state.all = true;
      update();
      // The button is gone: the keyboard goes on with the first new card.
      next.focus({ preventScroll: true });
    });
  }

  if (clearButton) {
    clearButton.addEventListener("click", function () {
      state.q = "";
      update();
      // The button has just disappeared with the empty state: focus goes to
      // the field it cleared instead of being dropped at the top of the page.
      if (searchField) searchField.focus();
    });
  }

  readAddress();
  apply();
  revealActiveTab(false);

  /* A page brought back by the Back button, from the cache or reloaded with
     the browser's remembered field values: the address is the record, so
     the fields and the grid are made to agree with it again. */
  window.addEventListener("pageshow", function () {
    readAddress();
    apply();
    revealActiveTab(false);
  });
})();
