const $ = (s) => document.querySelector(s);

// Search and category filter
let cat = '';
function filter() {
  const q = ($('#q')?.value || '').trim().toLowerCase();
  document.querySelectorAll('.card').forEach((c) => {
    c.hidden = (cat && c.dataset.cat !== cat) || !c.dataset.text.includes(q);
  });
}
$('#q')?.addEventListener('input', filter);
document.querySelectorAll('.chips button').forEach((b) => b.addEventListener('click', () => {
  document.querySelector('.chips .on').classList.remove('on');
  b.classList.add('on');
  cat = b.dataset.c;
  filter();
}));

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
const ERR = { bad_coupon: 'কুপন কোডটি সঠিক নয় বা মেয়াদ শেষ।', login_required: 'আবার লগইন করুন।' };
$('#apply')?.addEventListener('click', async () => {
  const msg = $('.msg');
  const res = await fetch('__API__/api/coupon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug: $('#apply').dataset.slug, coupon: $('#coupon').value }) }).catch(() => null);
  const data = res ? await res.json() : {};
  msg.textContent = res?.ok ? 'কুপন প্রয়োগ হয়েছে। এখন দাম ৳' + data.price : ERR[data.error] || 'কুপন যাচাই করা যায়নি।';
  if (res?.ok) $('.price b').textContent = '৳' + data.price;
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

// Header button and "my purchases"
async function purchases() {
  const list = $('#purchases');
  const user = auth()?.user;
  if ($('#user')) $('#user').textContent = user ? (user.displayName || 'আমি').split(' ')[0] : 'লগইন';
  if (!list) return;
  $('#login').hidden = !!user;
  list.textContent = '';
  if (!user) return;
  $('#who').textContent = user.email;
  list.textContent = 'লোড হচ্ছে…';
  const res = await authed('/api/my').catch(() => null);
  if (!res?.ok) { list.textContent = 'তালিকা আনা যায়নি। একটু পরে চেষ্টা করুন।'; return; }
  const { orders } = await res.json();
  list.textContent = orders.length ? '' : 'এখনো কোনো কেনাকাটা নেই।';
  for (const o of orders) {
    const row = document.createElement('div');
    row.className = 'bought';
    const name = document.createElement('strong');
    name.textContent = `${o.title} · ৳${o.amount}`;
    const link = (text, href, cls) => { const a = document.createElement('a'); a.textContent = text; a.href = href; a.className = cls; return a; };
    row.append(name, link('ডাউনলোড', '__API__/api/download?id=' + encodeURIComponent(o.id), 'btn'), link('ইনভয়েস', '../invoice/?id=' + encodeURIComponent(o.id), 'btn ghost'));
    list.append(row);
  }
}
addEventListener('cb-user', () => {
  purchases();
  // Link the order on the order page to this account.
  const id = saved();
  if ($('#find') && auth().user && id) authed('/api/claim', { method: 'POST', body: JSON.stringify({ id }) }).catch(() => {});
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
  box.textContent = 'যাচাই হচ্ছে…';
  const res = await fetch('__API__/api/order?id=' + encodeURIComponent(id)).catch(() => null);
  if (!res?.ok) { box.textContent = 'অর্ডার পাওয়া যায়নি।'; return; }
  const o = await res.json();
  box.textContent = '';
  const add = (tag, text) => { const el = document.createElement(tag); el.textContent = text; box.append(el); return el; };
  add('h3', o.title);
  add('p', STATUS[o.status] || o.status);
  add('p', 'অর্ডার আইডি (সংরক্ষণ করুন): ' + id);
  if (o.status === 'paid') {
    const a = add('a', 'ডাউনলোড করুন');
    a.className = 'btn';
    a.href = '__API__/api/download?id=' + encodeURIComponent(id);
    box.append(' ');
    const inv = add('a', 'ইনভয়েস');
    inv.className = 'btn ghost';
    inv.href = '../invoice/?id=' + encodeURIComponent(id);
  }
}

if ($('#find')) {
  $('#find').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const id = $('#oid').value.trim();
    save(id);
    check(id);
    if (auth()?.user) authed('/api/claim', { method: 'POST', body: JSON.stringify({ id }) }).catch(() => {});
  });
  const id = saved();
  if (id) { $('#oid').value = id; check(id); }
}

// Invoice page
async function invoice() {
  const msg = $('#inv-msg');
  const id = new URLSearchParams(location.search).get('id') || saved();
  const res = id && await fetch('__API__/api/order?id=' + encodeURIComponent(id)).catch(() => null);
  const o = res?.ok ? await res.json() : null;
  if (o?.status !== 'paid') { msg.textContent = 'পেমেন্ট সম্পন্ন হওয়া অর্ডার পাওয়া যায়নি।'; return; }
  const date = o.paidAt ? new Date(o.paidAt * 1000).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka', dateStyle: 'long', timeStyle: 'short' }) : '';
  const rows = [['অর্ডার আইডি', id], ['তারিখ', date], ['ক্রেতা', o.name], ['মোবাইল', o.phone], ['পণ্য', o.title], ['পেমেন্ট মাধ্যম', { bkash: 'বিকাশ', nagad: 'নগদ' }[o.method] || o.method], ['ট্রানজেকশন আইডি', o.trx], ['মোট পরিশোধ', '৳' + o.amount]];
  for (const [label, value] of rows) {
    if (!value) continue;
    const tr = $('#inv-rows').insertRow();
    tr.insertCell().textContent = label;
    tr.insertCell().textContent = value;
  }
  document.title = 'Invoice-' + id;
  msg.textContent = '';
  $('#invoice').hidden = false;
  $('#print').hidden = false;
  $('#print').onclick = () => print();
}
if ($('#invoice')) invoice();

// Category tiles select the matching filter
document.querySelectorAll('[data-go]').forEach((a) => a.addEventListener('click', () => {
  [...document.querySelectorAll('.chips button')].find((b) => b.dataset.c === a.dataset.go)?.click();
}));
