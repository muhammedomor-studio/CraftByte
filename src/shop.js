const $ = (s) => document.querySelector(s);

// Search, category filter and sorting on the home page
let cat = '';
const grid = $('#all');
const boxes = document.querySelectorAll('.search input');
function filter() {
  if (!grid) return;
  const q = (boxes[0]?.value || '').trim().toLowerCase();
  let shown = 0;
  grid.querySelectorAll('.card').forEach((c) => {
    c.hidden = (cat && c.dataset.cat !== cat) || !c.dataset.text.includes(q);
    if (!c.hidden) shown++;
  });
  document.querySelectorAll('.promo').forEach((x) => { x.hidden = !!(q || cat); });
  $('#none').hidden = shown > 0;
  $('#list-title').textContent = q ? 'খোঁজার ফলাফল' : cat || 'সব পণ্য';
}
function pick(value) {
  cat = value;
  document.querySelectorAll('.chips button').forEach((b) => b.classList.toggle('on', b.dataset.c === value));
  filter();
}
document.querySelectorAll('.chips button').forEach((b) => b.addEventListener('click', () => pick(b.dataset.c)));
boxes.forEach((box) => box.addEventListener('input', filter));
if (grid) {
  const params = new URLSearchParams(location.search);
  boxes.forEach((box) => { box.value = params.get('q') || ''; box.form.addEventListener('submit', (ev) => { ev.preventDefault(); filter(); box.blur(); }); });
  pick(params.get('c') || '');
  const original = [...grid.children];
  $('#sort').addEventListener('change', (ev) => {
    const by = ev.target.value;
    grid.append(...(by ? [...original].sort((a, b) => (by === 'low' ? 1 : -1) * (a.dataset.price - b.dataset.price)) : original));
  });
}

// Banner slider
const slides = $('.slides');
if (slides) {
  const dots = $('.dots');
  const count = slides.children.length;
  const at = () => Math.round(slides.scrollLeft / slides.clientWidth);
  const go = (i) => slides.scrollTo({ left: i * slides.clientWidth, behavior: 'smooth' });
  for (let i = 0; i < count; i++) {
    const d = document.createElement('button');
    d.setAttribute('aria-label', 'ব্যানার ' + (i + 1));
    d.onclick = () => go(i);
    dots.append(d);
  }
  const mark = () => [...dots.children].forEach((d, i) => d.classList.toggle('on', i === at()));
  slides.addEventListener('scroll', mark, { passive: true });
  mark();
  let held = false;
  slides.addEventListener('pointerdown', () => { held = true; });
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setInterval(() => { if (!held && !document.hidden && slides.clientWidth) go((at() + 1) % count); }, 5000);
}

// Product gallery and sharing
document.querySelectorAll('.gallery .thumbs a').forEach((a) => a.addEventListener('click', (ev) => {
  ev.preventDefault();
  $('.gallery .thumbs .on').classList.remove('on');
  a.classList.add('on');
  $('#main').href = a.href;
  $('#main img').src = a.href;
}));
$('#share')?.addEventListener('click', async () => {
  const data = { title: document.title, url: location.href };
  if (navigator.share) return navigator.share(data).catch(() => {});
  await navigator.clipboard.writeText(data.url).catch(() => {});
  $('#share span').textContent = 'লিংক কপি হয়েছে';
});

// Buy
const save = (id) => { try { localStorage.setItem('cb_order', id); } catch {} };
const saved = () => { try { return localStorage.getItem('cb_order'); } catch { return null; } };

// Sign in (provided by auth.js)
const auth = () => window.cbAuth;
async function authed(path, init = {}) {
  const token = await auth().token();
  return fetch('__API__' + path, { ...init, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token } });
}
async function signIn() {
  if (!auth()) throw new Error('লগইন লোড হয়নি, পেজটি রিফ্রেশ করুন');
  if (!auth().user) await auth().signIn();
}

