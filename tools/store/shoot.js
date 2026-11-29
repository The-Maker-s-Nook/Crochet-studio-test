// node shoot.js  (serve the repo root on :8765 first) -> raw/*.png app screens with the demo account
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const demo = require('./demo.js')();
const TAB = !!process.env.TABLET, W = TAB ? 800 : 412, H = TAB ? 1180 : 732, DSF = TAB ? 2 : 2.5;
const SHOTS = [
  ['1-home', `go('home')`],
  ['2-products', `go('products'); toggleFolder('t1')`, '#productList', 175],
  ['3-pricing', `editProduct('p2'); setTimeout(()=>{ updatePrice && updatePrice() },300)`, 'h3:text("Pricing")', 150],
  ['4-market', `openMarket('k1')`, 'h3:text("Market inventory")', 135],
  ['5-sale', `startQuickSale(); setTimeout(()=>{ adjustQuickSale('p3',1); adjustQuickSale('p1',2); render() },200)`],
  ['6-reports', `go('reports')`]];
(async () => {
  const b = await chromium.launch(), out = path.join(__dirname, TAB ? 'raw-tablet' : 'raw'); fs.mkdirSync(out, { recursive: true });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DSF });
  await require('./fonts.js')(ctx);
  const p = await ctx.newPage(); p.on('pageerror', e => console.log('ERR', e.message));
  await p.addInitScript(() => { localStorage.csLocalOnly = 'true'; localStorage.csTutOffered = 'true'; localStorage.csMoveSeen = 'true'; localStorage.csInstallHide = 'true'; localStorage.csSeenVersion = '24'; localStorage.csMktFold = 'true'; });
  await p.goto('http://localhost:8765/'); await p.waitForFunction(() => typeof dataLoaded !== 'undefined' && dataLoaded); await p.waitForTimeout(600);
  await p.evaluate(async d => { data = normalizeData(d); save(); await flushSave(); await saveQueue; }, demo); await p.waitForTimeout(800);
  await p.reload(); await p.waitForFunction(() => typeof dataLoaded !== 'undefined' && dataLoaded); await p.waitForTimeout(1500);
  for (const [name, js, sel, off] of SHOTS) {
    await p.evaluate(js); await p.waitForTimeout(900);
    await p.evaluate(() => { document.querySelectorAll('#notice,.toast').forEach(e => e.remove()); scrollTo(0, 0); });
    if (sel) { await p.locator(sel).first().evaluate((e, off) => scrollTo(0, e.getBoundingClientRect().top + scrollY - off), off); await p.waitForTimeout(400); }
    await p.screenshot({ path: path.join(out, name + '.png') });
  }
  await b.close();
})();
