/* ===========================================================================
   YayMail's addons

   src/addons.json is the one list of them: name, category, sentence, prices
   and the address of each on yaycommerce.com. From it the build makes

     the cards of the list (yaymail-addons.html)          <addon-cards>
     the category tabs above them                         <addon-tabs>
     the top and the foot of an addon's own page          <addon-page name="dokan">
     the names and prices the sample checkout needs       <addon-prices>

   An addon has a page here once there is a src/pages/yaymail-addon-<id>.html.
   Until then its card leads to its page on yaycommerce.com.

   Fields of addons.json
     id        names the page, the pictures and the item in the cart
     name      the plugin whose emails it designs
     title     optional: the addon's name where it is not "YayMail Addon for <name>"
     logo      optional: assets/img/addons/logo-<logo>.webp. Without one the
               card shows the icon of its category, never a made-up logo
     cat       one of CATEGORIES
     text      the sentence on the card
     annual, lifetime   prices for 1 site, 5 sites and unlimited sites
     sites     optional: 3 where the middle plan is for 3 sites, not 5
     buy       optional, for the live site: the store's address of each plan,
               { "annual": [3 links], "lifetime": [3 links] }
     ourPrice  the page on yaycommerce.com could not be read for its price,
               so this one is a stand-in: check it before launch
     live      the last part of its address on yaycommerce.com
   ======================================================================== */

/* In the order of the tabs, each with its icon and its tint. */
export const CATEGORIES = {
  Marketing: ["megaphone", "blush"],
  Orders: ["receipt", "sky"],
  Products: ["tag", "mint"],
  Subscriptions: ["redo", "lilac"],
  Bookings: ["calendar", "sky"],
  Payments: ["card", "mint"],
  Shipping: ["truck", "blush"],
  Wholesale: ["briefcase", "lilac"],
  Marketplaces: ["store", "sky"],
};

