// Sign in with Apple: when someone deletes their account, Apple requires the app to revoke its Apple tokens
// (App Store Review Guideline 5.1.1(v)). Runs on Supabase (Edge Function); holds the Sign in with Apple key, so the app never sees it.
//
// The app calls POST /functions/v1/apple-revoke with the signed-in user's token and { code }, where code is a fresh
// Apple authorization code from signing in with Apple just before deleting. This function swaps the code for Apple's
// tokens and revokes them, which removes The Makers Nook from the person's "Sign in with Apple" list.
//
// Secrets (set by the GitHub workflow "Account server"): APPLE_SIWA_KEY_ID and APPLE_SIWA_KEY_P8 (the .p8 key text).
// Without them it answers { ok: true, skipped: true } so deleting an account never gets stuck.

const TEAM_ID = 'HRJM39PD57';
const CLIENT_ID = 'ca.themakersnook.app';
const KEY_ID = Deno.env.get('APPLE_SIWA_KEY_ID') || '';
const KEY_P8 = Deno.env.get('APPLE_SIWA_KEY_P8') || '';
const SB_URL = Deno.env.get('SUPABASE_URL') || '';
const SB_ANON = Deno.env.get('SUPABASE_ANON_KEY') || '';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

// Apple's client secret: a short-lived JWT signed with the Sign in with Apple key (ES256)
async function clientSecret() {
  const pem = KEY_P8.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: KEY_ID }));
  const body = b64url(JSON.stringify({ iss: TEAM_ID, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: CLIENT_ID }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(head + '.' + body));
  return head + '.' + body + '.' + b64url(sig);
}
async function apple(path: string, form: Record<string, string>) {
  const r = await fetch('https://appleid.apple.com' + path, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) });
  const t = await r.text();
  let j: Record<string, unknown> = {};
  try { j = t ? JSON.parse(t) : {}; } catch { /* revoke answers with an empty body */ }
  if (!r.ok) throw new Error(String(j.error || r.status));
  return j;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  // Only a signed-in user can ask
  const auth = req.headers.get('Authorization') || '';
  const u = await fetch(SB_URL + '/auth/v1/user', { headers: { Authorization: auth, apikey: SB_ANON } });
  if (!u.ok) return json({ error: 'Please sign in again.' }, 401);
  let code = '';
  try { code = String((await req.json())?.code || ''); } catch { /* empty body */ }
  if (!code) return json({ error: 'No Apple code' }, 400);
  if (!KEY_ID || !KEY_P8) return json({ ok: true, skipped: true });
  try {
    const secret = await clientSecret();
    const t = await apple('/auth/token', { client_id: CLIENT_ID, client_secret: secret, code, grant_type: 'authorization_code' });
    const token = String(t.refresh_token || t.access_token || '');
    if (!token) return json({ error: 'Apple sent no token' }, 502);
    await apple('/auth/revoke', { client_id: CLIENT_ID, client_secret: secret, token, token_type_hint: t.refresh_token ? 'refresh_token' : 'access_token' });
    return json({ ok: true });
  } catch (e) {
    return json({ error: 'Apple: ' + (e instanceof Error ? e.message : String(e)) }, 502);
  }
});
