// Stripe webhook for The Makers Nook: Stripe calls this (not the app).
// When a seller refunds a card payment in their own Stripe Dashboard, Stripe doesn't give back the app fee on its own.
// This returns the matching share of the app fee automatically (all of it for a full refund, the same share for a partial one).
// Refunds made from inside the app already return the fee; this only tops up what's missing, so nothing is returned twice.
//
// Setup (Stripe Dashboard › Developers › Webhooks › Add endpoint):
//   URL: https://jrxapujzegvsjgljzxrp.supabase.co/functions/v1/stripe-webhook
//   "Listen to events on Connected accounts", event: charge.refunded
//   Copy the signing secret into the GitHub secret STRIPE_WEBHOOK_SECRET (sandbox) or STRIPE_WEBHOOK_SECRET_LIVE (live).

const MODE = (Deno.env.get('STRIPE_MODE') || 'test').toLowerCase() === 'live' ? 'live' : 'test';
const STRIPE_KEY = (MODE === 'live' ? Deno.env.get('STRIPE_SECRET_KEY_LIVE') : Deno.env.get('STRIPE_SECRET_KEY')) || '';
const HOOK_SECRET = (MODE === 'live' ? Deno.env.get('STRIPE_WEBHOOK_SECRET_LIVE') : Deno.env.get('STRIPE_WEBHOOK_SECRET')) || '';
const TOLERANCE_S = 300;

function hex(buf: ArrayBuffer) {
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
// Stripe-Signature: t=<time>,v1=<hmac>[,v1=...]; hmac = HMAC-SHA256(secret, `${t}.${body}`)
async function verified(body: string, header: string) {
  const v1: string[] = [];
  let t = '';
  for (const p of header.split(',')) {
    const [k, v] = p.split('=');
    if (k === 't') t = v;
    if (k === 'v1' && v) v1.push(v);
  }
  if (!t || !v1.length || Math.abs(Date.now() / 1000 - Number(t)) > TOLERANCE_S) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(HOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`)));
  return v1.some(s => safeEqual(s, mac));
}

async function stripe(method: string, path: string, params?: Record<string, string>, account?: string) {
  const headers: Record<string, string> = { Authorization: `Bearer ${STRIPE_KEY}` };
  if (account) headers['Stripe-Account'] = account;
  let url = 'https://api.stripe.com/v1' + path, body: string | undefined;
  if (params && method === 'GET') url += '?' + new URLSearchParams(params).toString();
  else if (params) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(params).toString();
  }
  const r = await fetch(url, { method, headers, body });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || 'Stripe error');
  return j;
}

async function onChargeRefunded(chargeId: string, account: string) {
  // Read the charge fresh from Stripe (don't trust the event body for amounts)
  const ch = await stripe('GET', `/charges/${chargeId}`, { 'expand[]': 'application_fee' }, account);
  const fee = ch?.application_fee;
  if (!fee || typeof fee !== 'object' || !fee.id || !ch.amount) return 'no app fee';
  const target = Math.min(fee.amount, Math.round(fee.amount * (ch.amount_refunded || 0) / ch.amount));
  const owed = target - (fee.amount_refunded || 0);
  if (owed <= 0) return 'already returned';
  await stripe('POST', `/application_fees/${fee.id}/refunds`, { amount: String(owed), 'metadata[reason]': 'card_refund', 'metadata[charge]': chargeId });
  return `returned ${owed}`;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Use POST', { status: 405 });
  if (!STRIPE_KEY || !HOOK_SECRET) return new Response('Not set up', { status: 500 });
  const body = await req.text();
  if (!(await verified(body, req.headers.get('Stripe-Signature') || ''))) return new Response('Bad signature', { status: 400 });
  let ev: Record<string, any>;
  try {
    ev = JSON.parse(body);
  } catch {
    return new Response('Bad body', { status: 400 });
  }
  try {
    if (ev.type === 'charge.refunded' && ev.account && ev.data?.object?.id) {
      const r = await onChargeRefunded(ev.data.object.id, ev.account);
      console.log('charge.refunded', ev.data.object.id, r);
    }
    return new Response(JSON.stringify({ received: true }), { headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error('Webhook', ev?.type, e);
    // 500 makes Stripe retry later
    return new Response('Error', { status: 500 });
  }
});
