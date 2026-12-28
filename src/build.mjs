// Builds the static shop into dist/ and the server price list into src/catalog.js
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from 'node:fs';

const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const s = read('data/settings.json');
const all = read('data/products.json');
const SITE = (process.env.SITE_URL || 'https://omor.is-a.dev/CraftByte').replace(/\/+$/, '');
const BASE = new URL(SITE).pathname.replace(/\/+$/, ''); // "/CraftByte"
const API = (process.env.API_URL || 'https://craftbyte.muhammedomor-dev.workers.dev').replace(/\/+$/, '');
// Point API links at the Worker and local links below the sub-folder.
const rebase = (html) => html.replaceAll('href="/api/', `href="${API}/api/`).replace(/(href|src)="\/(?!\/)/g, `$1="${BASE}/`);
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
<link rel="manifest" href="/site.webmanifest">
<link rel="stylesheet" href="/style.css">
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}
</head><body>
<header><div class="bar"><a class="brand" href="/"><img src="/assets/logo.png" alt="" width="40" height="40">${e(s.name)}</a>
<nav><a href="/#products">পণ্য</a><a href="/order/">আমার অর্ডার</a><a href="/contact/">যোগাযোগ</a></nav></div></header>
${s.notice ? `<div class="notice">${e(s.notice)}</div>` : ''}
<main>${body}</main>
<footer><div class="foot">
<div><a class="brand" href="/"><img src="/assets/logo.png" alt="" width="44" height="44">${e(s.name)}</a><p>${e(s.footer)}</p></div>
<div><strong>লিংক</strong><a href="/">হোম</a><a href="/order/">আমার অর্ডার</a><a href="/terms/">শর্তাবলি</a></div>
<div><strong>সহায়তা</strong><a href="/contact/">যোগাযোগ</a>${s.support ? `<a href="tel:${e(phone(s.support))}">${e(s.support)}</a>` : ''}${s.email ? `<a href="mailto:${e(s.email)}">${e(s.email)}</a>` : ''}</div>
</div><div class="copy">© ${new Date().getFullYear()} ${e(s.name)} · বিকাশ ও নগদে পেমেন্ট</div></footer>
${s.whatsapp ? `<a class="wa" href="https://wa.me/${wa(s.whatsapp)}" rel="noopener">WhatsApp</a>` : ''}
<script src="/shop.js" defer></script>
</body></html>`;
  mkdirSync('dist/' + path, { recursive: true });
  writeFileSync('dist/' + path + 'index.html', rebase(html));
}

const card = (p) => `<a class="card" href="/p/${p.slug}/" data-cat="${e(p.category)}" data-text="${e((p.title + ' ' + p.summary + ' ' + p.category).toLowerCase())}">
${p.price === 0 ? '<span class="tag">ফ্রি</span>' : p.oldPrice > p.price ? `<span class="tag">${Math.round((1 - p.price / p.oldPrice) * 100)}% ছাড়</span>` : ''}
<img src="/${e(p.image || 'assets/logo.png')}" alt="${e(p.title)}" loading="lazy">
<div><small>${e(p.category)}</small><h3>${e(p.title)}</h3><p>${e(p.summary)}</p>
<b>${money(p.price)}</b>${p.oldPrice > p.price ? ` <s>৳${Number(p.oldPrice)}</s>` : ''}</div></a>`;

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/admin', { recursive: true });
cpSync('assets', 'dist/assets', { recursive: true });
cpSync('src/style.css', 'dist/style.css');
writeFileSync('dist/shop.js', readFileSync('src/shop.js', 'utf8').replaceAll('__API__', API));
writeFileSync('dist/admin/index.html', rebase(readFileSync('admin/index.html', 'utf8').replaceAll('__REPO__', REPO).replaceAll('__API__', API)));

