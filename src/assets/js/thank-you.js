/* ===========================================================================
   YayCommerce - Order confirmation

   Copy-to-clipboard for the licence key. The button confirms in place, so
   there is no doubt about whether the copy worked, and a status line says
   the same to a screen reader (a changed button label is not announced).
   ======================================================================== */

(function () {
  "use strict";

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
