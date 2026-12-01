// Consignment stores: a shop that sells your items for you. Kept in data.markets with kind 'store',
// so dropping off stock and recording sales reuse the market screens. A store never gets "completed":
// its sales and fees count in Reports by date, like quick sales.
//   commission  % of each sale the store keeps (worked out on the price before tax)
//   rent        $ per month for the shelf / space (added as an expense each month from the start date)
//   prices      { productId: price } when the store price differs from the product's regular price
// Commission and rent are saved as expenses (category Fees & subscriptions) tied to the store, so they show
// in Reports, the Expenses tab and the downloads like any other expense.
// Part of The Makers Nook app. Files load in the order listed in index.html.

const isStore = m => m?.kind === 'store';
const STORE_FEE_CAT = 'Fees & subscriptions';
const storeById = sid => data.markets.find(m => m.id === sid && isStore(m));
// Price at this store: the store's own price if set, otherwise the regular price
function storePrice(m, pid) {
    let v = m?.prices?.[pid];
    return v != null && v !== '' ? num(v) : num(product(pid)?.price);
}

// ---- "+ Add" on the Markets page: market or store? ----
function addChooser() {
    openModal(`<div class="row"><h2 style="margin:0">What are you adding?</h2>${closeX()}</div><button class="entry choicebtn" onclick="closeModal();newMarket()"><b>${ic('calendar', 18)} Market or event</b><span class="muted">A craft fair or show on set days</span></button><button class="entry choicebtn" onclick="closeModal();newStore()"><b>${ic('tag', 18)} Store (consignment)</b><span class="muted">Your items on a shop's shelf, sold for you</span></button>`);
}
function newStore() {
    go('storeForm', () => {
        editing = null;
    });
}
function storeCard(m) {
    let n = Object.values(m.items || {}).reduce((a, q) => a + num(q), 0), fees = [num(m.commission) ? `${num(m.commission)}% commission` : '', num(m.rent) ? `${cash(m.rent)}/month` : ''].filter(Boolean).join(' + ') || 'No fees';
    return `<div class="panel"><div class="row" style="align-items:flex-start"><b style="font-family:var(--display);font-weight:400;font-size:19px">${esc(m.name)}</b><div class="pillcol"><span class="pill beta">Store</span></div></div><div class="muted">${n} item${n === 1 ? '' : 's'} there · ${esc(fees)}</div><div class="actions"><button class="alt small" onclick="openMarket('${m.id}')">Open store →</button></div></div>`;
}

