// CraftByte API. The shop pages live on GitHub Pages; this handles payment and downloads.
import CATALOG from './catalog.js';
import { verifyUser, db } from './firebase.js';

const code = (v) => String(v || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
const today = () => new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10); // Dhaka date

// Returns the discounted price, or null when the coupon cannot be used.
async function priceWith(env, slug, price, coupon) {
  const c = await db.get(env, 'cb_coupons', coupon);
  if (!c || !c.active || !c.value || (c.expires && c.expires < today()) || (c.limit && (c.used || 0) >= c.limit) || (c.slug && c.slug !== slug)) return null;
  const cut = c.type === 'percent' ? price * (100 - c.value) / 100 : price - c.value;
  return Math.max(1, Math.round(cut));
}

// Record a paid order exactly once. `uid` links an older or guest order to its buyer.
const DAY = 86400;
const call = (url, key, body) => fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });

// After an order is paid: issue the license key (Ordino) and email the invoice link (SendKori).
// Safe to repeat, and a failure here never blocks the order or the download.
async function fulfil(env, id) {
  const o = await db.get(env, 'cb_orders', id);
  if (!o || o.status !== 'paid') return o;
  const p = get(o.slug);
  const changes = {};
  if (p?.licenseProduct && !o.license && env.ORDINO_URL && env.ORDINO_API_KEY) {
    try {
      const days = Number(p.licenseDays) || 0;
      const res = await call(env.ORDINO_URL + '/admin/v1/licenses', env.ORDINO_API_KEY, {
        product_id: p.licenseProduct, type: days ? 'subscription' : 'perpetual', machine_limit: Number(p.licenseDevices) || 1,
        ...(days && { expires_at: o.paidAt + days * DAY }),
        external_reference: 'craftbyte:' + id, // the same order always gets the same key
      });
      const data = await res.json().catch(() => ({}));
      if (data.license_key) Object.assign(changes, { license: data.license_key, licenseError: '' });
      else changes.licenseError = `${res.status} ${data.error || ''}`.trim();
    } catch (err) { changes.licenseError = err.message; }
  }
  if (!o.mailed && o.email && env.SENDKORI_URL && env.SENDKORI_TOKEN && Date.now() / 1000 - o.paidAt < 3 * DAY) {
    try {
      // SendKori accepts order ids up to 64 characters.
      const ref = id.length <= 64 ? id : 'free_' + (await sign(env, id)).slice(0, 40);
      const res = await call(env.SENDKORI_URL + '/invoice/send', env.SENDKORI_TOKEN, {
        email: o.email, orderId: ref, name: o.name || '', amount: o.amount > 0 ? `${o.amount} টাকা` : 'ফ্রি',
        link: `${env.SITE_URL}/invoice/?id=${encodeURIComponent(id)}`,
      });
      if (res.ok || res.status === 409) Object.assign(changes, { mailed: true, mailError: '' }); // 409: already sent
      else changes.mailError = `${res.status} ${(await res.json().catch(() => ({}))).error || ''}`.trim();
    } catch (err) { changes.mailError = err.message; }
  }
  if (!Object.keys(changes).length) return o;
  const { id: _, updateTime, ...data } = (await db.get(env, 'cb_orders', id)) || o;
  await db.set(env, 'cb_orders', id, { ...data, ...changes });
  return { ...o, ...changes };
}

const safeFulfil = (env, id) => fulfil(env, id).catch((err) => { console.log('fulfil', err.message); return null; });
const needsKey = (o) => !!(get(o.slug)?.licenseProduct && !o.license);

