/* ===========================================================================
   YayCommerce - Contact form

   Three jobs: assemble the contact address in script, so it is not sitting in
   the markup for address harvesters to scrape; check the one required field
   and say what is wrong next to it; and swap the form for a confirmation once
   the message is sent, moving focus with it so a keyboard or a screen reader
   is not left on a button that no longer exists.
   ======================================================================== */

(function () {
  "use strict";

  /* Address ------------------------------------------------------------- */

  document.querySelectorAll("[data-contact-email]").forEach(function (link) {
    var address = [link.getAttribute("data-contact-email") || "hi", "yaycommerce.com"].join("@");
    link.textContent = address;
    link.setAttribute("href", ["mail", "to:", address].join(""));
  });

  /* Form ---------------------------------------------------------------- */

  var form = document.querySelector("[data-contact-form]");
  var sent = document.querySelector("[data-contact-sent]");
  if (!form || !sent) return;

  var email = form.querySelector("[name='email']");
  var note = email && document.getElementById(email.id + "-error");

  /* What is wrong with the address, or "" when it will do. The browser's own
     test passes "a@b"; an address a reply can reach has a dot after the @. */
  function emailProblem() {
    var value = email.value.trim();
    if (!value) return "Enter your email address so we can reply.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return "That doesn't look like an email address. Check it for typos, for example you@store.com.";
    return "";
  }

  function showError(message) {
    note.textContent = message;
    note.hidden = false;
    email.setAttribute("aria-invalid", "true");
    email.setAttribute("aria-describedby", note.id);
  }

  function clearError() {
    note.hidden = true;
    note.textContent = "";
    email.removeAttribute("aria-invalid");
    email.removeAttribute("aria-describedby");
  }

  if (email && note) {
    /* With script running the message above replaces the browser's bubble,
       which a phone shows for a moment and then takes away. */
    form.noValidate = true;

    /* The complaint goes as soon as the field is touched again; it comes back
       only if the next attempt to send finds it still wrong. */
    email.addEventListener("input", function () {
      if (email.hasAttribute("aria-invalid")) clearError();
    });
  }

  /* The confirmation takes the form's place, and with it the focus: the button
     that had it is gone. That also brings the card into view on a phone,
     where the form was taller than the screen and the card is short. */
  function showSent() {
    form.hidden = true;
    sent.hidden = false;

    var title = sent.querySelector("[tabindex='-1']");
    if (title) title.focus();
  }

  /* On the live site the build gives the form its address. The preview has no
     server behind it and goes straight to the confirmation. */
  var button = form.querySelector("[type='submit']");
  var failed = form.querySelector("[data-contact-failed]");

  function send(address) {
    failed.hidden = true;
    button.disabled = true;

    fetch(address, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } })
      .then(function (response) {
        if (!response.ok) throw new Error(response.status);
        showSent();
      })
      .catch(function () { failed.hidden = false; })
      .then(function () { button.disabled = false; });
  }

  function showForm() {
    sent.hidden = true;
    form.hidden = false;
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();

    if (email && note) {
      var problem = emailProblem();
      if (problem) {
        showError(problem);
        /* Focus goes to the field: the keyboard opens on it, and a screen
           reader reads the field with the message that describes it. */
        email.focus();
        return;
      }
      clearError();
    }

    var address = form.getAttribute("action");
    if (address) send(address);
    else showSent();
  });

  var again = document.querySelector("[data-contact-again]");
  if (again) {
    again.addEventListener("click", function () {
      form.reset();
      if (email && note) clearError();
      showForm();
      var first = form.querySelector("input, textarea");
      if (first) first.focus();
    });
  }

  /* A page brought back by the Back button returns as it was left. A sent
     confirmation whose message is long gone would read as if the form had
     just been sent again, so the page comes back with an empty form. */
  window.addEventListener("pageshow", function (e) {
    if (!e.persisted || sent.hidden) return;
    form.reset();
    if (email && note) clearError();
    showForm();
  });
})();
