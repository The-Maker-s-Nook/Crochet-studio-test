// node render-art.js -> art/*.jpg (600x600 demo product photos)
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
(async () => { const b = await chromium.launch(), p = await b.newPage(); await p.goto('file://' + path.join(__dirname, 'art.html'));
  fs.mkdirSync(path.join(__dirname, 'art'), { recursive: true });
  for (const id of await p.$$eval('svg[id]', s => s.map(x => x.id))) await p.locator('#' + id).screenshot({ path: path.join(__dirname, 'art', id + '.jpg'), type: 'jpeg', quality: 85 });
  await b.close(); })();
