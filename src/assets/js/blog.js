/* ===========================================================================
   YayCommerce - Blog list: topics, search, and "Show more"

   Every card ships in the HTML. This layer hides those that don't match and
   shows the rest a page at a time. The view lives in the address:
   blog.html?topic=Boost%20Sales&q=checkout
   ======================================================================== */

(function () {
  "use strict";

  var grid = document.querySelector("[data-blog-grid]");
  if (!grid) return;

  var PAGE = 12;
  var cards = Array.prototype.slice.call(grid.querySelectorAll("[data-post]"));
  var tabs = Array.prototype.slice.call(document.querySelectorAll("[data-topic]"));
  var strip = document.querySelector(".blog-head .shop-tabs");
  var field = document.querySelector("[data-blog-search]");
  var more = document.querySelector("[data-blog-more]");
  var empty = document.querySelector("[data-blog-empty]");
  var term = document.querySelector("[data-blog-empty-term]");
  var status = document.querySelector("[data-blog-status]");
  var state = { topic: "All", q: "", shown: PAGE };

  function readAddress() {
    try {
      var params = new URLSearchParams(location.search);
      var topic = params.get("topic");
      state.topic = tabs.some(function (tab) { return tab.dataset.topic === topic; }) ? topic : "All";
      state.q = (params.get("q") || "").slice(0, 80);
    } catch (error) { /* the default view */ }
  }

  function writeAddress() {
    try {
      var params = new URLSearchParams(location.search);
      if (state.topic === "All") params.delete("topic"); else params.set("topic", state.topic);
      if (state.q.trim()) params.set("q", state.q.trim()); else params.delete("q");
      var query = params.toString();
      history.replaceState(history.state, "", location.pathname + (query ? "?" + query : "") + location.hash);
    } catch (error) { /* file:// or a sandbox: the view still works */ }
  }

  // Two across, the large first card leaves room for one more: no gap at the end.
  function limit() {
    var front = state.topic === "All" && !state.q.trim();
    return state.shown + (front && matchMedia("(min-width: 621px) and (max-width: 1024px)").matches ? 1 : 0);
  }

  function apply() {
    var words = state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var found = cards.filter(function (card) {
      if (state.topic !== "All" && card.dataset.cats.split("|").indexOf(state.topic) === -1) return false;
      var text = card.textContent.toLowerCase();
      return words.every(function (word) { return text.indexOf(word) !== -1; });
    });

    cards.forEach(function (card) { card.hidden = found.indexOf(card) === -1 || found.indexOf(card) >= limit(); });
    grid.classList.toggle("is-front", state.topic === "All" && !words.length);
    grid.hidden = !found.length;
    more.hidden = found.length <= limit();
    empty.hidden = !!found.length;
    term.textContent = state.q.trim() || state.topic;
    if (field.value !== state.q) field.value = state.q;

    tabs.forEach(function (tab) {
      var on = tab.dataset.topic === state.topic;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-pressed", String(on));
    });
    return found.length;
  }

  function change() {
    state.shown = PAGE;
    var count = apply();
    status.textContent = count + (count === 1 ? " article" : " articles");
    writeAddress();
  }

  tabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      state.topic = tab.dataset.topic;
      change();
      // On a phone the strip scrolls: bring the chosen topic into view.
      if (strip.scrollWidth > strip.clientWidth) strip.scrollLeft = tab.offsetLeft - strip.offsetLeft - 24;
    });
  });

  field.addEventListener("input", function () { state.q = field.value; change(); });

  more.addEventListener("click", function () {
    var first = limit();
    state.shown += PAGE;
    apply();
    var next = cards.filter(function (card) { return !card.hidden; })[first];
    if (next) next.focus({ preventScroll: true });
  });

  document.querySelector("[data-blog-clear]").addEventListener("click", function () {
    state.topic = "All";
    state.q = "";
    change();
    field.focus();
  });

  addEventListener("resize", apply);

  readAddress();
  apply();
})();
