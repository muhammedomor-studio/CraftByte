// Builds the static shop into dist/ and the server price list into src/catalog.js
import { terms, privacy, refund, UPDATED } from './policies.mjs';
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

const icon = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const WA_ICON = '<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><path fill="none" stroke="#fff" stroke-width="2.4" d="M16 3.5a12.5 12.5 0 00-10.7 19L3.8 28.2l5.9-1.5A12.5 12.5 0 1016 3.5z"/><path fill="#fff" d="M11.6 9.8c.4 0 .8 0 1 .1l1.4 3.4c.2.4-.6 1.4-.9 1.8 1.2 2.4 3.1 4.1 5.5 5.2.4-.4 1.1-1.5 1.5-1.8l3.3 1.6c.1 1.9-1.5 3.3-3.2 3.4-4.6.2-11.3-6-11.2-10.4.1-1.5 1.2-3.3 2.6-3.3z"/></svg>';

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
<nav><a class="desk" href="/#products">পণ্য</a><a class="desk" href="/account/">আমার কেনাকাটা</a><a class="desk" href="/contact/">যোগাযোগ</a><button type="button" class="user" id="user">লগইন</button></nav></div></header>
${s.notice ? `<div class="notice">${e(s.notice)}</div>` : ''}
<main>${body}</main>
<footer><div class="foot">
<div><a class="brand" href="/"><img src="/assets/logo.png" alt="" width="44" height="44">${e(s.name)}</a><p>${e(s.footer)}</p></div>
<div><strong>লিংক</strong><a href="/">হোম</a><a href="/order/">আমার অর্ডার</a><a href="/account/">আমার কেনাকাটা</a></div>
<div><strong>পলিসি</strong><a href="/terms/">শর্তাবলি</a><a href="/privacy/">প্রাইভেসি পলিসি</a><a href="/refund/">রিফান্ড পলিসি</a></div>
<div><strong>সহায়তা</strong><a href="/contact/">যোগাযোগ</a>${s.support ? `<a href="tel:${e(phone(s.support))}">${e(s.support)}</a>` : ''}${s.email ? `<a href="mailto:${e(s.email)}">${e(s.email)}</a>` : ''}</div>
</div><div class="copy">© ${new Date().getFullYear()} ${e(s.name)} · বিকাশ ও নগদে পেমেন্ট</div></footer>
${s.whatsapp ? `<a class="wa" href="https://wa.me/${wa(s.whatsapp)}" rel="noopener" aria-label="WhatsApp-এ মেসেজ দিন">${WA_ICON}</a>` : ''}
<nav class="tabs"><a href="/">${icon('M3 11l9-8 9 8M5 10v10h14V10')}হোম</a><a href="/#products">${icon('M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z')}পণ্য</a><a href="/account/">${icon('M6 8h12l1 12H5zM9 8a3 3 0 016 0')}কেনাকাটা</a><a href="/contact/">${icon('M4 5h16v11H9l-5 4z')}যোগাযোগ</a></nav>
<script type="module" src="/auth.js"></script>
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
writeFileSync('dist/auth.js', readFileSync('src/auth.js', 'utf8').replace('__FIREBASE__', JSON.stringify(read('src/firebase-config.json'))));
writeFileSync('dist/shop.js', readFileSync('src/shop.js', 'utf8').replaceAll('__API__', API));
writeFileSync('dist/admin/index.html', rebase(readFileSync('admin/index.html', 'utf8').replaceAll('__REPO__', REPO).replaceAll('__API__', API)));

