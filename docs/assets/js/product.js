/* ===========================================================================
   YayCommerce - Product page behaviour

   Billing and tier selection (which drives both the buy box and the sticky
   bar), the gallery, the tabs, review pagination, the review dialog and the
   sticky purchase bar. The FAQ accordion is shared, so it lives in site.js.

   The page is complete before this file runs: the first tab is open, the
   first five reviews show, the dialog and the bar are closed. Where script
   does not run at all, product.css lays everything out in the open instead.
   ======================================================================== */

(function () {
  "use strict";

  var root = document.documentElement;
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* -----------------------------------------------------------------------
     Pricing

     Annual and lifetime each have three site tiers. The "5 sites" tier is the
     one with an anchor price and a savings badge - it is the AOV lever.
     -------------------------------------------------------------------- */

  var PRICING = {
    annual: { prices: ["$99", "$199", "$499"], anchor: "$495", save: "Save $296", suffix: "/yr", said: " a year" },
    lifetime: { prices: ["$299", "$499", "$999"], anchor: "$1,495", save: "Save $996", suffix: " once", said: " once" }
  };

  var TIERS = ["Single site", "5 sites", "Unlimited sites"];

  var state = { billing: "annual", tier: 0 };

  var billingButtons = document.querySelectorAll("[data-billing]");
  var tierGroups = [document.querySelectorAll(".tier"), document.querySelectorAll(".sticky-buy__tier")];
  var priceStatus = document.querySelector("[data-price-status]");

  /* `spoken` is set when a visitor made the change: a screen reader then
     hears what the choice costs, which otherwise changes without a word in
     a button somewhere else on the page. */
  function renderPricing(spoken) {
    var plan = PRICING[state.billing];

    billingButtons.forEach(function (button) {
      var on = button.dataset.billing === state.billing;
      button.classList.toggle("is-active", on);
      button.setAttribute("aria-pressed", String(on));
    });

    tierGroups.forEach(function (group) {
      group.forEach(function (tier, index) {
        var on = index === state.tier;
        tier.classList.toggle("is-active", on);
        tier.setAttribute("aria-pressed", String(on));

        var price = tier.querySelector("[data-tier-price]");
        var anchor = tier.querySelector("[data-tier-anchor]");
        if (price) price.textContent = plan.prices[index];
        if (anchor) anchor.textContent = plan.anchor;
      });
    });

    // Savings badge only exists on the middle tier.
    var saving = state.tier === 1 ? plan.save : "";
    document.querySelectorAll("[data-save-badge]").forEach(function (badge) {
      badge.textContent = saving;
      badge.hidden = !saving;
    });

    document.querySelectorAll("[data-cta-label]").forEach(function (el) {
      el.textContent = "Purchase - " + plan.prices[state.tier];
    });

    document.querySelectorAll("[data-bar-price]").forEach(function (el) {
      el.textContent = plan.prices[state.tier] + plan.suffix;
    });

    document.querySelectorAll("[data-bar-choice]").forEach(function (el) {
      el.textContent = TIERS[state.tier];
    });

    if (spoken && priceStatus) {
      priceStatus.textContent = TIERS[state.tier] + ", " + state.billing + ": " +
        plan.prices[state.tier] + plan.said + "." + (saving ? " " + saving + "." : "");
    }
  }

  billingButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      state.billing = button.dataset.billing;
      renderPricing(true);
    });
  });

  tierGroups.forEach(function (group) {
    group.forEach(function (tier, index) {
      tier.addEventListener("click", function () {
        state.tier = index;
        renderPricing(true);
      });
    });
  });

  renderPricing(false);

  /* -----------------------------------------------------------------------
     Purchase buttons

     The label gives way to a turning ring until checkout arrives, so a slow
     connection does not look like a button that did nothing. A click that
     opens another tab leaves this page as it is.
     -------------------------------------------------------------------- */

  var buyLinks = document.querySelectorAll("[data-buy]");
  var busyTimer = 0;

  function settleBuyLinks() {
    clearTimeout(busyTimer);
    buyLinks.forEach(function (link) {
      link.classList.remove("is-busy");
      link.removeAttribute("aria-busy");
    });
  }

  buyLinks.forEach(function (link) {
    link.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      link.classList.add("is-busy");
      link.setAttribute("aria-busy", "true");
      /* If the page never leaves (the visitor stopped it), the button comes back. */
      clearTimeout(busyTimer);
      busyTimer = setTimeout(settleBuyLinks, 8000);
    });
  });

  /* Back from checkout the page is shown as it was left, ring and all. */
  window.addEventListener("pageshow", function (e) { if (e.persisted) settleBuyLinks(); });

  /* -----------------------------------------------------------------------
     Gallery - feature graphic first, real screenshots behind it
     -------------------------------------------------------------------- */

  var main = document.querySelector("[data-gallery-main]");
  var caption = document.querySelector("[data-gallery-caption]");
  var thumbs = document.querySelectorAll("[data-gallery-thumb]");

  thumbs.forEach(function (thumb) {
    thumb.addEventListener("click", function () {
      var img = thumb.querySelector("img");
      if (main) {
        main.src = img.src;
        main.alt = img.alt;
      }
      /* In the caption the hyphen stays with the word before it, as
         everywhere in running copy. */
      if (caption) caption.textContent = img.alt.replace(/ - /g, " - ");

      thumbs.forEach(function (other) {
        var on = other === thumb;
        other.classList.toggle("is-active", on);
        if (on) other.setAttribute("aria-current", "true");
        else other.removeAttribute("aria-current");
      });
    });
  });

  /* -----------------------------------------------------------------------
     Tabs

     One tab is in the Tab order; the arrow keys, Home and End move between
     them and open the one they land on. The address names the open tab
     (#changelog, #faq), so a link or a reload arrives on it.
     -------------------------------------------------------------------- */

  var tabs = Array.prototype.slice.call(document.querySelectorAll("[role='tab'][data-tab]"));
  var panels = document.querySelectorAll("[data-tabpanel]");
  var tabSection = document.getElementById("tabs");

  function selectTab(name, focus) {
    var found = false;

    /* A name that is no tab's (the address "#tabs", which the reviews link
       in the buy box goes to) changes nothing. */
    if (!tabs.some(function (tab) { return tab.dataset.tab === name; })) return false;

    tabs.forEach(function (tab) {
      var on = tab.dataset.tab === name;
      found = found || on;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", String(on));
      if (on) tab.removeAttribute("tabindex");
      else tab.setAttribute("tabindex", "-1");
      if (on && focus) tab.focus();
    });

    if (!found) return false;
    panels.forEach(function (panel) { panel.hidden = panel.dataset.tabpanel !== name; });
    return true;
  }

  /* Without adding a step to the history: Back should leave the page, not
     walk through the tabs that were looked at. */
  function rememberTab(name) {
    try { history.replaceState(null, "", "#" + name); } catch (error) { /* an address that cannot be rewritten is not worth failing for */ }
  }

  tabs.forEach(function (tab, index) {
    tab.addEventListener("click", function () {
      selectTab(tab.dataset.tab, false);
      rememberTab(tab.dataset.tab);
    });

    tab.addEventListener("keydown", function (e) {
      var to = -1;
      if (e.key === "ArrowRight") to = (index + 1) % tabs.length;
      else if (e.key === "ArrowLeft") to = (index - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") to = 0;
      else if (e.key === "End") to = tabs.length - 1;
      if (to < 0) return;
      e.preventDefault();
      selectTab(tabs[to].dataset.tab, true);
      rememberTab(tabs[to].dataset.tab);
    });
  });

  /* A link to the reviews ("113 reviews" in the buy box) opens their tab on
     the way down. */
  document.querySelectorAll("[data-tab-link]").forEach(function (link) {
    link.addEventListener("click", function () { selectTab(link.dataset.tabLink, false); });
  });

  function tabFromAddress(scroll) {
    var name = window.location.hash.slice(1);
    if (!name || !tabSection || !selectTab(name, false)) return;
    if (scroll) tabSection.scrollIntoView();
  }

  if (tabs.length) {
    tabFromAddress(true);
    window.addEventListener("hashchange", function () { tabFromAddress(true); });

    /* Screenshots above the tabs arrive after this has run and push them
       down. Once everything is in, go there again, unless the visitor has
       already moved on. */
    if (document.readyState !== "complete" && window.location.hash) {
      var moved = false;
      var noteMove = function () { moved = true; };
      ["wheel", "touchstart", "keydown", "mousedown"].forEach(function (type) {
        window.addEventListener(type, noteMove, { passive: true, once: true });
      });
      window.addEventListener("load", function () { if (!moved) tabFromAddress(true); });
    }
  }

  /* -----------------------------------------------------------------------
     Review pagination

     Numbered pages rather than "load more": the section keeps a fixed height
     so the FAQ and related plugins below it don't get pushed away.
     -------------------------------------------------------------------- */

  var PER_PAGE = 5;
  var reviewList = document.querySelector(".reviews__list");
  var reviewItems = Array.prototype.slice.call(document.querySelectorAll(".review"));

  if (reviewList && reviewItems.length) {
    var pageButtons = document.querySelectorAll("[data-review-page]");
    var prev = document.querySelector("[data-review-prev]");
    var next = document.querySelector("[data-review-next]");
    var range = document.querySelector("[data-review-range]");
    var lastPage = Math.ceil(reviewItems.length / PER_PAGE);
    var page = 1;

    /* `turned` is set when a visitor asked for the page. The new reviews
       start at the top of the list, which on a phone is two screens above
       the button that was pressed: the list is brought back into view, and
       focus goes to it, so that a keyboard or a screen reader carries on
       from the first new review (and is not left on a button that has just
       been disabled). */
    var showPage = function (n, turned) {
      page = Math.min(Math.max(1, n), lastPage);

      reviewItems.forEach(function (item, index) {
        item.hidden = Math.floor(index / PER_PAGE) + 1 !== page;
      });

      pageButtons.forEach(function (button) {
        var on = Number(button.dataset.reviewPage) === page;
        button.classList.toggle("is-active", on);
        if (on) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      });

      if (prev) prev.disabled = page === 1;
      if (next) next.disabled = page === lastPage;

      if (range) {
        range.textContent = ((page - 1) * PER_PAGE + 1) + "–" + Math.min(page * PER_PAGE, reviewItems.length);
      }

      if (!turned) return;

      reviewList.setAttribute("tabindex", "-1");
      reviewList.focus({ preventScroll: true });

      var top = reviewList.getBoundingClientRect().top;
      if (top < 0) {
        window.scrollTo({ top: window.pageYOffset + top - 16, behavior: calm.matches ? "auto" : "smooth" });
      }
    };

    pageButtons.forEach(function (button) {
      button.addEventListener("click", function () { showPage(Number(button.dataset.reviewPage), true); });
    });

    if (prev) prev.addEventListener("click", function () { showPage(page - 1, true); });
    if (next) next.addEventListener("click", function () { showPage(page + 1, true); });

    showPage(1, false);
  }

  /* -----------------------------------------------------------------------
     Review dialog

     A native <dialog> opened with showModal(): the browser moves focus in,
     keeps it there, makes the rest of the page inert, closes on Escape and
     hands focus back to "Write a review". What is left to do here is to
     stop the page behind from scrolling, close on a click outside, and
     switch from the form to the thank-you.
     -------------------------------------------------------------------- */

  var dialog = document.querySelector("[data-review-modal]");

  if (dialog) {
    var form = dialog.querySelector("[data-review-form]");
    var done = dialog.querySelector("[data-review-done]");
    var thanks = dialog.querySelector("[data-review-thanks]");
    var stars = Array.prototype.slice.call(dialog.querySelectorAll(".rating-picker input"));
    var opener = null;

    var paintStars = function () {
      var chosen = -1;
      stars.forEach(function (star, index) { if (star.checked) chosen = index; });
      stars.forEach(function (star, index) {
        star.parentNode.classList.toggle("is-on", index <= chosen);
      });
    };

    var showForm = function (yes) {
      if (form) form.hidden = !yes;
      if (done) done.hidden = yes;
    };

    var openDialog = function (e) {
      opener = e && e.currentTarget ? e.currentTarget : document.activeElement;
      showForm(true);
      paintStars();

      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        /* A browser from before 2022: shown in place, without the modal
           behaviour, rather than not at all. */
        dialog.setAttribute("open", "");
      }

      root.classList.add("is-modal-open");

      /* Start on the rating, not on the close button the browser would
         pick, and not on a text field, which would bring up a phone's
         keyboard over a form nobody has looked at yet. */
      var rated = dialog.querySelector(".rating-picker input:checked") || stars[0];
      if (rated) rated.focus();
    };

    /* Release the page and hand focus back to what opened the dialog. */
    var afterClose = function () {
      root.classList.remove("is-modal-open");
      if (opener && typeof opener.focus === "function" && document.contains(opener)) opener.focus();
      opener = null;
    };

    var closeDialog = function () {
      if (typeof dialog.close === "function") {
        if (dialog.open) dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
      afterClose();
    };

    /* The browser closes it too, on Escape, and says so a moment later. */
    dialog.addEventListener("close", afterClose);

    document.querySelectorAll("[data-review-open]").forEach(function (button) {
      button.addEventListener("click", openDialog);
    });

    dialog.querySelectorAll("[data-review-close]").forEach(function (button) {
      button.addEventListener("click", closeDialog);
    });

    /* The dimmed page around the dialog belongs to the dialog element, and
       nothing else in it does: its children cover it edge to edge. The press
       has to start out there too, so that selecting text in a field and
       letting go outside does not close the form on its writer. */
    var pressedOutside = false;
    dialog.addEventListener("mousedown", function (e) { pressedOutside = e.target === dialog; });
    dialog.addEventListener("click", function (e) {
      if (e.target === dialog && pressedOutside) closeDialog();
      pressedOutside = false;
    });

    stars.forEach(function (star) { star.addEventListener("change", paintStars); });

    /* The browser lets Tab leave a modal dialog for its own toolbar and come
       back. Here it goes round inside the dialog, as it does in the menu
       drawer. A group of radio buttons is one stop: the chosen one. */
    dialog.addEventListener("keydown", function (e) {
      if (e.key !== "Tab") return;

      var stops = Array.prototype.filter.call(
        dialog.querySelectorAll("button, a[href], textarea, input:not([type='radio']), input[type='radio']:checked"),
        function (el) { return !el.disabled && el.getClientRects().length > 0; }
      );
      if (!stops.length) return;

      var first = stops[0];
      var last = stops[stops.length - 1];
      var active = document.activeElement;

      if (e.shiftKey && (active === first || !dialog.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    });

    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        showForm(false);
        /* The form is sent: the next review starts from an empty one. */
        form.reset();
        paintStars();
        /* Focus moves to the message so that it is read out; the form it
           was in has just gone. */
        if (thanks) thanks.focus();
      });
    }

    /* Where the browser has no dialog of its own, Escape is ours to hear. */
    if (typeof dialog.showModal !== "function") {
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && dialog.hasAttribute("open")) closeDialog();
      });
    }

    /* Back to this page from history shows it as it was left. An open
       dialog would come back without the page behind it being inert. */
    window.addEventListener("pageshow", function (e) {
      if (e.persisted && dialog.open) closeDialog();
    });
  }

  /* -----------------------------------------------------------------------
     Changelog dialog

     On a page whose changelog is no tab: "See what's new" beside the version
     opens it, and so does the address #changelog. The link itself goes to
     the full changelog, for a browser without <dialog> and for a click that
     asks for a new tab.
     -------------------------------------------------------------------- */

  var changelog = document.querySelector("[data-changelog]");

  if (changelog && typeof changelog.showModal === "function") {
    var openChangelog = function () {
      if (changelog.open) return;
      changelog.showModal();
      root.classList.add("is-modal-open");
    };
    var changelogFromAddress = function () { if (window.location.hash === "#changelog") openChangelog(); };

    document.querySelectorAll("[data-changelog-open]").forEach(function (link) {
      link.setAttribute("aria-haspopup", "dialog");
      link.addEventListener("click", function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        openChangelog();
      });
    });

    changelog.querySelector("[data-changelog-close]").addEventListener("click", function () { changelog.close(); });
    changelog.addEventListener("click", function (e) { if (e.target === changelog) changelog.close(); });
    changelog.addEventListener("close", function () {
      root.classList.remove("is-modal-open");
      if (window.location.hash === "#changelog") {
        try { history.replaceState(null, "", window.location.pathname + window.location.search); } catch (error) { /* the address may stay */ }
      }
    });
    window.addEventListener("hashchange", changelogFromAddress);
    changelogFromAddress();
  }

  /* -----------------------------------------------------------------------
     Sticky purchase bar

     Appears once the buy box has scrolled past, hides again near the footer
     so it never covers it.
     -------------------------------------------------------------------- */

  var bar = document.querySelector(".sticky-buy");
  var buybox = document.querySelector(".buybox");
  var footer = document.querySelector(".site-footer");

  function keyboardIsOn(el) {
    var active = document.activeElement;
    if (!active || !el.contains(active)) return false;
    try { return active.matches(":focus-visible"); } catch (error) { return false; }
  }

  if (bar && buybox) {
    var sync = function () {
      var passed = buybox.getBoundingClientRect().bottom < 0;
      var nearFooter = footer && footer.getBoundingClientRect().top < window.innerHeight;
      var show = passed && !nearFooter;
      /* It does not go from under a keyboard that is on one of its buttons.
         (A button the pointer pressed keeps focus too, and must not keep
         the bar up over the footer.) */
      if (!show && keyboardIsOn(bar)) return;
      bar.hidden = !show;
      /* The page keeps what the keyboard scrolls to clear of the bar. */
      root.classList.toggle("has-sticky-buy", show);
    };

    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    bar.addEventListener("focusout", function () { setTimeout(sync, 0); });
    sync();

    window.addEventListener("pageshow", function (e) { if (e.persisted) sync(); });
  }
})();
