// node frame.js -> play/phone-*.png (1080x1920 Play Store screenshots: caption + app screen) and play/feature-graphic.png (1024x500)
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const CAP = {
  '1-home': ['Made by a maker, for makers', 'Your whole craft business in one cozy app'],
  '2-products': ['Every make, every colour', 'Stock, photos and prices at a glance'],
  '3-pricing': ['Price your work fairly', 'Materials + your time = a suggested price'],
  '4-market': ['Pack for markets with ease', 'See exactly what’s coming with you'],
  '5-sale': ['Ring up sales in seconds', 'Cash, card or e-transfer at your booth'],
  '6-reports': ['See what’s selling', 'Profit, best sellers and market totals']};
const FONTS = '<link href="https://fonts.googleapis.com/css2?family=Sour+Gummy:wght@600&family=Nunito:wght@600;700;800&display=swap" rel="stylesheet">';
const HOUSE = '<svg viewBox="0 0 48 44" width="100%" height="100%"><path d="M33 4H38a1 1 0 0 1 1 1V17.7L32 11.8V5a1 1 0 0 1 1-1Z" fill="currentColor"/><path d="M4 22L24 5L44 22" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 13L38 25V38a2 2 0 0 1-2 2H28V30H20V40H12a2 2 0 0 1-2-2V25Z" fill="currentColor"/></svg>';
const b64 = f => 'data:image/' + (f.endsWith('.png') ? 'png' : 'jpeg') + ';base64,' + fs.readFileSync(f).toString('base64');
(async () => {
  const TAB = !!process.env.TABLET, CW = TAB ? 1600 : 1080, CH = TAB ? 2560 : 1920, RAW = TAB ? 'raw-tablet' : 'raw';
  const b = await chromium.launch(), out = path.join(__dirname, 'play'); fs.mkdirSync(out, { recursive: true });
  const p = await b.newPage({ viewport: { width: CW, height: CH } }); await require('./fonts.js')(p);
  const tmp = path.join(__dirname, 'tmp.html');
  const show = async html => { fs.writeFileSync(tmp, html); await p.goto('http://localhost:8765/tools/store/tmp.html', { waitUntil: 'networkidle' });
    await p.evaluate(async () => { await document.fonts.load('600 80px "Sour Gummy"'); await document.fonts.load('800 40px Nunito'); await document.fonts.load('900 76px Nunito'); await document.fonts.load('700 40px Nunito'); await document.fonts.ready; }); };
  for (const [k, [t, s]] of Object.entries(CAP)) {
    await show(`<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>body{margin:0;width:${CW}px;height:${CH}px;overflow:hidden;background:linear-gradient(180deg,#CDBDEB 0%,#E6DCF7 55%,#F3EEFF 100%);font-family:Nunito,sans-serif;color:#2E1F47;position:relative}
h1{font-family:Nunito,sans-serif;font-weight:900;font-size:${TAB ? 104 : 76}px;line-height:1.08;letter-spacing:-.5px;margin:0;text-align:center;padding:96px 60px 0}
p{font-weight:700;font-size:${TAB ? 54 : 40}px;margin:22px 60px 0;text-align:center;color:#5B4782}
.ph{position:absolute;left:50%;transform:translateX(-50%);top:${TAB ? 470 : 390}px;width:${TAB ? 1340 : 860}px;border-radius:56px;overflow:hidden;box-shadow:0 30px 70px rgba(60,30,110,.28),0 0 0 14px #fff}
.ph img{display:block;width:100%}</style></head><body><h1>${t}</h1><p>${s}</p><div class="ph"><img src="${b64(path.join(__dirname, RAW, k + '.png'))}"></div></body></html>`);
    await p.screenshot({ path: path.join(out, `${TAB ? 'tablet' : 'phone'}-${k}.png`) });
  }
  if (TAB) { fs.unlinkSync(tmp); await b.close(); return; }
  {
  }
  // Feature graphic
  const PH = process.env.STORE_PHOTOS, art = (PH ? ['owl-red', 'goose', 'turtle', 'chameleon'].map(n => path.join(PH, n + '.jpg')) : ['octopus', 'bunny', 'bee', 'dino'].map(n => path.join(__dirname, 'art', n + '.jpg'))).map(b64);
  await p.setViewportSize({ width: 1024, height: 500 });
  await show(`<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>body{margin:0;width:1024px;height:500px;overflow:hidden;background:#CDBDEB;font-family:Nunito,sans-serif;color:#2E1F47;position:relative}
.brand{position:absolute;left:56px;top:92px;display:flex;align-items:center;gap:22px;color:#111}.house{width:100px;height:92px}
.name{font-family:'Sour Gummy',sans-serif;font-weight:600;font-size:64px;line-height:.95}.the{display:block;font-size:28px;margin-left:3px}
.tag{position:absolute;left:58px;top:250px;font-weight:900;font-size:36px;color:#3F2E5E;line-height:1.2}
.sub{position:absolute;left:58px;top:310px;font-weight:700;font-size:25px;color:#5B4782;width:440px;line-height:1.35}
.pics{position:absolute;right:10px;top:42px;width:420px;height:420px}.pics img{position:absolute;width:172px;height:172px;border-radius:44px;box-shadow:0 14px 30px rgba(60,30,110,.25);border:8px solid #fff}</style></head><body>
<div class="brand"><div class="house">${HOUSE}</div><div class="name"><span class="the">The</span>Makers Nook</div></div>
<div class="tag">Made by a maker, for makers</div><div class="sub">Price your makes, track your stash and sell at markets, all in one cozy app.</div>
<div class="pics"><img src="${art[0]}" style="left:30px;top:20px;transform:rotate(-6deg)"><img src="${art[1]}" style="left:222px;top:4px;transform:rotate(5deg)"><img src="${art[2]}" style="left:60px;top:215px;transform:rotate(4deg)"><img src="${art[3]}" style="left:250px;top:208px;transform:rotate(-5deg)"></div></body></html>`);
  await p.screenshot({ path: path.join(out, 'feature-graphic.png') });
  fs.unlinkSync(tmp); await b.close();
})();
