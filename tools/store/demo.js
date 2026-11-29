// Demo account for store screenshots (made-up crochet business). Loaded into the app by shoot.js; never saved to any account.
const fs = require('fs'), path = require('path');
// Real product photos (not kept in the repo) live in STORE_PHOTOS; drawn ones in art/
const PHOTOS = process.env.STORE_PHOTOS || '/mnt/user-data/outputs/owl-crops';
const pic = n => 'data:image/jpeg;base64,' + fs.readFileSync(n.startsWith('photo:') ? path.join(PHOTOS, n.slice(6) + '.jpg') : path.join(__dirname, 'art', n + '.jpg')).toString('base64');
module.exports = function demo() {
  const day = n => { let d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const T = (n, h) => day(n) + `T${String(h).padStart(2, '0')}:15:00.000Z`;
  const mats = [
    ['m1', 'Lavender cotton', 'cat_yarn', 'g', 200, 6.99, 640, 'Lavender'], ['m2', 'Cream cotton', 'cat_yarn', 'g', 200, 6.49, 380, 'Cream'],
    ['m3', 'Sunshine cotton', 'cat_yarn', 'g', 100, 4.49, 210, 'Yellow'], ['m4', 'Sage chenille', 'cat_yarn', 'g', 300, 11.99, 900, 'Sage'],
    ['m5', 'Berry acrylic', 'cat_yarn', 'g', 200, 5.49, 450, 'Berry'], ['m6', 'Safety eyes 12mm', 'cat_eyes', 'pair', 50, 7.5, 38],
    ['m7', 'Polyfill', 'cat_stuffing', 'g', 1000, 14.99, 1250]].map(([id, name, categoryId, unit, weight, price, stock, colour]) => ({ id, name, categoryId, unit, weight, price, stock, colour, trackStock: true, store: 'Craft store' }));
  const P = (id, name, img, price, stock, hours, materials, tag, variation) => ({ id, name, variation, price, stock, hours, materials: materials.map(([materialId, amount]) => ({ materialId, amount })), tagIds: [tag], photo: pic(img), photos: [pic(img)], batches: [] });
  const products = [
    P('p1', 'Grey owl', 'photo:owl-green', 38, 6, 3, [['m1', 140], ['m6', 1], ['m7', 80]], 't1', 'Green scarf'),
    P('p2', 'Snowy owl', 'photo:owl-red', 38, 7, 3, [['m2', 150], ['m6', 1], ['m7', 80]], 't1', 'Red scarf'),
    P('p3', 'Goose plush', 'photo:goose', 40, 5, 3.5, [['m2', 160], ['m3', 30], ['m6', 1], ['m7', 90]], 't1', 'Pink bow'),
    P('p4', 'Santa critter ornament', 'photo:santa', 16, 26, 1, [['m3', 20], ['m5', 15], ['m7', 10]], 't3'),
    P('p5', 'Hippo plush', 'photo:hippo', 35, 9, 3, [['m4', 180], ['m6', 1], ['m7', 90]], 't1', 'Sage'),
    P('p6', 'Sea turtle plush', 'photo:turtle', 34, 4, 3, [['m1', 150], ['m5', 40], ['m6', 1], ['m7', 70]], 't1', 'Mint'),
    P('p7', 'Strawberry buddy', 'photo:strawberries', 12, 15, .8, [['m5', 30], ['m4', 10], ['m6', 1], ['m7', 15]], 't3'),
    P('p9', 'Chameleon plush', 'photo:chameleon', 30, 6, 2.5, [['m4', 120], ['m1', 40], ['m6', 1], ['m7', 50]], 't1', 'Ocean'),
    P('p8', 'Kitty loaf', 'photo:cats', 15, 15, 1, [['m2', 40], ['m6', 1], ['m7', 15]], 't3')];
  const markets = [
    { id: 'k1', name: 'Winter Makers Market', days: [{ date: day(6), start: '10:00', end: '16:00' }, { date: day(7), start: '10:00', end: '15:00' }], location: 'Riverside Community Centre', cost: 85, target: 900, items: { p1: 10, p2: 5, p3: 4, p9: 4, p5: 6, p4: 18, p6: 3, p7: 8, p8: 10 }, todos: [{ id: 'td1', text: 'Print price tags', done: true }, { id: 'td2', text: 'Pack table cloth and stands', done: true }, { id: 'td3', text: 'Charge card reader', done: false }, { id: 'td4', text: 'Bring change float', done: false }] },
    { id: 'k2', name: 'Fall Craft Fair', days: [{ date: day(-24), start: '09:00', end: '15:00' }], location: 'Maple Grove Hall', cost: 60, items: {}, todos: [], completed: true, completedAt: T(-24, 21) },
    { id: 'k3', name: 'Harvest Night Market', days: [{ date: day(-52), start: '17:00', end: '21:00' }], location: 'Downtown Square', cost: 45, items: {}, todos: [], completed: true, completedAt: T(-52, 23) }];
  const sales = [], orders = []; let n = 0;
  const sell = (mid, d, h, lines, method) => { const oid = 'o' + (++n), date = T(d, h); let total = 0;
    for (const [pid, qty] of lines) { const p = products.find(x => x.id === pid); total += p.price * qty; sales.push({ id: 's' + n + pid, orderId: oid, marketId: mid, productId: pid, qty, listPrice: p.price, price: p.price, disc: 0, tax: 0, taxed: false, taxRate: 0, date, estimatedMaterialCost: 2 }); }
    orders.push({ id: oid, marketId: mid, date, full: total, subtotal: total, discount: null, tax: 0, total, payment: { method } }); };
  const pay = ['cash', 'card', 'etransfer', 'cash', 'card'];
  [[['p1', 2]], [['p2', 1], ['p4', 2]], [['p5', 1]], [['p3', 1]], [['p4', 3]], [['p7', 1], ['p8', 1]], [['p1', 1], ['p4', 1]], [['p6', 1]], [['p2', 1]], [['p8', 2]], [['p5', 2]], [['p1', 1]], [['p7', 2]], [['p3', 1], ['p4', 1]]].forEach((l, i) => sell('k2', -24, 14 + (i % 6), l, pay[i % 5]));
  [[['p4', 4]], [['p1', 2]], [['p8', 1]], [['p2', 1]], [['p7', 1]], [['p5', 1], ['p4', 1]], [['p1', 1]], [['p6', 1]]].forEach((l, i) => sell('k3', -52, 21 + (i % 3), l, pay[(i + 2) % 5]));
  sell(null, -3, 18, [['p6', 1]], 'etransfer'); sell(null, -9, 19, [['p2', 1]], 'etransfer');
  const expenses = [{ id: 'e1', name: 'Michaels', amount: 64.37, category: 'Yarn', date: day(-12) }, { id: 'e2', name: 'Dollarama', amount: 11.25, category: 'Packaging', date: day(-8), marketId: 'k1' }, { id: 'e3', name: 'Winter Makers Market', amount: 85, category: 'Booth fees', date: day(-20), marketId: 'k1' }];
  const reminders = [{ id: 'r1', kind: 'product', refId: 'p6', done: false, created: day(-2) }, { id: 'r2', kind: 'material', refId: 'm3', done: false, created: day(-2) }, { id: 'r3', kind: 'note', text: 'Order more gift bags', done: false, created: day(-1) }];
  return { productCategories: [{ id: 't1', name: 'Plushies' }, { id: 't2', name: 'Wearables & bags' }, { id: 't3', name: 'Small gifts' }], materials: mats, products, markets, sales, orders, expenses, reminders,
    settings: { userName: 'Jess', businessName: 'Cozy Loop Crochet', setupDone: true, country: 'CA', currency: 'CAD', taxRate: 13 }, lastBackup: Date.now() };
};