const cats = [...new Set(live.map((p) => p.category).filter(Boolean))];
page('', `${s.name} | ${s.tagline}`, s.footer, `
<section class="hero">
<div class="hero-text"><span class="pill">ডিজিটাল মার্কেট</span><h1>${e(s.tagline)}</h1><p>${e(s.footer)}</p>
<div class="cta"><a class="btn" href="#products">কেনাকাটা শুরু করুন</a><a class="btn ghost" href="/account/">আমার কেনাকাটা</a></div></div>
<div class="hero-art"><img src="/assets/logo.png" alt="${e(s.name)}" width="300" height="300"></div></section>
<section class="features">
<div>${icon('M13 2L4 14h7l-1 8 9-12h-7z')}<strong>দ্রুত ডাউনলোড</strong><span>পেমেন্ট যাচাই হলেই ফাইল</span></div>
<div>${icon('M3 7h18v11H3zM3 10h18')}<strong>বিকাশ ও নগদ</strong><span>দেশি পেমেন্টে সহজে কিনুন</span></div>
<div>${icon('M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5')}<strong>সংরক্ষিত কেনাকাটা</strong><span>Google অ্যাকাউন্টে থেকে যায়</span></div>
<div>${icon('M4 5h16v11H9l-5 4z')}<strong>সরাসরি সহায়তা</strong><span>সমস্যা হলে আমাদের জানান</span></div></section>
${cats.length > 1 ? `<h2>ক্যাটাগরি</h2><div class="cats">${cats.map((c) => `<a href="#products" data-go="${e(c)}"><strong>${e(c)}</strong><span>${live.filter((p) => p.category === c).length}টি পণ্য</span></a>`).join('')}</div>` : ''}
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
<details><summary>টাকা দিয়েও ফাইল পাইনি?</summary><p>অর্ডার আইডি ও ট্রানজেকশন আইডি নিয়ে <a href="/contact/">যোগাযোগ করুন</a>।</p></details>
<details><summary>রিফান্ড পাওয়া যায়?</summary><p>সাধারণত না। ব্যতিক্রমগুলো <a href="/refund/">রিফান্ড পলিসিতে</a> লেখা আছে।</p></details>
<section class="band"><h2>সাহায্য দরকার?</h2><p>কেনার আগে বা পরে যেকোনো প্রশ্ন করুন।</p><a class="btn" href="/contact/">যোগাযোগ করুন</a></section>`,
  { ld: { '@context': 'https://schema.org', '@type': 'Organization', name: s.name, url: SITE, logo: SITE + '/assets/logo.png' } });

