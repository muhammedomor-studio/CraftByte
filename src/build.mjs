// Builds the static shop into dist/ and the server price list into src/catalog.js
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from 'node:fs';

const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const s = read('data/settings.json');
const all = read('data/products.json');
const SITE = (process.env.SITE_URL || 'https://craftbyte.muhammedomor-dev.workers.dev').replace(/\/+$/, '');
const REPO = process.env.GITHUB_REPOSITORY || 'muhammedomor-studio/craftbyte';

const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const paras = (t) => String(t || '').split('\n').filter((x) => x.trim()).map((x) => `<p>${e(x)}</p>`).join('');
const money = (n) => (Number(n) > 0 ? `৳${Number(n)}` : 'ফ্রি');
const phone = (n) => String(n || '').replace(/[^\d+]/g, '');
const wa = (n) => { const d = String(n || '').replace(/\D/g, ''); return d.startsWith('01') ? '88' + d : d; };

const seen = new Set();
for (const p of all) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(p.slug || '') || seen.has(p.slug)) throw new Error('Bad or duplicate slug: ' + p.slug);
  seen.add(p.slug);
}
const live = all.filter((p) => p.active);

function page(path, title, desc, body, { image = '/assets/og.jpg', ld, noindex } = {}) {
  const url = SITE + '/' + path;
  const html = `<!doctype html>
<html lang="bn"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(title)}</title><meta name="description" content="${e(desc)}">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${e(url)}">`}
<meta property="og:type" content="website"><meta property="og:title" content="${e(title)}">
<meta property="og:description" content="${e(desc)}"><meta property="og:url" content="${e(url)}">
<meta property="og:image" content="${e(SITE + image)}"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#05070a">
<link rel="icon" href="/assets/favicon.png"><link rel="apple-touch-icon" href="/assets/icon-180.png">
<link rel="stylesheet" href="/style.css">
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}
</head><body>
<header><a class="brand" href="/"><img src="/assets/logo.png" alt="" width="38" height="38">${e(s.name)}</a>
<nav><a href="/order/">আমার অর্ডার</a><a href="/contact/">যোগাযোগ</a></nav></header>
${s.notice ? `<div class="notice">${e(s.notice)}</div>` : ''}
<main>${body}</main>
<footer><img src="/assets/logo.png" alt="${e(s.name)}" width="56" height="56" loading="lazy">
<p>${e(s.footer)}</p>
<p><a href="/">হোম</a> · <a href="/order/">আমার অর্ডার</a> · <a href="/terms/">শর্তাবলি</a> · <a href="/contact/">যোগাযোগ</a></p>
<small>© ${new Date().getFullYear()} ${e(s.name)}</small></footer>
${s.whatsapp ? `<a class="wa" href="https://wa.me/${wa(s.whatsapp)}" rel="noopener">WhatsApp</a>` : ''}
<script src="/shop.js" defer></script>
</body></html>`;
  mkdirSync('dist/' + path, { recursive: true });
  writeFileSync('dist/' + path + 'index.html', html);
}

const card = (p) => `<a class="card" href="/p/${p.slug}/" data-cat="${e(p.category)}" data-text="${e((p.title + ' ' + p.summary + ' ' + p.category).toLowerCase())}">
<img src="/${e(p.image || 'assets/logo.png')}" alt="${e(p.title)}" loading="lazy">
<div><small>${e(p.category)}</small><h3>${e(p.title)}</h3><p>${e(p.summary)}</p>
<b>${money(p.price)}</b>${p.oldPrice > p.price ? ` <s>৳${Number(p.oldPrice)}</s>` : ''}</div></a>`;

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/admin', { recursive: true });
cpSync('assets', 'dist/assets', { recursive: true });
cpSync('src/style.css', 'dist/style.css');
cpSync('src/shop.js', 'dist/shop.js');
writeFileSync('dist/admin/index.html', readFileSync('admin/index.html', 'utf8').replaceAll('__REPO__', REPO));

const cats = [...new Set(live.map((p) => p.category).filter(Boolean))];
page('', `${s.name} | ${s.tagline}`, s.footer, `
<section class="hero"><img src="/assets/logo.png" alt="${e(s.name)}" width="150" height="150"><h1>${e(s.name)}</h1><p>${e(s.tagline)}</p></section>
${live.length ? `<input id="q" type="search" placeholder="পণ্য খুঁজুন…" aria-label="পণ্য খুঁজুন">
<div class="chips"><button class="on" data-c="">সব</button>${cats.map((c) => `<button data-c="${e(c)}">${e(c)}</button>`).join('')}</div>
<div class="grid">${live.map(card).join('')}</div>` : '<p class="empty">শীঘ্রই পণ্য আসছে।</p>'}`,
  { ld: { '@context': 'https://schema.org', '@type': 'Organization', name: s.name, url: SITE, logo: SITE + '/assets/logo.png' } });

for (const p of live) {
  const image = '/' + (p.image || 'assets/og.jpg');
  page(`p/${p.slug}/`, `${p.title} | ${s.name}`, p.summary, `
