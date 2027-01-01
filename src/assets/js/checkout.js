/* ===========================================================================
   YayCommerce - Checkout

   Payment method, the All Access order bump, coupons, the running total, and
   the checks the form makes before it lets an order through.

   EDD Recurring allows one subscription per order, so the cart holds a single
   line. Ticking the bump swaps that line for All Access rather than adding a
   second subscription.
   ======================================================================== */

(function () {
  "use strict";

  var root = document.querySelector(".checkout");
  if (!root) return;

  /* What can be bought from this site, in the order of the plans on the
     product pages: single site, 5 sites, unlimited sites. The prices are
     those of PRICING in product.js, or the page's own (its data-pricing). */
  var SITES = ["1 site", "5 sites", "Unlimited sites"];
  var PLANS = { annual: [99, 199, 499], lifetime: [299, 499, 999] };
  var OWN_PLANS = { yaymatik: { annual: [59, 139, 399], lifetime: [199, 399, 799] }, yaymagic: { annual: [59, 139, 399], lifetime: [199, 399, 799] }, yaysmtp: { annual: [49, 99, 299], lifetime: [99, 299, 599] }, "yay-bulk-order": { annual: [59, 139, 399], lifetime: [199, 399, 799] } };
  var ACCESS = { annual: 299, lifetime: 999 };
  var PLUGINS = { yaypricing: "YayPricing Pro", yayboost: "YayBoost Pro", yaymail: "YayMail Pro", yaycheckout: "YayCheckout Pro", yaymatik: "YayMatik Pro", yayswatches: "YaySwatches Pro", yaymagic: "YayMagic Pro", yayextra: "YayExtra Pro", yaycurrency: "YayCurrency Pro", yayreviews: "YayReviews Pro", "yay-bulk-order": "Yay Bulk Order Pro", yaywholesale: "Yay Wholesale B2B Pro", yaysmtp: "YaySMTP Pro" };

  /* YayMail's addons come from src/addons.json, which the build puts in the page. */
  var addonPrices = document.querySelector("[data-addon-prices]");
  if (addonPrices) {
    var addons = JSON.parse(addonPrices.textContent);
    Object.keys(addons).forEach(function (id) {
      PLUGINS[id] = addons[id].name;
      OWN_PLANS[id] = addons[id];
    });
  }

  /* The buy buttons say what was chosen (?item=yayboost&plan=1&period=lifetime,
     written by build.mjs and product.js). Anything unknown is the sample
     order: YayPricing Pro for 5 sites. */
  function chosen() {
    var query;
    try { query = new URLSearchParams(location.search); } catch (error) { query = { get: function () { return null; } }; }

    var id = query.get("item");
    var period = query.get("period") === "lifetime" ? "lifetime" : "annual";
    if (id === "all-access") return { id: id, name: "All Access", period: period, sites: "25 sites", price: ACCESS[period] };

    var known = Object.prototype.hasOwnProperty.call(PLUGINS, id || "");
    var plan = known ? Number(query.get("plan")) : 1;
    if (!SITES[plan]) plan = 0;
    if (!known) { id = "yaypricing"; period = "annual"; }
    return { id: id, name: PLUGINS[id], period: period, sites: plan === 1 && OWN_PLANS[id] && OWN_PLANS[id].sites ? OWN_PLANS[id].sites + " sites" : SITES[plan], price: (OWN_PLANS[id] || PLANS)[period][plan] };
  }

  var ITEM = chosen();
  var BUNDLE = { id: "all-access", name: "All Access", period: ITEM.period, sites: "25 sites", price: ACCESS[ITEM.period] };
  var RENEWS = ITEM.period === "lifetime" ? "pay once" : "billed yearly";
  var COUPON = { code: "SUNNY30", rate: 0.3 };

  var state = {
    pay: "card",
    bump: false,
    removed: false,
    coupon: null,
    autoApplied: false,
  };

  var money = function (n) { return "$" + n.toFixed(2); };
  var round = function (n) { return "$" + n; };

  var el = function (selector) { return root.querySelector(selector); };
  var all = function (selector) { return Array.prototype.slice.call(root.querySelectorAll(selector)); };

  /* -----------------------------------------------------------------------
     Render
     -------------------------------------------------------------------- */

  function subtotal() {
    if (state.bump) return BUNDLE.price;
    return state.removed ? 0 : ITEM.price;
  }

  function total() {
    var sub = subtotal();
    return sub - (state.coupon ? sub * COUPON.rate : 0);
  }

  /* The line, the upgrade and the small print of the chosen plan. They stay
     the same for as long as the page is open. */
  function renderItem() {
    var bundle = ITEM.id === BUNDLE.id;
    el("[data-item-icon]").className = "summary__icon " + (bundle ? "summary__icon--bundle" : "plugin-" + (/^yaymail-addon-/.test(ITEM.id) ? "yaymail-addons" : ITEM.id));
    if (bundle) el("[data-item-icon]").appendChild(el("[data-line-bundle] svg").cloneNode(true));
    el("[data-item-name]").textContent = ITEM.name;
    el("[data-item-meta]").textContent = (bundle ? "14 plugins, " : "") + ITEM.sites + ", " + RENEWS;
    el("[data-item-price]").textContent = round(ITEM.price);
    el("[data-remove-item]").setAttribute("aria-label", "Remove " + ITEM.name);

    el("[data-bump]").hidden = bundle;
    el("[data-bump-price]").textContent = round(BUNDLE.price);
    el("[data-bump-period]").textContent = ITEM.period === "lifetime" ? "once" : "/year";
    el("[data-bundle-price]").textContent = round(BUNDLE.price);
    el("[data-bundle-meta]").textContent = "14 plugins, 25 sites, " + RENEWS;
    el("[data-terms]").textContent = ITEM.period === "lifetime"
      ? "Lifetime licenses are paid once and never renew."
      : "Annual licenses renew automatically. Cancel anytime.";
  }

  /* What the upgrade costs next to the plan in the cart. */
  function difference() {
    var more = BUNDLE.price - ITEM.price;
    if (more > 0) return "Only " + round(more) + " more.";
    return more < 0 ? round(-more) + " less than your cart." : "Same price as your cart.";
  }

  function render() {
    var sub = subtotal();
    var discount = state.coupon ? sub * COUPON.rate : 0;
    var empty = !state.bump && state.removed;

    /* Payment method */
    all("[data-pay]").forEach(function (tab) {
      var on = tab.dataset.pay === state.pay;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-pressed", String(on));
    });

    all("[data-pay-panel]").forEach(function (panel) {
      panel.hidden = panel.dataset.payPanel !== state.pay;
    });

    /* Cart lines */
    el("[data-line-item]").hidden = state.bump || state.removed;
    el("[data-line-bundle]").hidden = !state.bump;
    el("[data-cart-empty]").hidden = !empty;
    el("[data-order-body]").hidden = empty;
    el("[data-summary-count]").textContent = empty ? "0 items" : "1 item";

    /* Order bump */
    var bump = el("[data-bump]");
    bump.classList.toggle("is-on", state.bump);
    bump.setAttribute("aria-pressed", String(state.bump));
    el("[data-bump-note]").textContent = state.bump
      ? "It replaces the plugin in your cart."
      : difference();

    /* Coupon */
    el("[data-coupon-applied]").hidden = !state.coupon;
    el("[data-coupon-entry]").hidden = !!state.coupon;
    el("[data-auto-applied]").hidden = empty || !(state.coupon && state.autoApplied);

    /* Totals - subtotal and discount only appear once there is a discount */
    el("[data-row-subtotal]").hidden = !state.coupon;
    el("[data-row-discount]").hidden = !state.coupon;
    el("[data-subtotal]").textContent = money(sub);
    el("[data-discount]").textContent = "−" + money(discount);
    el("[data-total]").textContent = money(sub - discount);

    /* Pay button. Neither is ever disabled: Enter in a field presses the
       form's first button, and a disabled one would swallow the key. */
    el("[data-pay-card]").hidden = state.pay !== "card";
    el("[data-pay-paypal]").hidden = state.pay !== "paypal";
    el("[data-pay-label]").textContent = "Pay " + money(sub - discount);
  }

  /* What just changed in the order, for someone who cannot see the summary
     redraw. Sighted, the same news is the total changing in place. */
  var status = el("[data-status]");
  var announcing = 0;

  /* Emptied first and filled a moment later: a live region that is handed
     the same words twice running says them once. */
  function announce(message) {
    if (!status) return;
    status.textContent = "";
    clearTimeout(announcing);
    announcing = setTimeout(function () { status.textContent = message; }, 60);
  }

  /* -----------------------------------------------------------------------
     Payment method, order bump, cart line
     -------------------------------------------------------------------- */

  all("[data-pay]").forEach(function (tab) {
    tab.addEventListener("click", function () {
      state.pay = tab.dataset.pay;
      /* A complaint about a card field means nothing once PayPal is paying. */
      if (state.pay !== "card") cardFields.forEach(clearError);
      render();
    });
  });

  el("[data-bump]").addEventListener("click", function () {
    state.bump = !state.bump;
    render();
    announce(state.bump
      ? BUNDLE.name + " replaces " + ITEM.name + " in your cart. Total " + money(total()) + "."
      : ITEM.name + " is back in your cart. Total " + money(total()) + ".");
  });

  /* Removing the line takes its own button away, and bringing it back takes
     away "Undo remove": each time focus goes to the control that undoes what
     was just done, so a keyboard is never left on something that has gone. */
  el("[data-remove-item]").addEventListener("click", function () {
    state.removed = true;
    render();
    el("[data-restore-cart]").focus();
    announce(ITEM.name + " removed. Your cart is empty.");
  });

  el("[data-restore-cart]").addEventListener("click", function () {
    state.removed = false;
    render();
    el("[data-remove-item]").focus();
    announce(ITEM.name + " is back in your cart. Total " + money(total()) + ".");
  });

  /* -----------------------------------------------------------------------
     Coupon
     -------------------------------------------------------------------- */

  var couponForm = el("[data-coupon-form]");
  var couponToggle = el("[data-coupon-toggle]");
  var couponField = el("[data-coupon-field]");
  var couponError = el("[data-coupon-error]");

  function openCoupon() {
    couponToggle.hidden = true;
    couponToggle.setAttribute("aria-expanded", "true");
    couponForm.hidden = false;
  }

  function setCouponError(on) {
    couponError.hidden = !on;
    if (on) {
      couponField.setAttribute("aria-invalid", "true");
      couponField.setAttribute("aria-describedby", couponError.id);
    } else {
      couponField.removeAttribute("aria-invalid");
      couponField.removeAttribute("aria-describedby");
    }
  }

  couponToggle.addEventListener("click", function () {
    openCoupon();
    couponField.focus();
  });

  couponForm.addEventListener("submit", function (e) {
    e.preventDefault();

    if (couponField.value.trim().toUpperCase() === COUPON.code) {
      state.coupon = COUPON.code;
      state.autoApplied = false;
      setCouponError(false);
      render();
      /* The form has just gone, and focus with it. */
      el("[data-coupon-remove]").focus();
      announce("Coupon " + COUPON.code + " applied. You save " + money(subtotal() * COUPON.rate) + ". Total " + money(total()) + ".");
    } else {
      /* Focus stays where it is: on a phone, putting it back in the field
         would raise the keyboard over the message. It is read out instead. */
      setCouponError(true);
      announce(couponError.textContent);
    }
  });

  couponField.addEventListener("input", function () { setCouponError(false); });

  el("[data-coupon-remove]").addEventListener("click", function () {
    state.coupon = null;
    state.autoApplied = false;
    couponField.value = "";
    setCouponError(false);
    openCoupon();
    render();
    couponField.focus();
    announce("Coupon removed. Total " + money(total()) + ".");
  });

  /* -----------------------------------------------------------------------
     Card fields as they are typed

     A phone gets the number pad for all three (inputmode="numeric"), and the
     number pad has no space and no slash: the fields put those in themselves.
     The same code tidies what a password manager or the browser fills in
     ("4242424242424242", "08/2028").
     -------------------------------------------------------------------- */

  var digits = function (text) { return text.replace(/\D/g, ""); };

  /* 4-4-4-4(-3), or 4-6-5 for American Express. */
  function formatNumber(d) {
    d = d.slice(0, 19);
    var cuts = /^3[47]/.test(d) ? [4, 10] : [4, 8, 12, 16];
    var out = "";
    for (var i = 0; i < d.length; i++) {
      if (cuts.indexOf(i) !== -1) out += " ";
      out += d.charAt(i);
    }
    return out;
  }

  /* "MM / YY". A complete date that arrives in one piece (pasted, or filled
     in by the browser: 8/28, 08/2028) is read as written. While typing, a
     month that can only be one digit gets its zero (5 becomes 05, 13 becomes
     01 / 3) and a fifth digit is ignored. While deleting, nothing is put
     back. */
  function formatExpiry(d, deleting, raw) {
    var whole = raw.match(/^\s*(\d{1,2})\s*[\/.\-]\s*(\d{4}|\d{2})\s*$/);

    if (whole) {
      d = ("0" + whole[1]).slice(-2) + whole[2].slice(-2);
    } else if (!deleting) {
      /* "1/" on a keyboard that has a slash is January, not the start of 12. */
      if (/^\s*\d\s*[\/.\-]\s*$/.test(raw)) d = "0" + d;
      else if (d.charAt(0) > "1") d = "0" + d;
      else if (d.length >= 2 && d.charAt(0) === "1" && d.charAt(1) > "2") d = "0" + d;
    }

    /* A four-digit year on its way in ("12/202") is let through until it is
       whole, when the branch above shortens it; cut at four digits it read
       as the year 20 and the card as expired. */
    var partial = !deleting && raw.match(/^\s*(\d{2})\s*\/\s*(20\d)\s*$/);
    if (partial) return partial[1] + " / " + partial[2];

    d = d.length === 6 ? d.slice(0, 2) + d.slice(4) : d.slice(0, 4);

    if (d.length > 2) return d.slice(0, 2) + " / " + d.slice(2);
    if (d.length === 2 && !deleting) return d + " / ";
    return d;
  }

  /* Rewrite a field in its format and leave the caret after the same digit
     it was after, so editing in the middle of a number does not throw the
     caret to the end. */
  function reformat(input, format, e) {
    if (e && e.isComposing) return;

    var value = input.value;
    var caret = typeof input.selectionStart === "number" ? input.selectionStart : value.length;
    var atEnd = caret >= value.length;
    var before = digits(value.slice(0, caret)).length;
    var deleting = !!(e && e.inputType && e.inputType.indexOf("delete") === 0);
    var next = format(digits(value), deleting, value);

    if (next === value) return;
    input.value = next;

    /* Filled in from outside (a password manager), the field has no caret
       to keep, and placing one would pull focus to it in some browsers. */
    if (document.activeElement !== input) return;

    var pos = next.length;
    if (!atEnd) {
      pos = 0;
      for (var seen = 0; pos < next.length && seen < before; pos++) {
        if (/\d/.test(next.charAt(pos))) seen++;
      }
    }
    input.setSelectionRange(pos, pos);
  }

  var numberField = el('[data-check="number"]');
  var expiryField = el('[data-check="expiry"]');
  var cvcField = el('[data-check="cvc"]');

  numberField.addEventListener("input", function (e) { reformat(numberField, formatNumber, e); });
  expiryField.addEventListener("input", function (e) { reformat(expiryField, formatExpiry, e); });
  cvcField.addEventListener("input", function (e) { reformat(cvcField, function (d) { return d.slice(0, 4); }, e); });

  /* -----------------------------------------------------------------------
     Before the order goes through

     The form is checked here rather than by the browser's own bubbles: every
     field that needs attention says so in words underneath itself, and the
     first of them takes focus. The card fields stand in for Stripe's, which
     do their own checking, so these only catch what is plainly missing or
     malformed (any 12 to 19 digits pass as a number).
     -------------------------------------------------------------------- */

  var form = el("[data-checkout-form]");
  var cardFields = [numberField, expiryField, cvcField];
  var fields = all("[data-check]");

  var checks = {
    first: function (value) { return value.trim() ? "" : "Enter your first name."; },
    last: function (value) { return value.trim() ? "" : "Enter your last name."; },

    number: function (value) {
      var d = digits(value);
      if (!d) return "Enter your card number.";
      return d.length < 12 ? "That number is too short for a card." : "";
    },

    expiry: function (value) {
      var d = digits(value);
      if (!d) return "Enter the expiry.";
      var month = Number(d.slice(0, 2));
      if (d.length !== 4 || month < 1 || month > 12) return "Use MM / YY.";
      var now = new Date();
      var year = 2000 + Number(d.slice(2));
      var past = year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth() + 1);
      return past ? "Card has expired." : "";
    },

    cvc: function (value) {
      var d = digits(value);
      if (!d) return "Enter the CVC.";
      return d.length < 3 ? "3 or 4 digits." : "";
    },
  };

  function errorFor(field) { return document.getElementById(field.id + "-error"); }

  function showError(field, message) {
    var note = errorFor(field);
    note.textContent = message;
    note.hidden = false;
    field.setAttribute("aria-invalid", "true");
    field.setAttribute("aria-describedby", note.id);
  }

  function clearError(field) {
    var note = errorFor(field);
    note.hidden = true;
    note.textContent = "";
    field.removeAttribute("aria-invalid");
    field.removeAttribute("aria-describedby");
  }

  /* The complaint goes as soon as the field is touched again; it comes back
     only if the next attempt to pay finds it still wrong. */
  fields.forEach(function (field) {
    field.addEventListener("input", function () {
      if (field.hasAttribute("aria-invalid")) clearError(field);
    });
  });

  if (form) {
    /* With script running the messages above replace the browser's own. */
    form.noValidate = true;

    form.addEventListener("submit", function (e) {
      e.preventDefault();

      /* Enter in a field submits the form even with the pay buttons gone:
         an emptied cart has nothing to pay for. */
      if (!state.bump && state.removed) {
        el("[data-restore-cart]").focus();
        announce("Your cart is empty.");
        return;
      }

      var firstBad = null;

      fields.forEach(function (field) {
        var inPlay = cardFields.indexOf(field) === -1 || state.pay === "card";
        var message = inPlay ? checks[field.dataset.check](field.value) : "";

        if (message) {
          showError(field, message);
          firstBad = firstBad || field;
        } else {
          clearError(field);
        }
      });

      if (firstBad) {
        firstBad.focus();
        return;
      }

      /* The page is static: the order "goes through" by moving on. The
         fields have no name, so nothing typed here travels with it, and the
         card fields are emptied on the way out: Back from the thank-you
         page shows this page as it was left (or the browser fills the form
         in again from its history), and a card number must not be waiting
         there. */
      cardFields.forEach(function (field) { field.value = ""; });

      /* The thank-you page shows this order. */
      var bought = state.bump ? BUNDLE : ITEM;
      try {
        sessionStorage.setItem("yay-order", JSON.stringify({
          id: bought.id, name: bought.name, sites: bought.sites, period: bought.period,
          price: bought.price, coupon: state.coupon, rate: state.coupon ? COUPON.rate : 0,
          pay: state.pay, first: el("#b-first").value.trim(),
        }));
      } catch (error) { /* storage is blocked: that page shows its sample order */ }
      window.location.assign(form.getAttribute("action"));
    });
  }

  /* -----------------------------------------------------------------------
     Campaign links

     "Get the deal" promises 30% off - honour it on arrival rather than making
     people hunt for the code they were just shown.
     -------------------------------------------------------------------- */

  try {
    /* The header's cart of a visitor who has put nothing in it yet. */
    state.removed = new URLSearchParams(location.search).get("cart") === "empty";

    var fromUrl = new URLSearchParams(location.search).get("coupon");
    if (fromUrl && fromUrl.trim().toUpperCase() === COUPON.code) {
      state.coupon = COUPON.code;
      state.autoApplied = true;
    }
  } catch (error) {
    /* No URLSearchParams - the page still works, just without auto-apply. */
  }

  renderItem();
  render();
})();
