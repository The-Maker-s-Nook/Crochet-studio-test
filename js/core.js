// Basics used everywhere: saved-data format, app state, small helpers, saving, icons, app constants
// Part of The Makers Nook app. Files load in the order listed in index.html.

const KEY = 'crochetStudioPrototypeV1';
const DEFAULT_SETTINGS = { hourly: 15, method: 'labour', multiplier: 3, markup: 50, rounding: 'nearest', taxRate: 13, taxOnPurchases: true, taxOnSales: false, taxInCosts: true };
function migrateData(d, fresh) {
    const n = v => Math.max(0, Number(v) || 0);
    if (!Array.isArray(d.units) || !d.units.length)
        d.units = [{ id: 'g', name: 'grams', short: 'g', builtin: true }, { id: 'pair', name: 'pairs', short: 'pairs', builtin: true }, { id: 'piece', name: 'pieces', short: 'pcs', builtin: true }];
    if (!Array.isArray(d.materialCategories) || !d.materialCategories.length)
        d.materialCategories = [{ id: 'cat_yarn', name: 'Yarn', unit: 'g', onProducts: true }, { id: 'cat_eyes', name: 'Eyes', unit: 'pair', onProducts: true }, { id: 'cat_stuffing', name: 'Stuffing', unit: 'g', onProducts: true, defaultMaterialId: d.settings?.defaultStuffing || '' }, { id: 'cat_other', name: 'Other', unit: 'piece', onProducts: false }];
    const legacy = { 'Yarn': 'cat_yarn', 'Safety eyes': 'cat_eyes', 'Felt eyes': 'cat_eyes', 'Stuffing': 'cat_stuffing', 'Other': 'cat_other' };
    for (let m of d.materials) {
        if (!m.categoryId || !d.materialCategories.some(c => c.id === m.categoryId))
            m.categoryId = d.materialCategories.some(c => c.id === legacy[m.category]) ? legacy[m.category] : d.materialCategories[d.materialCategories.length - 1].id;
        if (!m.unit)
            m.unit = 'piece';
        if (!d.units.some(u => u.id === m.unit))
            d.units.push({ id: m.unit, name: m.unit, short: m.unit });
    }
    for (let p of d.products) {
        if (!Array.isArray(p.materials)) {
            p.materials = [...(p.yarns || []).map(x => ({ materialId: x.materialId, amount: n(x.grams) })), ...(p.extras || []).map(x => ({ materialId: x.materialId, amount: n(x.amount) }))];
            delete p.yarns;
            delete p.extras;
        }
    }
    if (!Array.isArray(d.productCategories))
        d.productCategories = [];
    if (!Array.isArray(d.purchases))
        d.purchases = [];
    if (!Array.isArray(d.orders))
        d.orders = [];
    if (!Array.isArray(d.expenses))
        d.expenses = [];
    if (!Array.isArray(d.expenseCats))
        d.expenseCats = [];
    for (let e of d.expenses)
        if (e.category === 'Fees')
            e.category = 'Fees & subscriptions';
        else if (e.category === 'Yarn')
            e.category = 'Materials'; // receipt category renamed so the app suits every craft
    if (!Array.isArray(d.reminders))
        d.reminders = [];
    if (!Array.isArray(d.events))
        d.events = [];
    if (!Array.isArray(d.patternLinks))
        d.patternLinks = [];
    if (!Array.isArray(d.patternTags))
        d.patternTags = [];
    if (!d.patternTagOf || typeof d.patternTagOf !== 'object')
        d.patternTagOf = {};
    if (!d.patternDesignerOf || typeof d.patternDesignerOf !== 'object')
        d.patternDesignerOf = {};
    if (!d.patternInk || typeof d.patternInk !== 'object')
        d.patternInk = {};
    if (!d.settings.currency)
        d.settings.currency = guessCurrency();
    // Version 24 tax options. New setups: add tax to sales, material prices before tax. Older data keeps how it worked.
    const st = d.settings;
    if (!st.productTax)
        st.productTax = fresh || st.taxOnSales || d.products.some(p => p.taxed === true) ? 'add' : 'none';
    if (!st.materialTax)
        st.materialTax = fresh || st.taxOnPurchases !== false ? 'add' : 'includes';
    if (st.notClaimingTax === undefined)
        st.notClaimingTax = fresh ? false : st.taxInCosts !== false;
    for (let x of [...d.products, ...d.materials])
        delete x.taxed;
    // US rates differ by state and city, so a new US setup starts with no rate and asks for one.
    if (fresh && st.currency === 'USD')
        st.taxRate = null;
    for (let p of d.products)
        if (!Array.isArray(p.tagIds))
            p.tagIds = p.categoryId ? [p.categoryId] : [];
    // Version 24: one sale format. Sales from before version 18 had no order; give each one its own order.
    const r2 = v => Math.round(v * 100) / 100, newId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
    for (let s of d.sales) {
        if (s.orderId && d.orders.some(o => o.id === s.orderId))
            continue;
        if (s.listPrice == null)
            s.listPrice = n(s.price);
        if (s.disc == null)
            s.disc = 0;
        if (s.taxed == null)
            s.taxed = n(s.tax) > 0;
        let sub = r2(n(s.qty) * n(s.price)), tax = r2(n(s.tax));
        s.orderId = s.orderId || newId();
        d.orders.push({ id: s.orderId, marketId: s.marketId || null, date: s.date, full: r2(n(s.qty) * n(s.listPrice)), subtotal: sub, discount: null, tax, total: r2(sub + tax), payment: { method: '' } });
    }
    migrateStock(d, fresh);
    return d;
}
// Version 24: material stock settings (see js/stock.js). Older data: "Track remaining stock" per material
// and "Automatically deduct" become one setting, with overrides for materials that worked differently.
function migrateStock(d, fresh) {
    let st = d.settings;
    for (let c of d.materialCategories)
        if (c.packWord === undefined)
            c.packWord = { cat_yarn: 'skein', cat_eyes: 'pack', cat_stuffing: 'bag' }[c.id] || 'pack';
    if (!st.materialStock) {
        let tracked = d.materials.filter(m => m.trackStock);
        st.materialStock = fresh ? 'auto' : !tracked.length ? 'pricing' : st.autoDeduct !== false ? 'auto' : 'manual';
        if (st.materialStock !== 'pricing')
            for (let m of d.materials)
                if (!m.trackStock && !m.stockOverride)
                    m.stockOverride = { on: true, mode: 'pricing' };
        for (let m of d.materials)
            if (!m.trackStock)
                m.stock = null;
    }
    for (let m of d.materials)
        delete m.trackStock;
    delete st.autoDeduct;
}
function normalizeData(d) {
    d = d && typeof d === 'object' ? d : {};
    for (const k of ['materials', 'products', 'sales', 'markets', 'stores'])
        if (!Array.isArray(d[k]))
            d[k] = [];
    // A damaged entry (empty or not a record) is dropped so one bad item can't stop the whole app from opening
    for (const k of ['materials', 'products', 'sales', 'markets', 'orders', 'expenses', 'reminders', 'events', 'productCategories', 'materialCategories', 'units', 'purchases', 'patternLinks', 'patternTags', 'expenseCats'])
        if (Array.isArray(d[k]))
            d[k] = d[k].filter(x => k === 'expenseCats' ? x != null : x && typeof x === 'object');
    let fresh = !d.settings || !Object.keys(d.settings).length;
    d.settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) };
    migrateData(d, fresh);
    return d;
}
let data = normalizeData(null);
let dataLoaded = false;
try {
    localStorage.removeItem('crochetStudioTheme');
}
catch {
}
let materialPhoto = '', quickMaterialCategory = null, quickMaterialPhoto = '';
let marketSaleMode = false, marketSaleDraft = {};
let marketSelected = null, materialCategory = "Yarn", materialSearch = "", productPhotos = [], materialPhotos = [], quickPhotos = [];
let screen = 'home', editing = null, selected = null, productYarns = [], photo = '', activePattern = null, notice = '', inventoryInputs = {}, productFilter = '';
const $ = id => document.getElementById(id);
const id = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const num = v => Math.max(0, Number(v) || 0);
const cash = v => '$' + num(v).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','); // $1,234.56
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let saveQueue = Promise.resolve(), saveErrorShown = false, saveTimer = null;
let changeTick = 0; // counts saves, so Undo can tell if anything else changed since
let formDirty = false; // a form has edits that aren't saved yet (start.js asks before leaving)
const save = () => {
    changeTick++;
    formDirty = false;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 0);
    return true;
};
let loadFailed = false; // saved data couldn't be opened: never save over it (or sync it) until the app is reopened
function flushSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (loadFailed)
        return saveQueue;
    // Photos are kept as their own files; the data only holds short references (js/photos.js)
    externalizePhotos(data);
    saveQueue = saveQueue.then(photosWritten).then(() => idbSet('app', 'data', data)).then(() => {
        saveErrorShown = false;
    }).catch(e => {
        console.error(e);
        if (!saveErrorShown) {
            saveErrorShown = true;
            appAlert('Could not save on this device. Your phone may be low on storage. Free up some space, then try again.');
        }
    });
    return saveQueue;
}
function toast(t) {
    notice = t;
    render();
    setTimeout(() => {
        if (notice === t) {
            notice = '';
            let e = $('notice');
            if (e)
                e.remove();
        }
    }, 4000);
}
// Date formatting with options builds a new formatter on every call, which is slow in long lists (receipts, sales, reports).
// Reuse one formatter per set of options; output is exactly the same.
(() => {
    const base = Date.prototype.toLocaleDateString, cache = new Map();
    Date.prototype.toLocaleDateString = function (loc, opts) {
        if (loc !== undefined || !opts || isNaN(this))
            return base.call(this, loc, opts);
        let k = JSON.stringify(opts), f = cache.get(k);
        if (!f)
            cache.set(k, f = new Intl.DateTimeFormat(undefined, opts));
        return f.format(this);
    };
})();
// Fast lookup by id for big lists (thousands of sales in Reports and downloads).
// Keeps an id -> position index per array and double-checks the hit, so adding, removing
// or replacing items can never return a stale record (it just rebuilds the index).
const idIndex = new WeakMap();
function findById(arr, id) {
    if (!arr || id == null)
        return undefined;
    if (arr.length < 40)
        return arr.find(x => x.id === id);
    let ix = idIndex.get(arr);
    let i = ix?.get(id);
    if (i !== undefined && arr[i]?.id === id)
        return arr[i];
    if (ix && i === undefined && ix.size === arr.length)
        return undefined;
    ix = new Map();
    arr.forEach((x, k) => x && ix.set(x.id, k));
    idIndex.set(arr, ix);
    i = ix.get(id);
    return i === undefined ? undefined : arr[i];
}
const material = id => findById(data.materials, id);
const product = id => findById(data.products, id);
const orderById = id => findById(data.orders || [], id);
// ---- Country & currency ----
function guessCurrency() {
    try {
        let tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '', lang = navigator.language || '';
        if (/^America\/(Toronto|Montreal|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Moncton|Whitehorse|Yellowknife|Iqaluit|Glace_Bay|Goose_Bay|Swift_Current|Dawson_Creek|Fort_Nelson|Creston|Rankin_Inlet|Resolute|Cambridge_Bay|Inuvik|Atikokan|Blanc-Sablon|Nipigon|Thunder_Bay|Rainy_River|Dawson|Pangnirtung)$/.test(tz) || /-CA$/i.test(lang))
            return 'CAD';
        if (/^(America|Pacific\/Honolulu)/.test(tz) || /-US$/i.test(lang))
            return 'USD';
    }
    catch {
    }
    return 'CAD';
}
const ICONS = { "palette": "<circle cx=\"13.5\" cy=\"6.5\" r=\"1\" fill=\"currentColor\"/><circle cx=\"17.5\" cy=\"10.5\" r=\"1\" fill=\"currentColor\"/><circle cx=\"8.5\" cy=\"7.5\" r=\"1\" fill=\"currentColor\"/><circle cx=\"6.5\" cy=\"12.5\" r=\"1\" fill=\"currentColor\"/><path d=\"M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.55-2.5 5.55-5.55C21.97 6.01 17.46 2 12 2z\"/>", "percent": "<path d=\"M19 5 5 19\"/><circle cx=\"7\" cy=\"7\" r=\"2.5\"/><circle cx=\"17\" cy=\"17\" r=\"2.5\"/>", "user": "<circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M4 21a8 8 0 0 1 16 0\"/>", "download": "<path d=\"M12 3v12M7 10l5 5 5-5M5 21h14\"/>", "mail": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"m3 7 9 6 9-6\"/>", "lock": "<rect x=\"4\" y=\"11\" width=\"16\" height=\"10\" rx=\"2\"/><path d=\"M8 11V7a4 4 0 0 1 8 0v4\"/>", "star": "<path d=\"m12 3 2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.4 6.5 20.3l1-6.2L3 9.7l6.2-.9z\"/>", "sync": "<path d=\"M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4\"/>", "logout": "<path d=\"M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3\"/>", "folder": "<path d=\"M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"/>", "check": "<path d=\"M20 6 9 17l-5-5\"/>", "x": "<path d=\"M18 6 6 18M6 6l12 12\"/>", "camera": "<path d=\"M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z\"/><circle cx=\"12\" cy=\"13\" r=\"4\"/>", "home": "<path d=\"M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z\"/>", "products": "<path d=\"M21 8 12 3 3 8v8l9 5 9-5z\"/><path d=\"M3 8l9 5 9-5M12 13v8\"/>", "materials": "<circle cx=\"12\" cy=\"12\" r=\"8\"/><path d=\"M6 7c4 2 6 6 6 13M18 7c-4 2-6 6-6 13M4.5 12h15\"/>", "patterns": "<path d=\"M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z\"/><path d=\"M14 3v6h6M8 13h8M8 17h5\"/>", "markets": "<path d=\"M3 9h18l-1.5-5h-15z\"/><path d=\"M5 9v11h14V9M10 20v-6h4v6\"/>", "reports": "<path d=\"M4 20V10M10 20V4M16 20v-7M22 20H2\"/>", "heart": "<path d=\"M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z\"/>", "tag": "<path d=\"M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z\"/><circle cx=\"7\" cy=\"7\" r=\"1.5\"/>", "trend": "<path d=\"M3 17l6-6 4 4 8-8\"/><path d=\"M14 7h7v7\"/>", "book": "<path d=\"M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z\"/><path d=\"M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5\"/>", "clock": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3 2\"/>", "gear": "<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z\"/>" };
ICONS.upload ||= '<path d="M12 21V9M7 14l5-5 5 5M5 3h14"/>';
ICONS.pin ||= '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>';
ICONS.calendar ||= '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>';
ICONS.eye ||= '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
Object.assign(ICONS, { back: '<path d="M15 5l-7 7 7 7"/>', cloud: '<path d="M7 18a4.5 4.5 0 0 1-.5-8.97A6 6 0 0 1 18 9a4 4 0 0 1 0 9z"/>', upload: '<path d="M7 18a4.5 4.5 0 0 1-.5-8.97A6 6 0 0 1 18 9a4 4 0 0 1 0 9"/><path d="M12 12v8M9 15l3-3 3 3"/>' });
Object.assign(ICONS, { card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>', pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', receipt: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>' });
// ===== v23: tester feedback fixes and new features =====
ICONS.globe = '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>';
const ic = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ""}</svg>`;
const lsGet = (k, d) => {
    try {
        let v = localStorage.getItem(k);
        return v ? JSON.parse(v) : d;
    }
    catch {
        return d;
    }
};
const lsSet = (k, v) => {
    try {
        v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v));
    }
    catch {
    }
};
function normName(v) {
    return String(v ?? '').trim().replace(/\s+/g, ' ');
}
function byName(a, b) {
    return a.name.localeCompare(b.name);
}
// ===== v21: spreadsheet import (beta), feedback, pattern limit =====
// APP_BUILD = the update number shown in Settings; keep it the same as the last number in sw.js CACHE (crochet-studio-v24-<build>)
const APP_BUILD = 27;
const APP_VERSION = 24, PATTERN_LIMIT = 5, RECEIPT_LIMIT = 10, FEEDBACK_EMAIL = 'support@themakersnook.ca';

// ===== Colour themes (Settings › Colour theme) =====
// The colours themselves live in css/styles.css (:root[data-theme=...]). The choice is saved in settings, so it follows the account to every device,
// and copied to localStorage so the right colours show from the first frame (see the small script in index.html).
const THEMES = [
    { id: 'lavender', name: 'Lavender', top: '#C9B5EE', main: '#B23A62', second: '#9FD6E0', ground: '#F3EEFF' },
    { id: 'red', name: 'Red', top: '#F4B6B2', main: '#B3261E', second: '#F6D7A7', ground: '#FFF3F1' },
    { id: 'blue', name: 'Blue', top: '#B5CDF0', main: '#2557A7', second: '#9ED8C8', ground: '#F0F5FF' },
    { id: 'green', name: 'Green', top: '#BBDDB8', main: '#2F6B3A', second: '#F2B9C2', ground: '#F2F8F0' },
];
function themeOf(id) {
    return THEMES.find(t => t.id === id) || THEMES[0];
}
function applyTheme(id) {
    let t = themeOf(id), root = document.documentElement;
    if (t.id === 'lavender')
        delete root.dataset.theme;
    else
        root.dataset.theme = t.id;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', t.top);
    try {
        localStorage.setItem('csTheme', t.id);
    }
    catch {
    }
}
function syncTheme() {
    let want = themeOf(data?.settings?.theme).id, now = document.documentElement.dataset.theme || 'lavender';
    if (want !== now)
        applyTheme(want);
}
function cssVar(name, fallback) {
    let v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
}
