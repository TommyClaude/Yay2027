#!/usr/bin/env node
/* ===========================================================================
   YayCommerce static site build

   Stamps the shared chrome (head, promo bar, header, footer) around each page
   body in src/pages and writes plain static HTML to docs/. No framework, no
   runtime - the output is ordinary files you can drop on any host.

   docs/ is the folder GitHub Pages is configured to serve, so a push to main
   publishes the preview: every page, with a sample checkout and account.

   With --live it writes live/ instead: the pages to put on yaycommerce.com,
   connected to the real store as src/site.json says (see "The live site"
   below and HANDOFF.md).

   A page declares its metadata in a leading comment:

     <!--@ { "title": "...", "css": ["home"], "nav": "plugins" } @-->

   Keys:
     title    <title> and og:title
     desc     meta description
     css      the page's stylesheets from assets/css. base, components and
              layout come before them and responsive.css after; a sheet's
              own <name>.responsive.css, if there is one, comes last
     js       extra scripts from assets/js (site.js is always included)
     nav      which top-level nav item to mark active
     header   true/omitted for the full site header, "none", or the name of
              a header partial (e.g. "checkout" → partials/header-checkout.html)
     footer   true (default), false, or the name of a footer partial
              (e.g. "checkout" loads partials/footer-checkout.html)
     search   show the header search field (home + product only)
     session  "in" shows the signed-in header (account menu, one item in the
              cart); without it the header is a new visitor's: Log in and an
              empty cart
     bodyClass extra class on <body>
     free     on a product page, true shows the links to the free version on
              wordpress.org: whatever the page puts between <!--free--> and
              <!--/free-->. Without it they are left out, as on every page now

   The bar at the top is the year-round offer (partials/promo.html). While
   src/sale.json says "active": true it is the sale instead, with a clock to
   the "ends" date given there (ISO, with its time zone).

   The part of a product page made by the landing page tool is put in with
   <blocks name="..."> (see placeBlocks below).

   Icons are single files in src/icons, placed with <icon name="..." size="18">
   and written out as inline <svg> (see "Icons" below).

   Usage: node build.mjs           the preview, in docs/
          node build.mjs --live    the live site, in live/
   ======================================================================== */

import { readFile, writeFile, readdir, mkdir, cp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(root, "src");
const LIVE = process.argv.includes("--live");
const OUT = path.join(root, LIVE ? "live" : "docs");

const NAV_KEYS = ["plugins", "all-access", "docs", "blog", "support"];

/* ------------------------------------------------------------------------ */

async function partial(name) {
  return readFile(path.join(SRC, "partials", `${name}.html`), "utf8");
}

function fill(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : match
  );
}

function parseFrontMatter(source) {
  const match = source.match(/^<!--@([\s\S]*?)@-->\s*/);
  if (!match) return [{}, source];

  let meta;
  try {
    meta = JSON.parse(match[1]);
  } catch (error) {
    throw new Error(`Invalid front matter JSON: ${error.message}`);
  }
  return [meta, source.slice(match[0].length)];
}

/* The links to a plugin's free version are left out, so that every button leads
   to Pro, unless a product page asks for them ("free": true). */
function freeLinks(content, show, where) {
  const count = (tag) => content.split(tag).length - 1;
  if (count("<!--free-->") !== count("<!--/free-->")) throw new Error(`${where}: a <!--free--> without its <!--/free-->`);
  return show
    ? content.replace(/^ *<!--\/?free-->\n/gm, "")
    : content.replace(/^ *<!--free-->\n[\s\S]*?<!--\/free-->\n\n?/gm, "");
}

/* <blocks name="yayboost"> is src/blocks/yayboost.html: the part of a product
   page that the landing page tool makes (Plugin-Screenshots, features/site.js),
   from the same blocks that go into the WordPress editor. */
