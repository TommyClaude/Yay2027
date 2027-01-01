# YayCommerce - implementation notes

The YayCommerce design prototypes are built out as a plain static site.

```
src/            source
  pages/        one file per page: front matter + <main> content
  partials/     shared chrome (head, promo bar, header, footer)
  icons/        one file per icon, written inline by the build
  assets/       css, js, images, copied to the output as-is
build.mjs       stamps the chrome around each page
docs/           the preview: plain HTML/CSS/JS, served by GitHub Pages
live/           the live site, made by `node build.mjs --live` (not in git);
                src/site.json connects it to the store, see HANDOFF.md
tests/          browser checks (a shared suite and one file per page) and a
                visual regression script
```

Build with `node build.mjs` (Node 18+, no dependencies, no install step).

---

## What was decided

The prototypes carry a Tweaks panel with several themes, three design styles and
a light/dark footer. Version 3.2, the configuration the design session finished
on, is baked in, and the alternatives are gone:

| Setting | Value |
|---|---|
| Accent | `yellow-blue`: brand yellow `#ffc421` for actions, WordPress blue `#3858e9` for links, focus and selection |
| Design style | `elevated`: white cards, 10px radii, soft drop shadows |
| Footer | light |
| Header | logged in, promo bar on, plugin-grouped mega menu |
| Catalogue | 6 featured plugins in a 3-across grid |

Dropping the variants is what turns the prototype's attribute-selector overrides
(`[style*="border: 1px solid rgb(221, 221, 221)"]`…) into ordinary classes. The
elevated/yellow values were resolved by hand and written straight into the
tokens in `src/assets/css/base.css`, so nothing is computed at runtime.

One rule of that style is easy to miss and matters everywhere: inside a lifted
card the prototype drops every fill one step (white to `#f6f7f7`, `#f6f7f7` to
`#f0f0f1`) and fades every divider to `#f6f7f7`. Home follows it throughout.

## Pages

| Page | File | Notes |
|---|---|---|
| Home | `index.html` | Hero, all fourteen plugins by goal, three plugins at work, All Access, why stores stay, customers |
| Shop | `shop.html` | Search, category tabs and sort over the 14 cards in the HTML; the view lives in the address (`?cat=`, `q=`, `sort=`) |
| Product | `yaypricing.html` | Gallery, buy box, purchase bar; from the opening to the closing panel the blocks of the landing page tool (`<blocks name="yaypricing">`, as on YayBoost: change them there); the changelog is a dialog (`#changelog`) |
| Product | `yayboost.html` | From the opening to the closing panel it is made of the blocks of the landing page tool (`<blocks name="yayboost">`, files in `src/blocks/` written by `features/site.js` of Plugin-Screenshots: change them there), the same ones that are pasted into the WordPress editor. The same pattern with the plugin's own facts: 18 features, goals to start from, feature pictures from `Plugin-Screenshots`, no reviews or case study until there are real ones |
| Product | `yaymail.html` | Made of the blocks of the landing page tool like `yayboost.html` (`<blocks name="yaymail">`). The same pattern: 20 feature pictures from `Plugin-Screenshots`, the emails it covers in place of goals. Conditional logic and other plugins' emails are paid addons and only named in the FAQ |
| Product | `yaycheckout.html` | Made of the landing page tool's blocks like `yayboost.html` (`<blocks name="yaycheckout">`). The same pattern: features in four stages, the ten templates by kind; no ratings or install counts until there are real ones |
| Product | `yaymatik.html` | Made of blocks like YayBoost (`<blocks name="yaymatik">`): 23 features, the plugin's own templates by goal, screenshots of the real plugin (1.0.0, on a demo store). Its prices stand on the buy box (`data-pricing`), because they differ from the ones in `product.js` |
| Product | `yaymagic.html` | Made of blocks like YayBoost (`<blocks name="yaymagic">`): 19 features. Prices on the buy box (`data-pricing`), as on YayMatik. No version and no changelog: the releases of the paid edition are not published |
| Product | `yay-bulk-order.html` | Made of blocks like YayBoost (`<blocks name="yay-bulk-order">`): 20 features, screenshots of the real plugin (1.0.3, on a demo store). Prices on the buy box (`data-pricing`), as on YayMatik |
| Addons | `yaymail-addons.html` | The list of YayMail's addons. Cards, tabs and counts come from `src/addons.json` through `src/addons.mjs`. Uses the Shop's styles and `shop.js` (`data-noun`, `data-limit`: 24 cards until someone searches, filters or asks for all) |
| Addon | `yaymail-addon-<id>.html` | One per addon of `src/addons.json`, 85 in all. The page file holds only what that addon says (front matter, `addon`); `src/addons.mjs` makes the frame, `src/addons.json` has names, prices, logo and address, `<blocks>` the middle. Three are made by hand (`features/yaymail-addons-pictures.py` in Plugin-Screenshots), 82 from `features/addons/*.py` by `features/yaymail-addons-more.py`, which writes the page file here too: change them there. The live build takes each page's address from `live` and its store links from `buy` in `addons.json`. A few addons sell a plan for 3 sites instead of 5 (`"sites": 3`). Checked by `tests/pages/yaymail-addon-pages.test.mjs`, four pages at a time |
| All Access | `all-access.html` | The license, bundle contents, annual vs lifetime, FAQ |
| Checkout | `checkout.html` | One form in three numbered cards, order bump, coupons, PayPal / card; checked before it goes through. The cart holds the plan named in the address (`?item=yayboost&plan=1&period=lifetime`) |
| Thank you | `thank-you.html` | The order checkout has just taken (or a sample), licence key with Copy, three setup steps |
| My account | `account.html` | Dashboard · Purchases (+ order detail) · Downloads · Licenses · Profile, each with an address (`#licenses`, `#order-YC-10482`) |
| Docs | `docs.html` | Search across plugins with hidden keywords behind the popular chips; the query lives in the address (`?q=`) |
| Support | `support.html` | Email / live chat / Messenger. No script of its own |
| Contact | `contact.html` | Ideas and partnerships only; product help routes to Support. The email field is checked |
| Privacy policy | `privacy.html` | A draft for the owner to check: it carries a "Draft for review" badge until the date and the open facts are settled |

