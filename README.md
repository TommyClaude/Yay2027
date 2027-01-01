# YayCommerce website

Marketing and account site for the YayCommerce WooCommerce plugin suite:
fifteen pages, built as plain static HTML, CSS and JavaScript.

**Live:** https://tommyclaude.github.io/Yay2027/

| | |
|---|---|
| [Home](https://tommyclaude.github.io/Yay2027/) | Hero, all fourteen plugins by goal, plugins at work, All Access, customers |
| [Shop](https://tommyclaude.github.io/Yay2027/shop.html) | All 14 plugins with search, category tabs and sort |
| [YayPricing](https://tommyclaude.github.io/Yay2027/yaypricing.html) | Product page: gallery, buy box, features, customer quotes, FAQ; the changelog opens from the version |
| [YayBoost](https://tommyclaude.github.io/Yay2027/yayboost.html) | Product page: gallery, buy box, features, FAQ; the changelog opens from the version |
| [YayMail](https://tommyclaude.github.io/Yay2027/yaymail.html) | Product page: gallery, buy box, features, FAQ; the changelog opens from the version |
| [YayCheckout](https://tommyclaude.github.io/Yay2027/yaycheckout.html) | Product page: gallery, buy box, features, FAQ; the changelog opens from the version |
| [YayMatik](https://tommyclaude.github.io/Yay2027/yaymatik.html) | Product page: gallery, buy box, features, FAQ; the changelog opens from the version |
| [YaySwatches](https://tommyclaude.github.io/Yay2027/yayswatches.html) | Product page: gallery, buy box, features, customer quotes, FAQ; the changelog opens from the version |
| [Yay Bulk Order](https://tommyclaude.github.io/Yay2027/yay-bulk-order.html) | Product page: gallery, buy box, features, customer quotes, FAQ; the changelog opens from the version |
| [YayMagic](https://tommyclaude.github.io/Yay2027/yaymagic.html) | Product page: gallery, buy box, features, customer quotes, FAQ |
| [YayExtra](https://tommyclaude.github.io/Yay2027/yayextra.html) | Product page: gallery, buy box, features, customer quotes, FAQ; the changelog opens from the version |
| [YayCurrency](https://tommyclaude.github.io/Yay2027/yaycurrency.html) | Product page: gallery, buy box, features, customer quotes, FAQ; the changelog opens from the version |
| [YayReviews](https://tommyclaude.github.io/Yay2027/yayreviews.html) | Product page: gallery, buy box, features, customer quotes, FAQ; the changelog opens from the version |
| [Yay Wholesale B2B](https://tommyclaude.github.io/Yay2027/yaywholesale.html) | Product page: gallery, buy box, features, customer quotes, FAQ; the changelog opens from the version |
| [YaySMTP](https://tommyclaude.github.io/Yay2027/yaysmtp.html) | Product page: gallery, buy box, features, customer quotes, FAQ; the changelog opens from the version |
| [YayMail Addons](https://tommyclaude.github.io/Yay2027/yaymail-addons.html) | List of 85 addons: search, categories, how it works, FAQ, All Access |
| [Addon for WooCommerce Subscriptions](https://tommyclaude.github.io/Yay2027/yaymail-addon-woocommerce-subscriptions.html) | Addon page: gallery, buy box, features, FAQ |
| [Addon for Dokan](https://tommyclaude.github.io/Yay2027/yaymail-addon-dokan.html) | Addon page: gallery, buy box, features, FAQ |
| [Conditional Logic](https://tommyclaude.github.io/Yay2027/yaymail-addon-conditional-logic.html) | Addon page: gallery, buy box, features, FAQ |
| [All Access](https://tommyclaude.github.io/Yay2027/all-access.html) | Bundle: contents, annual vs lifetime |
| [Checkout](https://tommyclaude.github.io/Yay2027/checkout.html) | Order bump, coupons, card / PayPal |
| [Thank you](https://tommyclaude.github.io/Yay2027/thank-you.html) | Order, licence key, setup steps |
| [My account](https://tommyclaude.github.io/Yay2027/account.html) | Dashboard, purchases, downloads, licences, profile |
| [Docs](https://tommyclaude.github.io/Yay2027/docs.html) · [Support](https://tommyclaude.github.io/Yay2027/support.html) · [Contact](https://tommyclaude.github.io/Yay2027/contact.html) · [Privacy policy](https://tommyclaude.github.io/Yay2027/privacy.html) | |

## Working on it

```bash
node build.mjs      # rebuild docs/ from src/ (Node 18+, no dependencies; the checks need Node 20+)
```

`docs/` is a preview with a sample checkout and account. To put the site on
yaycommerce.com, follow **[HANDOFF.md](HANDOFF.md)**: it covers the live build
(`node build.mjs --live`), the store links and what is still open.

Edit `src/`, never `docs/`: the latter is generated, and GitHub Pages serves it
straight from `main`, so pushing a rebuild publishes the site.

```
src/pages/        one file per page: front matter + the <main> content
src/partials/     shared chrome: head, promo bar, header, footer
src/blocks/       parts of product pages made by the landing page tool (never edited here)
src/icons/        one file per icon, placed with <icon name="..." size="18">
src/assets/       css, js, images
src/site.json     the live site: page addresses, store links, forms
build.mjs         stamps the chrome around each page and writes the icons inline
docs/             generated output (published)
tests/            browser checks and a visual regression script
```

Layout is desktop-first. A page sheet (`shop.css`) describes the page as
designed, at 1280px and up. What adapts it down to 320px is kept apart and
loaded after it: `responsive.css` for everything the pages share, then the
page's own `shop.responsive.css`. The steps are at 1180, 1024
(where the nav becomes a drawer), 860 and 620px, with smaller adjustments
just under the design width and on small phones.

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
npm test                           # rebuilds, then runs every check in headless Chromium
node tests/run.mjs shop account    # only those pages' checks (tests/pages/<page>.test.mjs)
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