async function placeBlocks(content, where) {
  for (const [tag, name] of content.matchAll(/<blocks name="([\w.-]+)">/g)) {
    const file = path.join(SRC, "blocks", `${name}.html`);
    if (!existsSync(file)) throw new Error(`${where}: there is no src/blocks/${name}.html. Plugin-Screenshots makes it: node features/site.js`);
    const blocks = (await readFile(file, "utf8")).trim();
    content = content.replace(tag, () => blocks);
  }
  return content;
}

/* The bar above the header: the sale while one is on, the year-round offer
   otherwise. Checkout never links away from the order, so its sale bar has no
   link and it shows nothing when there is no sale. */
async function promoBars() {
  const sale = JSON.parse(await readFile(path.join(SRC, "sale.json"), "utf8"));
  if (!sale.active) return { site: (await partial("promo")).trim(), checkout: "" };

  if (Number.isNaN(Date.parse(sale.ends))) {
    throw new Error('src/sale.json: a sale that is on needs the date it ends, such as "2027-01-05T23:59:59+07:00"');
  }
  const vars = { saleName: sale.name, saleOffer: sale.offer, saleCode: sale.code, saleEnds: sale.ends };
  const bar = (await partial("promo-sale")).trim();
  const link = `\n    <a href="all-access.html?coupon=${sale.code}" class="promo__link"><span class="promo__link-text">Get the deal </span><span class="promo__arrow" aria-hidden="true">→</span></a>`;
  return { site: fill(bar, { ...vars, saleLink: link }), checkout: fill(bar, { ...vars, saleLink: "" }) };
}

/* ------------------------------------------------------------------------
   Icons

   Every icon is one file in src/icons. A page or partial places one with

     <icon name="download" size="18">
     <icon name="check" size="18" color="#00a32a">

   and the build writes it out as an inline <svg>: the pages stay plain HTML
   that needs no script, and each drawing has exactly one source.

     name    the file in src/icons, without .svg
     size    the square box the icon takes up, in px
     glyph   optional: draw the icon at this size, centred in the box
     color   optional: a fixed colour. Without it the icon takes the text
             colour of the place it sits in (currentColor), so a CSS
             `color` and its hover states restyle it
     weight  optional: stroke width in the icon's own units, instead of
             the rule below
     class   optional

   Line icons are drawn about 1.1 to 1.5px thick on screen, by the size of
   their box (strokePx), so icons that sit in a row weigh the same however
   much of its box each drawing fills. Scaled like a letter instead, the
   same drawing would turn spindly at 14px and heavy at 36px. A file whose
   stroke is part of its shape (the star's rounded points, the bold tick)
   carries data-weight="scale" and is scaled exactly as drawn.
   --------------------------------------------------------------------- */

async function loadIcons() {
  const dir = path.join(SRC, "icons");
  const icons = {};

  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".svg"))) {
    const source = await readFile(path.join(dir, file), "utf8");
    const open = source.match(/<svg\b([^>]*)>/);
    const attr = (name) => (open[1].match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1];

    icons[file.slice(0, -4)] = {
      viewBox: attr("viewBox").split(/\s+/).map(Number),
      stroked: attr("stroke") === "currentColor",
      filled: attr("fill") === "currentColor",
      scales: attr("data-weight") === "scale",
      strokeWidth: Number(attr("stroke-width") || 0),
      body: source
        .slice(open.index + open[0].length, source.lastIndexOf("</svg>"))
        .replace(/\s*\n\s*/g, "")
        .trim(),
    };
  }
  return icons;
}

/* On-screen stroke, in px, for an icon in a box `size` px square. */
function strokePx(size) {
  return size > 30 ? size / 20 : Math.min(1.5, Math.max(1.1, size * 0.075));
}

const ICON_ATTRS = ["name", "size", "glyph", "color", "weight", "class"];