Each page was measured against its prototype word by word and box by box at
1280, 1440 and 1920px, in its opening state and in every other state it has
(each tab, search result, sort order, plan and tier, order, licence panel,
dialog, sent form): text position, type and colour are the prototype's, and
what still differs is listed under "Deliberate differences" below.

Every page is reachable from every other, and the funnel clicks through end to
end: Home → Shop → Product → Checkout → Thank you.

## Behaviour

`site.js` loads everywhere (skip link, header menus, mobile drawer, sale
countdown while a sale is on, FAQ accordion, campaign coupon, sample links); each page adds at
most one more file. Interactive state is written in the markup first and
adjusted by script, so the catalogue, reviews and docs are complete with
JavaScript off.

What the pages' own scripts hold to, each in the simplest pattern that is
correct:

- **Every control works from the keyboard and says what it is.** The
  changelog of a product page is a native modal dialog (focus goes in and
  comes back; Escape and a click outside close it); the Shop's tabs, the Docs chips and the plan and tier choices state their
  selection; "Manage sites" names the panel it opens.
- **What changes is announced.** A result count after a filter or search, the
  price a plan or tier leads to, a change to the order or a refused coupon,
  "License key copied": each goes through a status region.
- **Forms are checked before they act.** Checkout and Contact say what is
  wrong under the field (tied to it, and not by colour alone), move focus to
  the first such field, and clear the message as it is corrected. Card
  number, expiry and CVC format themselves and ask for the number pad;
  fields carry `autocomplete`. In the preview neither
  form has a server behind it: Pay leads to the thank-you page and Contact
  shows its confirmation. On the live site Contact posts to the address in
  `src/site.json` and says so when the message did not get through.
- **The address restores the view.** Shop and Docs write their filter and
  query to it; My account gives every view and every order an address and
  makes each move a history entry; `#changelog` opens a product page's changelog. A
  reload, a shared link and the Back button land where the visitor was, and
  a page restored from the Back cache is put back in a clean state.
- **A link whose destination does not exist yet (`href="#"`) goes nowhere**
  instead of jumping to the top of the page.
