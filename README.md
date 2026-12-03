# YayCommerce website

Marketing and account site for the YayCommerce WooCommerce plugin suite:
ten pages, built as plain static HTML, CSS and JavaScript.

**Live:** https://tommyclaude.github.io/Yay2027/

| | |
|---|---|
| [Home](https://tommyclaude.github.io/Yay2027/) | Hero, catalogue, All Access, case studies, testimonials, blog |
| [Shop](https://tommyclaude.github.io/Yay2027/shop.html) | All 10 plugins with search, category tabs and sort |
| [YayPricing](https://tommyclaude.github.io/Yay2027/yaypricing.html) | Product page: gallery, buy box, reviews, changelog, FAQ |
| [All Access](https://tommyclaude.github.io/Yay2027/all-access.html) | Bundle: contents, annual vs lifetime, comparison |
| [Checkout](https://tommyclaude.github.io/Yay2027/checkout.html) | Order bump, coupons, card / PayPal |
| [Thank you](https://tommyclaude.github.io/Yay2027/thank-you.html) | Order, licence key, setup steps |
| [My account](https://tommyclaude.github.io/Yay2027/account.html) | Dashboard, purchases, downloads, licences, profile |
| [Docs](https://tommyclaude.github.io/Yay2027/docs.html) · [Support](https://tommyclaude.github.io/Yay2027/support.html) · [Contact](https://tommyclaude.github.io/Yay2027/contact.html) | |

## Working on it

```bash
node build.mjs      # rebuild docs/ from src/ (Node 18+, no dependencies; the checks need Node 20+)
```

Edit `src/`, never `docs/`: the latter is generated, and GitHub Pages serves it
straight from `main`, so pushing a rebuild publishes the site.

```
src/pages/        one file per page: front matter + the <main> content
src/partials/     shared chrome: head, promo bar, header, footer
src/icons/        one file per icon, placed with <icon name="..." size="18">
src/assets/       css, js, images
build.mjs         stamps the chrome around each page and writes the icons inline
docs/             generated output (published)
tests/            browser checks and a visual regression script
```

Layout is desktop-first: the page sheets describe the 1280px design, and
`src/assets/css/responsive.css`, loaded last, adapts it down to 320px in steps
at 1180, 1024 (where the nav becomes a drawer), 860 and 620, with smaller
adjustments just under the design width and on small phones. A few Home
components additionally adapt to the width of their own column.

Icons are a single soft line set. To restyle one everywhere, edit its file in
`src/icons`; `src/icons/README.md` describes the style and where each drawing
comes from.

To preview locally, serve the folder rather than opening the files directly:

```bash
npx http-server docs -p 8080
```

## Checking a change

```bash
npm install                        # once: Playwright, the only dev dependency
npx playwright install chromium    # once: the browser it drives
npm test                           # rebuilds, then runs tests/site.test.mjs in headless Chromium
CHECKS='drawer' node tests/site.test.mjs   # only the checks whose title matches
```

For a change to shared CSS, capture every page before and after and compare:

```bash
node tests/visual.mjs snap /tmp/before
# ...edit, node build.mjs...
node tests/visual.mjs snap /tmp/after
node tests/visual.mjs diff /tmp/before /tmp/after
```

## Notes

`IMPLEMENTATION.md` covers what was built and why: the design decisions carried
over from the design session, where this departs from the prototypes, how the
layout behaves below the design width, and the known limits.