function renderIcon(icons, attrs, where) {
  const unknown = Object.keys(attrs).filter((key) => !ICON_ATTRS.includes(key));
  if (unknown.length) throw new Error(`${where}: <icon> does not take "${unknown[0]}"`);

  const icon = icons[attrs.name];
  if (!icon) throw new Error(`${where} (or a partial it includes): there is no icon named "${attrs.name}" in src/icons`);

  const size = Number(attrs.size);
  const glyph = Number(attrs.glyph || size);
  if (!(size > 0) || !(glyph > 0)) throw new Error(`${where}: <icon name="${attrs.name}"> needs a size`);

  // A glyph smaller (or larger) than its box is the same drawing seen
  // through a wider (or tighter) window, centred.
  let [x, y, w, h] = icon.viewBox;
  if (glyph !== size) {
    const k = size / glyph;
    x -= (w * k - w) / 2;
    y -= (h * k - h) / 2;
    w *= k;
    h *= k;
  }

  const num = (n) => String(Math.round(n * 100) / 100);
  const color = attrs.color || "currentColor";
  const out = [];

  if (attrs.class) out.push(`class="${attrs.class}"`);
  out.push(`width="${size}"`, `height="${size}"`, `viewBox="${[x, y, w, h].map(num).join(" ")}"`);
  out.push(`fill="${icon.filled ? color : "none"}"`);

  if (icon.stroked) {
    const width = attrs.weight
      ? Number(attrs.weight)
      : icon.scales
        ? icon.strokeWidth
        : (strokePx(Math.min(size, glyph)) * w) / size;
    out.push(`stroke="${color}"`, `stroke-width="${num(width)}"`, 'stroke-linecap="round"', 'stroke-linejoin="round"');
  }

  // Icons here always sit next to the words they illustrate.
  out.push('aria-hidden="true"');
  return `<svg ${out.join(" ")}>${icon.body}</svg>`;
}

