#!/usr/bin/env python3
"""Fills src/posts and src/assets/img/blog from a capture of yaycommerce.com.

   python3 -I tools/import-posts.py <capture folder>

The capture holds posts.json (the WordPress REST answer), pictures.json and
pictures/. Needs Pillow. The posts themselves live in WordPress: this is only
how the preview got its sample."""
import json, re, sys, html
from pathlib import Path
from PIL import Image

CAP = Path(sys.argv[1]); ROOT = Path(__file__).resolve().parent.parent
POSTS = ROOT / 'src/posts'; IMG = ROOT / 'src/assets/img/blog'
POSTS.mkdir(exist_ok=True); IMG.mkdir(exist_ok=True)
CARDS = 36
# Articles that open here, and the plugin each is about.
FULL = {
    'high-traffic-and-low-conversions': 'yayboost',
    'how-to-add-custom-fees-to-woocommerce-payment-gateways': 'yaypricing',
    'whats-new-in-yaymail-4-0': 'yaymail',
    'whats-new-in-yaymail-4-4-9': 'yaymail',
    'how-to-show-low-stock-messages-in-woocommerce': 'yayboost',
    'handle-customer-complaints': 'yayreviews',
    'fastest-woocommerce-themes': None,
    'wordpress-image-optimization': None,
    'how-to-get-high-quality-backlinks': None,
    'best-woocommerce-store-credit-plugins': None,
}
PLUGINS = {
    'yayboost': {'name': 'YayBoost', 'line': 'Free shipping bars, sales popups and countdowns for WooCommerce.'},
    'yaypricing': {'name': 'YayPricing', 'line': 'Discounts, deals and checkout fees for WooCommerce.'},
    'yaymail': {'name': 'YayMail', 'line': 'Drag-and-drop customizer for every WooCommerce email.'},
    'yayreviews': {'name': 'YayReviews', 'line': 'Photo reviews, reminders and rewards for WooCommerce.'},
}
TOPICS = ['WooCommerce Tutorials', 'Boost Sales', 'eCommerce', 'WordPress', 'WooCommerce', 'Reviews', "What's New"]
# Which of a post's topics its card names: the one that says most.
FIRST = ["What's New", 'Reviews', 'WooCommerce Tutorials', 'Boost Sales', 'WordPress', 'eCommerce', 'WooCommerce']
SAME = {'Updates': "What's New", 'YayMail': 'WooCommerce', 'Uncategorized': 'WooCommerce Tutorials'}

posts = json.loads((CAP / 'posts.json').read_text())
pics = json.loads((CAP / 'pictures.json').read_text())
cats = {c['id']: html.unescape(c['name']) for c in json.loads((CAP / 'categories.json').read_text())}
paths = {v.strip('/'): k for k, v in json.loads((ROOT / 'src/site.json').read_text())['paths'].items()}
text = lambda h: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h))).strip()

def picture(url, width):
    """Copies one picture as WebP and gives its name and size."""
    url = html.unescape(url)
    full = re.sub(r'-\d+x\d+(?=\.\w+$)', '', url)
    # The same picture can be there in several sizes, or as the WebP copy.
    stem = full.rsplit('.', 1)[0]
    same = [u for u in pics if u in (full, url) or re.fullmatch(re.escape(stem) + r'(-\d+x\d+)?\.\w+(\.webp)?', u)]
    files = [CAP / 'pictures' / pics[u]['file'] for u in same]
    files += [Path(f'{f}.webp') for f in files]
    files = [f for f in files if f.exists()]
    if not files: return None
    name = re.sub(r'[^a-z0-9.-]+', '-', Path(full.split('?')[0]).stem.lower()) + '.webp'
    if (IMG / name).exists(): return name, *Image.open(IMG / name).size
    im = max((Image.open(f) for f in files), key=lambda i: i.width)
    im = im.convert('RGBA' if 'A' in im.getbands() or im.mode == 'P' else 'RGB')
    if im.width > width: im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(IMG / name, quality=86, method=6)
    return name, im.width, im.height

def link(match):
    """A link to a page or an article that exists here opens here."""
    url = match[1]
    here = re.match(r'https?://(?:www\.)?yaycommerce\.com/([^?#]*?)/?(?:\?[^#]*)?(#[\w-]+)?$', html.unescape(url))
    if here:
        slug, part = here[1], here[2] or ''
        if slug in FULL: return f'<a href="post-{slug}.html{part}">'
        if slug in paths and slug: return f'<a href="{paths[slug]}.html{part}">'
    if url.startswith('#'): return f'<a href="{url}">'
    return f'<a href="{url}">'