// Coupon preview
const ERR = {
  bad_coupon: 'কুপন কোডটি সঠিক নয় বা মেয়াদ শেষ।', login_required: 'আবার লগইন করুন।',
  other_account: 'এই অর্ডারটি অন্য অ্যাকাউন্টের। যে অ্যাকাউন্টে কিনেছিলেন, সেটিতে লগইন করুন।',
  claim_first: 'অর্ডারটি এখনো কোনো অ্যাকাউন্টে যুক্ত নয়। "আমার অর্ডার" পেজে আইডিটি দিন।',
  not_found: 'অর্ডার পাওয়া যায়নি।', not_owner: 'পণ্যটি নেওয়ার পরই রিভিউ দেওয়া যাবে।',
};
$('#apply')?.addEventListener('click', async () => {
  const msg = $('.msg');
  const res = await fetch('__API__/api/coupon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug: $('#apply').dataset.slug, coupon: $('#coupon').value }) }).catch(() => null);
  const data = res ? await res.json() : {};
  msg.textContent = res?.ok ? 'কুপন প্রয়োগ হয়েছে। এখন দাম ৳' + data.price : ERR[data.error] || 'কুপন যাচাই করা যায়নি।';
  if (res?.ok) document.querySelectorAll('[data-now]').forEach((x) => { x.textContent = '৳' + data.price; });
});

// Buy
document.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', async () => {
  const msg = $('.msg');
  if (!$('#agree').checked) {
    msg.textContent = 'কিনতে হলে আগে শর্তাবলির বক্সে টিক দিন।';
    $('.agree').classList.add('warn');
    return;
  }
  b.disabled = true;
  try {
    await signIn();
    msg.textContent = 'পেমেন্ট পেজ খোলা হচ্ছে…';
    const res = await authed('/api/buy', { method: 'POST', body: JSON.stringify({ slug: b.dataset.buy, name: $('#bname')?.value || auth().user.displayName, phone: $('#bphone')?.value, coupon: $('#coupon')?.value, agree: true }) });
    const data = await res.json();
    if (!res.ok) throw new Error(ERR[data.error] || data.error);
    save(data.id);
    location.href = data.pay_url;
  } catch (err) {
    msg.textContent = 'পেমেন্ট শুরু করা যায়নি: ' + err.message;
    b.disabled = false;
  }
}));

const make = (tag, text, cls) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (cls) el.className = cls; return el; };
const bn = (n) => Number(n).toLocaleString('bn-BD');

// Ask the server for a short-lived link, only the owner gets one.
async function download(id, button) {
  if (button) button.disabled = true;
  try {
    const res = await authed('/api/link', { method: 'POST', body: JSON.stringify({ id }) });
    const data = await res.json();
    if (!res.ok) throw new Error(ERR[data.error] || data.error);
    location.href = data.url;
  } catch (err) { alert('ডাউনলোড হয়নি: ' + err.message); }
  if (button) button.disabled = false;
}
function actions(id) {
  const get = make('button', 'ডাউনলোড', 'btn');
  get.type = 'button';
  get.onclick = () => download(id, get);
  const inv = make('a', 'ইনভয়েস', 'btn ghost');
  inv.href = (document.querySelector('.tabs a[href$="account/"]').getAttribute('href').replace(/account\/$/, 'invoice/')) + '?id=' + encodeURIComponent(id);
  return [get, inv];
}

// License key with a copy button
function keyBox(o) {
  if (!o.license) return o.licensePending ? [make('p', 'লাইসেন্স কী তৈরি হচ্ছে। একটু পরে পেজটি রিফ্রেশ করুন, না পেলে যোগাযোগ করুন।', 'keybox')] : [];
  const box = make('p', undefined, 'keybox');
  const copy = make('button', 'কপি', 'btn ghost');
  copy.type = 'button';
  copy.onclick = () => navigator.clipboard.writeText(o.license).then(() => { copy.textContent = 'কপি হয়েছে'; }).catch(() => {});
  box.append(make('span', 'লাইসেন্স কী'), make('code', o.license), copy);
  return [box];
}

// Free products
document.querySelectorAll('[data-free]').forEach((b) => b.addEventListener('click', async () => {
  const msg = $('#buy .msg');
  if (!$('#agree').checked) {
    msg.textContent = 'নিতে হলে আগে শর্তাবলির বক্সে টিক দিন।';
    $('.agree').classList.add('warn');
    return;
  }
  b.disabled = true;
  try {
    await signIn();
    const res = await authed('/api/get-free', { method: 'POST', body: JSON.stringify({ slug: b.dataset.free, name: $('#bname').value, phone: $('#bphone').value, agree: true }) });
    const data = await res.json();
    if (!res.ok) throw new Error(ERR[data.error] || data.error);
    save(data.id);
    msg.textContent = 'আপনার অ্যাকাউন্টে যুক্ত হয়েছে।';
    await purchases();
    await download(data.id);
  } catch (err) { msg.textContent = 'হয়নি: ' + err.message; }
  b.disabled = false;
}));

