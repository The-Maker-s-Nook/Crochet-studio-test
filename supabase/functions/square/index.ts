// Square card payments inside The Makers Nook (phone app), with the Square Mobile Payments SDK.
// Runs on Supabase (Edge Function). Holds the Square application secret, so the app never sees it.
//
// Each seller connects their OWN Square account (OAuth). The phone then uses that seller's access token
// with the Mobile Payments SDK to take the payment on a Square Reader (tap or chip) or Tap to Pay.
//
// The app calls POST /functions/v1/square with the signed-in user's token and { action, ... }.
// Actions:
//   status     - is Square connected, which location, plan and app fee
//   connect    - returns Square's sign-in page address for this user (the seller approves the app there)
//   locations  - the seller's Square locations that can take card payments
//   location   - saves which location sales go to
//   token      - a fresh access token + location for the Mobile Payments SDK (refreshed when it's getting old)
//   confirm    - checks with Square that a payment really went through before the app saves the sale
//   refund     - refunds a card payment (all or part) and returns the matching share of the app fee
//   disconnect - removes the app's access to the seller's Square account
// GET /functions/v1/square?code=...&state=... is where Square sends the seller back after they approve
// (the Production Redirect URL in the Square Developer Console). It saves the tokens and opens the app again.
//
// Secrets (set by the GitHub workflow "Square server"): SQUARE_APP_SECRET (Production Application secret from the
// Square Developer Console › OAuth), SQUARE_APP_ID, SQUARE_ENV ('production' or 'sandbox'), APP_FEE_PCT.
// Supabase provides SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
// Which Square account belongs to which user is kept in the user's app_metadata (users can read it but not change it).

const ENV = (Deno.env.get('SQUARE_ENV') || 'production').toLowerCase() === 'sandbox' ? 'sandbox' : 'production';
const APP_ID = Deno.env.get('SQUARE_APP_ID') || 'sq0idp-Ld6Njo7-s9h_Iqe6mHgJMg';
const APP_SECRET = Deno.env.get('SQUARE_APP_SECRET') || '';
const API = ENV === 'sandbox' ? 'https://connect.squareupsandbox.com' : 'https://connect.squareup.com';
const SQUARE_VERSION = '2025-10-16';
const SB_URL = Deno.env.get('SUPABASE_URL') || '';
const SB_SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const REDIRECT = SB_URL + '/functions/v1/square';
// App fee for free-plan users, percent of each card sale (0 while testing, 1 at launch). Same variable as Stripe.
const FREE_FEE_PCT = Math.max(0, Math.min(5, Number(Deno.env.get('APP_FEE_PCT') ?? '1') || 0));
// What the app asks each seller to allow. PAYMENTS_WRITE_ADDITIONAL_RECIPIENTS is what lets the app fee be collected.
const SCOPES = ['MERCHANT_PROFILE_READ', 'PAYMENTS_READ', 'PAYMENTS_WRITE', 'PAYMENTS_WRITE_IN_PERSON', 'PAYMENTS_WRITE_ADDITIONAL_RECIPIENTS'];
// app_metadata keys (sandbox kept apart so switching never mixes accounts)
const K = (name: string) => ENV === 'sandbox' ? 'square_sb_' + name : 'square_' + name;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

class Oops extends Error {
  status: number;
  constructor(msg: string, status = 400) {
    super(msg);
    this.status = status;
  }
}
function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

// ---- Square REST ----
async function square(method: string, path: string, token: string, body?: unknown) {
  const r = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Square-Version': SQUARE_VERSION, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error('Square error', path, j?.errors);
    const e = j?.errors?.[0];
    if (e?.code === 'UNAUTHORIZED' || e?.code === 'ACCESS_TOKEN_REVOKED' || e?.code === 'ACCESS_TOKEN_EXPIRED') throw new Oops('Your Square connection has ended. Connect Square again in Settings › Finances › Payments.', 409);
    throw new Oops(e?.detail || 'Square error', 502);
  }
  return j;
}
async function oauth(path: string, body: Record<string, unknown>) {
  const r = await fetch(API + path, {
    method: 'POST',
    headers: { 'Square-Version': SQUARE_VERSION, 'Content-Type': 'application/json', ...(path.includes('revoke') ? { Authorization: `Client ${APP_SECRET}` } : {}) },
    body: JSON.stringify({ client_id: APP_ID, ...body }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error('Square OAuth error', path, j?.errors || j);
    throw new Oops(j?.errors?.[0]?.detail || j?.message || 'Square sign-in error', 502);
  }
  return j;
}

// ---- Supabase user (verified with Supabase, not trusted from the phone) ----
type User = { id: string; email?: string; app_metadata: Record<string, unknown> };
async function getUser(req: Request): Promise<User> {
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) throw new Oops('Please sign in again.', 401);
  const r = await fetch(`${SB_URL}/auth/v1/user`, { headers: { Authorization: auth, apikey: SB_SERVICE } });
  if (!r.ok) throw new Oops('Please sign in again.', 401);
  const u = await r.json();
  if (!u?.id) throw new Oops('Please sign in again.', 401);
  return { id: u.id, email: u.email, app_metadata: u.app_metadata || {} };
}
async function userById(id: string): Promise<User> {
  const r = await fetch(`${SB_URL}/auth/v1/admin/users/${id}`, { headers: { Authorization: `Bearer ${SB_SERVICE}`, apikey: SB_SERVICE } });
  if (!r.ok) throw new Oops('Unknown account.', 404);
  const u = await r.json();
  return { id: u.id, email: u.email, app_metadata: u.app_metadata || {} };
}
async function saveMeta(user: User, changes: Record<string, unknown>) {
  const app_metadata = { ...user.app_metadata, ...changes };
  const r = await fetch(`${SB_URL}/auth/v1/admin/users/${user.id}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${SB_SERVICE}`, apikey: SB_SERVICE, 'Content-Type': 'application/json' },
    body: JSON.stringify({ app_metadata }),
  });
  if (!r.ok) {
    console.error('Saving app_metadata failed', r.status, await r.text());
    throw new Oops('Could not save your Square setup. Please try again.', 500);
  }
  user.app_metadata = app_metadata;
}