- **Without script each page still reads.** Controls that only script can
  work are left out and what they would have revealed is laid out: all fourteen
  plugins, all ten docs cards, every My account view and order, the
  FAQ answers. A page script that fails to load drops the page to the same
  layout.
- **Reduced motion and forced colours** are honoured on every page: chosen
  tabs, tiers and toggles are drawn, not only filled.

How the header behaves depends on the device, not just the width:

| | Plugins menu | Account menu |
|---|---|---|
| Mouse or trackpad | opens on hover and on keyboard focus; closes 200ms after the pointer leaves, when focus moves on, and on Escape (which hands focus back to its link if focus was inside) | the same; its button also toggles on Enter, Space and a click made by assistive technology |
| Touch, wide screen (a tablet held sideways) | opens and closes on tap; a tap elsewhere closes it | the same |
| Drawer (1024px and below) | an accordion row inside the drawer | its links are simply part of the list |

Only one of the two menus is open at a time.

The drawer is a dialog while it is open: focus moves into it, Tab stays inside
it, the rest of the page is inert, and Escape, the ✕ and the dimmed page all
close it and hand focus back to the menu button. Closed, it is hidden outright
rather than only parked off-screen, so its links are out of the tab order and
its shadow does not lie along the edge of the page.

The skip link moves focus to the content itself rather than following
`#main`: My account reads the address to choose its view, and a changed hash
would send a keyboard user back to the dashboard.

**Without script.** Every page starts with `class="no-js"` on its root; one
line in the head lifts it before the first paint, and it comes back if
`site.js` fails to load. While it is there the header does not depend on
script: in the bar the two menus open on hover and on focus, and at 1024px and
below, where nothing could open a drawer, the pages and the account links are
laid out as two rows of plain links under the bar.

**Forced colours** (Windows High Contrast): the menu button's bars, button
edges, button focus outlines and the drawer's edge are all drawn, where fills
and shadows alone would vanish.

Details carried over from the design conversation, since they are decisions
rather than styling:

- **One subscription per order.** EDD Recurring can't take two subscriptions in
  one checkout, so the cart holds a single line and the All Access bump *swaps*
  it rather than adding to it.
- **Coupons stay behind a link, and the campaign link applies its own.** An
  open, empty coupon field sends people off to hunt for codes. During a sale
  "Get the deal" in the promo bar links to All Access with the sale's code
  (`all-access.html?coupon=SUNNY30`); `site.js`
  remembers a well-formed code for as long as the tab is open and adds it to
  every checkout link the visitor meets, so a detour through another plugin
  does not lose the offer; checkout applies it on arrival, and it is forgotten
  on the thank-you page.
- **The payment tab's border never changes width.** The heavier ring is an
  inset shadow, so switching methods doesn't nudge the layout, and the selected
  tab carries a tick, not just a colour.
- **No refund reminder on the thank-you page.** The guarantee's job is before
  the purchase; afterwards it only makes the exit prominent.
- **The email address on Contact is assembled in script**, not sitting in the
  markup for harvesters.
- **The auto-renewal line next to the pay button stays.** It is a disclosure
  requirement, which is why it is quiet rather than absent.
- **Plain hyphens, never em dashes**, in everything a visitor or a reader of
  the source can see, on all ten pages. This is also what the prototypes
  write: they contain no em dash. In running copy the hyphen is tied to the
  word before it, so a line never starts with one.

## Deliberate differences from the prototypes

1. **Static cards don't react to hover.** The prototype's catch-all selectors
   gave a hover shadow to any bordered box, including ones that aren't
   clickable; the design conversation repeatedly asked for the opposite. Only
   cards that are links react, and softly: over .15s the whole card takes a
   faint warm tint (`--hover-tint`) and a slightly wider shadow (`--sh-lift`).
   No blue, no heavy shadow, and the card does not move. On Home's three picture cards the picture also grows by 2% inside
   its frame, unless the visitor asks for reduced motion. For the same reason
   the text links with an arrow hover like text links.
2. **The header shadow is on every page.** The prototype had it everywhere
   except Home, which was an oversight in a shared component.