// Header button, "my purchases" and the "you already have this" box
async function purchases() {
  const list = $('#purchases');
  const mine = $('#owned');
  const user = auth()?.user;
  if ($('#user')) $('#user').textContent = user ? (user.displayName || 'আমি').split(' ')[0] : 'লগইন';
  if (mine) { mine.hidden = true; $('#review').hidden = true; $('#buy').hidden = false; }
  if (list) { $('#login').hidden = !!user; list.textContent = ''; }
  if (!user || (!list && !mine)) return;
  if (list) { $('#who').textContent = user.email; list.textContent = 'লোড হচ্ছে…'; }
  const res = await authed('/api/my').catch(() => null);
  if (!res?.ok) { if (list) list.textContent = 'তালিকা আনা যায়নি। একটু পরে চেষ্টা করুন।'; return; }
  const { orders } = await res.json();
  if (mine) {
    const o = orders.find((x) => x.slug === mine.dataset.slug);
    if (o) {
      mine.replaceChildren(make('strong', '✓ আপনি এটি আগেই নিয়েছেন'), ...keyBox(o), ...actions(o.id));
      mine.hidden = false;
      $('#review').hidden = false;
      $('#buy').hidden = true; // no need to get it twice
    }
  }
  if (!list) return;
  list.textContent = orders.length ? '' : 'এখনো কোনো কেনাকাটা নেই।';
  for (const o of orders) {
    const row = make('div', undefined, 'bought');
    row.append(make('strong', `${o.title} · ${o.amount > 0 ? '৳' + o.amount : 'ফ্রি'}`), ...keyBox(o), ...actions(o.id));
    list.append(row);
  }
}
addEventListener('cb-user', () => {
  purchases();
  if ($('#find')) { const id = $('#oid').value.trim() || saved(); if (id) { $('#oid').value = id; check(id); } }
  if ($('#invoice')) invoice();
});
const login = () => signIn().catch((err) => alert('লগইন হয়নি: ' + err.message));
$('#login')?.addEventListener('click', login);
$('#user')?.addEventListener('click', () => {
  if (!auth()?.user) return login();
  if (!$('#account')) { location.href = document.querySelector('.tabs a[href$="account/"]').href; return; }
  if (confirm('লগআউট করবেন?')) auth().signOut();
});

// Order page
const STATUS = { pending: 'পেমেন্টের অপেক্ষায়', submitted: 'যাচাই চলছে', review: 'ম্যানুয়াল যাচাই চলছে, সাপোর্টে যোগাযোগ করুন', expired: 'সময় শেষ হয়ে গেছে', cancelled: 'বাতিল', paid: 'পেমেন্ট সফল' };

async function check(id) {
  const box = $('#result');
  if (!auth()?.user) {
    const b = make('button', 'Google দিয়ে লগইন', 'btn');
    b.onclick = login;
    box.replaceChildren(make('p', 'অর্ডার দেখতে যে অ্যাকাউন্টে কিনেছেন, সেটিতে লগইন করুন।'), b);
    return;
  }
  box.textContent = 'যাচাই হচ্ছে…';
  // Orders made before sign-in was required get linked to the first account that enters them.
  if (id.startsWith('ord_')) await authed('/api/claim', { method: 'POST', body: JSON.stringify({ id }) }).catch(() => {});
  const res = await authed('/api/order?id=' + encodeURIComponent(id)).catch(() => null);
  const o = res ? await res.json().catch(() => ({})) : {};
  if (!res?.ok) { box.textContent = ERR[o.error] || 'অর্ডার পাওয়া যায়নি।'; return; }
  box.replaceChildren(make('h3', o.title), make('p', STATUS[o.status] || o.status), make('p', 'অর্ডার আইডি: ' + id));
  if (o.status === 'paid') box.append(...keyBox(o), ...actions(id));
}