function placeIcons(html, icons, where) {
  return html.replace(/<icon\b([^>]*?)\s*\/?>/g, (_, raw) => {
    const attrs = {};
    for (const [, key, value] of raw.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[key] = value;
    return renderIcon(icons, attrs, where);
  });
}

/* ------------------------------------------------------------------------
   The blog

   Posts are written in WordPress and stay there. The preview shows how the
   list and an article look, with real posts: src/posts/posts.json holds the
   cards, in the order of the blog, and src/posts/<slug>.html the text of the
   few that open here. A card without its text links to the post on
   yaycommerce.com. The live build leaves all of it to WordPress.

     slug, title, excerpt, author, image, updated (YYYY-MM-DD)
     cats      the topics, the first one is shown
     minutes   reading time, for posts with their text here
     plugin    optional: the product card after the text (PLUGIN_CARDS)
   --------------------------------------------------------------------- */

const esc = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const longDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

async function loadBlog() {
  const blog = JSON.parse(await readFile(path.join(SRC, "posts", "posts.json"), "utf8"));
  for (const post of blog.posts) post.here = existsSync(path.join(SRC, "posts", `${post.slug}.html`));
  return blog;
}

function postCard(post, { lazy = true } = {}) {
  const href = post.here ? `post-${post.slug}.html` : `https://yaycommerce.com/${post.slug}/`;
  return `<a href="${href}" class="blog-card" data-post data-cats="${esc(post.cats.join("|"))}">
      <span class="blog-card__pic"><img src="assets/img/blog/${post.image}" alt="" width="1200" height="628"${lazy ? ' loading="lazy"' : ""} decoding="async"></span>
      <span class="blog-card__words">
        <span class="blog-card__cat">${esc(post.cats[0])}</span>
        <span class="blog-card__title" role="heading" aria-level="${lazy === "related" ? 3 : 2}">${esc(post.title)}</span>
        <span class="blog-card__text">${esc(post.excerpt)}</span>
        <span class="blog-card__meta">${esc(post.author)} · <time datetime="${post.updated}">${longDate(post.updated)}</time></span>
      </span>
    </a>`;
}

function placeBlog(content, blog) {
  if (!content.includes("<posts-cards>")) return content;
  const tabs = ["All", ...blog.topics].map((topic, i) =>
    `<button type="button" class="shop-tab${i ? "" : " is-active"}" data-topic="${esc(topic)}" aria-pressed="${!i}">${esc(topic)}</button>`);
  return content
    .replace("<posts-tabs>", () => tabs.join("\n    "))
    .replace("<posts-cards>", () => blog.posts.map((post, i) => postCard(post, { lazy: i > 2 })).join("\n    "));
}

/* The article pages, as if each were a file in src/pages. */
async function postPages(blog) {
  const template = await partial("post");
  const pages = [];
  for (const post of blog.posts.filter((p) => p.here)) {
    const body = (await readFile(path.join(SRC, "posts", `${post.slug}.html`), "utf8")).trim();
    const heads = [...body.matchAll(/<h2 id="([\w-]+)">([\s\S]*?)<\/h2>/g)];
    const list = `<ol>${heads.map(([, id, text]) => `<li><a href="#${id}">${text.replace(/<[^>]+>/g, "")}</a></li>`).join("")}</ol>`;
    const writer = blog.authors[post.author] || {};
    const face = (size) => writer.photo ? `<img class="post__face" src="assets/img/blog/${writer.photo}" alt="" width="${size}" height="${size}">` : "";
    const alike = blog.posts
      .filter((p) => p !== post)
      .map((p, i) => [p.cats.filter((cat) => post.cats.includes(cat)).length, -i, p])
      .sort((a, b) => b[0] - a[0] || b[1] - a[1])
      .slice(0, 3);
    const card = blog.plugins[post.plugin];
    const html = fill(template, {
      cat: esc(post.cats[0]),
      catQuery: encodeURIComponent(post.cats[0]),
      title: esc(post.title),
      author: esc(post.author),
      avatar: face(44),
      updatedIso: post.updated,
      updated: longDate(post.updated),
      minutes: post.minutes,
      image: `assets/img/blog/${post.image}`,
      toc: `<nav aria-label="On this page"><p class="post__toc-title">On this page</p>${list}</nav>`,
      tocList: list,
      body,
      shareUrl: encodeURIComponent(`https://yaycommerce.com/${post.slug}/`),
      plugin: card ? `<a href="${post.plugin}.html" class="post__plugin">
        <span class="post__plugin-icon plugin-${post.plugin}"></span>
        <span class="post__plugin-words"><strong>${esc(card.name)}</strong><span>${esc(card.line)}</span></span>
        <span class="btn btn--primary btn--md">See ${esc(card.name)}</span>
      </a>` : "",
      writer: writer.bio ? `<div class="post__writer">${face(56)}<div><strong>${esc(post.author)}</strong><p>${esc(writer.bio)}</p></div></div>` : "<span></span>",
      related: alike.map(([, , p]) => postCard(p, { lazy: "related" })).join("\n    "),
    });
    const meta = { title: `${esc(post.title)} - YayCommerce`, desc: esc(post.excerpt), css: ["blog"], js: ["post"], nav: "blog" };
    pages.push([`post-${post.slug}.html`, meta, html]);
  }
  return pages;
}

/* ------------------------------------------------------------------------
   The live site

   The sample checkout, thank-you page and account stay out of it: the store
   on yaycommerce.com has the real ones. src/site.json says where each page
   lives and which address each button, form and login goes to. What is still
   empty there is listed at the end of the build, which then fails, so a
   half-connected site cannot go out unnoticed.
   --------------------------------------------------------------------- */

const SAMPLE_PAGES = ["checkout", "thank-you", "account", "blog"];

const attr = (value) => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function connect(html, name, site, missing) {
  const need = (value, what) => {
    if (!value) missing.add(what);
    return attr(value || "#");
  };

  // Buy buttons. The two of the buy box (data-buy) carry every plan, and
  // product.js follows the choice; any other goes to the smallest plan.
  html = html.replace(/<a href="checkout\.html" data-product="([\w-]+)"(?: data-plan="(\w+)")?([^>]*)>/g, (_, product, plan, rest) => {
    const plans = site.store.buy[product];
    if (!plans) throw new Error(`src/site.json: store.buy has no "${product}"`);
    for (const [period, links] of Object.entries(plans)) {
      links.forEach((link, i) => need(link, `store.buy.${product}.${period}[${i}]`));
    }
    const all = / data-buy\b/.test(rest) ? ` data-links="${attr(JSON.stringify(plans))}"` : "";
    return `<a href="${attr(plans[plan || "annual"][0] || "#")}" data-store-link${all}${rest}>`;
  });

  // Single addresses: support email and live chat.
  html = html.replace(/href="[^"]*" data-store="(\w+)"/g, (_, key) => {
    const value = need(site.store[key], `store.${key}`);
    return `href="${value.includes("@") && !value.includes(":") ? "mailto:" : ""}${value}"`;
  });

  // Forms.
  html = html.replace(/ onsubmit="return false" data-newsletter/g, ` action="${need(site.forms.newsletter, "forms.newsletter")}" method="post"`);
  html = html.replace(/<form data-contact-form/g, () => `<form action="${need(site.forms.contact, "forms.contact")}" method="post" data-contact-form`);

  // Cart, login and the pages themselves, from the root of the site.
  html = html
    .replace(/href="checkout\.html[^"]*"/g, `href="${need(site.store.cart, "store.cart")}"`)
    .replace(/href="account\.html[^"]*"/g, `href="${need(site.store.login, "store.login")}"`)
    .replace(/(href|action)="([\w-]+)\.html/g, (_, key, page) => {
      if (!site.paths[page]) throw new Error(`src/site.json: paths has no "${page}", which ${name} links to`);
      return `${key}="${site.paths[page]}`;
    })
    .replace(/(href|src|srcset)="assets\//g, '$1="/assets/');

  const left = html.match(/<a [^>]*href="#"[^>]*>/g) || [];
  if (left.some((link) => !/data-store-link|data-contact-email/.test(link)) && !missing.size) missing.add(`a link to "#" on ${name}`);
  return html;
}