async function settle(env, order, uid = '') {
  const old = await db.get(env, 'cb_orders', order.id);
  if (old?.status === 'paid' && (old.uid || !uid)) return safeFulfil(env, order.id);
  const kept = Object.fromEntries(['license', 'licenseError', 'mailed', 'mailError'].filter((k) => old && k in old).map((k) => [k, old[k]]));
  const meta = order.metadata || {};
  const already = old?.status === 'paid';
  const data = {
    ...kept,
    status: 'paid', slug: meta.product || '', title: get(meta.product)?.title || meta.product || '',
    amount: Number(order.amount_bdt) || 0, method: order.method || '', trx: order.trx_id || '',
    paidAt: Number(order.paid_at) || Math.floor(Date.now() / 1000), createdAt: old?.createdAt || Math.floor(Date.now() / 1000),
    uid: old?.uid || meta.uid || uid, email: meta.email || old?.email || '', name: meta.name || '', phone: meta.phone || '', coupon: meta.coupon || '',
  };
  await db.settle(env, order.id, data, old, already ? '' : code(meta.coupon));
  await refresh(env);
  return safeFulfil(env, order.id);
}

// Public numbers are cached; drop the cache whenever an order or review changes.
const refresh = (env) => db.remove(env, 'cb_public', 'summary').catch((err) => console.log('refresh', err.message));
const SHOW_FROM = 5; // smaller buyer counts are not published

async function summary(env) {
  const cache = await db.get(env, 'cb_public', 'summary');
  if (cache && Date.now() / 1000 - cache.at < 600) return JSON.parse(cache.json);
  const rows = {};
  const row = (slug) => (rows[slug] ||= { paid: new Set(), free: new Set(), stars: 0, n: 0 });
  for (const o of await db.find(env, 'cb_orders', 'status', 'paid')) row(o.slug)[o.amount > 0 ? 'paid' : 'free'].add(o.uid || o.id);
  for (const r of await db.find(env, 'cb_reviews')) if (!r.hidden) { row(r.slug).stars += r.stars; row(r.slug).n++; }
  const shown = (set) => (set.size >= SHOW_FROM ? set.size : 0);
  const out = Object.fromEntries(Object.entries(rows).map(([slug, x]) => [slug, { sold: shown(x.paid), free: shown(x.free), n: x.n, avg: x.n ? Math.round((x.stars / x.n) * 10) / 10 : 0 }]));
  await db.set(env, 'cb_public', 'summary', { at: Math.floor(Date.now() / 1000), json: JSON.stringify(out) });
  return out;
}

// An order can only be seen and downloaded by the account that owns it.
async function owned(env, user, id) {
  const denied = { error: 'other_account', status: 403 };
  if (/^free_[a-z0-9-]+_[A-Za-z0-9]+$/.test(id)) {
    const o = await db.get(env, 'cb_orders', id);
    if (!o || o.uid !== user.uid) return denied;
    const done = (await safeFulfil(env, id)) || o;
    return { slug: o.slug, status: 'paid', amount: 0, method: '', trx: '', paidAt: o.paidAt, name: o.name, phone: o.phone, license: done.license || '', licensePending: needsKey(done) };
  }
  const order = await findOrder(env, id);
  if (!order) return { error: 'not_found', status: 404 };
  const owner = order.metadata?.uid || (await db.get(env, 'cb_orders', id))?.uid || '';
  if (!owner) return { error: 'claim_first', status: 403 };
  if (owner !== user.uid) return denied;
  const done = order.status === 'paid' ? await settle(env, order).catch((err) => console.log('settle', err.message)) : null;
  return { license: done?.license || '', licensePending: !!done && needsKey(done), slug: order.metadata?.product, status: order.status, amount: order.amount_bdt, method: order.method, trx: order.trx_id, paidAt: order.paid_at, name: order.metadata?.name, phone: order.metadata?.phone };
}

async function sign(env, text) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode('download:' + env.FILES_TOKEN), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const get = (slug) => (Object.hasOwn(CATALOG, slug) ? CATALOG[slug] : null);
const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

const bnpay = (env, path, init = {}) =>
  fetch(env.BNPAY_URL + '/api/v1' + path, {
    ...init,
    headers: { Authorization: `Bearer ${env.BNPAY_API_KEY}`, 'Content-Type': 'application/json' },
  });

