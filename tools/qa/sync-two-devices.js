// Two-device sync test with a fake Supabase: node tools/qa/sync-two-devices.js offline|online|staletab|skew|skew2 (serve the app on :8765 first).
// skew2 = the device that records sales has its clock behind; before Nov 29 that lost the sales.
const { chromium } = require('playwright');
const SCEN = process.argv[2] || 'offline';
let row = null, puts = 0;
const seed = { products: [{ id: 'p1', name: 'Hat', price: 20, stock: 5 }], materials: [], markets: [{ id: 'm1', name: 'Show', date: '2026-11-28', items: { p1: 3 } }], sales: [], settings: { userName: 'D', tutSeen: true }, lastBackup: Date.now() };
row = { data: seed, updated_at: '2026-11-28T10:00:00.000Z' };
async function device(b, name, skewMs = 0) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); p.on('pageerror', e => console.log(name, 'ERR', e.message));
  await ctx.route('https://jrxapujzegvsjgljzxrp.supabase.co/**', async r => {
    const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === '/auth/v1/user') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 'u1', email: 'd@x.com', identities: [{ provider: 'email' }] }) });
    if (u.pathname === '/rest/v1/app_data') {
      if (m === 'GET') { const sel = u.searchParams.get('select'); return r.fulfill({ contentType: 'application/json', body: JSON.stringify(row ? [sel === 'updated_at' ? { updated_at: row.updated_at } : row] : []) }); }
      if (m === 'POST') { const b = JSON.parse(r.request().postData()); row = { data: b.data, updated_at: b.updated_at }; puts++; console.log(`  [server] ${name} pushed: sales=${(b.data.sales||[]).length} completed=${!!b.data.markets?.[0]?.completed} at ${b.updated_at}`); return r.fulfill({ status: 201, body: '' }); }
    }
    return r.fulfill({ contentType: 'application/json', body: '[]' });
  });
  await p.addInitScript(([skew]) => {
    if (skew) { const D = Date, off = skew; class FD extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + off); } static now() { return D.now() + off; } } window.Date = FD; }
    if (!sessionStorage.seeded) { sessionStorage.seeded = 1; localStorage.csSession = JSON.stringify({ access_token: 'AT', refresh_token: 'RT', expires_at: Math.floor(Date.now() / 1000) + 86400, user: { id: 'u1', email: 'd@x.com' } }); localStorage.csSync = JSON.stringify({ userId: 'u1' }); localStorage.csTutOffered = 'true'; }
  }, [skewMs]);
  await p.goto('http://localhost:8765/'); await p.waitForTimeout(2500);
  return { ctx, p, name };
}
const state = async d => d.p.evaluate(() => ({ sales: data.sales.length, completed: !!data.markets[0]?.completed, dirty: syncMeta.dirty, last: syncMeta.lastServerAt }));
const sell = d => d.p.evaluate(() => { data.sales.push({ id: 'sale' + Math.random().toString(36).slice(2), marketId: 'm1', productId: 'p1', qty: 1, price: 20, total: 20, date: new Date().toISOString(), orderId: 'o1', pay: 'Cash' }); data.markets[0].items.p1 -= 1; save(); });
const complete = d => d.p.evaluate(() => { let m = data.markets[0]; m.completed = true; m.completedAt = new Date().toISOString(); m.packedAtCompletion = { ...m.items }; m.items = {}; save(); });
const sync = async d => { await d.p.evaluate(() => syncNow()); await d.p.waitForTimeout(4000); };
(async () => {
  const b = await chromium.launch();
  const skew = SCEN === 'skew' ? -3 * 3600e3 : 0, iskew = SCEN === 'skew2' ? -3 * 3600e3 : 0;
  const ipad = await device(b, 'iPad', iskew), pc = await device(b, 'PC', skew);
  console.log('start', await state(ipad), await state(pc));
  if (SCEN === 'offline') {
    await ipad.ctx.setOffline(true); await sell(ipad); await sell(ipad); await ipad.p.waitForTimeout(4000);
    console.log('iPad after offline sales', await state(ipad));
    await sync(pc); await complete(pc); await pc.p.waitForTimeout(5000);
    console.log('PC after complete', await state(pc));
    await ipad.ctx.setOffline(false); await sync(ipad);
    console.log('iPad after back online', await state(ipad));
    await sync(pc); console.log('PC final', await state(pc));
  } else if (SCEN === 'online' || SCEN === 'skew' || SCEN === 'skew2') {
    await sell(ipad); await sell(ipad); await ipad.p.waitForTimeout(5000);
    console.log('iPad after online sales', await state(ipad));
    await sync(pc); console.log('PC after sync', await state(pc));
    await complete(pc); await pc.p.waitForTimeout(5000);
    console.log('PC after complete', await state(pc));
    await sync(ipad); console.log('iPad final', await state(ipad));
  } else if (SCEN === 'staletab') {
    // PC tab left open from before the show and not synced (e.g. laptop asleep); sales pushed from iPad; PC completes before its sync runs
    await sell(ipad); await sell(ipad); await ipad.p.waitForTimeout(5000);
    await complete(pc); await pc.p.waitForTimeout(6000);
    console.log('PC after complete', await state(pc));
    await sync(ipad); console.log('iPad final', await state(ipad));
  }
  console.log('SERVER', (row.data.sales || []).length, 'sales, completed', !!row.data.markets[0].completed);
  await b.close();
})();
