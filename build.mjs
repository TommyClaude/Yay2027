#!/usr/bin/env node
/* ===========================================================================
   YayCommerce static site build

   Stamps the shared chrome (head, promo bar, header, footer) around each page
   body in src/pages and writes plain static HTML to docs/. No framework, no
   runtime - the output is ordinary files you can drop on any host.

   docs/ is the folder GitHub Pages is configured to serve, so a push to main
   publishes the site.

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

   The bar at the top is the year-round offer (partials/promo.html). While
   src/sale.json says "active": true it is the sale instead, with a clock to
   the "ends" date given there (ISO, with its time zone).

   Icons are single files in src/icons, placed with <icon name="..." size="18">
   and written out as inline <svg> (see "Icons" below).

   Usage: node build.mjs
   ======================================================================== */

import { readFile, writeFile, readdir, mkdir, cp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(root, "src");
const OUT = path.join(root, "docs");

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

/* ------------------------------------------------------------------------ */

async function build() {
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
  await cp(path.join(SRC, "assets"), path.join(OUT, "assets"), { recursive: true });

  const files = (await readdir(path.join(SRC, "pages"))).filter((f) => f.endsWith(".html"));

  for (const file of files) {
    const source = await readFile(path.join(SRC, "pages", file), "utf8");
    const [meta, content] = parseFrontMatter(source);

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

    const html = fill(shell, {
      title: meta.title || "YayCommerce",
      desc: meta.desc || "",
      bodyClass: meta.bodyClass || "",
      styles,
      scripts,
      header,
      content: content.trim(),
      footer: meta.footer === false ? "" : footers[meta.footer || "default"],
    });

    await writeFile(path.join(OUT, file), placeIcons(html, icons, `src/pages/${file}`));
    console.log(`built  docs/${file}`);
  }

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