async function findOrder(env, id) {
  if (!/^ord_[A-Za-z0-9]{10,60}$/.test(id)) return null;
  const res = await bnpay(env, '/orders/' + id);
  return res.ok ? res.json() : null;
}

const gh = (env, url, init = {}) =>
  fetch(url.startsWith('https:') ? url : `https://api.github.com/repos/${env.FILES_REPO}${url}`, {
    ...init,
    headers: { Authorization: `Bearer ${env.FILES_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'craftbyte-shop', ...init.headers },
  });

// Only someone who can push to the shop repo is the admin.
async function isAdmin(env, auth) {
  if (!auth.startsWith('Bearer ')) return false;
  const res = await fetch(`https://api.github.com/repos/${env.SHOP_REPO}`, { headers: { Authorization: auth, 'User-Agent': 'craftbyte-shop' } });
  return res.ok && (await res.json()).permissions?.push === true;
}

// Product files are kept as release assets in the private repo. The body is streamed, not loaded.
async function upload(req, env, url) {
  if (!(await isAdmin(env, req.headers.get('Authorization') || ''))) return json({ error: 'forbidden' }, 403);
  const length = Number(req.headers.get('Content-Length'));
  if (!length || length > 100 * 1024 * 1024) return json({ error: 'size_limit_100mb' }, 413);
  let res = await gh(env, '/releases/tags/files');
  if (res.status === 404) res = await gh(env, '/releases', { method: 'POST', body: JSON.stringify({ tag_name: 'files', name: 'files' }) });
  if (!res.ok) return json({ error: 'files_repo_' + res.status }, 502);
  const release = await res.json();
  const name = Date.now() + '-' + (url.searchParams.get('name') || 'file').replace(/[^A-Za-z0-9._-]+/g, '-').slice(-80);
  const up = await gh(env, `https://uploads.github.com/repos/${env.FILES_REPO}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: req.body,
  });
  if (!up.ok) return json({ error: 'upload_' + up.status }, 502);
  const asset = await up.json();
  return json({ file: `release:${asset.id}:${asset.name}` });
}

async function sendFile(env, product) {
  if (!product.file) return json({ error: 'no_file' }, 404);
  const asset = /^release:(\d+):/.exec(product.file);
  if (asset) {
    // GitHub answers with a short-lived download link; send the buyer there.
    const res = await gh(env, '/releases/assets/' + asset[1], { redirect: 'manual', headers: { Accept: 'application/octet-stream' } });
    const link = res.headers.get('Location');
    return link ? Response.redirect(link, 302) : json({ error: 'file_unavailable' }, 502);
  }
  const path = product.file.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`https://api.github.com/repos/${env.FILES_REPO}/contents/${path}`, {
    headers: {
      Authorization: `Bearer ${env.FILES_TOKEN}`,
      Accept: 'application/vnd.github.raw+json',
      'User-Agent': 'craftbyte-shop',
    },
  });
  if (!res.ok) {
    console.log('File fetch failed', product.file, res.status);
    return json({ error: 'file_unavailable' }, 502);
  }
  const name = product.file.split('/').pop();
  return new Response(res.body, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'no-store',
    },
  });
}

// Let only the shop's own origin read API responses.
export default {
  async fetch(req, env) {
    const headers = { 'Access-Control-Allow-Origin': new URL(env.SITE_URL).origin, 'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' };
    if (req.method === 'OPTIONS') return new Response(null, { headers });
    const res = await handle(req, env).catch((err) => { console.log(err.message); return json({ error: err.message }, 500); });
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
    return out;
  },
};