const cats = [...new Set(live.map((p) => p.category).filter(Boolean))];
page('', `${s.name} | ${s.tagline}`, s.footer, `
<section class="hero"><img src="/assets/logo.png" alt="${e(s.name)}" width="170" height="170"><h1>${e(s.tagline)}</h1><p>${e(s.footer)}</p>
<a class="btn" href="#products">পণ্য দেখুন</a></section>
<section class="features">
<div><strong>দ্রুত ডাউনলোড</strong><span>পেমেন্ট যাচাই হলেই ফাইল</span></div>
<div><strong>বিকাশ ও নগদ</strong><span>দেশি পেমেন্টে সহজে কিনুন</span></div>
<div><strong>সরাসরি সহায়তা</strong><span>সমস্যা হলে আমাদের জানান</span></div></section>
<h2 id="products">আমাদের পণ্য</h2>
${live.length ? `<input id="q" type="search" placeholder="পণ্য খুঁজুন…" aria-label="পণ্য খুঁজুন">
<div class="chips"><button class="on" data-c="">সব</button>${cats.map((c) => `<button data-c="${e(c)}">${e(c)}</button>`).join('')}</div>
<div class="grid">${live.map(card).join('')}</div>` : '<p class="empty">শীঘ্রই পণ্য আসছে।</p>'}
<h2>যেভাবে কিনবেন</h2>
<section class="steps">
<div><i>১</i><strong>পণ্য বেছে নিন</strong><span>বিবরণ পড়ে "এখনই কিনুন" চাপুন</span></div>
<div><i>২</i><strong>পেমেন্ট করুন</strong><span>বিকাশ বা নগদে, পেমেন্ট পেজের নির্দেশনা মেনে</span></div>
<div><i>৩</i><strong>ডাউনলোড করুন</strong><span>"আমার অর্ডার" পেজ থেকে</span></div></section>
<h2>সাধারণ প্রশ্ন</h2>
<details><summary>কুরিয়ারে কিছু পাঠানো হয়?</summary><p>না। সব পণ্য ডিজিটাল, অনলাইনে ডাউনলোড করবেন।</p></details>
<details><summary>ডাউনলোড পেজ বন্ধ হয়ে গেলে?</summary><p>"আমার অর্ডার" পেজে অর্ডার আইডি দিলেই আবার পাবেন।</p></details>
<details><summary>টাকা দিয়েও ফাইল পাইনি?</summary><p>অর্ডার আইডি ও ট্রানজেকশন আইডি নিয়ে <a href="/contact/">যোগাযোগ করুন</a>।</p></details>`,
  { ld: { '@context': 'https://schema.org', '@type': 'Organization', name: s.name, url: SITE, logo: SITE + '/assets/logo.png' } });

for (const p of live) {
  const image = '/' + (p.image || 'assets/og.jpg');
  page(`p/${p.slug}/`, `${p.title} | ${s.name}`, p.summary, `
<p class="crumbs"><a href="/">হোম</a> / ${e(p.category)} / ${e(p.title)}</p>
<article class="product"><img src="/${e(p.image || 'assets/logo.png')}" alt="${e(p.title)}">
<div><small>${e(p.category)}</small><h1>${e(p.title)}</h1><p class="lead">${e(p.summary)}</p>
<p class="price"><b>${money(p.price)}</b>${p.oldPrice > p.price ? ` <s>৳${Number(p.oldPrice)}</s>` : ''}</p>
${p.price > 0 ? `<div class="buyer"><input id="bname" placeholder="আপনার নাম (ইনভয়েসে থাকবে)" maxlength="60" autocomplete="name"><input id="bphone" placeholder="মোবাইল নম্বর (ঐচ্ছিক)" inputmode="tel" maxlength="20" autocomplete="tel"></div>
<button class="btn wide" data-buy="${p.slug}">এখনই কিনুন</button>` : `<a class="btn wide" href="/api/download?free=${p.slug}">ফ্রি ডাউনলোড</a>`}
<p class="msg" role="status"></p>
<ul class="safe"><li>ডিজিটাল পণ্য, কুরিয়ার নেই</li><li>পেমেন্ট যাচাই হলে ডাউনলোড</li><li>অর্ডার আইডি দিয়ে পরে আবার নামানো যায়</li></ul>
<h3>বিস্তারিত</h3>${paras(p.description)}</div></article>
${p.shots?.length ? `<h2>স্ক্রিনশট</h2><div class="shots">${p.shots.map((x, i) => `<a href="/${e(x)}" target="_blank"><img src="/${e(x)}" alt="${e(p.title)} স্ক্রিনশট ${i + 1}" loading="lazy"></a>`).join('')}</div>` : ''}
${live.some((x) => x.slug !== p.slug && x.category === p.category) ? `<h2>আরও দেখুন</h2><div class="grid">${live.filter((x) => x.slug !== p.slug && x.category === p.category).slice(0, 4).map(card).join('')}</div>` : ''}`,
    { image, ld: { '@context': 'https://schema.org', '@type': 'Product', name: p.title, description: p.summary, image: SITE + image,
      offers: { '@type': 'Offer', price: Number(p.price), priceCurrency: 'BDT', availability: 'https://schema.org/InStock', url: `${SITE}/p/${p.slug}/` } } });
}

