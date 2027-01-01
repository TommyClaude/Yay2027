/* ===========================================================================
   YayCommerce - Order confirmation

   The order that checkout has just taken, and copy-to-clipboard for the
   licence key. The button confirms in place, so
   there is no doubt about whether the copy worked, and a status line says
   the same to a screen reader (a changed button label is not announced).
   ======================================================================== */

(function () {
  "use strict";

  /* checkout.js leaves the order in the tab's own storage. Without one (the
     page opened by its address) the sample order in the page stays. */
  function showOrder() {
    var order = null;
    try { order = JSON.parse(sessionStorage.getItem("yay-order")); } catch (error) { /* no order */ }
    if (!order || typeof order.price !== "number" || !/^[a-z0-9-]+$/.test(order.id)) return;

    var put = function (name, text) { document.querySelector("[data-order-" + name + "]").textContent = text; };
    var money = function (n) { return "$" + n.toFixed(2); };
    var day = function (date) { return date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }); };

    var today = new Date();
    var renewal = new Date(today);
    renewal.setFullYear(today.getFullYear() + 1);
    var saving = order.price * (order.rate || 0);
    var bundle = order.id === "all-access";

    if (order.first) put("first", order.first);
    put("when", day(today) + ", paid " + (order.pay === "paypal" ? "with PayPal" : "by card"));
    put("terms", order.sites + ", " + (order.period === "lifetime" ? "yours for life" : "renews on " + day(renewal)));
    put("line", order.name + ", " + order.sites);
    put("price", money(order.price));
    put("saving", "\u2212" + money(saving));
    put("total", money(order.price - saving));
    document.querySelector("[data-order-discount]").hidden = !saving;
    document.getElementById("order-name").textContent = order.name;

    var icon = document.querySelector("[data-order-icon]");
    icon.className = "order__icon " + (bundle ? "order__icon--bundle" : "plugin-" + (/^yaymail-addon-/.test(order.id) ? "yaymail-addons" : order.id));
    if (bundle) icon.appendChild(document.querySelector("[data-bundle-star]").content.cloneNode(true));

    var licence = document.querySelector("[data-licence-key]");
    var letters = bundle ? "YAYA" : order.id.slice(0, 4).toUpperCase();
    licence.textContent = letters + licence.textContent.trim().slice(4);
  }

  showOrder();

  var button = document.querySelector("[data-copy-licence]");
  var key = document.querySelector("[data-licence-key]");
  if (!button || !key) return;

  var status = document.querySelector("[data-copy-status]");
  var idle = button.textContent;
  var timer;

  // The tick is decoration: the word carries the meaning.
  function confirm(label, tick, message) {
    button.textContent = "";
    // One wrapper, so the button's flex gap does not open between the two.
    var text = document.createElement("span");
    text.textContent = label;
    if (tick) {
      var mark = document.createElement("span");
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = " ✓";
      text.appendChild(mark);
    }
    button.appendChild(text);
    if (status) status.textContent = message;
    clearTimeout(timer);
    timer = setTimeout(reset, 2000);
  }

  function reset() {
    clearTimeout(timer);
    button.textContent = idle;
    if (status) status.textContent = "";
  }

  function copied() {
    confirm("Copied", true, "License key copied to the clipboard.");
  }

  // No clipboard access (an old browser, a page not served over https, a
  // refused permission): select the key and try the old command; if that
  // fails too the key stays selected, one keystroke or one tap from copied.
  function fallback() {
    var selection = window.getSelection();
    var range = document.createRange();
    range.selectNodeContents(key);
    selection.removeAllRanges();
    selection.addRange(range);

    var done = false;
    try { done = document.execCommand("copy"); } catch (error) { done = false; }

    if (done) {
      selection.removeAllRanges();
      copied();
    } else {
      confirm("Key selected", false, "The license key is selected. Copy it from your keyboard or the menu.");
    }
  }

  button.addEventListener("click", function () {
    var text = key.textContent.trim();

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(copied, fallback);
      return;
    }

    fallback();
  });

  // A page brought back by the Back button must not still say "Copied".
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) reset();
  });
})();