async function admin(req, env, url) {
  if (url.pathname === '/api/admin/upload' && req.method === 'POST') return upload(req, env, url);
  if (!(await isAdmin(env, req.headers.get('Authorization') || ''))) return json({ error: 'forbidden' }, 403);

  if (url.pathname === '/api/admin/stats') {
    const all = (await db.find(env, 'cb_orders', 'status', 'paid')).sort((a, b) => b.paidAt - a.paidAt);
    const paid = all.filter((o) => o.amount > 0);
    const products = {};
    for (const o of all) {
      const row = (products[o.slug] ||= { slug: o.slug, title: o.title, count: 0, free: 0, total: 0 });
      if (o.amount > 0) row.count++; else row.free++;
      row.total += o.amount;
    }
    // Sales per Dhaka day for the last week.
    const dayOf = (sec) => new Date(sec * 1000 + 6 * 3600e3).toISOString().slice(0, 10);
    const days = Array.from({ length: 7 }, (_, i) => ({ date: dayOf(Date.now() / 1000 - (6 - i) * 86400), count: 0, total: 0 }));
    for (const o of paid) {
      const day = days.find((d) => d.date === dayOf(o.paidAt));
      if (day) { day.count++; day.total += o.amount; }
    }
    return json({
      days,
      count: paid.length, total: paid.reduce((n, o) => n + o.amount, 0),
      products: Object.values(products).sort((a, b) => b.count - a.count),
      free: all.length - paid.length,
      ordinoUrl: env.ORDINO_URL || '',
      services: { mail: !!(env.SENDKORI_URL && env.SENDKORI_TOKEN), license: !!(env.ORDINO_URL && env.ORDINO_API_KEY) },
      recent: all.slice(0, 200).map((o) => ({ id: o.id, title: o.title, amount: o.amount, email: o.email, phone: o.phone, coupon: o.coupon, paidAt: o.paidAt, license: o.license, licenseError: o.licenseError, mailError: o.mailError })),
    });
  }

  // Make sure the product exists in Ordino, so nobody has to create it by hand.
  if (url.pathname === '/api/admin/license-product' && req.method === 'POST') {
    if (!env.ORDINO_URL || !env.ORDINO_API_KEY) return json({ error: 'ordino_not_connected' }, 400);
    const { slug, title, current } = (await req.json().catch(() => null)) || {};
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug || '')) return json({ error: 'bad_slug' }, 400);
    const product_id = String(current || 'craftbyte-' + slug);
    const headers = { Authorization: 'Bearer ' + env.ORDINO_API_KEY, 'Content-Type': 'application/json' };
    const list = await fetch(env.ORDINO_URL + '/admin/v1/products', { headers });
    if (!list.ok) return json({ error: 'ordino_' + list.status }, 502);
    if (!(await list.json()).some((p) => p.product_id === product_id)) {
      const made = await fetch(env.ORDINO_URL + '/admin/v1/products', { method: 'POST', headers, body: JSON.stringify({ product_id, name: String(title || slug).slice(0, 120) }) });
      if (!made.ok) return json({ error: 'ordino_' + made.status }, 502);
    }
    return json({ product_id });
  }

  if (url.pathname === '/api/admin/reviews') {
    if (req.method === 'GET') {
      const list = (await db.find(env, 'cb_reviews')).sort((a, b) => b.at - a.at);
      return json({ reviews: list.map((r) => ({ id: r.id, title: get(r.slug)?.title || r.slug, name: r.name, email: r.email, stars: r.stars, text: r.text, at: r.at, hidden: !!r.hidden })) });
    }
    if (req.method === 'POST') {
      const b = (await req.json().catch(() => null)) || {};
      const old = /^[a-z0-9-]+__[A-Za-z0-9]+$/.test(b.id) ? await db.get(env, 'cb_reviews', b.id) : null;
      if (!old) return json({ error: 'not_found' }, 404);
      const { id, updateTime, ...data } = old;
      await db.set(env, 'cb_reviews', b.id, { ...data, hidden: !!b.hidden });
      await refresh(env);
      return json({ ok: true });
    }
  }

  if (url.pathname === '/api/admin/coupons') {
    if (req.method === 'GET') return json({ coupons: (await db.find(env, 'cb_coupons')).filter((c) => c.value) });
    if (req.method === 'DELETE') {
      const id = code(url.searchParams.get('code'));
      if (id) await db.remove(env, 'cb_coupons', id);
      return json({ ok: true });
    }
    if (req.method === 'POST') {
      const b = (await req.json().catch(() => null)) || {};
      const id = code(b.code);
      const type = b.type === 'percent' ? 'percent' : 'flat';
      const value = Math.floor(Number(b.value));
      if (!id || !(value > 0) || (type === 'percent' && value > 99)) return json({ error: 'bad_input' }, 400);
      const old = await db.get(env, 'cb_coupons', id);
      await db.set(env, 'cb_coupons', id, { type, value, expires: /^\d{4}-\d\d-\d\d$/.test(b.expires) ? b.expires : '', limit: Math.max(0, Math.floor(Number(b.limit) || 0)), used: old?.used || 0, slug: String(b.slug || ''), active: b.active !== false });
      return json({ ok: true });
    }
  }
  return json({ error: 'not_found' }, 404);
}