for (const p of live) {
  const image = '/' + (p.image || 'assets/og.jpg');
  page(`p/${p.slug}/`, `${p.title} | ${s.name}`, p.summary, `
<p class="crumbs"><a href="/">হোম</a> / ${e(p.category)} / ${e(p.title)}</p>
<article class="product"><img src="/${e(p.image || 'assets/logo.png')}" alt="${e(p.title)}">
<div><small>${e(p.category)}</small><h1>${e(p.title)}</h1><p class="lead">${e(p.summary)}</p>
<p class="price"><b>${money(p.price)}</b>${p.oldPrice > p.price ? ` <s>৳${Number(p.oldPrice)}</s>` : ''}</p>
${p.price > 0 ? `<div class="coupon"><input id="coupon" placeholder="কুপন কোড থাকলে দিন" maxlength="24"><button type="button" class="btn ghost" id="apply" data-slug="${p.slug}">প্রয়োগ</button></div>` : ''}
${p.price > 0 ? `<div class="buyer"><input id="bname" placeholder="আপনার নাম (ইনভয়েসে থাকবে)" maxlength="60" autocomplete="name"><input id="bphone" placeholder="মোবাইল নম্বর (ঐচ্ছিক)" inputmode="tel" maxlength="20" autocomplete="tel"></div>
<label class="agree"><input type="checkbox" id="agree" autocomplete="off"><span>আমি <a href="/terms/" target="_blank">শর্তাবলি</a>, <a href="/privacy/" target="_blank">প্রাইভেসি পলিসি</a> ও <a href="/refund/" target="_blank">রিফান্ড পলিসি</a> পড়েছি ও মেনে নিচ্ছি। ডিজিটাল পণ্যে সাধারণত রিফান্ড নেই।</span></label>
<button class="btn wide" data-buy="${p.slug}">এখনই কিনুন</button>` : `<a class="btn wide" href="/api/download?free=${p.slug}">ফ্রি ডাউনলোড</a>`}
<p class="msg" role="status"></p>
<ul class="safe"><li>ডিজিটাল পণ্য, কুরিয়ার নেই</li><li>পেমেন্ট যাচাই হলে ডাউনলোড</li><li>Google অ্যাকাউন্টে কেনা জিনিস সংরক্ষিত থাকে</li></ul>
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

page('account/', `আমার কেনাকাটা | ${s.name}`, 'আপনার কেনা পণ্য', `
<section class="box" id="account"><h1>আমার কেনাকাটা</h1><p id="who">Google দিয়ে লগইন করলে আপনার কেনা সব পণ্য এখানে পাবেন।</p>
<button class="btn" id="login">Google দিয়ে লগইন</button>
<div id="purchases"></div>
<p><a href="/order/">অর্ডার আইডি দিয়ে পুরনো কেনাকাটা যুক্ত করুন</a></p></section>`, { noindex: true });

page('contact/', `যোগাযোগ | ${s.name}`, `${s.name}-এর সাথে যোগাযোগ`, `
<section class="box"><h1>যোগাযোগ</h1>
${s.whatsapp ? `<p><a class="btn" href="https://wa.me/${wa(s.whatsapp)}">WhatsApp: ${e(s.whatsapp)}</a></p>` : ''}
${s.support ? `<p>সাপোর্ট: <a href="tel:${e(phone(s.support))}">${e(s.support)}</a></p>` : ''}
${s.email ? `<p>ইমেইল: <a href="mailto:${e(s.email)}">${e(s.email)}</a></p>` : ''}
${!s.whatsapp && !s.support && !s.email ? '<p>শীঘ্রই যোগাযোগের তথ্য যুক্ত হবে।</p>' : ''}</section>`);

const POLICIES = [['terms/', 'শর্তাবলি', terms], ['privacy/', 'প্রাইভেসি পলিসি', privacy], ['refund/', 'রিফান্ড পলিসি', refund]];
for (const [path, title, sections] of POLICIES) {
  page(path, `${title} | ${s.name}`, `${s.name}-এর ${title}`, `
<article class="policy"><h1>${title}</h1><p class="lead">সর্বশেষ হালনাগাদ: ${UPDATED}</p>
<nav class="ptabs">${POLICIES.map(([p, t]) => `<a href="/${p}"${p === path ? ' class="on"' : ''}>${t}</a>`).join('')}</nav>
${sections.map(([h, ps]) => `<section><h2>${h}</h2>${ps.map((x) => `<p>${x}</p>`).join('')}</section>`).join('')}
${path === 'terms/' && s.terms ? `<section><h2>অতিরিক্ত তথ্য</h2>${paras(s.terms)}</section>` : ''}
<p><a class="btn" href="/contact/">প্রশ্ন থাকলে যোগাযোগ করুন</a></p></article>`);
}

writeFileSync('dist/site.webmanifest', JSON.stringify({ name: s.name, short_name: s.name, start_url: BASE + '/', display: 'standalone', background_color: '#05080c', theme_color: '#05080c', icons: [{ src: BASE + '/assets/logo.png', sizes: '512x512', type: 'image/png' }] }));

page('404/', `পেজ পাওয়া যায়নি | ${s.name}`, 'পেজ পাওয়া যায়নি', '<section class="box"><h1>পেজটি পাওয়া যায়নি</h1><p><a class="btn" href="/">হোমে যান</a></p></section>', { noindex: true });
cpSync('dist/404/index.html', 'dist/404.html');

const urls = ['', 'contact/', 'terms/', 'privacy/', 'refund/', ...live.map((p) => `p/${p.slug}/`)];
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${e(SITE + '/' + u)}</loc></url>`).join('')}</urlset>`);

// Server side catalog: includes hidden products so earlier buyers can still download.
const catalog = Object.fromEntries(all.map((p) => [p.slug, { title: p.title, price: Number(p.price) || 0, file: p.file || '', active: !!p.active }]));
writeFileSync('src/catalog.js', `export default ${JSON.stringify(catalog)};\n`);
console.log(`Built ${live.length} product page(s) for ${SITE}`);