const LIVE = "https://yaycommerce.com/yaymail-addons/";
const esc = (text) => String(text).replace(/&(?!\w+;)/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const usd = (n) => `$${n.toLocaleString("en-US")}`;

export const pageOf = (addon) => `yaymail-addon-${addon.id}`;
const titleOf = (addon) => addon.title || `YayMail Addon for ${addon.name}`;

const logoOf = (addon) => addon.logo === "yaymail" ? "assets/img/plugins/yaymail-still.png" : `assets/img/addons/logo-${addon.logo}.webp`;

function tile(addon, size) {
  if (addon.logo) return `<img class="addon-tile" src="${logoOf(addon)}" alt="" width="${size}" height="${size}" decoding="async">`;
  const [icon, tint] = CATEGORIES[addon.cat];
  return `<span class="addon-tile addon-tile--${tint}" style="width:${size}px;height:${size}px"><icon name="${icon}" size="${Math.round(size / 2)}"></span>`;
}

/* ------------------------------------------------------------------------ */

function cards(addons, hasPage) {
  return addons.map((addon, i) => `    <a href="${hasPage(addon) ? `${pageOf(addon)}.html` : `${LIVE}${addon.live}/`}" class="shop-card" data-plugin="${esc(addon.name)}" data-featured="${i + 1}" data-cat="${addon.cat}" data-tag="${esc(addon.text)}" data-price="${addon.annual[0]}">
      <div class="shop-card__top">${tile(addon, 48)}</div>
      <h2 class="shop-card__name">${esc(addon.name)}</h2>
      <p class="shop-card__tag">${esc(addon.text)}</p>
      <div class="shop-card__meta">
        <span class="shop-card__installs">${addon.cat}</span>
        <span class="shop-card__price">From ${usd(addon.annual[0])}<span>/yr</span></span>
      </div>
    </a>`).join("\n");
}

function tabs(addons) {
  const tab = (cat, count) => `      <button type="button" class="shop-tab${cat === "All" ? " is-active" : ""}" data-cat="${cat}" aria-pressed="${cat === "All"}">${cat} <span>(${count})</span></button>`;
  return [tab("All", addons.length), ...Object.keys(CATEGORIES).map((cat) => tab(cat, addons.filter((a) => a.cat === cat).length))].join("\n");
}

function prices(addons) {
  const list = Object.fromEntries(addons.map((a) => [pageOf(a), { name: titleOf(a), annual: a.annual, lifetime: a.lifetime, ...(a.sites && { sites: a.sites }) }]));
  return `<script type="application/json" data-addon-prices>${JSON.stringify(list).replace(/</g, "\\u003c")}</script>`;
}

/* ------------------------------------------------------------------------
   An addon's page. What only this addon has to say is in the front matter of
   its page, under "addon": tagline, slides (what each of the three pictures
   shows), compat, intro, needs, docs and related (ids of three addons).
   --------------------------------------------------------------------- */

const middle = (addon) => addon.sites || 5;
const sitesOf = (addon) => [["Single site", "For one store"], [`${middle(addon)} sites`, `Up to ${middle(addon)} stores`], ["Unlimited sites", "For agencies"]];

function top(addon, say) {
  const title = esc(titleOf(addon));
  const five = (list) => ({ prices: list.map(usd), anchor: usd(list[0] * middle(addon)), save: `Save ${usd(list[0] * middle(addon) - list[1])}` });
  const pricing = JSON.stringify({ annual: five(addon.annual), lifetime: five(addon.lifetime) });
  const slide = (n) => `assets/img/addons/${addon.id}-${n}.webp`;
  const tick = '<span class="tick"><icon name="check-bold" size="11" color="#00a32a"></span>';
  const own = addon.logo && addon.logo !== "yaymail";

  return `<nav class="breadcrumb breadcrumb--addon wrap--edge" aria-label="Breadcrumb">
  <a href="index.html" class="breadcrumb__first">Home</a>
  <icon name="chevron-right" size="14" color="#949494" class="breadcrumb__first">
  <a href="shop.html" class="breadcrumb__first">Plugins</a>
  <icon name="chevron-right" size="14" color="#949494" class="breadcrumb__first">
  <a href="yaymail-addons.html">YayMail Addons</a>
  <icon name="chevron-right" size="14" color="#949494">
  <span aria-current="page">${esc(addon.name)}</span>
</nav>

<section class="product-hero wrap--edge">
  <div class="product-hero__main">
    <div class="gallery gallery--shots">
      <div class="gallery__frame">
        <img src="${slide(1)}" alt="${esc(say.slides[0])}" decoding="async" data-gallery-main>
      </div>
      <p class="gallery__caption" aria-live="polite" data-gallery-caption>${esc(say.slides[0])}</p>
      <div class="gallery__thumbs" role="group" aria-label="Pictures">
${say.slides.map((text, i) => `      <button type="button" class="gallery__thumb${i ? "" : " is-active"}"${i ? "" : ' aria-current="true"'} data-gallery-thumb>
        <img src="${slide(i + 1)}" alt="${esc(text)}" decoding="async">
      </button>`).join("\n")}
      </div>
    </div>

    <ul class="product-compat">
${say.compat.map((text) => `      <li>${tick}<span>${esc(text)}</span></li>`).join("\n")}
    </ul>

    <div class="product-intro">
${say.intro.map((text) => `      <p>${esc(text)}</p>`).join("\n")}
    </div>
  </div>

  <!-- A plain block, not an aside: it holds the page's heading and its one action. -->
  <div class="buybox" data-pricing="${esc(pricing)}">
    <div class="addon-lock" aria-hidden="true">
      <img class="addon-tile" src="assets/img/plugins/yaymail-still.png" alt="" width="44" height="44">${own ? `
      <icon name="plus" size="18" color="#757575">
      ${tile(addon, 44)}` : ""}
    </div>
    <div class="buybox__head"><h1>${title}</h1></div>
    <p class="buybox__tagline">${esc(say.tagline)}</p>

    <div class="billing" role="group" aria-label="Billing period">
      <button type="button" class="is-active" data-billing="annual" aria-pressed="true">Annual</button>
      <button type="button" data-billing="lifetime" aria-pressed="false">Lifetime <small>· pay once</small></button>
    </div>

    <!-- The "once" prices are for a page where script does not run and nothing
         can switch to them. -->
    <div class="tiers" role="group" aria-label="License tier">
${sitesOf(addon).map(([sites, note], i) => `      <button type="button" class="tier${i ? "" : " is-active"}" aria-pressed="${!i}">
        <span class="tier__dot" aria-hidden="true"><span></span></span>
        <span class="tier__body">
          <span class="tier__sites">${sites}</span>
          <span class="tier__note">${note}<span class="tier__once">, or ${usd(addon.lifetime[i])} once</span></span>
        </span>${i === 1 ? '\n        <span class="tier__flag">Most popular</span>' : ""}
        <span class="tier__price">${i === 1 ? strike(addon) : ""}<strong data-tier-price>${usd(addon.annual[i])}</strong></span>
      </button>`).join("\n")}
    </div>

    <a href="all-access.html" class="buybox__bundle is-plain">
      <span><strong>All Access</strong>&nbsp;- all 14 plugins</span>
      <b>from $299 →</b>
    </a>

    <div class="buybox__cta">
      <a href="checkout.html" data-product="${pageOf(addon)}" class="btn btn--primary" data-buy><span data-cta-label>Purchase&nbsp;- ${usd(addon.annual[0])}</span></a>
      <span class="buybox__save" data-save-badge hidden></span>
    </div>
    <!-- What the choice now costs, for a screen reader: the button's own words change silently. -->
    <span class="visually-hidden" role="status" data-price-status></span>

    <div class="buybox__guarantee">
      <span class="tick"><icon name="check-bold" size="10" color="#00a32a"></span>
      <span>30-day money-back guarantee<span class="buybox__guarantee-more">&nbsp;- no questions asked</span></span>
    </div>

    <div class="buybox__pay"><img src="assets/img/pay/visa.svg" alt="Visa" width="28" height="18"><img src="assets/img/pay/mastercard.svg" alt="Mastercard" width="28" height="18"><img src="assets/img/pay/amex.svg" alt="Amex" width="28" height="18"><img src="assets/img/pay/discover.svg" alt="Discover" width="28" height="18"><img src="assets/img/pay/paypal.svg" alt="PayPal" width="28" height="18"></div>

    <dl class="buybox__specs">
      <div><dt>Works with</dt><dd><a href="yaymail.html">YayMail</a>${say.needs ? ` and ${esc(say.needs)}` : ""}</dd></div>
      <div><dt>Documentation</dt><dd><a href="https://docs.yaycommerce.com/yaymail/addons${say.docs ? `/${say.docs}` : ""}" target="_blank" rel="noopener">Read the docs</a></dd></div>
      <div><dt>Support</dt><dd><a href="support.html">Live chat 24/7</a></dd></div>
    </dl>
  </div>
</section>`;
}

const strike = (addon) => `<span class="strike"><span class="visually-hidden">was </span><span data-tier-anchor>${usd(addon.annual[0] * middle(addon))}</span></span>`;

function related(addons, hasPage, say) {
  const card = (href, icon, name, text, kind, price) => `      <a href="${href}" class="plugin-card">
        <div class="plugin-card__top">${icon}</div>
        <div class="plugin-card__name">${esc(name)}</div>
        <p class="plugin-card__tag">${esc(text)}</p>
        <div class="plugin-card__meta">
          <span class="plugin-card__count">${kind}</span>
          <span class="plugin-card__price">From ${usd(price)}<span>/yr</span></span>
        </div>
      </a>`;
  const others = say.related.map((id) => {
    const a = addons.find((one) => one.id === id);
    if (!a) throw new Error(`src/addons.json has no "${id}"`);
    return card(hasPage(a) ? `${pageOf(a)}.html` : `${LIVE}${a.live}/`, tile(a, 44), a.name, a.text, a.cat, a.annual[0]);
  });
  return `<section class="related wrap--edge">
  <div class="related__head">
    <h2>More for your emails</h2>
    <a href="yaymail-addons.html" class="related__all">View all addons →</a>
  </div>
  <!-- plugin-grid: on a phone these cards take the same list form as Home's. -->
  <div class="related__grid plugin-grid">
${[card("yaymail.html", '<span class="ptile ptile--44 plugin-yaymail"></span>', "YayMail", "The email builder that every addon works with.", "Email builder", 99), ...others].join("\n")}
  </div>
  <p class="related__more">Need more than one? <a href="all-access.html">Get all 14 plugins with All Access&nbsp;- from $299/yr →</a></p>
</section>`;
}

function stickyBar(addon) {
  const title = esc(titleOf(addon));
  return `<div class="sticky-buy sticky-buy--addon" role="region" aria-label="Purchase ${title}" hidden>
  <div class="sticky-buy__inner wrap--edge">
    <img src="${logoOf(addon.logo ? addon : { logo: "yaymail" })}" alt="" width="36" height="36">
    <div class="sticky-buy__what">
      <div class="sticky-buy__name">${esc(addon.title || addon.name)}</div>
      <div class="sticky-buy__note"><icon name="check-bold" size="12" color="#00a32a">30-day money-back guarantee</div>
      <div class="sticky-buy__choice" data-bar-choice>Single site</div>
    </div>

    <div class="sticky-buy__tiers" role="group" aria-label="License tier">
${sitesOf(addon).map(([sites], i) => `        <button type="button" class="sticky-buy__tier${i ? "" : " is-active"}" aria-pressed="${!i}">
          <span>${sites}</span>${i === 1 ? strike(addon) : ""}<em data-tier-price>${usd(addon.annual[i])}</em>
        </button>`).join("\n")}
    </div>

    <div class="sticky-buy__price">
      <span class="sticky-buy__save" data-save-badge hidden></span>
      <span data-bar-price>${usd(addon.annual[0])}/yr</span>
    </div>

    <a href="checkout.html" data-product="${pageOf(addon)}" class="btn btn--primary" data-buy><span>Purchase</span></a>
  </div>
</div>`;
}

/* ------------------------------------------------------------------------ */

/* The live site: each addon page has the address it has on yaycommerce.com, and
   its buy buttons lead to the links under "buy" in addons.json. Until those are
   filled in, the live build names them as missing. */
export function connectAddons(site, addons, pages) {
  const empty = () => ({ annual: ["", "", ""], lifetime: ["", "", ""] });
  for (const addon of addons) {
    if (!pages.includes(pageOf(addon))) continue;
    site.paths[pageOf(addon)] = `/yaymail-addons/${addon.live}/`;
    site.store.buy[pageOf(addon)] = addon.buy || empty();
  }
}

export function placeAddons(content, meta, addons, pages, where) {
  const hasPage = (addon) => pages.includes(pageOf(addon));
  for (const addon of addons) if (!CATEGORIES[addon.cat]) throw new Error(`src/addons.json: ${addon.id} has an unknown category, "${addon.cat}"`);

  return content
    .replace("<addon-cards>", () => cards(addons, hasPage))
    .replace("<addon-tabs>", () => tabs(addons))
    .replace("<addon-prices>", () => prices(addons.filter(hasPage)))
    .replace(/<addon-page name="([\w-]+)">/, (_, id) => {
      const addon = addons.find((one) => one.id === id);
      if (!addon) throw new Error(`${where}: src/addons.json has no "${id}"`);
      if (!meta.addon) throw new Error(`${where}: its front matter needs "addon"`);
      const page = pageOf(addon);
      return `${top(addon, meta.addon)}\n\n<blocks name="${page}">\n\n${related(addons, hasPage, meta.addon)}\n\n<blocks name="${page}.closing">\n\n${stickyBar(addon)}`;
    });
}