async function handle(req, env) {
    const url = new URL(req.url);

    if (url.pathname === '/api/coupon' && req.method === 'POST') {
      const body = (await req.json().catch(() => null)) || {};
      const p = get(body.slug);
      const price = p && code(body.coupon) ? await priceWith(env, body.slug, p.price, code(body.coupon)) : null;
      return price === null ? json({ error: 'bad_coupon' }, 400) : json({ price });
    }

    // Create an order. Sign-in is required, and the price never comes from the browser.
    if (url.pathname === '/api/buy' && req.method === 'POST') {
      const user = await verifyUser(env, req.headers.get('Authorization') || '');
      if (!user) return json({ error: 'login_required' }, 401);
      const { slug, name, phone, coupon, agree } = (await req.json().catch(() => null)) || {};
      const clean = (v, n) => String(v || '').trim().slice(0, n);
      const p = get(slug);
      if (!p || !p.active || p.price <= 0 || !p.file) return json({ error: 'unavailable' }, 400);
      if (agree !== true) return json({ error: 'agreement_required' }, 400);
      let price = p.price;
      const used = code(coupon);
      if (used) {
        price = await priceWith(env, slug, p.price, used);
        if (price === null) return json({ error: 'bad_coupon' }, 400);
      }
      const site = env.SITE_URL.replace(/\/+$/, '');
      const metadata = { product: slug, uid: user.uid, email: user.email, name: clean(name, 60), phone: clean(phone, 20), coupon: used, agreedAt: new Date().toISOString() };
      const res = await bnpay(env, '/orders', {
        method: 'POST',
        body: JSON.stringify({ amount: price.toFixed(2), external_ref: crypto.randomUUID(), redirect_url: site + '/order/', metadata }),
      });
      const order = await res.json().catch(() => ({}));
      if (!res.ok) return json({ error: order.error || 'gateway_error' }, 502);
      await db.set(env, 'cb_orders', order.id, { status: 'pending', slug, title: p.title, amount: price, createdAt: Math.floor(Date.now() / 1000), ...metadata, product: slug });
      return json({ id: order.id, pay_url: order.pay_url });
    }

    // The signed-in buyer's purchases.
    if (url.pathname === '/api/my' && req.method === 'GET') {
      const user = await verifyUser(env, req.headers.get('Authorization') || '');
      if (!user) return json({ error: 'login_required' }, 401);
      const mine = (await db.find(env, 'cb_orders', 'uid', user.uid)).sort((a, b) => b.createdAt - a.createdAt);
      // Catch up on payments whose notification has not arrived.
      const recent = mine.filter((o) => o.status !== 'paid' && o.createdAt > Date.now() / 1000 - 2 * 86400).slice(0, 5);
      for (const o of recent) {
        const live = await findOrder(env, o.id);
        if (live?.status === 'paid') { await settle(env, live, user.uid); o.status = 'paid'; }
      }
      const paid = mine.filter((o) => o.status === 'paid');
      // Retry keys that could not be issued earlier (a few per visit).
      for (const o of paid.filter(needsKey).slice(0, 3)) o.license = (await safeFulfil(env, o.id))?.license;
      return json({ orders: paid.map((o) => ({ id: o.id, slug: o.slug, title: o.title, amount: o.amount, paidAt: o.paidAt, license: o.license || '', licensePending: needsKey(o) })) });
    }

    // Attach an earlier order (by its ID) to the signed-in account.
    if (url.pathname === '/api/claim' && req.method === 'POST') {
      const user = await verifyUser(env, req.headers.get('Authorization') || '');
      if (!user) return json({ error: 'login_required' }, 401);
      const { id } = (await req.json().catch(() => null)) || {};
      const order = await findOrder(env, String(id || ''));
      if (order?.status !== 'paid') return json({ error: 'not_paid' }, 400);
      if (order.metadata?.uid && order.metadata.uid !== user.uid) return json({ error: 'other_account' }, 403);
      const linked = (await db.get(env, 'cb_orders', order.id))?.uid;
      if (linked && linked !== user.uid) return json({ error: 'other_account' }, 403);
      await settle(env, order, user.uid);
      return json({ ok: true });
    }

    if (url.pathname.startsWith('/api/admin/')) return admin(req, env, url);

    if (url.pathname === '/api/order' && req.method === 'GET') {
      const user = await verifyUser(env, req.headers.get('Authorization') || '');
      if (!user) return json({ error: 'login_required' }, 401);
      const o = await owned(env, user, url.searchParams.get('id') || '');
      if (o.error) return json({ error: o.error }, o.status);
      const title = get(o.slug)?.title || o.slug;
      if (o.status !== 'paid') return json({ status: o.status, title, slug: o.slug });
      return json({ ...o, title });
    }

    // Free products also need an account, so there is a record and an invoice.
    if (url.pathname === '/api/get-free' && req.method === 'POST') {
      const user = await verifyUser(env, req.headers.get('Authorization') || '');
      if (!user) return json({ error: 'login_required' }, 401);
      const { slug, name, phone, agree } = (await req.json().catch(() => null)) || {};
      const p = get(slug);
      if (!p || !p.active || p.price !== 0 || !p.file) return json({ error: 'unavailable' }, 400);
      if (agree !== true) return json({ error: 'agreement_required' }, 400);
      const id = `free_${slug}_${user.uid}`;
      if (!(await db.get(env, 'cb_orders', id))) {
        const now = Math.floor(Date.now() / 1000);
        await db.settle(env, id, { status: 'paid', slug, title: p.title, amount: 0, method: '', trx: '', paidAt: now, createdAt: now, uid: user.uid, email: user.email, name: String(name || user.name).trim().slice(0, 60), phone: String(phone || '').trim().slice(0, 20), coupon: '' }, null, '');
        await refresh(env);
      }
      await safeFulfil(env, id);
      return json({ id });
    }

    // A download address that works for a few minutes, given only to the owner.
    if (url.pathname === '/api/link' && req.method === 'POST') {
      const user = await verifyUser(env, req.headers.get('Authorization') || '');
      if (!user) return json({ error: 'login_required' }, 401);
      const { id } = (await req.json().catch(() => null)) || {};
      const o = await owned(env, user, String(id || ''));
      if (o.error) return json({ error: o.error }, o.status);
      if (o.status !== 'paid') return json({ error: 'not_paid' }, 403);
      if (!get(o.slug)?.file) return json({ error: 'product_removed' }, 404);
      const exp = Math.floor(Date.now() / 1000) + 300;
      return json({ url: `${url.origin}/api/file?p=${o.slug}&exp=${exp}&sig=${await sign(env, o.slug + '\n' + exp)}` });
    }

    if (url.pathname === '/api/file' && req.method === 'GET') {
      const slug = url.searchParams.get('p') || '';
      const exp = Number(url.searchParams.get('exp'));
      if (!(exp > Date.now() / 1000) || url.searchParams.get('sig') !== (await sign(env, slug + '\n' + exp))) return json({ error: 'link_expired' }, 403);
      const p = get(slug);
      return p ? sendFile(env, p) : json({ error: 'product_removed' }, 404);
    }

    // Apps check that a key was sold for them, so a key of one product cannot unlock another.
    if (url.pathname === '/api/license/check' && req.method === 'GET') {
      const key = url.searchParams.get('key') || '';
      const app = url.searchParams.get('app') || '';
      const found = /^[A-Za-z0-9-]{8,80}$/.test(key) && (await db.find(env, 'cb_orders', 'license', key)).some((o) => o.slug === app && o.status === 'paid');
      return json({ ok: found }, found ? 200 : 403);
    }

    if (url.pathname === '/api/summary' && req.method === 'GET') return json(await summary(env));

    if (url.pathname === '/api/reviews' && req.method === 'GET') {
      const slug = url.searchParams.get('slug') || '';
      if (!get(slug)) return json({ reviews: [] });
      const list = (await db.find(env, 'cb_reviews', 'slug', slug)).filter((r) => !r.hidden).sort((a, b) => b.at - a.at).slice(0, 50);
      return json({ reviews: list.map((r) => ({ name: r.name, stars: r.stars, text: r.text, at: r.at })) });
    }

    // One review per account and product, only for people who have the product.
    if (url.pathname === '/api/review' && req.method === 'POST') {
      const user = await verifyUser(env, req.headers.get('Authorization') || '');
      if (!user) return json({ error: 'login_required' }, 401);
      const { slug, stars, text } = (await req.json().catch(() => null)) || {};
      if (!get(slug) || !Number.isInteger(stars) || stars < 1 || stars > 5) return json({ error: 'bad_input' }, 400);
      const mine = await db.find(env, 'cb_orders', 'uid', user.uid);
      if (!mine.some((o) => o.slug === slug && o.status === 'paid')) return json({ error: 'not_owner' }, 403);
      const id = `${slug}__${user.uid}`;
      const old = await db.get(env, 'cb_reviews', id);
      await db.set(env, 'cb_reviews', id, { slug, uid: user.uid, email: user.email, name: user.name.trim().split(/\s+/)[0].slice(0, 30) || 'ক্রেতা', stars, text: String(text || '').trim().slice(0, 500), at: Math.floor(Date.now() / 1000), hidden: !!old?.hidden });
      await refresh(env);
      return json({ ok: true });
    }

    // Signed notification from BNPay. Downloads check the order directly, so just log it.
    if (url.pathname === '/webhook' && req.method === 'POST') {
      const body = await req.text();
      if (!(await verify(req.headers, body, env.BNPAY_WEBHOOK_SECRET))) return new Response('invalid', { status: 401 });
      const paid = JSON.parse(body);
      // A failure returns 500 so the gateway tries again.
      await settle(env, { ...paid, id: paid.order_id });
      return new Response('ok');
    }

    return new Response('পেজটি পাওয়া যায়নি', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

async function verify(headers, body, secret) {
  const ts = headers.get('X-BNPay-Timestamp') || '';
  const sig = (headers.get('X-BNPay-Signature') || '').replace('sha256=', '');
  if (!secret || !/^[0-9a-f]{64}$/.test(sig)) return false;
  if (!(Math.abs(Date.now() / 1000 - Number(ts)) <= 300)) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const bytes = new Uint8Array(sig.match(/../g).map((h) => parseInt(h, 16)));
  return crypto.subtle.verify('HMAC', key, bytes, enc.encode(`${ts}\n${body}`));
}