/* What only the live pages carry in their head: their one true address, the
   card a shared link shows, and Google Tag Manager. */
function liveHead(name, meta, site) {
  const url = site.url + site.paths[name];
  const tag = site.tagManager;
  return [
    `<link rel="canonical" href="${attr(url)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="YayCommerce">`,
    `<meta property="og:title" content="${meta.title}">`,
    `<meta property="og:description" content="${meta.desc}">`,
    `<meta property="og:url" content="${attr(url)}">`,
    ...(tag
      ? [`<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({"gtm.start":new Date().getTime(),event:"gtm.js"});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src="https://www.googletagmanager.com/gtm.js?id="+i;f.parentNode.insertBefore(j,f);})(window,document,"script","dataLayer","${attr(tag)}");</script>`]
      : []),
  ].join("\n");
}

/* In the preview a buy button tells the sample checkout what it sells. The
   plan chosen on a product page is added by product.js. */
function sampleLinks(html) {
  return html.replace(/href="checkout\.html"( data-product="([\w-]+)"(?: data-plan="(\w+)")?)/g, (_, rest, product, period) =>
    `href="checkout.html?item=${product}${period ? `&amp;period=${period}` : ""}"${rest}`);
}

/* The preview holds sample orders and prices, so search engines stay out. */
const PREVIEW_HEAD = '<meta name="robots" content="noindex">';

/* ------------------------------------------------------------------------ */