if ($('#find')) {
  $('#find').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const id = $('#oid').value.trim();
    save(id);
    check(id);
  });
  $('#oid').value = saved() || '';
  if ($('#oid').value) check($('#oid').value);
}

// Invoice page
async function invoice() {
  const msg = $('#inv-msg');
  const id = new URLSearchParams(location.search).get('id') || saved();
  $('#invoice').hidden = true;
  $('#print').hidden = true;
  if (!auth()?.user) {
    const b = make('button', 'Google দিয়ে লগইন', 'btn');
    b.onclick = login;
    msg.replaceChildren('ইনভয়েস দেখতে যে অ্যাকাউন্টে কিনেছেন, সেটিতে লগইন করুন। ', b);
    return;
  }
  msg.textContent = 'ইনভয়েস তৈরি হচ্ছে…';
  const res = id && await authed('/api/order?id=' + encodeURIComponent(id)).catch(() => null);
  const o = res ? await res.json().catch(() => ({})) : {};
  if (!res?.ok || o.status !== 'paid') { msg.textContent = ERR[o.error] || 'সম্পন্ন অর্ডার পাওয়া যায়নি।'; return; }
  const free = !(Number(o.amount) > 0);
  const date = o.paidAt ? new Date(o.paidAt * 1000).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka', dateStyle: 'long', timeStyle: 'short' }) : '';
  const rows = [['অর্ডার আইডি', id], ['তারিখ', date], ['ক্রেতা', o.name], ['মোবাইল', o.phone], ['পণ্য', o.title], ['লাইসেন্স কী', o.license], ['পেমেন্ট মাধ্যম', { bkash: 'বিকাশ', nagad: 'নগদ' }[o.method] || o.method], ['ট্রানজেকশন আইডি', o.trx], [free ? 'মূল্য' : 'মোট পরিশোধ', '৳' + (free ? 0 : o.amount)]];
  $('#inv-rows').textContent = '';
  for (const [label, value] of rows) {
    if (!value) continue;
    const tr = $('#inv-rows').insertRow();
    tr.insertCell().textContent = label;
    tr.insertCell().textContent = value;
  }
  $('.paid').textContent = free ? 'ফ্রি' : 'পরিশোধিত';
  document.title = 'Invoice-' + id;
  msg.textContent = '';
  $('#invoice').hidden = false;
  $('#print').hidden = false;
  $('#print').onclick = () => print();
}
if ($('#invoice')) invoice();

// Buyer numbers and ratings
if (document.querySelector('[data-meta]')) {
  fetch('__API__/api/summary').then((r) => (r.ok ? r.json() : {})).then((all) => {
    document.querySelectorAll('[data-meta]').forEach((el) => {
      const x = all[el.dataset.meta];
      if (!x) return;
      el.textContent = [x.n && `★ ${bn(x.avg)} (${bn(x.n)})`, x.sold && `${bn(x.sold)} জন কিনেছেন`, x.free && `${bn(x.free)} জন ফ্রি নিয়েছেন`].filter(Boolean).join(' · ');
    });
  }).catch(() => {});
}

// Reviews
async function reviews() {
  const slug = $('#reviews').dataset.slug;
  const res = await fetch('__API__/api/reviews?slug=' + slug).catch(() => null);
  if (!res?.ok) return;
  const { reviews: list } = await res.json();
  $('#rlist').replaceChildren(...(list.length ? list.map((r) => {
    const item = make('div', undefined, 'review');
    item.append(make('strong', r.name), make('span', '★'.repeat(r.stars) + '☆'.repeat(5 - r.stars), 'stars'), make('small', new Date(r.at * 1000).toLocaleDateString('bn-BD')));
    if (r.text) item.append(make('p', r.text));
    return item;
  }) : [make('p', 'এখনো কোনো রিভিউ নেই।')]));
}
if ($('#reviews')) {
  reviews();
  $('#review').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    const res = await authed('/api/review', { method: 'POST', body: JSON.stringify({ slug: $('#reviews').dataset.slug, stars: Number(f.elements.stars.value), text: f.elements.text.value }) }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    $('#rmsg').textContent = res?.ok ? 'ধন্যবাদ, আপনার রিভিউ সেভ হয়েছে।' : ERR[data.error] || 'রিভিউ সেভ হয়নি।';
    if (res?.ok) reviews();
  });
}
