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
async function settle(env, order, uid = '') {
  const old = await db.get(env, 'cb_orders', order.id);
  if (old?.status === 'paid' && (old.uid || !uid)) return;
  const meta = order.metadata || {};
  const already = old?.status === 'paid';
  const data = {
    status: 'paid', slug: meta.product || '', title: get(meta.product)?.title || meta.product || '',
    amount: Number(order.amount_bdt) || 0, method: order.method || '', trx: order.trx_id || '',
    paidAt: Number(order.paid_at) || Math.floor(Date.now() / 1000), createdAt: old?.createdAt || Math.floor(Date.now() / 1000),
    uid: old?.uid || meta.uid || uid, email: meta.email || old?.email || '', name: meta.name || '', phone: meta.phone || '', coupon: meta.coupon || '',
  };
  await db.settle(env, order.id, data, old, already ? '' : code(meta.coupon));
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
    const paid = (await db.find(env, 'cb_orders', 'status', 'paid')).sort((a, b) => b.paidAt - a.paidAt);
    const products = {};
    for (const o of paid) {
      const row = (products[o.slug] ||= { slug: o.slug, title: o.title, count: 0, total: 0 });
      row.count++;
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
      recent: paid.slice(0, 200).map((o) => ({ id: o.id, title: o.title, amount: o.amount, email: o.email, phone: o.phone, coupon: o.coupon, paidAt: o.paidAt })),
    });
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
      return json({ orders: mine.filter((o) => o.status === 'paid').map((o) => ({ id: o.id, slug: o.slug, title: o.title, amount: o.amount, paidAt: o.paidAt })) });
    }

    // Attach an earlier order (by its ID) to the signed-in account.
    if (url.pathname === '/api/claim' && req.method === 'POST') {
      const user = await verifyUser(env, req.headers.get('Authorization') || '');
      if (!user) return json({ error: 'login_required' }, 401);
      const { id } = (await req.json().catch(() => null)) || {};
      const order = await findOrder(env, String(id || ''));
      if (order?.status !== 'paid') return json({ error: 'not_paid' }, 400);
      if (order.metadata?.uid && order.metadata.uid !== user.uid) return json({ error: 'other_account' }, 403);
      await settle(env, order, user.uid);
      return json({ ok: true });
    }

    if (url.pathname.startsWith('/api/admin/')) return admin(req, env, url);

    if (url.pathname === '/api/order' && req.method === 'GET') {
      const order = await findOrder(env, url.searchParams.get('id') || '');
      if (!order) return json({ error: 'not_found' }, 404);
      const slug = order.metadata?.product;
      const info = { status: order.status, title: get(slug)?.title || slug };
      if (order.status === 'paid') await settle(env, order).catch((err) => console.log('settle', err.message));
      if (order.status !== 'paid') return json(info);
      // Invoice details, only for paid orders.
      return json({ ...info, amount: order.amount_bdt, method: order.method, trx: order.trx_id, paidAt: order.paid_at, name: order.metadata?.name, phone: order.metadata?.phone });
    }

    if (url.pathname === '/api/download' && req.method === 'GET') {
      const free = url.searchParams.get('free');
      if (free !== null) {
        const p = get(free);
        if (!p || !p.active || p.price !== 0) return json({ error: 'not_free' }, 403);
        return sendFile(env, p);
      }
      const order = await findOrder(env, url.searchParams.get('id') || '');
      if (!order || order.status !== 'paid') return json({ error: 'not_paid' }, 403);
      const p = get(order.metadata?.product);
      return p ? sendFile(env, p) : json({ error: 'product_removed' }, 404);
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