// ---- New store / store details ----
function storeFields(m = {}) {
    return `<label for="stName">Store name</label><input id="stName" value="${esc(m.name || '')}" placeholder="Maple Lane Crafts">${addressField('stLocation', m.location || '')}<h3 style="margin-top:20px">Fees</h3><div class="grid keep2" style="gap:10px"><div><label for="stCommission">Commission (% of sales)</label><input id="stCommission" type="number" inputmode="decimal" min="0" max="100" step="0.1" value="${num(m.commission)}"></div><div><label for="stRent">Monthly rent ($)</label><input id="stRent" type="number" inputmode="decimal" min="0" step="0.01" value="${num(m.rent)}"></div></div><div class="hint">Leave a fee at 0 if the store doesn't charge it. Commission comes off each sale; rent is added to your expenses each month.</div><label for="stStart">Started on</label><input id="stStart" type="date" value="${esc(m.start || new Date().toISOString().slice(0, 10))}">`;
}
function storeForm() {
    return `${backBtn()}<div class="panel" style="margin-top:12px"><h2>New store</h2>${storeFields()}<div class="actions"><button onclick="saveStore()">Save store</button><button type="button" class="alt" onclick="goBack()">Cancel</button></div></div>`;
}
function storeInfo() {
    let m = data.markets.find(x => x.id === marketSelected);
    if (!m)
        return '<p>Store not found.</p>';
    return `${backBtn()}<div class="panel" style="margin-top:12px"><h2>Store details</h2>${storeFields(m)}<div class="hint">Changing the rent applies from this month on. Months already added stay as they were.</div><div class="actions"><button onclick="saveStore('${m.id}')">Save details</button></div></div><div class="panel"><h3>No longer at this store?</h3><p class="muted" style="margin-top:0">Deleting it puts the items there back in your stock. Its sales, commission and rent stay in Reports.</p><div class="actions"><button class="danger" onclick="deleteMarket()">Delete store</button></div></div>`;
}
function readStoreFields() {
    let name = normName($('stName').value), c = $('stCommission').value.trim(), r = $('stRent').value.trim(), start = $('stStart').value || new Date().toISOString().slice(0, 10);
    if (!name)
        return needField('stName', 'Enter the store name.'), null;
    let commission = c === '' ? 0 : Number(c), rent = r === '' ? 0 : Number(r);
    if (!(commission >= 0 && commission <= 100))
        return needField('stCommission', 'Enter a commission from 0 to 100%.'), null;
    if (!(rent >= 0))
        return needField('stRent', 'Enter the monthly rent, or 0.'), null;
    return { name, location: $('stLocation').value.trim(), commission: round2(commission), rent: round2(rent), start };
}
function saveStore(sid) {
    if (!$('stName'))
        return;
    let v = readStoreFields();
    if (!v)
        return;
    let m = sid ? storeById(sid) : null;
    if (sid && !m)
        return;
    if (!m) {
        m = { id: id(), kind: 'store', items: {}, prices: {}, completed: false, created: new Date().toISOString() };
        data.markets.push(m);
    }
    Object.assign(m, v);
    syncStoreRent();
    save();
    if (sid) {
        goBack();
        toast('Store details saved.');
    }
    else {
        openMarket(m.id, true);
        toast(`${m.name} added. Tap Drop off stock to add what you left there.`);
    }
}