3. **The header is Home's on every page.** The prototypes were drawn at
   different times and four of them (Shop, Docs, Support, Contact) still carry
   an earlier header, whose account chip has no chevron because it did not yet
   open a menu; Home's is the one the owner signed off, so it is used
   throughout. Log out has the door-and-arrow icon in its menu on every page:
   the request was for the header menu to use the same icons as the My account
   sidebar, and the Home prototype alone kept a back-chevron.
4. **The pictures of a store are drawings.** The hero and the panels on Home
   are images with a description, not interfaces: nothing in them takes the
   pointer.
5. **Semantics and labels.** Tier and tab controls are real `<button>`s, forms
   have labels, menus carry `aria-*` and can be reached by keyboard, and a skip
   link is the first Tab stop. The prototypes used click handlers on divs.
6. **Light DOM cleanup.** `<dl>` for spec and totals lists, `<table>` for the
   purchases table, headings in order.
7. **Two corner radii are held consistent** where the prototypes contradict
   themselves. The account chip is a 2px hover target on Home, the product page,
   All Access and My account, but 4px on Shop, Docs, Support and Contact; this
   build uses 2px everywhere the chip opens a menu, and 4px on the checkout and
   thank-you headers where it is a plain link. The Profile panel on My account
   is a design-system card at 4px while every other panel on that page is a
   hand-styled 10px card; all panels are 10px here.
8. **A header menu waits 200ms before it closes.** In the prototype it closes
   the instant the pointer leaves the trigger, and the straight line from
   "Plugins" to the far column of its panel leaves the trigger on the way, so
   the menu shut before the pointer arrived. Nothing at rest or on hover looks
   different.
9. **Focus rings on dark and yellow.** The design system's blue ring is 2.8:1
   on the dark promo bar; there it is white, and the skip link carries a white
   edge inside its ring.
10. **Blog thumbnails and portraits are `<img>` elements**, loaded as they
    are scrolled to and with their space reserved, where the prototype paints
    them as backgrounds. A background is snapped to whole pixels and an image
    is not, so a thumbnail can sit half a pixel from the design's. Nothing
    shows at normal size; text and boxes are identical.