<article class="product"><img src="/${e(p.image || 'assets/logo.png')}" alt="${e(p.title)}">
<div><small>${e(p.category)}</small><h1>${e(p.title)}</h1><p class="lead">${e(p.summary)}</p>
<p class="price"><b>${money(p.price)}</b>${p.oldPrice > p.price ? ` <s>৳${Number(p.oldPrice)}</s>` : ''}</p>
${p.price > 0 ? `<button class="btn" data-buy="${p.slug}">এখনই কিনুন</button>` : `<a class="btn" href="/api/download?free=${p.slug}">ফ্রি ডাউনলোড</a>`}
<p class="msg" role="status"></p>${paras(p.description)}</div></article>`,
    { image, ld: { '@context': 'https://schema.org', '@type': 'Product', name: p.title, description: p.summary, image: SITE + image,
      offers: { '@type': 'Offer', price: Number(p.price), priceCurrency: 'BDT', availability: 'https://schema.org/InStock', url: `${SITE}/p/${p.slug}/` } } });
}

page('order/', `আমার অর্ডার | ${s.name}`, 'অর্ডারের অবস্থা ও ডাউনলোড', `
<section class="box"><h1>আমার অর্ডার</h1><p>অর্ডার আইডি দিয়ে পেমেন্ট যাচাই ও ডাউনলোড করুন।</p>
<form id="find"><input id="oid" placeholder="ord_…" required><button class="btn">যাচাই করুন</button></form>
<div id="result" role="status"></div></section>`, { noindex: true });

page('contact/', `যোগাযোগ | ${s.name}`, `${s.name}-এর সাথে যোগাযোগ`, `
<section class="box"><h1>যোগাযোগ</h1>
${s.whatsapp ? `<p><a class="btn" href="https://wa.me/${wa(s.whatsapp)}">WhatsApp: ${e(s.whatsapp)}</a></p>` : ''}
${s.support ? `<p>সাপোর্ট: <a href="tel:${e(phone(s.support))}">${e(s.support)}</a></p>` : ''}
${s.email ? `<p>ইমেইল: <a href="mailto:${e(s.email)}">${e(s.email)}</a></p>` : ''}
${!s.whatsapp && !s.support && !s.email ? '<p>শীঘ্রই যোগাযোগের তথ্য যুক্ত হবে।</p>' : ''}</section>`);

page('terms/', `শর্তাবলি | ${s.name}`, 'কেনাকাটার শর্তাবলি', `<section class="box"><h1>শর্তাবলি</h1>${paras(s.terms)}</section>`);

const urls = ['', 'contact/', 'terms/', ...live.map((p) => `p/${p.slug}/`)];
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${e(SITE + '/' + u)}</loc></url>`).join('')}</urlset>`);
writeFileSync('dist/robots.txt', `User-agent: *\nDisallow: /admin/\nDisallow: /api/\nSitemap: ${SITE}/sitemap.xml\n`);

// Server side catalog: includes hidden products so earlier buyers can still download.
const catalog = Object.fromEntries(all.map((p) => [p.slug, { title: p.title, price: Number(p.price) || 0, file: p.file || '', active: !!p.active }]));
writeFileSync('src/catalog.js', `export default ${JSON.stringify(catalog)};\n`);
console.log(`Built ${live.length} product page(s) for ${SITE}`);