// ---- Store page ----
function monthBounds(d = new Date()) {
    return [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()];
}
function storeSalesBetween(a, b, sid) {
    return data.sales.filter(x => {
        if (!x.marketId || (sid ? x.marketId !== sid : !isStore(data.markets.find(m => m.id === x.marketId))))
            return false;
        let t = Date.parse(x.date);
        return t >= a && t < b;
    });
}
function storeExpensesBetween(a, b, sid) {
    return (data.expenses || []).filter(e => {
        if (!e.marketId || (sid ? e.marketId !== sid : !isStore(data.markets.find(m => m.id === e.marketId))))
            return false;
        let t = Date.parse(e.date + 'T12:00:00');
        return t >= a && t < b;
    });
}
function storeDetail(m) {
    m.items ||= {};
    let [a, b] = monthBounds(), f = marketFigures([], storeSalesBetween(a, b, m.id), storeExpensesBetween(a, b, m.id)), n = Object.values(m.items).reduce((x, q) => x + num(q), 0), fees = round2(f.other + f.cardFees), feeLabel = [num(m.commission) ? `${num(m.commission)}%` : '', num(m.rent) ? 'rent' : ''].filter(Boolean).join(' + ');
    let head = `${backBtn()}<div class="panel" style="margin-top:12px"><div class="row" style="align-items:flex-start"><h2>${esc(m.name)}</h2><button class="alt" onclick="go('storeInfo')">Details</button></div><div class="muted">${m.location ? `${ic('pin', 14)} ${esc(m.location)} · ` : ''}<span class="pill beta">Store</span></div><div class="grid keep2" style="margin-top:12px"><div><div class="muted">Items at store</div><div class="stat">${n}</div></div><div><div class="muted">Sold this month</div><div class="stat">${cash(f.revenue)}</div></div><div><div class="muted">Fees${feeLabel ? ` (${esc(feeLabel)})` : ''}</div><div class="stat ${fees ? 'neg' : ''}">${fees ? '−' + cash(fees) : cash(0)}</div></div><div><div class="muted">You get</div><div class="stat ${f.revenue - fees < 0 ? 'neg' : 'pos'}">${cash(round2(f.revenue - fees))}</div></div></div><p class="hint">This month, before tax. Sales and fees count in Reports by date.</p></div>`;
    let buttons = marketSaleMode ? '' : `<div class="actions" style="margin:0 0 14px"><button onclick="toggleMarketSale()">${ic('receipt', 16)} Record what sold</button><button class="alt" onclick="showMarketAdd()">${marketAddOpen ? 'Close' : '+ Drop off stock'}</button></div>`;
    let add = !marketSaleMode && marketAddOpen ? `<div class="panel"><h3>Drop off stock</h3><p class="hint" style="margin-top:0">Pick what you're leaving at the store. It stays in your stock until it sells.</p><div class="addbar"><span id="addCount" class="muted" aria-live="polite">${addCountText()}</span><button onclick="addSelectedToMarket()">Add all selected</button></div><label for="marketSearch">Find a product</label><input id="marketSearch" placeholder="Search products" value="${esc(marketAddSearch)}" oninput="marketAddSearch=this.value;$('pickList').innerHTML=marketPickRows()"><div class="picklist addlist" id="pickList">${marketPickRows()}</div></div>` : '';
    let list = `<div class="panel"><div class="row"><h3>${marketSaleMode ? 'What sold?' : 'At the store'}</h3>${marketSaleMode ? `<button class="danger small" onclick="toggleMarketSale()">Cancel</button>` : ''}</div>${marketSaleMode ? '<p class="hint">Tap + next to each item the store sold (− to undo). Nothing changes until you save.</p>' : Object.keys(m.items).length ? '<p class="hint">Tap a price to set a different price at this store. Use − and + to fix counts or take items back.</p>' : ''}${mktSearchBox(m)}<div id="mktItems">${marketItemRows(m)}</div>${marketSaleMode ? salePanel() : ''}</div>`;
    return head + buttons + add + list + salesLinkPanel(m) + marketCostsPanel(m);
}
// The price chip on each row at a store (tap to change the store price)
function storePriceBtn(m, pid) {
    let p = product(pid), sp = storePrice(m, pid), diff = sp !== num(p?.price);
    return `<button class="linkbtn" onclick="openStorePrice('${pid}')" aria-label="Store price for ${esc(p?.name || 'item')}: ${cash(sp)}. Change it">${cash(sp)}${diff ? ' at store' : ''}</button>`;
}
function openStorePrice(pid) {
    let m = data.markets.find(x => x.id === marketSelected), p = product(pid);
    if (!m || !p)
        return;
    let cur = m.prices?.[pid];
    openModal(`<div class="row"><h2 style="margin:0">Price at ${esc(m.name)}</h2>${closeX()}</div><p class="muted">${esc(p.name)}${p.variation ? ' · ' + esc(p.variation) : ''}. Regular price ${cash(p.price)}.</p><label for="spVal">Price at this store ($)</label><input id="spVal" type="number" inputmode="decimal" min="0" step="0.01" value="${cur != null && cur !== '' ? num(cur) : ''}" placeholder="${num(p.price).toFixed(2)}"><div class="hint">Leave it empty to use the regular price.</div><div class="actions"><button onclick="saveStorePrice('${pid}')">Save price</button>${cur != null && cur !== '' ? `<button class="alt" onclick="saveStorePrice('${pid}',true)">Use regular price</button>` : ''}</div>`);
}
function saveStorePrice(pid, reset) {
    let m = data.markets.find(x => x.id === marketSelected), v = reset ? '' : $('spVal')?.value.trim();
    if (!m)
        return closeModal();
    if (v !== '' && !(Number(v) >= 0))
        return needField('spVal', 'Enter a price, or leave it empty.');
    m.prices ||= {};
    if (v === '' || round2(Number(v)) === num(product(pid)?.price))
        delete m.prices[pid];
    else
        m.prices[pid] = round2(Number(v));
    save();
    closeModal();
    render();
    flash(m.prices[pid] != null ? `Store price ${cash(m.prices[pid])}.` : 'Back to the regular price.');
}
// Store sales start with the store's prices
function applyStorePrices() {
    let m = data.markets.find(x => x.id === marketSelected);
    if (!isStore(m))
        return;
    saleAdj.lists = {};
    for (let pid of Object.keys(m.items || {}))
        if (m.prices?.[pid] != null)
            saleAdj.lists[pid] = num(m.prices[pid]);
}

