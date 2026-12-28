// CraftByte API. The shop pages live on GitHub Pages; this handles payment and downloads.
import CATALOG from './catalog.js';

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
    const headers = { 'Access-Control-Allow-Origin': new URL(env.SITE_URL).origin, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' };
    if (req.method === 'OPTIONS') return new Response(null, { headers });
    const res = await handle(req, env);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
    return out;
  },
};

async function handle(req, env) {
    const url = new URL(req.url);

    if (url.pathname === '/api/admin/upload' && req.method === 'POST') return upload(req, env, url);

    // Create an order. The price always comes from the catalog, never the browser.
    if (url.pathname === '/api/buy' && req.method === 'POST') {
      const { slug, name, phone } = (await req.json().catch(() => null)) || {};
      const clean = (v, n) => String(v || '').trim().slice(0, n);
      const p = get(slug);
      if (!p || !p.active || p.price <= 0 || !p.file) return json({ error: 'unavailable' }, 400);
      const site = env.SITE_URL.replace(/\/+$/, '');
      const res = await bnpay(env, '/orders', {
        method: 'POST',
        body: JSON.stringify({
          amount: p.price.toFixed(2),
          external_ref: crypto.randomUUID(),
          redirect_url: site + '/order/',
          metadata: { product: slug, name: clean(name, 60), phone: clean(phone, 20) },
        }),
      });
      const order = await res.json().catch(() => ({}));
      if (!res.ok) return json({ error: order.error || 'gateway_error' }, 502);
      return json({ id: order.id, pay_url: order.pay_url });
    }

    if (url.pathname === '/api/order' && req.method === 'GET') {
      const order = await findOrder(env, url.searchParams.get('id') || '');
      if (!order) return json({ error: 'not_found' }, 404);
      const slug = order.metadata?.product;
      const info = { status: order.status, title: get(slug)?.title || slug };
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
      console.log('PAID', body);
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