// ---- The "state" sent through Square's sign-in: which user, signed so it can't be faked, good for 30 minutes ----
const enc = new TextEncoder();
async function hmac(text: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(APP_SECRET + '|' + SB_SERVICE), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function makeState(userId: string) {
  const body = `${userId}.${Date.now() + 30 * 60e3}`;
  return `${body}.${await hmac(body)}`;
}
async function readState(state: string) {
  const [uid, exp, sig] = String(state || '').split('.');
  if (!uid || !exp || !sig || Number(exp) < Date.now()) return '';
  return (await hmac(`${uid}.${exp}`)) === sig ? uid : '';
}

function isPaid(user: User) {
  return user.app_metadata.plan === 'paid';
}
function feePct(user: User) {
  return isPaid(user) ? 0 : FREE_FEE_PCT;
}
function connected(user: User) {
  return typeof user.app_metadata[K('access')] === 'string' && !!user.app_metadata[K('access')];
}
// A working access token, refreshed when it has less than a week left (Square's last 30 days)
async function accessToken(user: User) {
  if (!connected(user)) throw new Oops('Connect your Square account first (Settings › Finances › Payments).');
  const exp = Date.parse(String(user.app_metadata[K('expires')] || '')) || 0;
  if (exp - Date.now() > 7 * 864e5) return String(user.app_metadata[K('access')]);
  const refresh = String(user.app_metadata[K('refresh')] || '');
  if (!refresh) throw new Oops('Your Square connection has ended. Connect Square again in Settings › Finances › Payments.', 409);
  const t = await oauth('/oauth2/token', { client_secret: APP_SECRET, grant_type: 'refresh_token', refresh_token: refresh });
  await saveMeta(user, { [K('access')]: t.access_token, [K('refresh')]: t.refresh_token || refresh, [K('expires')]: t.expires_at || '' });
  return String(t.access_token);
}
async function cardLocations(token: string) {
  const j = await square('GET', '/v2/locations', token);
  return (j.locations || []).filter((l: Record<string, any>) => l.status === 'ACTIVE' && (l.capabilities || []).includes('CREDIT_CARD_PROCESSING'))
    .map((l: Record<string, any>) => ({ id: l.id, name: l.name || l.business_name || 'Location', currency: l.currency || '', country: l.country || '' }));
}
function payInfo(p: Record<string, any>) {
  const c = p?.card_details?.card || {};
  const fees = (p?.processing_fee || []).reduce((a: number, f: Record<string, any>) => a + (f?.amount_money?.amount || 0), 0);
  return {
    id: p.id,
    status: p.status,
    amount: p?.amount_money?.amount || 0,
    tip: p?.tip_money?.amount || 0,
    currency: String(p?.amount_money?.currency || '').toLowerCase(),
    fee: p?.app_fee_money?.amount || 0,
    squareFee: p?.processing_fee ? fees : null,
    brand: String(c.card_brand || '').toLowerCase(),
    last4: c.last_4 || '',
    entry: p?.card_details?.entry_method || '',
    refunded: p?.refunded_money?.amount || 0,
  };
}

async function handle(action: string, b: Record<string, any>, user: User) {
  switch (action) {
    case 'status':
      return {
        env: ENV,
        appId: APP_ID,
        connected: connected(user),
        merchant: user.app_metadata[K('merchant')] || null,
        location: user.app_metadata[K('location')] || null,
        locationName: user.app_metadata[K('location_name')] || null,
        currency: user.app_metadata[K('currency')] || null,
        paid: isPaid(user),
        feePct: feePct(user),
      };
    case 'connect': {
      const q = new URLSearchParams({ client_id: APP_ID, scope: SCOPES.join(' '), session: 'false', state: await makeState(user.id), redirect_uri: REDIRECT });
      return { url: `${API}/oauth2/authorize?${q}` };
    }
    case 'locations':
      return { locations: await cardLocations(await accessToken(user)) };
    case 'location': {
      const list = await cardLocations(await accessToken(user)), loc = list.find((l: Record<string, any>) => l.id === b.id);
      if (!loc) throw new Oops('Pick one of your Square locations.');
      await saveMeta(user, { [K('location')]: loc.id, [K('location_name')]: loc.name, [K('currency')]: loc.currency });
      return { ok: true, location: loc.id, locationName: loc.name, currency: loc.currency };
    }
    case 'token': {
      const token = await accessToken(user);
      let location = user.app_metadata[K('location')] as string | null;
      if (!location) {
        // First time: use the seller's only card location, or ask them to pick
        const list = await cardLocations(token);
        if (list.length !== 1) return { needLocation: true, locations: list };
        await saveMeta(user, { [K('location')]: list[0].id, [K('location_name')]: list[0].name, [K('currency')]: list[0].currency });
        location = list[0].id;
      }
      return { accessToken: token, locationId: location, currency: user.app_metadata[K('currency')] || null, feePct: feePct(user), env: ENV };
    }
    case 'confirm': {
      if (typeof b.id !== 'string' || !b.id) throw new Oops('Unknown payment.');
      const j = await square('GET', `/v2/payments/${encodeURIComponent(b.id)}`, await accessToken(user));
      const p = j.payment || {};
      if (p.location_id && user.app_metadata[K('location')] && p.location_id !== user.app_metadata[K('location')]) console.warn('Payment from another location', p.id);
      return payInfo(p);
    }
    case 'refund': {
      if (typeof b.id !== 'string' || !b.id) throw new Oops('Unknown payment.');
      const token = await accessToken(user);
      const p = (await square('GET', `/v2/payments/${encodeURIComponent(b.id)}`, token)).payment || {};
      if (p.status !== 'COMPLETED') throw new Oops('This payment wasn’t completed, so there’s nothing to refund.');
      const total = p?.total_money?.amount || p?.amount_money?.amount || 0, left = total - (p?.refunded_money?.amount || 0);
      const want = b.amount == null ? left : Math.round(Number(b.amount));
      if (!Number.isFinite(want) || want <= 0) throw new Oops('Enter an amount to refund.');
      if (want > left) throw new Oops(`You can refund up to $${(left / 100).toFixed(2)} on this payment.`);
      const fee = p?.app_fee_money?.amount || 0, feeBack = fee ? Math.round(fee * want / total) : 0, cur = p?.amount_money?.currency;
      const r = await square('POST', '/v2/refunds', token, {
        idempotency_key: crypto.randomUUID(),
        payment_id: p.id,
        amount_money: { amount: want, currency: cur },
        ...(feeBack ? { app_fee_money: { amount: feeBack, currency: cur } } : {}),
        reason: 'Refund from The Makers Nook',
      });
      return { refunded: r?.refund?.amount_money?.amount || want, status: r?.refund?.status || '', feeReturned: feeBack };
    }
    case 'disconnect': {
      const token = user.app_metadata[K('access')];
      if (token && APP_SECRET) {
        try {
          await oauth('/oauth2/revoke', { access_token: token });
        } catch (e) {
          console.warn('Revoke failed (already removed?)', e);
        }
      }
      await saveMeta(user, { [K('access')]: null, [K('refresh')]: null, [K('expires')]: null, [K('merchant')]: null, [K('location')]: null, [K('location_name')]: null, [K('currency')]: null });
      return { ok: true };
    }
    default:
      throw new Oops('Unknown action.');
  }
}

// Square sends the seller back here after they approve (or cancel). Save the tokens, then open the app again.
async function back(url: URL) {
  const go = (q: string) => new Response(null, { status: 302, headers: { Location: 'makersnook://squarelink?' + q, 'Cache-Control': 'no-store' } });
  const uid = await readState(url.searchParams.get('state') || '');
  if (!uid) return go('state=expired');
  if (url.searchParams.get('error') || !url.searchParams.get('code')) return go('state=cancelled');
  try {
    const t = await oauth('/oauth2/token', { client_secret: APP_SECRET, grant_type: 'authorization_code', code: url.searchParams.get('code'), redirect_uri: REDIRECT });
    const user = await userById(uid);
    await saveMeta(user, { [K('access')]: t.access_token, [K('refresh')]: t.refresh_token, [K('expires')]: t.expires_at || '', [K('merchant')]: t.merchant_id || '', [K('location')]: null, [K('location_name')]: null, [K('currency')]: null });
    return go('state=done');
  } catch (e) {
    console.error('Square connect failed', e);
    return go('state=failed');
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method === 'GET') {
    if (!APP_SECRET) return new Response('Square isn’t set up on the server yet.', { status: 500 });
    return back(new URL(req.url));
  }
  if (req.method !== 'POST') return reply({ error: 'Use POST.' }, 405);
  try {
    if (!APP_SECRET) throw new Oops('Square isn’t set up on the server yet.', 500);
    const user = await getUser(req);
    const b = await req.json().catch(() => ({}));
    return reply(await handle(String(b.action || ''), b, user));
  } catch (e) {
    const status = e instanceof Oops ? e.status : 500;
    if (!(e instanceof Oops)) console.error(e);
    return reply({ error: e instanceof Oops ? e.message : 'Something went wrong. Please try again.' }, status);
  }
});
