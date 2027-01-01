# Handoff: putting the new website live

For the developer who deploys it. `README.md` covers working on the pages and
`IMPLEMENTATION.md` why they are built the way they are.

**Where it stands.** The pages are finished as plain HTML, CSS and JavaScript.
They sell nothing by themselves: checkout, accounts and licenses stay on the
WordPress site with Easy Digital Downloads (EDD) at yaycommerce.com. What is
left is to connect the two and to fill in the addresses listed below.

## 1. Two builds

```bash
node build.mjs          # the preview, in docs/
node build.mjs --live   # the live site, in live/
```

Node 18 or newer, no packages to install.

| | `docs/` (preview) | `live/` |
|---|---|---|
| For | looking at the design | yaycommerce.com |
| Checkout, thank-you page, account | samples with made-up orders | left out; buttons go to the real store |
| Addresses | `shop.html` | `/shop/` |
| Search engines | kept out (`noindex`) | let in, with canonical and share tags |
| In git | yes | no, build it when you deploy |

**Never host `docs/` on the real domain.** Its checkout looks real and takes no
payment.

The live build fails until everything in `src/site.json` is filled in, and
prints what is missing. It writes the pages even then, so you can look at them.

## 2. Fill in `src/site.json`

| Key | What to put there |
|---|---|
| `url`, `paths` | The domain and the address of each page. The product pages have the addresses they have today, so existing links and search results keep working. Check that `/shop/`, `/all-access/` and `/docs/` are free on the WordPress site, or change them here |
| `store.buy` | The EDD link of each plan. `annual` and `lifetime` each hold three links in the order of the page: single site, 5 sites, unlimited sites. All Access has one of each |
| `store.login`, `store.cart` | Filled in with the current login and checkout pages. Check them |
| `store.supportEmail` | The address behind "Email us" on Support |
| `store.liveChat` | The link that opens the live chat |
| `forms.contact` | Where the contact form is sent (see below) |
| `forms.newsletter` | Where the footer's sign-up form is sent. Its one field is called `email`; most mail services give a form address |
| `tagManager` | Optional: the Google Tag Manager ID of the current site. It is what loads the site's analytics |

An EDD link for one plan looks like this, with the numbers from Downloads in
the WordPress admin:

```
https://yaycommerce.com/checkout/?edd_action=add_to_cart&download_id=DOWNLOAD_ID&edd_options[price_id]=PRICE_ID
```

(EDD documents it under "Creating custom add to cart links".) A sale code from
`src/sale.json` is added to these links by itself as `&discount=CODE`. The same
code has to exist in EDD.

**Contact form.** It posts `name`, `email` and `message` as form data and shows
its confirmation on any 2xx answer, an error otherwise. If the address is on
another domain, that domain has to allow it (CORS). Give it spam protection;
the form has none.

## 3. Put it beside WordPress

How the pages join the WordPress site is still to be decided. Two ways:

**A. Files in front of WordPress (suggested).** Copy the contents of `live/`
into the web root of the WordPress site. The server hands out a file where there
is one and leaves every other address (blog, checkout, login, other product
pages) to WordPress. Nothing in WordPress has to change, and deleting the
files brings the old pages back.

- Try it on a staging copy first. None of this has been run on your server.
- The home page needs `index.html` before `index.php`: `DirectoryIndex
  index.html index.php` on Apache, `index index.html index.php;` with
  `try_files $uri $uri/ /index.php?$args;` on nginx.
- WordPress pages with the same address (Home, Support, Contact, YayPricing,
  YayBoost, YayCheckout) are hidden while the files are there. Editing them has no effect.
- Every visitor sees "Log in" and an empty cart: the pages do not know who is
  signed in.
- File names stay the same between versions. Purge the CDN after each upload.

**B. WordPress page templates.** Move each page's `<main>` into a template of the
theme, the partials into its header and footer, and load the same CSS and JS.
More work, but the header can then show the signed-in customer and the cart,
and the pages stay editable from the admin.

## 4. Before it goes live, most important first

| | What | Who |
|---|---|---|
| 1 | Products, plans and **prices in EDD must match the pages** (table below). All Access was not found for sale on the current site, so it probably has to be created: $299 a year, $999 lifetime, up to 25 sites | Store admin |
| 2 | Buy links, support email, live chat and form addresses in `src/site.json` | Developer, with the store admin |
| 3 | Decide between A and B above | Developer and owner |
| 4 | Buy one plan of each product end to end on staging: plan, price, receipt, license, download | Developer |
| 5 | Run `npm test`. The last full run was before the changes of December 30, 2026 | Developer |
| 6 | Open the pages in Safari on an iPhone. They have only been seen in Chromium | Developer |
| 7 | The five policies (refund, license, support, terms, privacy) are drafts rewritten from the current site, each with a "Draft for review" badge. Read them, take the badge out and set the date. The license terms are a new address, `/license-terms/`. They and the All Access page say that an upgrade to All Access costs only the price difference, so the store needs those upgrade paths | Owner |
| 8 | YayMatik and YayCheckout have no page on docs.yaycommerce.com yet, so the Docs page leaves them out | Owner |
| 9 | Four pictures load from the current site's `wp-content/uploads` (three on Support, one on Contact). They keep working as long as WordPress stays; otherwise copy them to `src/assets/img` | Developer |
| 10 | Ask the search engines to read the three new pages (Shop, All Access, Docs): the sitemap WordPress makes does not know them | Developer |

### Prices on the pages

| Plugin | From, per year | | Plugin | From, per year |
|---|---|---|---|---|
| YayMail | $99 | | YayBoost | $99 |
| YayMail Addons | $39 | | YayMatik | $59 |
| YaySMTP | $49 | | YayCheckout | $99 |
| YayCurrency | $99 | | YaySwatches | $99 |
| YayPricing | $99 | | YayExtra | $99 |
| Yay Wholesale B2B | $99 | | YayReviews | $99 |

YayPricing, YayBoost, YayMail, YayCheckout, YaySwatches, YayExtra, YayCurrency, YayReviews and Yay Wholesale B2B,
every plan: $99, $199 and $499 a year, or $299, $499 and $999 once (single site, 5 sites, unlimited sites).

YayMatik, YayMagic and Yay Bulk Order, every plan: $59, $139 and $399 a year, or $199, $399 and $799 once.
YaySMTP, every plan: $49, $99 and $299 a year, or $99, $299 and $599 once.
These stand on their buy boxes (`data-pricing`), not in `product.js`.

A price is typed where it is shown. After a change, search `src/` for the old
figure: the Shop, the product page and its script (`PRICING` in `product.js`), the
All Access comparison and the related cards can all hold it.

## 5. After it is live

- **A new version:** edit `src/`, run `node build.mjs` and `node build.mjs --live`,
  upload `live/`, purge the CDN.
- **A sale:** fill in `src/sale.json`, create the same code in EDD, build and
  upload. The bar goes away by itself on the end date.
- **The free version on a product page:** nothing on these pages mentions it, and
  every button leads to Pro. `"free": true` at the top of `yaypricing.html` or
  `yayboost.html` brings back the links to wordpress.org there. On a WordPress page
  where an EDD shortcode draws the buy box, the link under the buy button is the
  shortcode's: switch it off there as well.
- **Ratings and install counts** are typed in as wordpress.org showed them on
  December 29, 2026. Look them over now and then.
- **To go back:** with way A, delete the uploaded files.