11. **The icons are redrawn as one soft line set**, at the owner's request
    ("the icons need to be softer, for example the ones in the My account
    menu"). The prototypes mix two families: solid, square-cornered Material
    glyphs in the account menu and sidebar, and thin WordPress outlines with
    mitred corners everywhere else. Here every icon is a line drawing with
    round caps and joins and eased corners, about 1.1 to 1.5px thick on screen;
    rating stars keep their solid fill and get rounded points, and the
    "verified" seal is a solid scalloped badge. Each icon takes exactly the
    box, position and colour the design gave it, so nothing around an icon
    moves. The checks, the bold ticks in lists and the four social logos are
    the design's own drawings, unchanged. The icons in the header's account menu
    and the sidebar's Log out are drawn in the text colour, as the design
    renders them.
12. **Forms refuse what cannot be right.** In the prototypes every click on
    Pay or Send goes through, whatever the form holds. Here checkout asks for
    a name and a plausible card (or PayPal) and Contact for an email address;
    the look of a refused field (a message under it, a red edge) is this
    project's, since no such state was drawn. The coupon error stays as
    drawn, a message alone.
13. **The product page is no longer the prototype's.** Its tabs, paginated
    reviews, review form and case study held sample content. YayPricing now
    follows the YayBoost page, with the plugin's real figures and quotes.
14. **Purchase goes straight to checkout.** The prototype holds the click for
    0.9s to show a spinner; here the same ring shows while checkout loads.
15. **Small behaviours the prototypes lack.** A pressed Docs chip keeps its colour and
    releases on a second press; several "Manage sites" panels can be open at
    once (closing the other would move the one just tapped); the Shop's empty
    state prints the search term trimmed; focus follows a control that
    replaces what it sits in.
16. **Links go where their words say.** "Browse plugins" on All Access goes
    to the Shop and "Start live chat" on Docs to Support; the prototypes
    point them at Home or nowhere.
17. **Photographs are `<img>` elements** on Contact and All Access as on
    Home, with their space reserved.
18. **Kept as rendered although they look like accidents** of the
    prototypes' catch-all selectors, until the owner says otherwise: on
    All Access the recommended Lifetime
    card is flat while Annual is lifted, and the "every future plugin" row is
    white with a shadow; on the product page the case-study glow is blue.

## Below the design width

The prototypes were only drawn at 1280px and up, so everything narrower was
decided here rather than ported. It is kept out of the page sheets and loaded
after them, which keeps the desktop rendering identical to what was checked
against the design: `src/assets/css/responsive.css` holds what the pages
share, and each page has its own `<page>.responsive.css`,
loaded last so that a page's rule outranks a shared one of the same weight.

Steps by screen width, each named for what actually breaks there: **1279px**
(just under the drawn width: Home's gutter eases in instead of jumping, and
rows that only just fitted get slack), **1180px** (the 1200px column stops
clearing its gutters), **1024px** (the horizontal nav runs out of room and
becomes a drawer), **860px** (side-by-side layouts stack), **620px** (phone:
one column, smaller type, thumb-sized controls) and **380px** (small phones,
where two tight single lines take a safer form). One guard holds at every
width: when the header bar is short of room its search field narrows (and
goes at 1200px); a nav label never breaks onto two lines.

On phones:

- the promo bar is a single line that keeps the offer (and the countdown during a sale), and
  the whole bar is the link;
- the related plugin cards of a product page become list rows (icon on the left);
- headings are balanced, so where they break does not depend on a few pixels
  of difference between one phone's font and another's;
- section paddings are roughly half the desktop values;
- in the drawer the close button stays pinned to the top, and with the plugin
  list open (several screens long) "Get All Access" is pinned to the foot
  while the list scrolls behind it;
- the header buttons are 44px and stand-alone text links have 44px hit areas
  (on touch tablets too; the area is a pseudo-element, so a link's focus ring
  stays the size of its words); footer rows are 33px and its icons 40px;
- every field on every page has 16px text, so Safari does not zoom the page
  when one takes focus (and leave it zoomed).

On tablets the four groups of plugins on Home go two-up, and the footer puts its four link groups on one row with
the signup across the row beneath.

In running copy the hyphen that stands in for a dash is tied to the word
before it with a no-break space, so it can end a line but never start one,
where it would read as a list bullet.

**All ten pages have had this pass.** What each of the other nine does
below the design width, in its own `<page>.responsive.css`:

- **Shop.** "Not sure which one?" fills the last row of the full list; shop.js
  keeps it last, and gives it a row of its own in a filtered view. The tabs are an edge-to-edge strip that scrolls from 1024px
  down, with the chosen tab brought into view. Cards go two across at 860px
  and become list rows on a phone (icon beside name, rating and price
  beneath). A card too narrow for its foot drops the install count, by its
  own width, so rating and price never wrap. The All Access band's price
  card is a strip on tablets.
- **Product.** On a phone the hero reads screenshots, buy box, notes, copy.
  The buy box's rating, tiers and guarantee take narrow forms by the box's
  own width. The purchase bar has a form for every width (it used to run off
  the screen between 640 and 900px and was missing on phones), holds only
  for keyboard focus, and the page keeps keyboard scrolling clear of it.
  The changelog dialog scrolls inside itself; related plugins are list rows.
- **All Access.** The fourteen plugins stand four, three (1024px) and two
  (700px) across, and the sum takes what the last row leaves. The two plans stay side by side down
  to 701px with their rows aligned (subgrid), then stack. On a phone the icons
  of the hero fall through the card instead of crossing it.
- **Checkout.** One 640px column at 860px and below, the summary after the
  three steps. The payment tabs stay side by side in a compact form, by the
  card's own width. "Secure checkout" stays in the header on a phone
  ("Secure" at 380px and below) and the support offer moves to the end of
  the summary below 700px. Fields are 44px.
- **Thank you.** The download button takes the full row, the licence key is
  one centred line that never breaks, Copy sits under it. From 720px down
  each setup step is a numbered row, without its picture.
- **My account.** At 1024px and below the sidebar is a row of five tabs that
  all fit down to 320px (the old strip scrolled sideways and hid Licenses
  and Profile), with Log out beside the page title. From 780px down orders
  are three-line blocks instead of a sideways-scrolling table; stat tiles
  and the plugins of the dashboard become rows; a licence card keeps name and status on one line with its
  renewal button across the foot; the profile form stacks.
- **Docs.** On a phone the field shows a short placeholder ("Search the
  docs": the sentence of examples cannot fit at 16px), "Popular:" takes its
  own line over two rows of two chips, and the "getting started" tiles go
  two across. The "Can't find what you need?" tile ends the grid: a tile
  three across, a strip of its own two across and after a search.
- **Support.** From 621 to 860px each channel is a row, its picture at the
  side; on a phone the picture lies across the top at 16:9, whole, over a
  full-width button. The status line breaks into two even lines when it
  must, dot before the first word.
- **Contact.** One column at 860px with the form first and the photograph a
  4:3 band beside the three points (16:10 above them on a phone); the number
  cards go two up with the rating and the icon row each on a full row.

Common to all of them: 16px gutters and card padding on a phone, section
paddings about half the desktop values, balanced headings, buttons that sat
in a row as full-width stacks, 44px targets for anything tapped on its own,
and no line that the design drew whole breaking mid-phrase. Each page was
also rendered in a font 6% wider than the one used here, and lines that
would have wrapped on a real phone were given room or a designed break.

## Images

Icons, portraits and marks are served from `src/assets/img/` on every page:
the plugin icons, the testimonial portraits, the blog thumbnails, the
team photograph and the payment marks (`img/pay`, with their licence). A box
shows a plugin's icon by carrying its class (`plugin-yaymail`), so the address
lives in one place. YayMail's icon is an animation; anyone whose device asks
for reduced motion gets its resting frame, on every page.

What still comes from `yaycommerce.com` is the three illustrations on Support
and the photograph on Contact. These files are not
part of the design bundle; they move into `src/assets/img/` when the
originals are to hand.

## Checks

```bash
node tests/run.mjs                  # every check: the shared suite, then each page's own
node tests/site.test.mjs            # the shared suite alone: chrome, behaviour and Home
node tests/pages/shop.test.mjs      # one page's checks
node tests/visual.mjs snap before   # full-page captures of all ten pages
node tests/visual.mjs diff before after
```

Both need Playwright and its browser (`npm install`, then
`npx playwright install chromium`; Node 20 or later, where the build alone
runs on 18). They drive the built `docs/` and never touch the network.
`site.test.mjs` covers every page for sideways scroll on either
side of every breakpoint (and Home every 10px), the icon set, the header menus by mouse,
keyboard, touch and a click from assistive technology, the drawer (dialog,
focus, inert page, nothing focused out of sight), the skip link, the
no-script layout, the countdown, the coupon, and the Home layout rules above,
including a sweep of Home every 5px from 621px to 1300px that looks for
wrapped labels, covered text and orphaned headings, run once more with
scrollbars that take up width, and a 1280px window with such a scrollbar
compared against the plain one.

Each other page has its own file in `tests/pages`. They cover what the page does (every
tab, filter, sort, plan, form state, dialog, copy button, address and Back),
what it does without script, and its layout rules as sweeps across widths
rather than at sample sizes. Every check in those files was seen to fail
against a copy of the build with the thing it guards broken, except the
thirteen added after the independent review, which were written against the
fault each one reports. The desktop match to the design (radii, shadows,
type sizes) is not pinned by these checks: it was measured against the
prototypes with a separate comparison tool and is guarded day to day only by
`visual.mjs` before and after captures.

`visual.mjs` is for changes to shared CSS: a page you did not mean to touch
should come back identical.

## Known limits

- **Sample data.** Prices, order numbers and licence keys are the
  design's placeholder content, carried over as-is. Ratings and install
  counts on Home, Shop, YayPricing and All Access are the ones wordpress.org
  showed on December 29, 2026, typed into the pages: they need a look now and
  then. My account, checkout and the thank-you page hold a made-up customer;
  the live build leaves them out.
- **Fonts.** The site uses the system UI font, so line breaks differ slightly
  between Apple, Windows and Android devices. Layout rules that depend on a
  line fitting leave room for that.
- **No product page mentions a free version.** The first question under
  "Questions before you buy?" says how the plans differ. YayPricing and
  YayBoost still hold their links to wordpress.org between `<!--free-->` and
  `<!--/free-->`; the build leaves them out unless a page says `"free": true`.
- **A sale is switched on by hand.** `src/sale.json` holds its name, offer,
  code and end date; `"active": true` and a new build put the sale bar on
  every page. The bar goes by itself when the date passes, but checkout
  knows one code (`COUPON` in `checkout.js`), which has to match.
- **Placeholders.** In the preview "Log out", the newsletter form, "Download
  zip" and the account's own sample links lead nowhere; such a link takes focus
  and does nothing. The live build connects or leaves out all of them. Plugins without a page here, the blog, the terms and the
  help pages link to the current yaycommerce.com, and the docs to
  docs.yaycommerce.com. The preview's checkout and contact forms check what is
  typed but send it nowhere.
- **The Home of December 30, 2026.** A white page with colour only inside
  large panels, in the manner of the YayBoost page. The categories and the
  plugin cards became one list, without prices and ratings, and the blog
  section left the page; the header still links to the blog.
- **Checkout, Thank you and My account of December 30, 2026.** Redrawn in the
  manner of Home, so they no longer follow the prototypes: white pages and
  cards, colour in the order panel, the tiles and the All Access offer. The
  behaviour is the one described above. In the preview a buy button carries its
  product (`sampleLinks` in `build.mjs`) and the chosen plan (`product.js`) to
  checkout, which knows the names and prices (`PLANS`, `ACCESS` in
  `checkout.js`, the same as `PRICING` in `product.js`), and checkout leaves
  the order for the thank-you page in the tab's `sessionStorage`. The live
  site has none of this: the store's own pages take over there, and these three
  are the design to give them.
- **The All Access panel of Home and the Shop, and the license card.** The
  panel is `access.css`, the card `.license` in `components.css`: it is also in
  the Plugins menu and in the hero of the All Access page. It is HTML: everything on it is
  measured in `--u`, a 580th of its width (`cqi`), and under 480px of card the
  icons go from one row of fourteen to two of seven. The icons are one picture,
  `features/site/access-icons.webp`, seven by two, in the order of the list on
  the page: a new plugin is one `<li>`, one icon in the picture and the
  `background-position` rules in
  `components.css` and `all-access.css`. Names show under the pointer, and
  on a tap through `access.js`. The band of light rests four of its six seconds
  and is gone for anyone who asks for less motion. The prices ($906
  separately, 67% less) are added up from Shop: change both together.
- **The hero of All Access.** The fourteen icons run behind the license card:
  pale on the way in, in full color on the way out. The page lists them once
  and `all-access.js` repeats them and adds the pale half (`icons-pale.webp`,
  in the same order as `access-icons.webp`). Hovering stops the rows and names
  the icon; on a phone a tap does.
- **The December 2026 changes.** The earlier Home, Shop, All Access and YayPricing were
  rendered in Chromium at 1440 and 390px. The full run of the checks had 14
  failures of 241, most of them from the fonts of the machine; what the rest
  showed was corrected afterwards. Run `node tests/run.mjs` once more before
  this goes live.
- **What was not tested.** The rest was rendered in Chromium. Safari on an
  iPhone (focus zoom, the moving toolbar, the keyboard over a dialog), the
  real Back cache, a screen reader's speech and Windows' own forced-colours
  mode were reasoned about and written for, not observed. The company's
  photographs and screenshots load from yaycommerce.com and showed here as
  grey boxes, so their crops below the design width are unseen.
- **Design values kept although they miss a guideline.** Three text colours
  of the design are under the WCAG AA contrast ratio of 4.5:1: `#949494` on
  white (3.0:1: review counts, store names, the struck-through price), white
  on the green "Save" chip (3.4:1) and `#757575` on the `#f6f7f7` surface
  (4.3:1: eyebrows, the footer's legal line). YayMail's icon animates without
  end, where WCAG 2.2.2 asks for motion to stop within five seconds or offer a
  pause; visitors who ask their device for reduced motion get a still. Both
  are the design's own choices and are reproduced as drawn until decided
  otherwise.
