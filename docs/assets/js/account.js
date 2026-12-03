/* ===========================================================================
   YayCommerce - My account

   View switching (the sidebar, the header menu's hash links and the links
   inside the views), order detail, licence key copy and the per-licence
   "manage sites" panel.

   The address is the state: account.html#licenses is the licences view and
   account.html#order-YC-10482 is that order, so a reload, a shared link and
   the Back button all land where the visitor was.
   ======================================================================== */

(function () {
  "use strict";

  var root = document.querySelector(".account");
  if (!root) return;

  var VIEWS = ["dashboard", "purchases", "downloads", "licenses", "profile"];

  var slice = Array.prototype.slice;
  var navItems = slice.call(root.querySelectorAll("[data-view-link]"));
  var views = slice.call(root.querySelectorAll("[data-view]"));
  var orderViews = slice.call(root.querySelectorAll("[data-order-view]"));
  var status = root.querySelector("[data-account-status]");

  // "Order #YC-10482", an order view's name, is also its address.
  var orderHashes = orderViews.map(function (panel) {
    var name = panel.getAttribute("aria-label") || "";
    var id = name.indexOf("#") !== -1 ? name.slice(name.indexOf("#") + 1).trim() : panel.dataset.orderView;
    return "order-" + id;
  });

  var current = { view: "dashboard", order: null };

  /* -----------------------------------------------------------------------
     Views
     -------------------------------------------------------------------- */

  function panelFor(state) {
    if (state.order != null) return orderViews[state.order];
    return views.filter(function (panel) { return panel.dataset.view === state.view; })[0];
  }

  function render(state) {
    current = state;

    views.forEach(function (panel) {
      // The purchases list gives way to the order detail when one is open.
      panel.hidden = panel.dataset.view !== state.view || state.order != null;
    });

    orderViews.forEach(function (panel, index) {
      panel.hidden = index !== state.order;
    });

    navItems.forEach(function (item) {
      var on = item.dataset.viewLink === state.view;
      item.classList.toggle("is-active", on);
      if (on) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    });
  }

  function fromHash() {
    var hash = "";
    try { hash = decodeURIComponent((location.hash || "").slice(1)); } catch (error) { /* a malformed hash is the dashboard */ }

    var order = orderHashes.indexOf(hash);
    if (order !== -1) return { view: "purchases", order: order };
    return { view: VIEWS.indexOf(hash) !== -1 ? hash : "dashboard", order: null };
  }

  function urlFor(state) {
    var base = location.pathname + location.search;
    if (state.order != null) return base + "#" + orderHashes[state.order];
    return state.view === "dashboard" ? base : base + "#" + state.view;
  }

  // A move made on the page is a step in the history, so Back undoes it.
  // `focus` is for links inside a view: the link that was clicked is hidden
  // with its view, and focus would otherwise fall back to the top of the
  // document.
  function go(state, focus) {
    var changed = state.view !== current.view || state.order !== current.order;
    if (changed) history.pushState(null, "", urlFor(state));
    render(state);
    if (!focus) return;

    var panel = panelFor(state);
    if (!panel) return;
    panel.focus({ preventScroll: true });
    // Bring the top of the new view into sight when it starts above the
    // screen (a link at the foot of a long view).
    if (panel.getBoundingClientRect().top < 0) panel.scrollIntoView();
  }

  navItems.forEach(function (item) {
    item.addEventListener("click", function () {
      go({ view: item.dataset.viewLink, order: null }, false);
    });
  });

  root.addEventListener("click", function (e) {
    var link = e.target.closest ? e.target.closest("a") : null;
    if (!link || !root.contains(link)) return;

    if (link.hasAttribute("data-goto")) {
      e.preventDefault();
      go({ view: link.dataset.goto, order: null }, true);
    } else if (link.hasAttribute("data-open-order")) {
      e.preventDefault();
      go({ view: "purchases", order: Number(link.dataset.openOrder) }, true);
    } else if (link.hasAttribute("data-close-order")) {
      e.preventDefault();
      go({ view: "purchases", order: null }, true);
    } else if (link.getAttribute("href") === "#") {
      // A placeholder (Invoice, Changelog, Deactivate...). Followed, it would
      // empty the hash, which reads as "dashboard", and jump to the top.
      e.preventDefault();
    }
  });

  function onAddress() {
    // A bare "#" comes from a placeholder link elsewhere on the page (the
    // header, the footer): stay on the view and put its address back.
    if (/#$/.test(location.href) && (current.view !== "dashboard" || current.order != null)) {
      history.replaceState(null, "", urlFor(current));
      return;
    }
    render(fromHash());
  }

  window.addEventListener("hashchange", onAddress);
  window.addEventListener("popstate", onAddress);

  render(fromHash());

  /* -----------------------------------------------------------------------
     Licence keys
     -------------------------------------------------------------------- */

  function say(message) {
    if (!status) return;
    // Emptied first, so that copying the same key twice is announced twice.
    status.textContent = "";
    setTimeout(function () { status.textContent = message; }, 50);
  }

  var copyButtons = slice.call(root.querySelectorAll("[data-copy-key]"));

  function resetCopy(button) {
    clearTimeout(button._timer);
    button.classList.remove("is-copied");
    var label = button.querySelector("span");
    if (label) label.textContent = "Copy";
  }

  copyButtons.forEach(function (button) {
    var label = button.querySelector("span");
    if (!label) return;

    button.addEventListener("click", function () {
      // The displayed key is masked; the real one rides on the button.
      // "Copied" only once the clipboard has taken it. The key on screen is
      // masked, so when it cannot be copied the button says so.
      function done(ok) {
        // One "Copied" at a time, as in the design.
        copyButtons.forEach(function (other) { if (other !== button) resetCopy(other); });

        button.classList.toggle("is-copied", ok);
        label.textContent = ok ? "Copied" : "Failed";
        say(ok ? "License key copied" : "The license key could not be copied");

        clearTimeout(button._timer);
        button._timer = setTimeout(function () { resetCopy(button); }, 1800);
      }

      try {
        if (!navigator.clipboard) return done(false);
        navigator.clipboard.writeText(button.dataset.copyKey).then(function () { done(true); }, function () { done(false); });
      } catch (error) {
        done(false);
      }
    });
  });

  // A page restored by Back must not come back still saying "Copied".
  window.addEventListener("pageshow", function (e) {
    if (!e.persisted) return;
    copyButtons.forEach(resetCopy);
    render(fromHash());
  });

  /* -----------------------------------------------------------------------
     Manage sites
     -------------------------------------------------------------------- */

  root.querySelectorAll("[data-sites-toggle]").forEach(function (toggle) {
    var panel = document.getElementById(toggle.dataset.sitesToggle);
    if (!panel) return;

    toggle.addEventListener("click", function () {
      panel.hidden = !panel.hidden;
      toggle.textContent = panel.hidden ? "Manage sites" : "Hide sites";
      toggle.setAttribute("aria-expanded", String(!panel.hidden));
    });
  });
})();
