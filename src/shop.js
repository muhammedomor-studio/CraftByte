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

document.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', async () => {
  const msg = $('.msg');
  b.disabled = true;
  msg.textContent = 'পেমেন্ট পেজ খোলা হচ্ছে…';
  try {
    const res = await fetch('__API__/api/buy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug: b.dataset.buy, name: $('#bname')?.value, phone: $('#bphone')?.value }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    save(data.id);
    location.href = data.pay_url;
  } catch (err) {
    msg.textContent = 'পেমেন্ট শুরু করা যায়নি। একটু পরে আবার চেষ্টা করুন। (' + err.message + ')';
    b.disabled = false;
  }
}));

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
  $('#find').addEventListener('submit', (ev) => { ev.preventDefault(); const id = $('#oid').value.trim(); save(id); check(id); });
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
