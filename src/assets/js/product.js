/* ===========================================================================
   YayCommerce - Product page behaviour

   Billing and tier selection (which drives both the buy box and the sticky
   bar), the gallery, the changelog dialog and the sticky purchase bar. The
   FAQ accordion is shared, so it lives in site.js.

   The page is complete before this file runs: the dialog and the bar are
   closed. Where script does not run at all, the changelog link goes to the
   full changelog.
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

  /* A plugin with prices of its own names them on the buy box. */
  var ownPrices = document.querySelector("[data-pricing]");
  if (ownPrices) {
    var own = JSON.parse(ownPrices.dataset.pricing);
    Object.keys(own).forEach(function (period) { Object.assign(PRICING[period], own[period]); });
  }

  var state = { billing: "annual", tier: 0 };

  var billingButtons = document.querySelectorAll("[data-billing]");
  var tierGroups = [document.querySelectorAll(".tier"), document.querySelectorAll(".sticky-buy__tier")];
  /* "Single site", "5 sites" (3 for a few addons), "Unlimited sites". */
  var TIERS = Array.prototype.map.call(tierGroups[0], function (tier) { return tier.querySelector(".tier__sites").textContent; });
  var priceStatus = document.querySelector("[data-price-status]");
  var buyLinks = document.querySelectorAll("[data-buy]");

  /* On the live site a buy button carries the store's address of every plan
     (data-links, written by the build). A campaign code that site.js has put
     on the address moves along to the plan chosen next. */
  function linkToPlan(link) {
    /* The preview's own checkout takes the plan from the address. */
    if (!link.dataset.links) {
      var sample = new URL(link.href);
      sample.searchParams.set("plan", state.tier);
      sample.searchParams.set("period", state.billing);
      link.href = sample.href;
      return;
    }
    var next = JSON.parse(link.dataset.links)[state.billing][state.tier];
    if (!next) return;
    var url = new URL(next, window.location.href);
    var code = new URL(link.href).searchParams.get("discount");
    if (code) url.searchParams.set("discount", code);
    link.href = url.href;
  }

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

    buyLinks.forEach(linkToPlan);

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
     Changelog dialog

     "See what's new" beside the version
     opens it, and so does the address #changelog. It is a button
     where the dialog holds the whole changelog, and a link to the full one
     where it does not.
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
        // A link still opens in a new tab when asked to; a button has nowhere else to go.
        if (link.href && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return;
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
     so it never covers it, and steps aside while another button that buys
     the plugin is on screen: two at once compete.
     -------------------------------------------------------------------- */

  var bar = document.querySelector(".sticky-buy");
  var buybox = document.querySelector(".buybox");
  var footer = document.querySelector(".site-footer");
  var ownButtons = [].filter.call(document.querySelectorAll("a[data-product]"), function (link) {
    return !link.closest(".sticky-buy, .buybox, dialog");
  });

  function onScreen(el) {
    var box = el.getBoundingClientRect();
    return box.height > 0 && box.bottom > 0 && box.top < window.innerHeight;
  }

  function keyboardIsOn(el) {
    var active = document.activeElement;
    if (!active || !el.contains(active)) return false;
    try { return active.matches(":focus-visible"); } catch (error) { return false; }
  }

  if (bar && buybox) {
    var sync = function () {
      var passed = buybox.getBoundingClientRect().bottom < 0;
      var nearFooter = footer && footer.getBoundingClientRect().top < window.innerHeight;
      var show = passed && !nearFooter && !ownButtons.some(onScreen);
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
