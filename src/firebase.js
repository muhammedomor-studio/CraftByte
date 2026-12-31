// Minimal Firebase helpers for Workers: verify Google sign-in tokens and use Firestore over REST.
const enc = new TextEncoder();
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const part = (s) => JSON.parse(new TextDecoder().decode(unb64u(s)));
const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };

let jwks = { at: 0, keys: [] };
let access = { at: 0, token: '' };

export async function verifyUser(env, auth) {
  try {
    const [h, p, s] = auth.replace(/^Bearer /, '').split('.');
    const head = part(h);
    const claims = part(p);
    const now = Date.now() / 1000;
    const id = env.FIREBASE_PROJECT_ID;
    if (head.alg !== 'RS256' || claims.aud !== id || claims.iss !== 'https://securetoken.google.com/' + id || !(claims.exp > now) || !claims.sub) return null;
    if (Date.now() - jwks.at > 3600e3 || !jwks.keys.some((k) => k.kid === head.kid)) {
      const res = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
      jwks = { at: Date.now(), keys: (await res.json()).keys };
    }
    const jwk = jwks.keys.find((k) => k.kid === head.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, RSA, false, ['verify']);
    const ok = await crypto.subtle.verify(RSA, key, unb64u(s), enc.encode(h + '.' + p));
    return ok ? { uid: claims.sub, email: claims.email || '', name: claims.name || '' } : null;
  } catch {
    return null;
  }
}

async function accessToken(env) {
  if (Date.now() - access.at < 3000e3) return access.token;
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  const now = Math.floor(Date.now() / 1000);
  const body = [{ alg: 'RS256', typ: 'JWT' }, { iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }]
    .map((x) => b64u(enc.encode(JSON.stringify(x)))).join('.');
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, RSA, false, ['sign']);
  const jwt = body + '.' + b64u(await crypto.subtle.sign(RSA, key, enc.encode(body)));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }).toString(),
  });
  if (!res.ok) throw new Error('firebase_auth_' + res.status);
  access = { at: Date.now(), token: (await res.json()).access_token };
  return access.token;
}

const root = (env) => `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const enc1 = (v) => (typeof v === 'boolean' ? { booleanValue: v } : Number.isInteger(v) ? { integerValue: String(v) } : typeof v === 'number' ? { doubleValue: v } : { stringValue: String(v ?? '') });
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc1(v)]));
const plain = (doc) => ({
  ...Object.fromEntries(Object.entries(doc.fields || {}).map(([k, v]) => [k, 'integerValue' in v ? Number(v.integerValue) : Object.values(v)[0]])),
  id: doc.name.split('/').pop(),
  updateTime: doc.updateTime,
});

async function call(env, path, init = {}) {
  return fetch('https://firestore.googleapis.com/v1/' + path, {
    ...init,
    headers: { Authorization: 'Bearer ' + (await accessToken(env)), 'Content-Type': 'application/json' },
  });
}

export const db = {
  async get(env, col, id) {
    const res = await call(env, `${root(env)}/${col}/${id}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('database_' + res.status);
    return plain(await res.json());
  },
  async set(env, col, id, data) {
    const res = await call(env, `${root(env)}/${col}/${id}`, { method: 'PATCH', body: JSON.stringify({ fields: fields(data) }) });
    if (!res.ok) throw new Error('database_' + res.status);
  },
  async remove(env, col, id) {
    const res = await call(env, `${root(env)}/${col}/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('database_' + res.status);
  },
  async find(env, col, field, value) {
    const structuredQuery = { from: [{ collectionId: col }], limit: 5000 };
    if (field) structuredQuery.where = { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: enc1(value) } };
    const res = await call(env, root(env) + ':runQuery', { method: 'POST', body: JSON.stringify({ structuredQuery }) });
    if (!res.ok) throw new Error('database_' + res.status);
    return (await res.json()).filter((r) => r.document).map((r) => plain(r.document));
  },
  // Write an order and count the coupon in one atomic step. Returns false if someone else wrote first.
  async settle(env, id, data, previous, coupon) {
    const writes = [{
      update: { name: `${root(env)}/cb_orders/${id}`, fields: fields(data) },
      currentDocument: previous ? { updateTime: previous.updateTime } : { exists: false },
    }];
    if (coupon) writes.push({ transform: { document: `${root(env)}/cb_coupons/${coupon}`, fieldTransforms: [{ fieldPath: 'used', increment: { integerValue: '1' } }] } });
    const res = await call(env, root(env) + ':commit', { method: 'POST', body: JSON.stringify({ writes }) });
    if (res.ok) return true;
    if (res.status === 409 || (await res.text()).includes('FAILED_PRECONDITION')) return false;
    throw new Error('database_' + res.status);
  },
};