async function build() {
  const site = JSON.parse(await readFile(path.join(SRC, "site.json"), "utf8"));
  const missing = new Set();
  const shell = await partial("page");
  const headerFull = await partial("header");
  const headers = {
    checkout: await partial("header-checkout"),
    minimal: await partial("header-minimal"),
  };
  const footers = {
    default: await partial("footer"),
    checkout: await partial("footer-checkout"),
  };
  const search = await partial("header-search");
  const account = { in: await partial("header-account"), out: await partial("header-login") };
  const promo = await promoBars();
  const icons = await loadIcons();

  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  await cp(path.join(SRC, "assets"), path.join(OUT, "assets"), {
    recursive: true,
    filter: (file) => !LIVE || path.relative(SRC, file) !== path.join("assets", "img", "blog"),
  });

  const files = (await readdir(path.join(SRC, "pages")))
    .filter((f) => f.endsWith(".html"))
    .filter((f) => !LIVE || !SAMPLE_PAGES.includes(f.slice(0, -5)));

  const blog = await loadBlog();
  const posts = LIVE ? [] : await postPages(blog);

  for (const [file, postMeta, postBody] of [...files.map((f) => [f]), ...posts]) {
    const name = file.slice(0, -5);
    if (LIVE && !site.paths[name]) throw new Error(`src/site.json: paths has no "${name}"`);
    const [meta, body] = postMeta ? [postMeta, postBody] : parseFrontMatter(await readFile(path.join(SRC, "pages", file), "utf8"));
    const content = placeBlog(await placeBlocks(body, `src/pages/${file}`), blog);

    const navVars = Object.fromEntries(
      NAV_KEYS.map((key) => [
        "nav" + key.replace(/(^|-)(\w)/g, (_, __, c) => c.toUpperCase()),
        meta.nav === key ? " is-active" : "",
      ])
    );

    let header = "";
    const signedIn = meta.session === "in";
    if (headers[meta.header]) header = fill(headers[meta.header], { promo: promo.checkout });
    else if (meta.header !== "none") {
      header = fill(headerFull, {
        ...navVars,
        search: meta.search ? search.trim() : "",
        promo: promo.site,
        account: (signedIn ? account.in : account.out).trim(),
        cartHref: signedIn ? "checkout.html" : "checkout.html?cart=empty",
        cartLabel: signedIn ? "Cart, 1 item" : "Cart, empty",
        cartCount: signedIn ? '\n      <span class="cart-link__count">1</span>' : "",
      });
    }

    // The page as designed, then how it adapts: responsive.css (the shared
    // chrome and components) follows the page sheets so its media queries
    // outrank them at equal weight, and a page's own adaptations follow that
    // so they outrank the shared ones.
    const own = (meta.css || []).filter((name) => existsSync(path.join(SRC, "assets", "css", `${name}.responsive.css`)));
    const styles = ["base", "components", "layout", ...(meta.css || []), "responsive", ...own.map((name) => `${name}.responsive`)]
      .map((name) => `<link rel="stylesheet" href="assets/css/${name}.css">`)
      .join("\n");

    // If a script fails to arrive, the page falls back to the same no-script
    // layout as a browser with script turned off (see page.html): site.js
    // runs the menus and the drawer, and a page's own script runs controls
    // that its no-script layout replaces.
    const scripts = ["site", ...(meta.js || [])]
      .map((name) => `<script src="assets/js/${name}.js" onerror="document.documentElement.className='no-js'"></script>`)
      .join("\n");

    let html = fill(shell, {
      head: LIVE ? liveHead(name, meta, site) : PREVIEW_HEAD,
      title: meta.title || "YayCommerce",
      desc: meta.desc || "",
      bodyClass: meta.bodyClass || "",
      styles,
      scripts,
      header,
      content: freeLinks(content, meta.free === true, `src/pages/${file}`).trim(),
      footer: meta.footer === false ? "" : footers[meta.footer || "default"],
    });

    html = placeIcons(html, icons, `src/pages/${file}`).replace(/\{\{year\}\}/g, new Date().getFullYear());
    html = LIVE ? connect(html, name, site, missing) : sampleLinks(html);

    // Live, a page is the index of the folder its address names.
    const target = LIVE ? path.join(site.paths[name], "index.html") : file;
    await mkdir(path.dirname(path.join(OUT, target)), { recursive: true });
    await writeFile(path.join(OUT, target), html);
    console.log(`built  ${path.basename(OUT)}/${target.replace(/^\//, "")}`);
  }

  if (missing.size) {
    throw new Error(`\nNot ready to go live. Still empty in src/site.json:\n${[...missing].map((what) => `  - ${what}`).join("\n")}`);
  }
  if (LIVE) return;

  // Tells GitHub Pages to serve the files as-is instead of running Jekyll.
  await writeFile(path.join(OUT, ".nojekyll"), "");

  if (!existsSync(path.join(OUT, "index.html"))) {
    throw new Error("No index.html was produced - check src/pages.");
  }
}

build().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