page('order/', `আমার অর্ডার | ${s.name}`, 'অর্ডারের অবস্থা ও ডাউনলোড', `
<section class="box"><h1>আমার অর্ডার</h1><p>অর্ডার আইডি দিয়ে পেমেন্ট যাচাই ও ডাউনলোড করুন।</p>
<form id="find"><input id="oid" placeholder="ord_…" required><button class="btn">যাচাই করুন</button></form>
<div id="result" role="status"></div></section>`, { noindex: true });

page('invoice/', `ইনভয়েস | ${s.name}`, 'অর্ডারের ইনভয়েস', `
<section class="invoice" id="invoice" hidden>
<div class="inv-head"><div><img src="/assets/logo.png" alt="" width="64" height="64"><strong>${e(s.name)}</strong><span>${e(SITE.replace(/^https?:\/\//, ''))}</span></div>
<div><h1>ইনভয়েস</h1><span class="paid">পরিশোধিত</span></div></div>
<table id="inv-rows"></table>
<p class="inv-help">${[s.support && 'সাপোর্ট: ' + s.support, s.whatsapp && 'WhatsApp: ' + s.whatsapp, s.email].filter(Boolean).map(e).join(' · ')}</p>
<p class="inv-help">${e(s.name)} থেকে কেনাকাটার জন্য ধন্যবাদ।</p></section>
<p class="inv-actions" id="inv-msg" role="status">ইনভয়েস তৈরি হচ্ছে…</p>
<p class="inv-actions"><button class="btn" id="print" hidden>PDF ডাউনলোড / প্রিন্ট</button></p>`, { noindex: true });

page('contact/', `যোগাযোগ | ${s.name}`, `${s.name}-এর সাথে যোগাযোগ`, `
<section class="box"><h1>যোগাযোগ</h1>
${s.whatsapp ? `<p><a class="btn" href="https://wa.me/${wa(s.whatsapp)}">WhatsApp: ${e(s.whatsapp)}</a></p>` : ''}
${s.support ? `<p>সাপোর্ট: <a href="tel:${e(phone(s.support))}">${e(s.support)}</a></p>` : ''}
${s.email ? `<p>ইমেইল: <a href="mailto:${e(s.email)}">${e(s.email)}</a></p>` : ''}
${!s.whatsapp && !s.support && !s.email ? '<p>শীঘ্রই যোগাযোগের তথ্য যুক্ত হবে।</p>' : ''}</section>`);

page('terms/', `শর্তাবলি | ${s.name}`, 'কেনাকাটার শর্তাবলি', `<section class="box"><h1>শর্তাবলি</h1>${paras(s.terms)}</section>`);

writeFileSync('dist/site.webmanifest', JSON.stringify({ name: s.name, short_name: s.name, start_url: BASE + '/', display: 'standalone', background_color: '#05080c', theme_color: '#05080c', icons: [{ src: BASE + '/assets/logo.png', sizes: '512x512', type: 'image/png' }] }));

page('404/', `পেজ পাওয়া যায়নি | ${s.name}`, 'পেজ পাওয়া যায়নি', '<section class="box"><h1>পেজটি পাওয়া যায়নি</h1><p><a class="btn" href="/">হোমে যান</a></p></section>', { noindex: true });
cpSync('dist/404/index.html', 'dist/404.html');

const urls = ['', 'contact/', 'terms/', ...live.map((p) => `p/${p.slug}/`)];
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${e(SITE + '/' + u)}</loc></url>`).join('')}</urlset>`);

// Server side catalog: includes hidden products so earlier buyers can still download.
const catalog = Object.fromEntries(all.map((p) => [p.slug, { title: p.title, price: Number(p.price) || 0, file: p.file || '', active: !!p.active }]));
writeFileSync('src/catalog.js', `export default ${JSON.stringify(catalog)};\n`);
console.log(`Built ${live.length} product page(s) for ${SITE}`);