// ---- Commission: one expense per store sale, kept in step with the sale ----
function storeCommission(o, m) {
    let pct = num(m?.commission);
    if (!o || !pct)
        return 0;
    // price after discounts, before tax (tax inside a price isn't the maker's money)
    let base = (o.lines || orderLines(o.id)).reduce((a, l) => a + num(l.qty) * num(l.price) - num(l.disc) - (l.taxIncluded ? num(l.tax) : 0), 0);
    return round2(Math.max(0, base) * pct / 100);
}
function syncCommission(oid) {
    let o = (data.orders || []).find(x => x.id === oid), eid = 'com-' + oid;
    data.expenses ||= [];
    let e = data.expenses.find(x => x.id === eid), m = o ? storeById(o.marketId) : null;
    let amt = m ? storeCommission({ id: oid }, m) : 0;
    if (!m || !amt) {
        if (e)
            data.expenses = data.expenses.filter(x => x.id !== eid);
        if (o?.payment?.storeFee != null)
            delete o.payment.storeFee;
        return;
    }
    if (!e) {
        e = { id: eid };
        data.expenses.push(e);
    }
    Object.assign(e, { name: `${m.name} commission (${num(m.commission)}%)`, date: String(o.date).slice(0, 10), category: STORE_FEE_CAT, pre: amt, tax: 0, amount: amt, entered: amt, pay: '', marketId: m.id, orderId: oid, auto: 'commission', notes: '' });
    o.payment.storeFee = amt;
}

// ---- Rent: one expense per month from the start date ----
function syncStoreRent() {
    let now = new Date(), changed = false;
    data.expenses ||= [];
    for (let m of data.markets) {
        if (!isStore(m) || !num(m.rent) || !m.start)
            continue;
        m.rentMade ||= [];
        let s = new Date(m.start + 'T12:00:00'), day = Math.min(s.getDate(), 28);
        for (let d = new Date(s.getFullYear(), s.getMonth(), 1); d <= now; d.setMonth(d.getMonth() + 1)) {
            let ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            if (m.rentMade.includes(ym))
                continue;
            let eid = `rent-${m.id}-${ym}`, amt = num(m.rent);
            m.rentMade.push(ym);
            changed = true;
            if (data.expenses.some(x => x.id === eid))
                continue;
            data.expenses.push({ id: eid, name: `${m.name} rent`, date: `${ym}-${String(day).padStart(2, '0')}`, category: STORE_FEE_CAT, pre: amt, tax: 0, amount: amt, entered: amt, pay: '', marketId: m.id, auto: 'rent', notes: '' });
        }
    }
    return changed;
}

// Review screen for a store sale: no payment choice (the store collected it), just what the store keeps
function storePayPanel(o, m) {
    let fee = storeCommission(o, m), pre = round2(o.sub - o.disc - num(o.taxInside));
    return `<div class="panel"><div class="eyebrow">Sold at ${esc(m.name)}</div><div class="row"><span class="muted">Sales before tax</span><span>${cash(pre)}</span></div>${fee ? `<div class="row"><span class="muted">Store commission (${num(m.commission)}%)</span><span class="neg">−${cash(fee)}</span></div>` : ''}<div class="row totalrow"><b>You get (before tax)</b><b>${cash(round2(pre - fee))}</b></div><p class="hint" style="margin-bottom:0">${o.tax ? `The ${cash(o.tax)} tax is recorded as tax collected, the same as your other sales. ` : ''}Saving takes these items out of your stock${fee ? ' and adds the commission to your expenses' : ''}.</p></div>`;
}