def body(post):
    h = post['content']['rendered']
    h = re.sub(r'<!--.*?-->', '', h, flags=re.S)
    h = re.sub(r'<div class="[^"]*yoast-table-of-contents">.*?</div>', '', h, flags=re.S)
    # "Here are some other articles" and its list: the page has its own.
    h = re.sub(r'(?:<p class="wp-block-paragraph">(?:(?!</p>).)*:\s*</p>\s*)?<ul class="wp-block-latest-posts.*?</ul>', '', h, flags=re.S)
    h = re.sub(r'<strong class="schema-faq-question">(.*?)</strong>', r'<h3>\1</h3>', h, flags=re.S)
    h = re.sub(r'<a\b[^>]*?class="wp-block-button__link[^>]*?href="([^"]+)"[^>]*>(.*?)</a>',
               lambda m: link(m).replace('<a ', '<a class="btn btn--secondary btn--md" ') + text(m[2]) + '</a>', h, flags=re.S)
    h = re.sub(r'<a\b(?![^>]*class="btn)[^>]*?href="([^"]*)"[^>]*>', link, h)
    def img(m):
        src = re.search(r'src="([^"]+)"', m[0])[1]; alt = (re.search(r'alt="([^"]*)"', m[0]) or ['', ''])[1]
        got = picture(src, 1440)
        if not got: print('  picture missing', src); return ''
        return f'<img src="assets/img/blog/{got[0]}" alt="{alt}" width="{got[1]}" height="{got[2]}" loading="lazy" decoding="async">'
    h = re.sub(r'<img\b[^>]*>', img, h)
    h = re.sub(r'<figure class="wp-block-table[^"]*">(.*?)</figure>', r'<div class="post__table" tabindex="0" role="region" aria-label="Table">\1</div>', h, flags=re.S)
    # Keep only the markup the article styles know.
    h = re.sub(r'<(p|ul|ol|li|strong|em|table|thead|tbody|tr|td|th|figure|figcaption|h[2-6]|blockquote)\b(?! id)[^>]*>', lambda m: f'<{m[1]}>', h)
    h = re.sub(r'<div class="(?!post__table)[^"]*"[^>]*>|<div>|</div>(?!\s*$)', lambda m: m[0] if m[0] == '</div>' else '', h)
    h = re.sub(r'</table>\s*</div>', '</table>@@', h).replace('</div>', '').replace('</table>@@', '</table></div>')
    n = [0]
    def head(m):
        n[0] += 1; old = re.search(r'id="([^"]+)"', m[0])
        slug = old[1] if old else re.sub(r'[^a-z0-9]+', '-', text(m[2]).lower()).strip('-')
        return f'<h2 id="{slug}">{m[2].strip()}</h2>'
    h = re.sub(r'<h2([^>]*)>(.*?)</h2>', head, h, flags=re.S)
    h = re.sub(r'<(h[3-6]) [^>]*id="([^"]+)"[^>]*>', r'<\1 id="\2">', h)
    h = re.sub(r'<p>\s*(?:&nbsp;)?\s*</p>', '', h)
    # The site writes plain hyphens, never em dashes.
    h = re.sub(r'\s*(?:\u2014|&#8212;|&mdash;)\s*', ' - ', h)
    return re.sub(r'\n\s*\n+', '\n', h).strip() + '\n'

order = [p for p in posts if p['sticky']] + [p for p in posts if not p['sticky']]
cards, authors, count = [], {}, 0
for post in order:
    slug = post['slug']; yoast = post['yoast_head_json']
    if count >= CARDS and slug not in FULL: continue
    og = (yoast.get('og_image') or [{}])[0].get('url')
    banner = og and picture(og, 1200)
    if not banner: print('no banner', slug); continue
    count += 1
    name = yoast.get('author')
    for part in yoast.get('schema', {}).get('@graph', []):
        if part.get('@type') == 'Person' or 'Person' in part.get('@type', []):
            face = picture(re.sub(r's=\d+', 's=160', part.get('image', {}).get('url', '')), 160) if part.get('image') else None
            authors[name] = {'photo': face[0] if face else None, 'bio': html.unescape(part.get('description', ''))}
    its = []
    for c in post['categories']:
        c = SAME.get(cats[c], cats[c])
        if c in TOPICS and c not in its: its.append(c)
    its.sort(key=FIRST.index)
    card = {'slug': slug, 'title': html.unescape(post['title']['rendered']), 'excerpt': html.unescape(yoast.get('description', '')) or text(post['excerpt']['rendered']),
            'author': name, 'image': banner[0], 'updated': post['modified'][:10], 'cats': its or ['WooCommerce']}
    if banner[1:] != (1200, 628): print('banner size', slug, banner)
    if slug in FULL:
        b = body(post); (POSTS / f'{slug}.html').write_text(b)
        card['minutes'] = max(1, round(len(text(b).split()) / 230))
        if FULL[slug]: card['plugin'] = FULL[slug]
    cards.append(card)
(POSTS / 'posts.json').write_text(json.dumps({'topics': TOPICS, 'authors': authors, 'plugins': PLUGINS, 'posts': cards}, indent=1, ensure_ascii=False) + '\n')
print(len(cards), 'cards'); print(json.dumps(authors, indent=1, ensure_ascii=False))
