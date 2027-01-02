// Markets: list, details, dates, address search, packing inventory, to-do list, completing a market
// Part of The Makers Nook app. Files load in the order listed in index.html.

// Market status: confirmed (normal), 'planning' (not applied yet), 'applied' (waiting to hear back), 'cancelled', 'declined' (not accepted).
// Cancelled and declined markets are also marked completed, so their packed stock is released like a finished market.
const statusTools = () => (typeof IS_APP !== 'undefined' && IS_APP) || !!lsGet('csMktStatus', false);
const isApplied = m => m?.status === 'applied' && !m.completed;
// 'planning': not applied yet (applications not open). Like Applied, it doesn't hold stock or count in Reports.
const isPlanning = m => m?.status === 'planning' && !m.completed;
const isPending = m => isApplied(m) || isPlanning(m);
const isGone = m => m?.status === 'cancelled' || m?.status === 'declined';
// Left out of Reports entirely: not accepted, or cancelled with the booth fee refunded
const skipInReports = m => m?.status === 'declined' || (m?.status === 'cancelled' && m.feeRefunded);
// Today's date where the phone is (toISOString would give tomorrow's date in the evening in North America)
const localToday = () => { let d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const shortDate = d => d ? new Date(d + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
function packedFor(pid) {
    // Items packed for an Applied market stay available to other markets until it's confirmed. Items at a consignment store are held too.
    return data.markets.filter(m => !m.completed && !isPending(m)).reduce((a, m) => a + num(m.items?.[pid]), 0) + atStores(pid);
}
// How many of a product are sitting at consignment stores (they're still yours, but not with you)
function atStores(pid) {
    return (data.stores || []).reduce((a, st) => a + (st.lots || []).filter(l => l.productId === pid && !l.paid).reduce((b, l) => b + num(l.qty), 0), 0);
}
function marketSortDate(m) {
    return m.days?.[0]?.date || m.date || '';
}
function todoStatus(m) {
    let t = m.todos || [];
    if (!t.length)
        return null;
    let left = t.filter(x => !x.done).length;
    return left ? { done: false, text: `${left} to-do${left > 1 ? 's' : ''} left` } : { done: true, text: 'Checklist complete ✓' };
}
function todoPill(m) {
    let st = todoStatus(m);
    return st ? `<span class="pill ${st.done ? 'ok' : ''}">${esc(st.text)}</span>` : '';
}
function todoLine(m) {
    let st = todoStatus(m);
    return `<button class="todo-line ${st ? (st.done ? 'ok' : '') : 'none'}" onclick="openTodo('${m.id}')"><span>${ic('check', 16)} ${esc(st ? st.text : 'To-do list & notes')}</span><span aria-hidden="true">›</span></button>`;
}
function marketDateLine(m) {
    if (!m.days?.[0] && !m.date && m.whenNote)
        return esc('Date TBD · ' + m.whenNote);
    return esc((m.days?.[0] ? formatMarketDay(m.days[0]) : m.date) || (isPlanning(m) ? 'Date TBD' : 'Date not set')) + (m.days?.length > 1 ? ` (+${m.days.length - 1} more day${m.days.length > 2 ? 's' : ''})` : '');
}
function markets() {
    let gone = data.markets.filter(isGone).sort((a, b) => marketSortDate(b).localeCompare(marketSortDate(a))), open = data.markets.filter(m => !m.completed && !isPending(m)).sort((a, b) => (marketSortDate(a) || '9999').localeCompare(marketSortDate(b) || '9999')), done = data.markets.filter(m => m.completed && !isGone(m)).sort((a, b) => marketSortDate(b).localeCompare(marketSortDate(a)));
    const card = m => `<div class="panel ${isPending(m) ? 'pendcard' : isGone(m) ? 'gonecard' : ''}"><div class="row" style="align-items:flex-start"><b style="font-family:var(--display);font-weight:400;font-size:19px">${esc(m.name)}</b><div class="pillcol">${statusPill(m) || todoPill(m)}</div></div><div class="muted">${marketDateLine(m)}${isApplied(m) && m.hearBy ? ` · Hear back by ${shortDate(m.hearBy)}` : ''}</div>${marketStatusLines(m)}<div class="actions"><button class="alt small" onclick="openMarket('${m.id}')">Open market →</button>${m.completed ? '' : `<button class="alt small" onclick="openTodo('${m.id}')">To-do list</button>`}</div></div>`;
    if (mpTab === 'stores')
        return marketplaceHead() + storesTab();
    let bySoon = (a, b) => (marketSortDate(a) || '9999').localeCompare(marketSortDate(b) || '9999'), applied = data.markets.filter(isApplied).sort(bySoon), planning = data.markets.filter(isPlanning).sort(bySoon), past = [...done, ...gone].sort((a, b) => marketSortDate(b).localeCompare(marketSortDate(a)));
    return `${marketplaceHead()}${mktStepRow({ confirmed: open, applied, planning, past }, card)}`;
}
// Second row on the Markets tab: pick which step to show (Confirmed / Applied / Planning / Past). Remembers the choice.
let mkStep = lsGet('csMkStep', 'confirmed');
function setMkStep(k) {
    mkStep = k;
    lsSet('csMkStep', k);
    render();
}
function mktStepRow(lists, card) {
    const steps = [['planning', 'Planning'], ['applied', 'Applied'], ['confirmed', 'Confirmed'], ['past', 'Past']];
    const empty = { confirmed: 'No confirmed markets coming up. Tap + Market to plan one.', applied: 'No markets waiting to hear back.', planning: "Nothing planned yet. Add markets you want to apply to, even before you know the date.", past: 'No past markets yet.' };
    if (!lists[mkStep])
        mkStep = 'confirmed';
    return `<div class="stepchips" role="tablist" aria-label="Market step">${steps.map(([k, t]) => `<button role="tab" aria-selected="${mkStep === k}" class="${mkStep === k ? 'on' : ''}" onclick="setMkStep('${k}')">${t}<span class="count">${lists[k].length}</span></button>`).join('')}</div>${lists[mkStep].map(card).join('') || `<div class="panel muted">${empty[mkStep]}</div>`}${mkStep === 'confirmed' || mkStep === 'past' ? stepSales(lists[mkStep]) : ''}`;
}
// Recent sales on the Confirmed and Past steps: only sales from the markets in that step (quick sales aren't at a market, so they're left out)
function stepSales(list) {
    let ids = new Set(list.map(m => m.id)), sales = data.sales.filter(s => ids.has(s.marketId)).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 15);
    return `<div class="panel"><h3>Recent sales</h3>${sales.map(s => `<div class="entry">${esc(product(s.productId)?.name || 'Deleted product')} × ${s.qty} · ${cash(lineRev(s))}<div class="muted">${new Date(s.date).toLocaleDateString()} · ${esc(data.markets.find(m => m.id === s.marketId)?.name || '')}</div></div>`).join('') || `<div class="muted">No sales at ${mkStep === 'past' ? 'past' : 'these'} markets yet.</div>`}</div>`;
}
// Marketplace: Markets | Consignment switch at the top (mock-up, Dec 30; stores not built yet)
let mpTab = (() => { try { return localStorage.getItem('csMpTab') || 'markets'; } catch { return 'markets'; } })();
function setMpTab(t) {
    mpTab = t;
    try { localStorage.setItem('csMpTab', t); } catch { }
    render();
}
function marketplaceHead() {
    let st = mpTab === 'stores';
    return `<div class="row"><h2>Marketplace</h2><button onclick="${st ? 'newStore()' : 'newMarket()'}">${st ? '+ Store' : '+ Market'}</button></div><div class="seg mpseg" role="tablist" aria-label="Markets or consignment stores"><button role="tab" aria-selected="${!st}" class="${st ? '' : 'on'}" onclick="setMpTab('markets')">${ic('calendar', 16)} Markets</button><button role="tab" aria-selected="${st}" class="${st ? 'on' : ''}" onclick="setMpTab('stores')">${ic('markets', 16)} Consignment</button></div>`;
}
// Store prices: wholesale stores pay a % off your price; others can add a markup. Rounded to the nearest dollar.
function storeDefaultPrice(st, p) {
    let base = num(p?.price);
    if (st.wholesale && num(st.discount))
        return Math.max(0, Math.round(base * (1 - num(st.discount) / 100)));
    if (!st.wholesale && num(st.markup))
        return Math.round(base * (1 + num(st.markup) / 100));
    return base;
}
const lotPrice = l => l.price != null && l.price !== '' ? num(l.price) : num(product(l.productId)?.price);
function storeTerms(st) {
    let t = [];
    if (st.wholesale) t.push(`Wholesale · ${num(st.discount)}% off${st.wholeTax ? ` + ${wholeRateOf(st)}% tax` : ''}`);
    if (num(st.commission)) t.push(`${num(st.commission)}% commission`);
    if (num(st.shelfFee)) t.push(`${cash(st.shelfFee).replace('.00', '')}/${{ week: 'week', '2weeks': '2 weeks' }[st.shelfFreq] || 'month'} shelf${st.shelfEnd ? ' (stopped)' : ''}`);
    if (!st.wholesale && num(st.markup)) t.push(`Prices +${num(st.markup)}%`);
    return t.length ? t.join(' · ') : 'No fees set';
}
function storesTab() {
    let stores = data.stores || [], sales = data.sales.filter(s => s.storeId).slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 15);
    const card = st => {
        let items = (st.lots || []).reduce((a, l) => a + num(l.qty), 0), sold = data.sales.filter(s => s.storeId === st.id).reduce((a, s) => a + lineRev(s), 0);
        return `<div class="panel"><b style="font-family:var(--display);font-weight:400;font-size:19px">${esc(st.name)}</b><div class="muted" style="margin-top:2px">${ic('pin', 13)} ${esc(st.location || 'Address not set')}</div><div style="margin-top:8px"><span class="pill">${esc(storeTerms(st))}</span></div><div class="grid keep2" style="margin-top:10px"><div><div class="muted">Items at store</div><div class="stat">${items}</div></div><div><div class="muted">Sold so far</div><div class="stat">${cash(sold).replace('.00', '')}</div></div></div><div class="actions"><button class="alt small" onclick="openStore('${st.id}')">Open store →</button></div></div>`;
    };
    return `${stores.map(card).join('') || '<div class="panel muted">No consignment stores yet. Tap + Store to add a shop that sells your work.</div>'}<div class="panel"><h3>Recent sales</h3>${sales.map(s => `<div class="entry">${esc(product(s.productId)?.name || 'Deleted product')} × ${s.qty} · ${cash(lineRev(s))}<div class="muted">${new Date(s.date).toLocaleDateString()} · ${esc(stores.find(x => x.id === s.storeId)?.name || 'Store (deleted)')}</div></div>`).join('') || '<div class="muted">No consignment sales yet.</div>'}</div>`;
}
// ---- Consignment stores: add / edit (name, location, how the store is paid) ----
let storeEditing = null;
function newStore() {
    storeEditing = null;
    go('storeForm');
}
function editStore(id) {
    storeEditing = id;
    go('storeForm');
}
function storeForm() {
    let st = (data.stores || []).find(x => x.id === storeEditing) || {};
    let on = st.id ? { commission: num(st.commission) > 0, shelf: num(st.shelfFee) > 0, wholesale: !!st.wholesale } : { commission: true, shelf: false, wholesale: false };
    const box = (k, t, sub) => `<button type="button" class="segopt checkopt ${on[k] ? 'on' : ''}" role="checkbox" aria-checked="${on[k]}" data-pay="${k}" onclick="toggleStorePay(this)"><span class="checkbox" aria-hidden="true">${ic('check', 14)}</span><span class="grow"><b>${t}</b><span class="muted">${sub}</span></span></button>`;
    return `${backBtn()}<div class="panel" style="margin-top:12px"><h2>${st.id ? 'Edit store' : 'New store'}</h2><label for="storeName">Store name</label><input id="storeName" placeholder="The Cozy Corner Boutique" value="${esc(st.name || '')}">${addressField('storeLocation', st.location || '')}<label id="payLbl">How the store is paid <span class="muted" style="font-weight:500">· check all that apply</span></label><div class="checklist" role="group" aria-labelledby="payLbl">${box('commission', 'Commission', 'The store keeps a % of each sale')}${box('shelf', 'Shelf fee', 'You pay a set amount each month')}${box('wholesale', 'Wholesale', 'They buy it up front at a discount')}</div><div id="payNote" class="hint ${on.wholesale ? '' : 'hidden'}">Wholesale stores don’t take commission.</div><div id="commWrap" class="${on.commission ? '' : 'hidden'}"><label for="storeComm">Commission (%)</label><input id="storeComm" type="number" min="0" max="100" step="0.5" inputmode="decimal" placeholder="25" value="${num(st.commission) || ''}"><div class="hint">The store keeps this much of each sale.</div></div><div id="shelfWrap" class="${on.shelf ? '' : 'hidden'}"><label for="storeShelf">Shelf fee ($)</label><input id="storeShelf" type="number" min="0" step="0.01" inputmode="decimal" placeholder="30" value="${num(st.shelfFee) || ''}" oninput="shelfTaxLine()"><div class="hint">What you pay the store to rent your shelf or space.</div><label for="storeShelfFreq">How often you pay it</label><select id="storeShelfFreq" class="fancy">${[['month', 'Every month'], ['2weeks', 'Every 2 weeks'], ['week', 'Every week']].map(([k, t]) => `<option value="${k}" ${(st.shelfFreq || 'month') === k ? 'selected' : ''}>${t}</option>`).join('')}</select><label class="check" style="margin-top:12px"><input type="checkbox" id="storeShelfTax" ${st.shelfTax ? 'checked' : ''} onchange="shelfTaxLine()"> Tax is added to this fee</label><div id="shelfTaxLine" class="hint">${esc(shelfTaxText(num(st.shelfFee), st.shelfTax))}</div><div class="hint">Reports count this fee as paid on this schedule from when you started at the store, until you tap Stop shelf fee on the store page.</div></div><div id="wholeWrap" class="${on.wholesale ? '' : 'hidden'}"><label for="storeDisc">Wholesale discount (%)</label><input id="storeDisc" type="number" min="0" max="100" step="1" inputmode="decimal" placeholder="30" value="${num(st.discount) || ''}"><div class="hint">The store pays you up front, at this much off your price, rounded to the nearest dollar. Each drop-off counts as a sale on the day you drop it off. You can change any item’s price on the store page.</div><label class="check" style="margin-top:12px"><input type="checkbox" id="storeWholeTax" ${st.wholeTax ? 'checked' : ''} onchange="$('wholeRateWrap').classList.toggle('hidden',!this.checked)"> I charge sales tax on wholesale orders</label><div class="hint">Adds tax on top of each order, and counts it as tax you collected in Reports. Leave it off if you don’t charge tax, for example if the store gives you a resale certificate or you aren’t registered.</div><div id="wholeRateWrap" class="${st.wholeTax ? '' : 'hidden'}"><label for="storeWholeRate">Tax rate for this store (%)</label><input id="storeWholeRate" type="number" min="0" max="30" step="0.001" inputmode="decimal" value="${st.wholeRate ?? num(data.settings.taxRate)}"><div class="hint">Starts at your usual rate${num(data.settings.taxRate) ? ` (${num(data.settings.taxRate)}%)` : ''}. Change it if this store is in a place with a different rate, like another province or state.</div></div></div><div id="markWrap" class="${on.wholesale ? 'hidden' : ''}"><label for="storeMarkup">Store markup (%) <span class="muted">(optional)</span></label><input id="storeMarkup" type="number" min="0" max="500" step="1" inputmode="decimal" placeholder="20" value="${num(st.markup) || ''}"><div class="hint">Raises your prices at this store by this much, rounded to the nearest dollar. Leave it blank to use your normal prices. You can change any item’s price on the store page.</div></div><h3 style="margin:22px 0 0">Payouts</h3><label id="payMethLbl">How the store pays you</label><div class="seg paymeth" role="radiogroup" aria-labelledby="payMethLbl">${STORE_PAY.map(([k, t]) => `<button type="button" role="radio" aria-checked="${(st.payMethod || 'etransfer') === k}" class="${(st.payMethod || 'etransfer') === k ? 'on' : ''}" data-m="${k}" onclick="pickStorePayMethod(this)">${t}</button>`).join('')}</div><input id="storePayOther" class="${st.payMethod === 'other' ? '' : 'hidden'}" style="margin-top:8px" maxlength="40" placeholder="Type how they pay you, like Store portal or Cheque" value="${esc(st.payOther || '')}"><div class="hint">Saved with every sale at this store, so Reports can show how you were paid.</div><label for="storePayEvery">How often they pay you <span class="muted">(optional)</span></label><select id="storePayEvery" class="fancy" onchange="$('payNextWrap').classList.toggle('hidden',!this.value)">${PAY_EVERY.map(([k, t]) => `<option value="${k}" ${(st.payEvery || '') === k ? 'selected' : ''}>${t}</option>`).join('')}</select><div id="payNextWrap" class="${st.payEvery ? '' : 'hidden'}"><label for="storePayNext">Next payout date</label><input id="storePayNext" type="date" value="${esc(st.payEvery ? nextPayout(st) || st.payNext || '' : '')}"><div class="hint">Payouts repeat from this date and show on your calendar. Monthly ones land on the same day each month. Just for your reference.</div><label for="storeRemind">Reminder</label>${remindSelect('storeRemind', st.remindDays)}<div class="hint">Pops up when you open the app, counting back from each payout.</div></div><label for="storePayFreq">Payout notes <span class="muted">(optional)</span></label><input id="storePayFreq" maxlength="60" placeholder="e.g. First Monday of the month" value="${esc(st.payFreq || '')}"><div class="hint">Anything else about when they pay. It shows on the store page.</div><label for="storeNotes">Notes <span class="muted">(optional)</span></label><textarea id="storeNotes" rows="2" maxlength="500" placeholder="Contact, contract dates…">${esc(st.notes || '')}</textarea><div class="actions"><button onclick="saveStore()">${st.id ? 'Save changes' : 'Save store'}</button><button type="button" class="alt" onclick="goBack()">Cancel</button></div></div>${st.id ? `<div class="panel"><h3>Stopped selling here?</h3><p class="muted" style="margin-top:0">Deleting removes the store. Sales already made stay in Reports.</p><div class="actions"><button class="danger" onclick="deleteStore('${st.id}')">Delete store</button></div></div>` : ''}`;
}
const STORE_PAY = [['card', 'Credit card'], ['etransfer', 'E-transfer'], ['cash', 'Cash'], ['other', 'Other']];
// How a store sale was paid, for Reports
function storePayLabel(pay) {
    if (!pay)
        return 'Not recorded';
    if (pay.method === 'other')
        return pay.note || 'Other';
    return (STORE_PAY.find(x => x[0] === pay.method) || [, pay.method === 'wholesale' ? 'Wholesale' : pay.method === 'store' ? 'Not recorded' : 'Not recorded'])[1];
}
const storePayment = st => ({ method: st.payMethod || 'etransfer', ...(st.payMethod === 'other' && st.payOther ? { note: st.payOther } : {}) });
function pickStorePayMethod(b) {
    b.parentNode.querySelectorAll('button').forEach(x => {
        x.classList.toggle('on', x === b);
        x.setAttribute('aria-checked', String(x === b));
    });
    $('storePayOther').classList.toggle('hidden', b.dataset.m !== 'other');
    if (b.dataset.m === 'other')
        $('storePayOther').focus();
}
function shelfTaxText(fee, on) {
    let r = num(data.settings.taxRate);
    return on ? (r ? `${cash(fee)} + ${r}% tax = ${cash(round2(fee * (1 + r / 100)))} each time.${data.settings.notClaimingTax ? '' : ' Since you claim sales tax back, Reports count the fee before tax, like your receipts.'}` : 'Add your sales tax rate in Settings › Finances › Tax to see the total.') : '';
}
function shelfTaxLine() {
    if ($('shelfTaxLine'))
        $('shelfTaxLine').textContent = shelfTaxText(Number($('storeShelf')?.value || 0), $('storeShelfTax')?.checked);
}
function toggleStorePay(b) {
    let set = (k, v) => {
        let x = document.querySelector(`.checkopt[data-pay="${k}"]`);
        x.classList.toggle('on', v);
        x.setAttribute('aria-checked', String(v));
    };
    let k = b.dataset.pay, v = !b.classList.contains('on');
    set(k, v);
    // Wholesale stores already bought the items, so there's no commission to take
    if (v && k === 'wholesale')
        set('commission', false);
    if (v && k === 'commission')
        set('wholesale', false);
    let is = k => document.querySelector(`.checkopt[data-pay="${k}"]`).classList.contains('on');
    $('commWrap').classList.toggle('hidden', !is('commission'));
    $('shelfWrap').classList.toggle('hidden', !is('shelf'));
    $('wholeWrap').classList.toggle('hidden', !is('wholesale'));
    $('markWrap').classList.toggle('hidden', is('wholesale'));
    $('payNote').classList.toggle('hidden', !is('wholesale'));
}
function saveStore() {
    if (!$('storeName'))
        return;
    let is = k => !!document.querySelector(`.checkopt.on[data-pay="${k}"]`);
    let name = $('storeName').value.trim(), whole = is('wholesale');
    let comm = is('commission') ? Number($('storeComm').value || 0) : 0, shelf = is('shelf') ? Number($('storeShelf').value || 0) : 0;
    let disc = whole ? Number($('storeDisc').value || 0) : 0, markup = whole ? 0 : Number($('storeMarkup').value || 0);
    if (!name)
        return appAlert('Enter the store name.');
    if (!is('commission') && !is('shelf') && !whole)
        return appAlert('Check how the store is paid: commission, shelf fee or wholesale.');
    if (is('commission') && (!Number.isFinite(comm) || comm <= 0 || comm > 100))
        return appAlert('Enter the commission as a percent between 0 and 100.');
    if (is('shelf') && (!Number.isFinite(shelf) || shelf <= 0))
        return appAlert('Enter the shelf fee.');
    if (whole && (!Number.isFinite(disc) || disc < 0 || disc >= 100))
        return appAlert('Enter the wholesale discount as a percent below 100.');
    if (!Number.isFinite(markup) || markup < 0 || markup > 500)
        return appAlert('Enter the markup as a percent, or leave it blank.');
    data.stores ||= [];
    let st = data.stores.find(x => x.id === storeEditing);
    if (!st) {
        st = { id: id(), lots: [], created: localToday() };
        data.stores.push(st);
    }
    if (st.lots?.length && !!st.wholesale !== whole)
        return appAlert(whole ? 'Take everything back from this store before switching it to wholesale.' : 'Take everything back from this store before switching it away from wholesale.');
    let wholeRate = Number($('storeWholeRate')?.value);
    if (whole && $('storeWholeTax').checked && (!Number.isFinite(wholeRate) || wholeRate < 0 || wholeRate > 30))
        return appAlert('Enter the tax rate for this store as a percent, like 13.');
    let payEvery = $('storePayEvery').value, payNext = payEvery ? $('storePayNext').value : '';
    if (payEvery && !payNext)
        return needField('storePayNext', 'Pick the date of the next payout, or set How often they pay you to Not set.');
    let payMethod = document.querySelector('.paymeth button.on')?.dataset.m || 'etransfer', payOther = $('storePayOther').value.trim();
    if (payMethod === 'other' && !payOther)
        return appAlert('Type how the store pays you, or pick Credit card, E-transfer or Cash.');
    Object.assign(st, { name, location: $('storeLocation').value.trim(), commission: comm, shelfFee: shelf, shelfFreq: $('storeShelfFreq').value, shelfTax: shelf ? $('storeShelfTax').checked : false, wholesale: whole, wholeTax: whole ? $('storeWholeTax').checked : false, wholeRate: whole && $('storeWholeTax').checked ? wholeRate : undefined, discount: disc, markup, payMethod, payOther: payMethod === 'other' ? payOther : '', payFreq: $('storePayFreq').value.trim(), payEvery, payNext, notes: $('storeNotes').value.trim() });
    let rem = payEvery ? readRemind('storeRemind') : null;
    if (rem === null)
        delete st.remindDays;
    else
        st.remindDays = rem;
    save();
    mpTab = 'stores';
    lsSet('csMpTab', 'stores');
    view('markets');
    if (!storeEditing) { storeSelected = st.id; go('storeDetail'); } toast(storeEditing ? 'Store saved.' : `${name} added.`);
}
async function deleteStore(sid) {
    let st = (data.stores || []).find(x => x.id === sid);
    if (!st || !await appConfirm(`Delete ${st.name}?\n\nSales already made stay in Reports.`, { ok: 'Delete', danger: true }))
        return;
    let snap = undoSnapshot();
    data.stores = data.stores.filter(x => x.id !== sid);
    save();
    view('markets');
    offerUndo(snap, `${st.name} deleted.`);
}
// ---- Store page: what's at the store, when it went in, selling and taking back ----
let storeSelected = null, storeAddOpen = false, storeAddQty = {};
const curStore = () => (data.stores || []).find(x => x.id === storeSelected);
function openStore(sid) {
    storeAddOpen = false;
    storeAddQty = {};
    storeSellMode = false;
    storeSellQty = {};
    lotDateEdit = null;
    lotPriceEdit = null;
    go('storeDetail', () => { storeSelected = sid; });
}
const daysSince = d => Math.max(0, Math.round((new Date(localToday() + 'T12:00:00') - new Date(d + 'T12:00:00')) / 864e5));
let storeSellMode = false, storeSellQty = {}, lotDateEdit = null, lotPriceEdit = null, storeSellDate = '', storeSellPaid = 'paid';
// Record what sold: the date it sold, and whether the store has paid you for it yet
function storeSellOptions() {
    let d = storeSellDate || localToday();
    return `<div class="sellopts"><label for="sellDate" style="margin-top:0">Date sold</label><input id="sellDate" type="date" value="${esc(d)}" max="${localToday()}" onchange="storeSellDate=this.value"><div class="hint">Defaults to today. Change it if the store told you later, so it lands in the right month.</div><label id="paidLbl">Paid yet?</label><div class="seg" role="radiogroup" aria-labelledby="paidLbl">${[['paid', 'Already paid'], ['waiting', 'Waiting on payout']].map(([k, t]) => `<button type="button" role="radio" aria-checked="${storeSellPaid === k}" class="${storeSellPaid === k ? 'on' : ''}" onclick="storeSellPaid='${k}';render()">${t}</button>`).join('')}</div><div class="hint">${storeSellPaid === 'waiting' ? 'These show as owed to you on this page until you tap Mark paid.' : 'Use Waiting on payout if the store tells you what sold before it pays you.'}</div></div>`;
}
// Owed to you: store sales recorded as waiting on payout (what you get after commission)
function storeOwed(st) {
    let w = data.sales.filter(x => x.storeId === st.id && x.payout === 'waiting');
    return { n: w.length, amt: round2(w.reduce((t, x) => t + lineRev(x) * (1 - num(st.commission) / 100), 0)) };
}
function owedBox(st) {
    let o = storeOwed(st);
    if (!o.n)
        return '';
    return `<div class="owedbox"><div class="grow"><div class="owedlbl">Owed to you</div><div class="stat">${cash(o.amt)}</div><div class="muted">${o.n} sale${o.n === 1 ? '' : 's'} waiting on payout</div></div><button class="small" onclick="markStorePaid('${st.id}')">Mark paid</button></div>`;
}
async function markStorePaid(sid) {
    let st = (data.stores || []).find(x => x.id === sid), o = st && storeOwed(st);
    if (!o?.n || !await appConfirm(`Mark ${cash(o.amt)} from ${st.name} as paid?`, { ok: 'Mark paid' }))
        return;
    let snap = undoSnapshot(), today = localToday();
    for (let x of data.sales.filter(x => x.storeId === sid && x.payout === 'waiting')) {
        x.payout = 'paid';
        x.paidOn = today;
    }
    save();
    render();
    offerUndo(snap, `${cash(o.amt)} from ${st.name} marked paid.`);
}
function storeDetail() {
    let st = curStore();
    if (!st)
        return '<p>Store not found.</p>';
    st.lots ||= [];
    let lots = st.lots.filter(l => num(l.qty) > 0 && product(l.productId)).sort((a, b) => String(a.added).localeCompare(String(b.added)));
    let items = lots.reduce((a, l) => a + num(l.qty), 0), value = lots.reduce((a, l) => a + num(l.qty) * lotPrice(l), 0), sold = data.sales.filter(s => s.storeId === st.id).reduce((a, s) => a + lineRev(s), 0);
    let whole = !!st.wholesale, soldByStore = (st.soldLog || []).reduce((a, x) => a + num(x.qty), 0);
    let picked = Object.values(storeSellQty).reduce((a, q) => a + q, 0);
    const lotRow = l => {
        let p = product(l.productId), d = daysSince(l.added), n = storeSellQty[l.id] || 0;
        let date = lotDateEdit === l.id ? `<div class="lotdate"><input type="date" id="lotDate" value="${esc(l.added)}" max="${localToday()}" aria-label="Date dropped off"><button class="small" onclick="saveLotDate('${l.id}')">Save</button><button class="alt small" onclick="lotDateEdit=null;render()">Cancel</button></div>` : `<button class="lotage linkish ${d >= 90 ? 'old' : ''}" onclick="lotDateEdit='${l.id}';render()" aria-label="Change the drop-off date">${ic('clock', 13)} In since ${esc(shortDate(l.added))} · ${d === 0 ? 'today' : d + ' day' + (d === 1 ? '' : 's')}${d >= 90 ? ' · sitting a while' : ''} <span class="editlink">Edit</span></button>`;
        return `<div class="lotrow ${n ? 'on' : ''}">${photoSlot(p.photo || '', 'width:44px;height:44px;flex-shrink:0;border-radius:12px', 'product', p.id, p.name, true)}<div class="grow"><b>${esc(p.name)}</b>${p.variation ? ` <span class="muted">${esc(p.variation)}</span>` : ''}<div class="muted">${l.qty} at the store · ${lotPriceLine(l, p)}</div>${date}</div>${storeSellMode ? `<div class="qty"><button type="button" class="alt small" onclick="setSellQty('${l.id}',${n - 1})">−</button><b style="min-width:22px;text-align:center">${n}</b><button type="button" class="alt small" onclick="setSellQty('${l.id}',${n + 1})">+</button></div>` : `<div class="lotbtns"><button class="alt small" onclick="takeBackSheet('${l.id}')">Take back</button></div>`}</div>`;
    };
    return `${backBtn()}<div class="panel" style="margin-top:12px"><div class="row" style="align-items:flex-start"><h2 style="margin-bottom:2px">${esc(st.name)}</h2><button class="alt" onclick="editStore('${st.id}')">Edit</button></div><div class="row" style="align-items:center;justify-content:flex-start;gap:8px;margin-top:2px"><span class="muted">${ic('pin', 13)} ${esc(st.location || 'Address not set')}</span>${st.location ? `<button class="alt small" onclick="storeDirections()">Directions ↗</button>` : ''}</div><div style="margin-top:8px"><span class="pill">${esc(storeTerms(st))}</span></div><div class="muted payline">${ic('card', 14)} Paid by ${esc(storePayLabel(storePayment(st)).replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase()))}${st.payEvery ? ' · ' + esc(payScheduleText(st)) : ''}${st.payFreq ? ' · ' + esc(st.payFreq) : ''}</div>${st.notes ? `<p class="muted" style="white-space:pre-wrap">${esc(st.notes)}</p>` : ''}<div class="grid keep2" style="margin-top:12px"><div><div class="muted">Items at store</div><div class="stat">${items}</div></div>${whole ? `<div><div class="muted">Paid to you</div><div class="stat">${cash(sold).replace('.00', '')}</div></div><div><div class="muted">Sold by store</div><div class="stat">${soldByStore} item${soldByStore === 1 ? '' : 's'}</div></div>` : `<div><div class="muted">Worth</div><div class="stat">${cash(value).replace('.00', '')}</div></div><div><div class="muted">Sold so far</div><div class="stat">${cash(sold).replace('.00', '')}</div></div>`}</div>${owedBox(st)}</div>${storeSellMode ? '' : `<div class="panel"><div class="actions" style="margin-top:0"><button onclick="storeAddOpen=!storeAddOpen;render()">${storeAddOpen ? 'Close' : '+ Add inventory'}</button></div>${storeAddOpen ? storeAddPanel() : ''}</div>`}<div class="panel"><div class="row"><h3>At the store</h3>${lots.length ? `<button class="${storeSellMode ? 'danger' : 'aqua'} small" onclick="toggleStoreSell()">${storeSellMode ? 'Cancel' : whole ? 'Mark what sold' : 'Record what sold'}</button>` : ''}</div>${storeSellMode ? `<p class="hint">Tap + for each item the store sold. ${whole ? 'This just keeps your records. You were already paid when you dropped them off.' : 'Nothing changes until you tap Confirm sold.'}</p>${whole ? '' : storeSellOptions()}` : ''}${lots.map(lotRow).join('') || '<p class="muted">Nothing at this store yet. Tap + Add inventory when you drop items off.</p>'}${storeSellMode ? `<div class="actions"><button onclick="confirmStoreSold()" ${picked ? '' : 'disabled'}>Confirm sold${picked ? ` (${picked})` : ''}</button></div>` : `<p class="hint">${whole ? 'You were paid when you dropped these off. Mark what sold just keeps your records, it doesn’t add money.' : 'Items at a store can’t be packed for a market until you take them back.'} Tap a date or price to change it.</p>`}</div>${storeCostsPanel(st)}`;
}
// Price at this store (only exists at this store). Tap Change to set it by hand.
function lotPriceLine(l, p) {
    if (lotPriceEdit === l.id)
        return `<span class="lotdate"><input type="number" id="lotPrice" min="0" step="0.01" inputmode="decimal" value="${lotPrice(l)}" aria-label="Price at this store" style="max-width:110px"><button class="small" onclick="saveLotPrice('${l.id}')">Save</button><button class="alt small" onclick="lotPriceEdit=null;render()">Cancel</button></span>`;
    let lp = lotPrice(l), diff = Math.abs(lp - num(p.price)) >= 0.005;
    return `<button class="linkish lotprice" onclick="lotPriceEdit='${l.id}';render()" aria-label="Change the price at this store">${diff ? `<b>${cash(lp)} each</b> here · usually ${cash(p.price)}` : `${cash(lp)} each`} <span class="editlink">Change</span></button>`;
}
function saveLotPrice(lid) {
    let st = curStore(), l = st?.lots.find(x => x.id === lid), v = Number($('lotPrice')?.value);
    if (!l)
        return;
    if (!Number.isFinite(v) || v < 0)
        return appAlert('Enter a price of $0 or more.');
    l.price = round2(v);
    // Wholesale: they paid this price, so the sale follows it
    for (let s of data.sales.filter(x => x.lotId === lid)) {
        s.price = s.listPrice = l.price;
        setWholeTax(st, s);
    }
    lotPriceEdit = null;
    save();
    render();
    toast('Price changed for this store.');
}
// Store › Costs: the store's own fees, plus shipping and other receipts tied to this store.
function storeCostsPanel(st) {
    let ex = (data.expenses || []).filter(e => e.storeId === st.id).sort((a, b) => String(a.date).localeCompare(String(b.date))), total = round2(ex.reduce((a, e) => a + num(e.amount), 0));
    return `<div class="panel costs" style="margin-top:12px"><h3>Costs</h3>${num(st.shelfFee) ? shelfCostRow(st) : ''}${num(st.commission) ? `<div class="row"><span>Commission</span><b>${num(st.commission)}% of each sale</b></div>` : ''}${st.wholesale ? `<div class="row"><span>Wholesale discount</span><b>${num(st.discount)}% off</b></div>` : ''}${!st.wholesale && num(st.markup) ? `<div class="row"><span>Your prices here</span><b>+${num(st.markup)}%</b></div>` : ''}${ex.map(e => expenseRow(e, false)).join('')}<button class="linkbtn addexp" onclick="newStoreExpense('${st.id}')">+ Add shipping, finders fee or other cost</button>${ex.length ? `<div class="row tot"><b>Shipping, fees and other costs</b><b>${cash(total)}</b></div>` : ''}<p class="hint">These come off what you kept from this store in Reports, and count as expenses like any receipt.</p></div>`;
}
function newStoreExpense(sid, cat = 'Shipping') {
    newExpense(null);
    if (!receiptDraft)
        return;
    receiptDraft.storeId = sid;
    receiptDraft.category = cat;
    render();
}
const SHELF_FREQ = { month: 'month', '2weeks': '2 weeks', week: 'week' };
function shelfCostRow(st) {
    let per = SHELF_FREQ[st.shelfFreq] || 'month', r = num(data.settings.taxRate), each = st.shelfTax && r ? `${cash(st.shelfFee)} + tax = ${cash(round2(num(st.shelfFee) * (1 + r / 100)))}` : cash(st.shelfFee);
    if (st.shelfEnd)
        return `<div class="row"><span>Shelf fee <span class="muted block">Stopped ${esc(shortDate(st.shelfEnd))}</span></span><b class="muted">${each}/${per}</b></div><button class="linkbtn addexp" onclick="restartShelfFee('${st.id}')">Start shelf fee again</button>`;
    return `<div class="row"><span>Shelf fee <span class="muted block">Counted as paid every ${per}</span></span><b>${each}/${per}</b></div><div class="shelfbtns"><button class="linkbtn addexp" onclick="newStoreExpense('${st.id}','Shelf fees')">+ Add shelf fee receipt</button><button class="linkbtn addexp" onclick="stopShelfFee('${st.id}')">Stop shelf fee</button></div>`;
}
async function stopShelfFee(sid) {
    let st = (data.stores || []).find(x => x.id === sid);
    if (!st || !await appConfirm(`Stop counting the shelf fee for ${st.name}?\n\nReports stop counting it from today. Fees already counted stay.`, { ok: 'Stop shelf fee' }))
        return;
    st.shelfEnd = localToday();
    save();
    render();
    toast('Shelf fee stopped.');
}
function restartShelfFee(sid) {
    let st = (data.stores || []).find(x => x.id === sid);
    if (!st)
        return;
    // Stopped by mistake today: just undo it. Otherwise keep the earlier stretch so those fees stay counted, and start a new one today.
    if (st.shelfEnd === localToday()) {
        delete st.shelfEnd;
        save();
        render();
        return toast('Shelf fee counted again.');
    }
    st.shelfPast ||= [];
    st.shelfPast.push({ from: st.shelfFrom || st.created || localToday(), to: st.shelfEnd });
    st.shelfFrom = localToday();
    delete st.shelfEnd;
    save();
    render();
    toast('Shelf fee counted again.');
}
function storeDirections() {
    let st = curStore();
    if (st?.location)
        window.open('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(st.location), '_blank', 'noopener');
}
function toggleStoreSell() {
    storeSellMode = !storeSellMode;
    storeSellQty = {};
    storeSellDate = '';
    storeSellPaid = 'paid';
    storeAddOpen = false;
    render();
}
function setSellQty(lid, q) {
    let l = curStore()?.lots.find(x => x.id === lid);
    if (!l)
        return;
    storeSellQty[lid] = Math.max(0, Math.min(Math.floor(q), num(l.qty)));
    render();
}
// Consignment: records the sales at this store's price. Wholesale: they already paid, so this only keeps a record of what sold.
function confirmStoreSold() {
    let st = curStore(), picks = Object.entries(storeSellQty).filter(([, q]) => q > 0);
    if (!st || !picks.length)
        return;
    let day = $('sellDate')?.value || storeSellDate || localToday();
    if (day > localToday())
        return appAlert('The date sold can’t be in the future.');
    let snap = undoSnapshot(), n = 0, now = (day === localToday() ? new Date() : new Date(day + 'T12:00:00')).toISOString(), waiting = storeSellPaid === 'waiting';
    for (let [lid, q] of picks) {
        let l = st.lots.find(x => x.id === lid), p = l && product(l.productId);
        if (!p)
            continue;
        q = Math.min(q, num(l.qty));
        l.qty -= q;
        if (st.wholesale) {
            st.soldLog ||= [];
            st.soldLog.push({ productId: p.id, qty: q, date: day });
        }
        else {
            p.stock = Math.max(0, num(p.stock) - q);
            data.sales.push({ id: id(), storeId: st.id, productId: p.id, qty: q, listPrice: lotPrice(l), price: lotPrice(l), disc: 0, tax: 0, date: now, payment: storePayment(st), ...(waiting ? { payout: 'waiting' } : {}) });
        }
        n += q;
    }
    st.lots = st.lots.filter(x => num(x.qty) > 0);
    storeSellMode = false;
    storeSellQty = {};
    storeSellDate = '';
    storeSellPaid = 'paid';
    save();
    render();
    offerUndo(snap, `${n} item${n > 1 ? 's' : ''} ${st.wholesale ? 'marked sold by' : 'sold at'} ${st.name}.${waiting ? ' Added to Owed to you.' : ''}`);
}
function saveLotDate(lid) {
    let l = curStore()?.lots.find(x => x.id === lid), v = $('lotDate')?.value;
    if (!l || !v)
        return;
    if (v > localToday())
        return appAlert('The drop-off date can’t be in the future.');
    l.added = v;
    lotDateEdit = null;
    save();
    render();
    toast('Date changed.');
}
function storeAddPanel() {
    let list = data.products.filter(p => availableFor(p.id) > 0 || storeAddQty[p.id]), st = curStore();
    return `${st?.wholesale ? `<p class="hint" style="margin-top:12px">The store pays you for these when you drop them off, at ${num(st.discount)}% off${st.wholeTax && wholeRateOf(st) ? `, plus ${wholeRateOf(st)}% tax` : ''}, so they’re added to your sales right away.</p>` : ''}<label for="storeAddDate">Date dropped off</label><input id="storeAddDate" type="date" value="${localToday()}" max="${localToday()}"><div class="hint">Defaults to today. Change it if you’re adding items you dropped off earlier.</div><div class="picklist addlist">${list.map(p => {
        let av = availableFor(p.id), n = Math.min(storeAddQty[p.id] || 0, av);
        return `<div class="addrow ${n ? 'on' : ''}">${photoSlot(p.photo || '', 'width:40px;height:40px;flex-shrink:0;border-radius:12px', 'product', p.id, p.name, true)}<div class="grow"><b>${esc(p.name)}</b><div class="muted">${p.variation ? esc(p.variation) + ' · ' : ''}${av} available · ${cash(storeDefaultPrice(curStore(), p))} here</div></div><div class="qty"><button type="button" class="alt small" onclick="setStoreQty('${p.id}',${n - 1})">−</button><b style="min-width:22px;text-align:center">${n}</b><button type="button" class="alt small" onclick="setStoreQty('${p.id}',${n + 1})">+</button></div></div>`;
    }).join('') || '<p class="muted">No finished stock available. Items packed for markets or already at a store don\'t show here.</p>'}</div><div class="actions"><button onclick="addToStore()">Add to store</button></div>`;
}
function setStoreQty(pid, q) {
    let keep = $('storeAddDate')?.value;
    storeAddQty[pid] = Math.max(0, Math.min(Math.floor(q), availableFor(pid)));
    render();
    if (keep && $('storeAddDate'))
        $('storeAddDate').value = keep;
}
function addToStore() {
    let st = curStore(), date = $('storeAddDate')?.value || localToday();
    let adds = Object.entries(storeAddQty).map(([pid, q]) => [pid, Math.min(q, availableFor(pid))]).filter(([, q]) => q > 0);
    if (!st || !adds.length)
        return appAlert('Tap + next to the products you dropped off.');
    for (let [pid, q] of adds)
        dropOffLot(st, pid, q, date);
    let n = adds.reduce((a, [, q]) => a + q, 0);
    storeAddQty = {};
    storeAddOpen = false;
    save();
    render();
    toast(`${n} item${n > 1 ? 's' : ''} added to ${st.name}.${st.wholesale ? ' Added to your sales.' : ''}`);
}
const wholeRateOf = st => st.wholeRate != null && st.wholeRate !== '' ? num(st.wholeRate) : num(data.settings.taxRate);
// Sales tax you charge a wholesale store, if you do
function setWholeTax(st, sale) {
    let r = st.wholeTax ? wholeRateOf(st) : 0;
    sale.tax = r ? round2(num(sale.qty) * num(sale.price) * r / 100) : 0;
    sale.taxed = !!r;
    sale.taxRate = r || undefined;
}
// One drop-off. Wholesale: the store buys it now, so it leaves your stock and is recorded as a sale (unless it's a free replacement).
function dropOffLot(st, pid, q, date, opts = {}) {
    let p = product(pid), l = { id: id(), productId: pid, qty: q, added: date, price: opts.price ?? storeDefaultPrice(st, p) };
    if (st.wholesale) {
        l.paid = true;
        p.stock = Math.max(0, num(p.stock) - q);
        if (!opts.free) {
            let sale = { id: id(), storeId: st.id, lotId: l.id, productId: pid, qty: q, listPrice: l.price, price: l.price, disc: 0, tax: 0, date: (date === localToday() ? new Date() : new Date(date + 'T12:00:00')).toISOString(), payment: storePayment(st), wholesale: true };
            setWholeTax(st, sale);
            data.sales.push(sale);
        }
    }
    st.lots.push(l);
    return l;
}
// Take back: back into your stock, or damaged (can't sell), with the option to drop off a new one in its place.
let takeBackQty = 1;
function takeBackSheet(lid) {
    let st = curStore(), l = st?.lots.find(x => x.id === lid), p = l && product(l.productId);
    if (!p)
        return;
    takeBackQty = num(l.qty);
    let many = num(l.qty) > 1, spare = availableFor(p.id);
    openModal(`<div class="row"><h2 style="margin:0">Take back ${esc(p.name)}</h2>${closeX()}</div><p class="muted" style="margin:4px 0 0">${l.qty} at the store${p.variation ? ' · ' + esc(p.variation) : ''}</p>${many ? `<label>How many?</label><div class="qty"><button type="button" class="alt small" onclick="setTakeBackQty(-1,${num(l.qty)})" aria-label="One fewer">−</button><b id="tbQty" style="min-width:28px;text-align:center">${takeBackQty}</b><button type="button" class="alt small" onclick="setTakeBackQty(1,${num(l.qty)})" aria-label="One more">+</button></div>` : ''}<div class="tbopts"><button onclick="storeTakeBack('${lid}','back')">Back with me</button><div class="hint">${st.wholesale ? 'Goes back into your stock, and comes off what the store paid you.' : 'Goes back into your stock, ready for a market.'}</div><button class="alt" onclick="storeTakeBack('${lid}','damaged')">Damaged, can’t sell</button><div class="hint">Taken out of your stock.${st.wholesale ? ' The store still paid for it.' : ''}</div><button class="alt" onclick="storeTakeBack('${lid}','replace')" ${spare > 0 ? '' : 'disabled'}>Damaged, replace with a new one</button><div class="hint">${spare > 0 ? st.wholesale ? 'Drops off a new one from your stock, at no charge.' : 'Takes the damaged one out of your stock and drops off a new one.' : 'You don’t have any more in stock to replace it with.'}</div></div>`);
}
function setTakeBackQty(d, max) {
    takeBackQty = Math.max(1, Math.min(max, takeBackQty + d));
    if ($('tbQty'))
        $('tbQty').textContent = takeBackQty;
}
function storeTakeBack(lid, how = 'back') {
    let st = curStore(), l = st?.lots.find(x => x.id === lid), p = l && product(l.productId);
    if (!p)
        return closeModal();
    let q = Math.max(1, Math.min(num(l.qty), takeBackQty || num(l.qty)));
    let snap = undoSnapshot();
    l.qty -= q;
    if (how === 'back' && st.wholesale) {
        // They gave it back: it returns to your stock, and the sale for it is undone
        p.stock = num(p.stock) + q;
        let left = q;
        for (let s of data.sales.filter(x => x.lotId === lid)) {
            let take = Math.min(left, num(s.qty));
            s.qty -= take;
            left -= take;
            if (s.taxed)
                s.tax = round2(num(s.qty) * num(s.price) * num(s.taxRate) / 100);
        }
        data.sales = data.sales.filter(x => !(x.lotId === lid && num(x.qty) <= 0));
    }
    if (how !== 'back' && !st.wholesale)
        p.stock = Math.max(0, num(p.stock) - q);
    st.lots = st.lots.filter(x => num(x.qty) > 0);
    let msg = how === 'back' ? `${q} ${p.name} back with you.` : `${q} damaged ${p.name} taken out of stock.`;
    if (how === 'replace') {
        let r = Math.min(q, availableFor(p.id));
        if (r > 0) {
            dropOffLot(st, p.id, r, localToday(), { price: lotPrice(l), free: true });
            msg = `${r} new ${p.name} dropped off to replace the damaged one${r > 1 ? 's' : ''}.`;
        }
    }
    closeModal();
    save();
    render();
    offerUndo(snap, msg);
}
const TODO_SUGGESTIONS = ['Pack float / change', 'Charge card reader', 'Price tags & signs', 'Table & tablecloth', 'Display stands', 'Shopping bags', 'Business cards', 'Snacks & water'];
function curMarket() {
    return data.markets.find(x => x.id === marketSelected);
}
function marketTodo() {
    let m = curMarket();
    if (!m)
        return '<p>Market not found.</p>';
    m.todos ||= [];
    let t = m.todos, done = t.filter(x => x.done).length, pct = t.length ? Math.round(done / t.length * 100) : 0, have = new Set(t.map(x => x.text.toLowerCase())), sugg = TODO_SUGGESTIONS.filter(x => !have.has(x.toLowerCase()));
    return `${backBtn()}<div class="panel" style="margin-top:12px"><h2 style="margin-bottom:2px">To-do list</h2><div class="muted">${esc(m.name)} · ${marketDateLine(m)}</div>${t.length ? `<div class="row" style="font-size:13px;font-weight:700;margin:14px 0 6px"><span>${done === t.length ? 'Checklist complete ✓' : `${done} of ${t.length} done`}</span><span>${pct}%</span></div><div class="bar"><div style="width:${pct}%"></div></div>` : ''}<div class="todo-list">${t.map(x => `<div class="todo ${x.done ? 'done' : ''}"><label><input type="checkbox" ${x.done ? 'checked' : ''} onchange="toggleTodo('${x.id}')"><span>${esc(x.text)}${x.makeRid ? makeTodoSub(x) : ''}</span></label><button class="iconbtn sm" aria-label="Delete ${esc(x.text)}" onclick="deleteTodo('${x.id}')">${ic('x', 16)}</button></div>`).join('') || '<p class="muted" style="margin:14px 0 4px">Nothing on the list yet.</p>'}</div><div class="actions" style="margin-top:12px"><button class="alt" onclick="openMakePick()">${ic('products', 16)} Things to make</button></div><div class="hint">Pick products to make for this market and how many. They go on this list and on your reminders, and count down as you add stock.</div><label for="todoText">Add a to-do</label><div class="row"><input id="todoText" placeholder="e.g. Pick up extra bags" enterkeyhint="done" onkeydown="if(event.key==='Enter'){event.preventDefault();addTodo()}"><button onclick="addTodo()">Add</button></div>${sugg.length ? `<div class="hint" style="margin-top:14px;font-weight:700">Quick add</div><div class="actions" style="margin-top:6px">${sugg.map(x => `<button class="alt small" onclick="addTodo(${esc(JSON.stringify(x))})">+ ${esc(x)}</button>`).join('')}</div>` : ''}${done ? `<div class="actions"><button class="danger small" onclick="clearDoneTodos()">Clear checked items</button></div>` : ''}</div><div class="panel"><h3><label for="todoNotes" style="font:inherit;color:inherit;margin:0">Notes</label></h3><textarea id="todoNotes" rows="7" placeholder="Parking, load-in time, contact person, what sold well last time…" oninput="saveTodoNotes(this.value)">${esc(m.notes || '')}</textarea><div class="hint" id="notesSaved">Notes save automatically.</div></div>`;
}
function addTodo(text) {
    let m = curMarket();
    if (!m)
        return;
    let typed = text === undefined;
    text = normName(typed ? $('todoText')?.value : text);
    if (!text) {
        $('todoText')?.focus();
        return;
    }
    m.todos ||= [];
    m.todos.push({ id: id(), text, done: false });
    save();
    render();
}
function toggleTodo(tid) {
    let t = curMarket()?.todos?.find(x => x.id === tid);
    if (!t)
        return;
    t.done = !t.done;
    let r = t.makeRid && (data.reminders || []).find(x => x.id === t.makeRid);
    if (r) {
        r.done = t.done;
        r.doneAt = t.done ? new Date().toISOString() : undefined;
    }
    save();
    render();
}
function deleteTodo(tid) {
    let m = curMarket();
    if (!m)
        return;
    let t = (m.todos || []).find(x => x.id === tid);
    if (t?.makeRid)
        data.reminders = (data.reminders || []).filter(x => x.id !== t.makeRid);
    m.todos = (m.todos || []).filter(x => x.id !== tid);
    save();
    render();
}
async function clearDoneTodos() {
    let m = curMarket();
    if (!m || !await appConfirm('Remove all checked items from this list?'))
        return;
    let gone = new Set((m.todos || []).filter(x => x.done && x.makeRid).map(x => x.makeRid));
    data.reminders = (data.reminders || []).filter(x => !gone.has(x.id));
    m.todos = (m.todos || []).filter(x => !x.done);
    save();
    render();
}
let notesTimer = null;
function saveTodoNotes(v) {
    let m = curMarket();
    if (!m)
        return;
    m.notes = v;
    let h = $('notesSaved');
    if (h)
        h.textContent = 'Saving…';
    clearTimeout(notesTimer);
    notesTimer = setTimeout(() => {
        save();
        let h = $('notesSaved');
        if (h)
            h.textContent = 'Saved ✓';
    }, 500);
}
// Totals for some markets, plus extra no-market sales and expenses. Profit is before tax.
// Card fees taken out of card payouts (processing fee + app fee), saved on each order's payment by Tap to Pay sales.
// Orders that carry card fees, worked out once per list of orders (fees never change after a sale)
let feeOrdersCache = { arr: null, len: -1, list: [] };
function feeOrders() {
    let a = data.orders || [];
    if (feeOrdersCache.arr !== a || feeOrdersCache.len !== a.length)
        feeOrdersCache = { arr: a, len: a.length, list: a.filter(o => o.payment && (num(o.payment.stripeFee) || num(o.payment.appFee))) };
    return feeOrdersCache.list;
}
function cardFeesOf(sales) {
    let fo = feeOrders();
    if (!fo.length)
        return { proc: 0, app: 0, total: 0, n: 0 };
    let ids = new Set(sales.map(x => x.orderId).filter(Boolean)), proc = 0, app = 0, n = 0;
    for (let o of fo) {
        let p = o.payment;
        if (ids.has(o.id) && p && (num(p.stripeFee) || num(p.appFee))) {
            proc += num(p.stripeFee);
            app += num(p.appFee);
            n++;
        }
    }
    return { proc: round2(proc), app: round2(app), total: round2(proc + app), n };
}
// Sales grouped by market, built once per screen draw (Reports works out figures for every market;
// filtering all sales again for each one got slow with thousands of sales). Cleared right after,
// so edits are always picked up on the next draw.
let salesByMarketCache = null;
function salesByMarket() {
    if (!salesByMarketCache || salesByMarketCache.src !== data.sales || salesByMarketCache.len !== data.sales.length) {
        let map = new Map();
        for (let x of data.sales)
            if (x.marketId)
                (map.get(x.marketId) || map.set(x.marketId, []).get(x.marketId)).push(x);
        salesByMarketCache = { src: data.sales, len: data.sales.length, map };
        setTimeout(() => salesByMarketCache = null, 0);
    }
    return salesByMarketCache.map;
}
function marketFigures(ms, extra = [], looseExp = []) {
    let ids = new Set(ms.map(m => m.id)), byM = salesByMarket(), sales = ms.flatMap(m => byM.get(m.id) || []).concat(extra), expenses = (data.expenses || []).filter(e => e.marketId && ids.has(e.marketId)).concat(looseExp), other = round2(expenses.reduce((a, e) => a + expenseCost(e), 0));
    let full = round2(sales.reduce((a, x) => a + lineFull(x), 0)), revenue = round2(sales.reduce((a, x) => a + lineRev(x), 0)), materials = sales.reduce((a, x) => a + num(x.qty) * num(x.estimatedMaterialCost), 0), qty = sales.reduce((a, x) => a + num(x.qty), 0), booth = ms.reduce((a, m) => a + num(m.cost), 0);
    let cf = cardFeesOf(sales);
    return { revenue, full, discounts: round2(full - revenue), materials, qty, booth, expenses, other, cardFees: cf.total, procFees: cf.proc, appFees: cf.app, feeSales: cf.n, profit: revenue - materials - booth - other - cf.total, sales };
}
function completedPanel(m) {
    let f = marketFigures([m]);
    return `<div class="panel done-panel"><div class="row"><h3 style="margin:0">Market completed ✓</h3><button class="alt small" onclick="reopenMarket('${m.id}')">Reopen</button></div><div class="muted" style="margin:6px 0 12px">Completed ${new Date(m.completedAt || Date.now()).toLocaleDateString()} · included in Reports</div><div class="grid keep2"><div><div class="muted">Sales</div><div class="stat">${cash(f.revenue)}</div></div><div><div class="muted">Items sold</div><div class="stat">${f.qty}</div></div><div><div class="muted">${f.cardFees ? 'Booth, expenses + fees' : f.expenses.length ? 'Booth + expenses' : 'Booth cost'}</div><div class="stat">${cash(f.booth + f.other + f.cardFees)}</div></div><div><div class="muted">Profit</div><div class="stat ${f.profit < 0 ? 'bad' : 'good'}">${signedCash(f.profit)}</div></div></div></div>`;
}
function finishPanel(m) {
    let left = Object.values(m.items || {}).reduce((a, q) => a + num(q), 0);
    return finishPanelBody(m, left).replace(/<\/div>$/, statusTools() ? `<div class="divider"></div><div class="row" style="align-items:center"><span class="muted">Market not happening?</span><button class="alt small" onclick="cancelMarket('${m.id}')">Market cancelled</button></div></div>` : '</div>');
}
function finishPanelBody(m, left) {
    return `<div class="panel"><h3>Finished with this market?</h3><p class="muted">Marking it completed adds its sales, booth cost and expenses to your Reports${left ? ` and puts the ${left} unsold item${left > 1 ? 's' : ''} back into your available stock for other markets` : ''}.</p><button class="aqua" onclick="completeMarket('${m.id}')">${ic('check', 18)} Mark market as completed</button></div>`;
}
async function completeMarket(mid) {
    let m = data.markets.find(x => x.id === mid);
    if (!m)
        return;
    let left = Object.values(m.items || {}).reduce((a, q) => a + num(q), 0);
    if (!await appConfirm(`Mark ${m.name} as completed?\n\nIts sales, booth cost and expenses will be added to Reports.${left ? `\n${left} unsold item${left > 1 ? 's' : ''} will go back to your available stock.` : ''}`))
        return;
    m.completed = true;
    m.completedAt = new Date().toISOString();
    m.packedAtCompletion = { ...(m.items || {}) };
    m.items = {};
    marketSaleMode = false;
    marketSaleDraft = {};
    save();
    render();
    scrollTo(0, 0);
    toast(`${m.name} completed and added to Reports.`);
}
async function reopenMarket(mid) {
    let m = data.markets.find(x => x.id === mid);
    if (!m)
        return;
    if (!await appConfirm(isGone(m) ? `Reopen ${m.name}?\n\nIt goes back to your ${m.status === 'declined' ? 'Applied' : 'upcoming'} markets and is left out of Reports until you complete it.` : `Reopen ${m.name}?\n\nIt will be left out of Reports until you complete it again.`))
        return;
    m.completed = false;
    delete m.completedAt;
    if (m.status === 'declined')
        m.status = 'applied';
    else if (m.status === 'cancelled')
        delete m.status;
    delete m.feeRefunded;
    delete m.reason;
    delete m.closedAt;
    m.items ||= {};
    let back = 0;
    for (let [pid, q] of Object.entries(m.packedAtCompletion || {})) {
        let n = Math.min(num(q), availableFor(pid));
        if (n > 0) {
            m.items[pid] = num(m.items[pid]) + n;
            back += n;
        }
    }
    delete m.packedAtCompletion;
    save();
    render();
    toast(back ? `Market reopened. ${back} item${back > 1 ? 's' : ''} packed again.` : 'Market reopened.');
}
function marketForm() {
    return `${backBtn()}<div class="panel" style="margin-top:12px"><h2>New market</h2><label>Market name</label><input id="marketName" placeholder="Fall Craft Fair">${statusTools() ? `<label id="statLbl">Status</label><div class="statseg" role="radiogroup" aria-labelledby="statLbl"><button type="button" class="segopt" role="radio" aria-checked="false" data-st="planning" onclick="pickMarketStatus(this)"><b>Planning</b><span class="muted">Not applied yet</span></button><button type="button" class="segopt" role="radio" aria-checked="false" data-st="applied" onclick="pickMarketStatus(this)"><b>Applied</b><span class="muted">Waiting to hear</span></button><button type="button" class="segopt on" role="radio" aria-checked="true" data-st="" onclick="pickMarketStatus(this)"><b>Confirmed</b><span class="muted">I'm in</span></button></div><div id="hearByWrap" class="hidden"><label for="hearBy">Hear back by <span class="muted">(optional)</span></label><input id="hearBy" type="date"></div><div id="whenWrap" class="hidden"><label for="applyBy">Apply by <span class="muted">(optional)</span></label><input id="applyBy" type="date"><div class="hint">Shows on your calendar so you don’t miss it.</div><label for="whenNote">Date not set yet? <span class="muted">(optional)</span></label><input id="whenNote" maxlength="60" placeholder="e.g. Second week of July"><div class="hint">Add exact dates below when you know them.</div></div>` : ''}${addressField('marketLocation', '')}<label>Market / booth cost ($)</label><input id="marketCost" type="number" min="0" step="0.01" value="0"><h3 style="margin-top:20px">Market dates & times</h3><div id="marketDays">${marketDayRow()}</div><button class="alt small" onclick="addMarketDay()">+ Add another day</button><label>Packing goal ($) <span class="muted">(optional)</span></label><input id="marketTarget" type="number" min="0" step="1" value="0"><div class="hint">How much stock (at your selling prices) you want to bring.</div><div class="actions"><button onclick="saveMarket()">Save market</button><button type="button" class="alt" onclick="goBack()">Cancel</button></div></div>`;
}
function readMarketDays() {
    return [...document.querySelectorAll('.market-day')].map(e => ({ date: e.querySelector('.dayDate').value, start: e.querySelector('.dayStart').value, end: e.querySelector('.dayEnd').value })).filter(d => d.date);
}
function addressField(fid, value) {
    return `<label>Location / address</label><div class="addr"><input id="${fid}" autocomplete="off" placeholder="Start typing a venue or address" value="${esc(value)}" oninput="addressInput(this)" onblur="setTimeout(()=>hideAddr('${fid}'),250)"><div class="addr-list hidden" id="${fid}List"></div></div><div class="hint">If you allow location, it’s used only to show nearby places first. It isn’t stored.</div>`;
}
let addrTimer = null, addrSeq = 0, geoBiasPromise = null;
function getGeoBias() {
    if (!geoBiasPromise)
        geoBiasPromise = new Promise(res => {
            if (!navigator.geolocation)
                return res(null);
            navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude.toFixed(3), lon: p.coords.longitude.toFixed(3) }), () => res(null), { timeout: 8000, maximumAge: 864e5, enableHighAccuracy: false });
        });
    return geoBiasPromise;
}
function addressInput(el) {
    clearTimeout(addrTimer);
    let q = el.value.trim();
    if (q.length < 3)
        return hideAddr(el.id);
    addrTimer = setTimeout(() => fetchAddr(el.id, q), 350);
}
function formatPlace(f) {
    let p = f.properties || {}, street = [p.housenumber, p.street].filter(Boolean).join(' '), city = p.city || p.town || p.village || p.district || p.county;
    let parts = [p.name && p.name !== street ? p.name : '', street, city, p.state, p.postcode].filter(Boolean);
    return [...new Set(parts)].join(', ');
}
async function fetchAddr(fid, q) {
    let seq = ++addrSeq;
    let bias = await getGeoBias();
    if (seq !== addrSeq)
        return;
    let u = 'https://photon.komoot.io/api/?limit=6&lang=en&q=' + encodeURIComponent(q) + (bias ? `&lat=${bias.lat}&lon=${bias.lon}` : '');
    try {
        let r = await fetch(u);
        if (!r.ok)
            throw new Error(r.status);
        let j = await r.json();
        if (seq !== addrSeq)
            return;
        let items = [...new Set((j.features || []).map(formatPlace).filter(Boolean))].slice(0, 5), list = $(fid + 'List');
        if (!list)
            return;
        if (!items.length)
            return hideAddr(fid);
        list.innerHTML = items.map(t => `<button type="button" onmousedown="event.preventDefault()" onclick="pickAddr('${fid}',this.textContent)">${esc(t)}</button>`).join('') + '<div class="addr-credit">Suggestions from OpenStreetMap</div>';
        list.classList.remove('hidden');
    }
    catch (e) {
        hideAddr(fid);
    }
}
function pickAddr(fid, text) {
    let e = $(fid);
    if (e)
        e.value = text;
    hideAddr(fid);
}
function hideAddr(fid) {
    $(fid + 'List')?.classList.add('hidden');
}
function saveMarket() {
    if (!$('marketName'))
        return; // a second tap after the form already closed
    let name = $('marketName').value.trim(), target = Number($('marketTarget').value), cost = Number($('marketCost').value);
    if (!name)
        return appAlert('Enter a market name.');
    if (!Number.isFinite(cost) || cost < 0)
        return appAlert('Enter a valid market cost.');
    if (!Number.isFinite(target) || target < 0)
        return appAlert('Enter a valid packing goal, or leave it empty.');
    let days = readMarketDays(), mid = id();
    let m = { id: mid, name, location: $('marketLocation').value.trim(), cost, days, date: days[0]?.date || '', target, items: {} };
    let pick = document.querySelector('.segopt.on')?.dataset.st;
    if (pick === 'planning') {
        m.status = 'planning';
        if ($('whenNote')?.value.trim())
            m.whenNote = $('whenNote').value.trim();
        if ($('applyBy')?.value)
            m.applyBy = $('applyBy').value;
    }
    if (pick === 'applied') {
        m.status = 'applied';
        m.appliedAt = localToday();
        if ($('hearBy')?.value)
            m.hearBy = $('hearBy').value;
    }
    data.markets.push(m);
    save();
    openMarket(mid, true);
    toast('Market created.');
}
let marketAddOpen = false, marketAddSearch = '', marketAddQty = {};
function formatMarketDay(d) {
    if (!d.date)
        return '';
    let date = new Date(d.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    const t = v => v ? new Date('2000-01-01T' + v).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
    return date + (d.start || d.end ? ' · ' + (t(d.start) || 'Time TBD') + ' – ' + (t(d.end) || 'Time TBD') : ' · Times not set');
}
function marketDetail() {
    let m = data.markets.find(x => x.id === marketSelected);
    if (!m)
        return '<p>Market not found.</p>';
    m.items ||= {};
    let allocated = Object.entries(m.items).reduce((a, [pid, q]) => a + num(q) * num(product(pid)?.price), 0), allValue = data.products.reduce((a, p) => a + num(p.stock) * num(p.price), 0), sold = data.sales.filter(s => s.marketId === m.id).reduce((a, s) => a + lineRev(s), 0);
    let days = m.days?.length ? m.days : (m.date ? [{ date: m.date, start: '', end: '' }] : []);
    let draftCount = Object.values(marketSaleDraft).reduce((a, q) => a + q, 0), draftValue = Object.entries(marketSaleDraft).reduce((a, [pid, q]) => a + q * num(product(pid)?.price), 0);
    return `${backBtn()}${isApplied(m) ? appliedPanel(m) : isPlanning(m) ? planningPanel(m) : ''}<div class="panel mkthead ${mktFold ? 'mktfolded' : ''}" style="margin-top:12px"><div class="row" style="align-items:flex-start"><h2>${esc(m.name)}</h2><button class="alt" onclick="go('marketInfo')">Details</button></div>${mktFold ? `<div class="muted mktsum">${esc([days[0] ? formatMarketDay(days[0]) + (days.length > 1 ? ` +${days.length - 1} more` : '') : '', num(m.target) ? `Packed ${cash(allocated)} of ${cash(m.target)}` : `Packed ${cash(allocated)}`].filter(Boolean).join(' · '))}</div>` : ''}<button type="button" class="linkbtn foldbtn" aria-expanded="${!mktFold}" onclick="toggleMktFold()">${mktFold ? 'Show market details' : 'Hide market details'} ${ic('chevr', 15)}</button><div class="mktdetails ${mktFold ? 'hidden' : ''}">${statusPill(m)}<div class="muted" style="margin:8px 0">${days.length ? days.map(d => `<div style="margin:4px 0">${ic('calendar', 14)} ${esc(formatMarketDay(d))}</div>`).join('') : ic('calendar', 14) + ' ' + (m.whenNote ? marketDateLine(m) : 'Dates and times not set')}</div>${todoLine(m)}<div class="row" style="align-items:center;justify-content:flex-start;gap:8px"><span>${ic('pin', 14)} ${esc(m.location || 'Address not set')}</span>${m.location ? `<button class="alt small" onclick="marketDirectionsSaved()">Directions ↗</button>` : ''}</div>${m.completed ? '' : `<label>Packing goal ($) <span class="muted">(optional)</span></label><input id="targetEdit" type="number" min="0" step="1" value="${num(m.target)}" onchange="setMarketTarget(this.value)">${num(m.target) ? `<div class="row" style="font-size:13px;font-weight:700;margin:12px 0 6px"><span>Packed ${cash(allocated)} of ${cash(m.target)}</span><span>${Math.min(100, Math.round(allocated / num(m.target) * 100))}%</span></div><div class="bar"><div style="width:${Math.min(100, Math.round(allocated / num(m.target) * 100))}%"></div></div>` : ''}<div class="grid keep2" style="margin-top:12px"><div><div class="muted">Assigned to this market</div><div class="stat">${cash(allocated)}</div></div><div><div class="muted">Left to reach goal</div><div class="stat">${cash(Math.max(0, num(m.target) - allocated))}</div></div><div><div class="muted">All finished stock value</div><div class="stat">${cash(allValue)}</div></div><div><div class="muted">Sales at this market</div><div class="stat">${cash(sold)}</div></div></div><p class="hint">Market inventory is reserved for planning. Sales reduce stock only after you tap Complete sale.</p>`}</div></div>${mktFold ? '' : salesLinkPanel(m) + marketCostsPanel(m)}${isGone(m) ? gonePanel(m) : m.completed ? completedPanel(m) : `<div class="panel"><div class="actions" style="margin-top:0"><button onclick="showMarketAdd()">${marketAddOpen ? 'Close' : '+ Add inventory'}</button><button class="alt" onclick="includeAllInventory()">Include all available</button></div><div id="marketAdd" class="${marketAddOpen ? '' : 'hidden'}"><div class="addbar"><span id="addCount" class="muted" aria-live="polite">${addCountText()}</span><button onclick="addSelectedToMarket()">Add all selected</button></div><label for="marketSearch">Find a product</label><input id="marketSearch" placeholder="Search products" value="${esc(marketAddSearch)}" oninput="marketAddSearch=this.value;$('pickList').innerHTML=marketPickRows()"><div class="picklist addlist" id="pickList">${marketPickRows()}</div></div></div>`}<div class="panel"><div class="row"><h3>Market inventory</h3>${m.completed || isApplied(m) ? '' : `<button class="${marketSaleMode ? 'danger' : 'aqua'} small" onclick="toggleMarketSale()">${marketSaleMode ? 'Cancel sale' : 'Start a sale'}</button>`}</div>${marketSaleMode ? `<p class="hint">Tap + next to each product sold (− to undo). Nothing is deducted until you complete the sale.</p>` : ''}${mktSearchBox(m)}<div id="mktItems">${marketItemRows(m)}</div>${marketSaleMode ? salePanel() : ''}</div>${m.completed || isApplied(m) ? '' : finishPanel(m)}`;
}
function marketDirectionsSaved() {
    let m = data.markets.find(x => x.id === marketSelected);
    if (!m?.location)
        return;
    window.open('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(m.location), '_blank', 'noopener');
}
function adjustMarketSale(pid, delta) {
    let m = data.markets.find(x => x.id === marketSelected), limit = Math.min(num(m.items?.[pid]), num(product(pid)?.stock)), next = (marketSaleDraft[pid] || 0) + delta;
    if (next < 0 || next > limit)
        return;
    if (next)
        marketSaleDraft[pid] = next;
    else
        delete marketSaleDraft[pid];
    render();
}
function marketInfo() {
    let m = data.markets.find(x => x.id === marketSelected);
    if (!m)
        return '<p>Market not found.</p>';
    let days = m.days?.length ? m.days : [{ date: m.date || '', start: '', end: '' }];
    return `${backBtn()}<div class="panel"><h2>Market details</h2><label>Market name</label><input id="infoName" value="${esc(m.name)}">${statusTools() && !m.completed ? marketStatusEditor(m) : ''}${m.completed ? '' : marketCalFields(m)}${addressField('infoLocation', m.location || '')}<div class="actions"><button class="alt small" onclick="marketDirections()">${ic('pin', 14)} Directions (choose maps app)</button></div><label>Market cost ($)</label><input id="infoCost" type="number" min="0" step="0.01" value="${num(m.cost)}"><h3 style="margin-top:20px">Market dates & times</h3><div id="marketDays">${days.map(d => marketDayRow(d)).join('')}</div><button class="alt small" onclick="addMarketDay()">+ Add another day</button><div class="actions"><button onclick="saveMarketInfo()">Save details</button></div></div>${statusTools() && !m.completed ? `<div class="panel"><h3>${isApplied(m) ? "Didn't get in?" : 'Cancelled or not happening?'}</h3><p class="muted" style="margin-top:0">If it moved, change the dates above. ${isApplied(m) ? "If you didn't get in, mark it as not accepted to keep a record of applying." : 'If it was cancelled, mark it as cancelled to keep a record (and the booth fee, if you lost it).'} Packed items go back to your stock. Delete it only if you don't want it in your records at all.</p><div class="actions">${isApplied(m) ? `<button class="alt" onclick="declineMarket('${m.id}')">Didn't get in</button>` : `<button class="alt" onclick="cancelMarket('${m.id}')">Market cancelled</button>`}<button class="danger" onclick="deleteMarket()">Delete market</button></div></div>` : `<div class="panel"><h3>Cancelled or not happening?</h3><p class="muted" style="margin-top:0">If it moved, change the dates above. If it's not happening, delete it. Packed items go back to your stock, and any sales stay in Reports.</p><div class="actions"><button class="danger" onclick="deleteMarket()">Delete market</button></div></div>`}`;
}
function marketDayRow(d = {}) {
    return `<div class="entry market-day"><label>Date</label><input type="date" class="dayDate" value="${esc(d.date || '')}"><div class="two"><div><label>Start time</label><input type="time" class="dayStart" value="${esc(d.start || '')}"></div><div><label>End time</label><input type="time" class="dayEnd" value="${esc(d.end || '')}"></div></div><button class="danger small" onclick="this.closest('.market-day').remove()">Remove day</button></div>`;
}
// A new day starts on the day after the last one entered, with the same times (so a 3-day market doesn't jump back to this month)
function addMarketDay() {
    let rows = [...document.querySelectorAll('#marketDays .market-day')], last = rows[rows.length - 1], d = {};
    if (last) {
        let date = last.querySelector('.dayDate').value;
        if (date) {
            let n = new Date(date + 'T12:00:00');
            n.setDate(n.getDate() + 1);
            d.date = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
        }
        d.start = last.querySelector('.dayStart').value;
        d.end = last.querySelector('.dayEnd').value;
    }
    $('marketDays').insertAdjacentHTML('beforeend', marketDayRow(d));
}
function saveMarketInfo() {
    if (!$('infoName'))
        return;
    let m = data.markets.find(x => x.id === marketSelected), name = $('infoName').value.trim(), cost = Number($('infoCost').value);
    if (!name || !Number.isFinite(cost) || cost < 0)
        return appAlert('Enter a market name and a valid cost.');
    let days = readMarketDays(), oldDate = m.days?.[0]?.date || m.date || '', newDate = days[0]?.date || '';
    if (!m.completed && oldDate && newDate && oldDate !== newDate) {
        m.movedFrom ||= oldDate;
        if (m.movedFrom === newDate)
            delete m.movedFrom;
    }
    for (let [f, k] of [['infoApplyBy', 'applyBy'], ['infoHearBy', 'hearBy']])
        if ($(f)) {
            if ($(f).value)
                m[k] = $(f).value;
            else
                delete m[k];
        }
    if ($('infoRemind')) {
        let r = readRemind('infoRemind');
        if (r === null)
            delete m.remindDays;
        else
            m.remindDays = r;
    }
    m.name = name;
    m.location = $('infoLocation').value.trim();
    m.cost = cost;
    m.days = days;
    m.date = days[0]?.date || '';
    save();
    goBack();
    toast('Market details saved.');
}
function marketDirections() {
    let location = $('infoLocation')?.value.trim();
    if (!location)
        return appAlert('Enter a market address first.');
    window.open('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(location), '_blank', 'noopener');
}
function setMarketTarget(value) {
    let n = Number(value);
    if (!Number.isFinite(n) || n < 0)
        return appAlert('Enter a valid packing goal, or leave it empty.');
    data.markets.find(m => m.id === marketSelected).target = n;
    save();
    render();
}
function showMarketAdd() {
    marketAddOpen = !marketAddOpen;
    render();
}
function availableFor(pid) {
    // Applied markets don't hold stock, except the one you're packing for right now
    let alloc = data.markets.filter(m => !isPending(m) || m.id === marketSelected).reduce((a, m) => a + num(m.items?.[pid]), 0) + atStores(pid);
    return Math.max(0, num(product(pid)?.stock) - alloc);
}
// Add inventory: pick amounts for any number of products, then add them all at once.
function marketPickRows() {
    let q = marketAddSearch.toLowerCase().trim(), list = data.products.filter(p => !q || [p.name, p.variation].some(x => String(x || '').toLowerCase().includes(q)));
    return list.map(p => {
        let av = availableFor(p.id), n = Math.min(marketAddQty[p.id] || 0, av);
        return `<div class="addrow ${n ? 'on' : ''}">${thumb(p.photo || '', 'width:40px;height:40px;flex-shrink:0;border-radius:12px')}<div class="grow"><b>${esc(p.name)}</b><div class="muted">${p.variation ? esc(p.variation) + ' · ' : ''}${av} available</div></div><button type="button" class="alt small" aria-label="One less ${esc(p.name)}" ${n ? '' : 'disabled'} onclick="stepAddQty('${p.id}',-1)">−</button><b class="addqty">${n}</b><button type="button" class="alt small" aria-label="One more ${esc(p.name)}" ${n < av ? '' : 'disabled'} onclick="stepAddQty('${p.id}',1)">+</button><button type="button" class="alt small" ${av && n < av ? '' : 'disabled'} onclick="setAddQty('${p.id}',availableFor('${p.id}'))">All</button></div>`;
    }).join('') || '<p class="muted">No matching products.</p>';
}
function addCountText() {
    let n = Object.values(marketAddQty).reduce((a, q) => a + q, 0), k = Object.values(marketAddQty).filter(q => q > 0).length;
    return n ? `<b>${n}</b> item${n > 1 ? 's' : ''} selected · ${k} product${k > 1 ? 's' : ''}` : 'Nothing selected yet';
}
function setAddQty(pid, q) {
    q = Math.max(0, Math.min(Math.floor(q), availableFor(pid)));
    if (q)
        marketAddQty[pid] = q;
    else
        delete marketAddQty[pid];
    $('pickList').innerHTML = marketPickRows();
    $('addCount').innerHTML = addCountText();
}
function stepAddQty(pid, d) {
    setAddQty(pid, (marketAddQty[pid] || 0) + d);
}
function addSelectedToMarket() {
    let m = data.markets.find(x => x.id === marketSelected), adds = Object.entries(marketAddQty).map(([pid, q]) => [product(pid), Math.min(q, availableFor(pid))]).filter(([p, q]) => p && q > 0);
    if (!adds.length)
        return appAlert('Tap + or All next to the products you want to bring.');
    m.items ||= {};
    for (let [p, q] of adds)
        m.items[p.id] = num(m.items[p.id]) + q;
    let n = adds.reduce((a, [, q]) => a + q, 0);
    marketAddQty = {};
    marketAddSearch = '';
    marketAddOpen = false;
    save();
    render();
    toast(`${n} item${n > 1 ? 's' : ''} added to ${m.name}.`);
}
async function includeAllInventory() {
    let m = data.markets.find(x => x.id === marketSelected);
    let adds = data.products.map(p => [p, availableFor(p.id)]).filter(([p, a]) => a > 0);
    if (!adds.length)
        return appAlert('All finished inventory is already assigned to markets.');
    let count = adds.reduce((a, [p, q]) => a + q, 0), value = adds.reduce((a, [p, q]) => a + q * num(p.price), 0);
    if (!await appConfirm(`Add all available inventory to this market?\n\n${count} item(s) across ${adds.length} product(s), worth ${cash(value)}.`))
        return;
    m.items ||= {};
    for (let [p, q] of adds)
        m.items[p.id] = num(m.items[p.id]) + q;
    save();
    render();
    toast(`${count} item(s) added to ${m.name}.`);
}
function changeMarketItem(pid, delta) {
    let m = data.markets.find(x => x.id === marketSelected);
    if (delta > 0) {
        let allocated = data.markets.reduce((a, market) => a + num(market.items?.[pid]), 0);
        if (allocated >= num(product(pid)?.stock))
            return appAlert('No additional unassigned stock available.');
    }
    m.items[pid] = Math.max(0, num(m.items[pid]) + delta);
    if (!m.items[pid])
        delete m.items[pid];
    save();
    render();
}
function marketTime(m) {
    let d = m.days?.[0]?.date || m.date;
    if (d)
        return new Date(d + 'T12:00:00').getTime();
    if (m.completedAt)
        return new Date(m.completedAt).getTime();
    let t = data.sales.filter(x => x.marketId === m.id).map(x => new Date(x.date).getTime());
    return t.length ? Math.min(...t) : null;
}
function completedBetween(start, end) {
    return data.markets.filter(m => {
        if (!m.completed || skipInReports(m))
            return false;
        let t = marketTime(m);
        return t !== null && t >= start && t < end;
    });
}
function trimAllocations(pid) {
    let p = product(pid);
    if (!p)
        return;
    let open = data.markets.filter(m => !m.completed && !isPending(m) && num(m.items?.[pid]) > 0), over = open.reduce((a, m) => a + num(m.items[pid]), 0) - num(p.stock);
    if (over <= 0)
        return;
    open.sort((a, b) => (marketTime(b) || 0) - (marketTime(a) || 0));
    for (let m of open) {
        if (over <= 0)
            break;
        let take = Math.min(over, num(m.items[pid]));
        m.items[pid] -= take;
        over -= take;
        if (!m.items[pid])
            delete m.items[pid];
    }
}
// ---- Delete a market ----
async function deleteMarket() {
    let m = data.markets.find(x => x.id === marketSelected);
    if (!m)
        return;
    let packed = Object.values(m.items || {}).reduce((a, q) => a + num(q), 0), sales = data.sales.filter(s => s.marketId === m.id), amt = sales.reduce((a, s) => a + lineRev(s), 0), n = new Set(sales.map(s => s.orderId || s.id)).size;
    let msg = (m.completed ? '' : packed ? `The ${packed} item${packed === 1 ? '' : 's'} packed for it go back to your available stock.` : 'Nothing is packed for it yet.') + (n ? `\n\nIt has ${n} sale${n === 1 ? '' : 's'} (${cash(amt)}) recorded. They'll stay in Reports as sales with no market, so your sales totals don't change.` : '') + (m.completed && num(m.cost) > 0 ? `\n\nIts booth cost (${cash(m.cost)}) will no longer be taken off your profit in Reports.` : '') + '\n\nThis can’t be undone.';
    if (!await appDialog({ title: `Delete ${m.name}?`, message: msg.trim(), ok: 'Delete market', cancel: 'Cancel', danger: true }))
        return;
    for (let s of sales) {
        s.marketId = null;
        s.fromMarket = m.name;
    }
    for (let o of data.orders || [])
        if (o.marketId === m.id) {
            o.marketId = null;
            o.fromMarket = m.name;
        }
    for (let e of data.expenses || [])
        if (e.marketId === m.id) {
            e.marketId = null;
            e.fromMarket = m.name + ' (deleted)';
        }
    data.markets = data.markets.filter(x => x.id !== m.id);
    if (marketSaleMode && saleKind !== 'quick') {
        marketSaleMode = false;
        marketSaleDraft = {};
    }
    save();
    view('markets');
    toast(`${m.name} deleted.`);
}

// Market page: fold the details (dates, address, target, costs) away to get to the inventory and sales faster
let mktFold = lsGet('csMktFold', false);
function toggleMktFold() {
    mktFold = !mktFold;
    lsSet('csMktFold', mktFold);
    render();
}

// ---- Market status: Applied / Cancelled / Not accepted (app only for choosing; shown wherever the data is) ----
function statusPill(m) {
    if (m.status === 'cancelled')
        return '<span class="pill gone">Cancelled</span>';
    if (m.status === 'declined')
        return '<span class="pill gone">Not accepted</span>';
    if (m.completed)
        return '<span class="pill ok">Completed ✓</span>';
    if (isApplied(m))
        return '<span class="pill pend">Applied</span>';
    if (isPlanning(m))
        return '<span class="pill plan">Planning</span>';
    return '';
}
function marketStatusLines(m) {
    let out = '';
    if (m.movedFrom && !m.completed)
        out += `<div><span class="moved">${ic('calendar', 13)} Moved from ${esc(shortDate(m.movedFrom))}</span></div>`;
    if (m.status === 'cancelled')
        out += `<div class="gonenote">${m.feeRefunded ? 'Booth fee refunded' : num(m.cost) ? `Booth fee not refunded · ${cash(m.cost)} kept as an expense` : 'Cancelled'}</div>`;
    if (m.status === 'declined')
        out += `<div class="gonenote">${m.appliedAt ? `Applied ${esc(shortDate(m.appliedAt))} · ` : ''}didn't get in</div>`;
    if (m.reason && isGone(m))
        out += `<div class="reason">“${esc(m.reason)}”</div>`;
    return out;
}
function pickMarketStatus(b) {
    b.parentNode.querySelectorAll('.segopt').forEach(x => {
        x.classList.toggle('on', x === b);
        x.setAttribute('aria-checked', String(x === b));
    });
    $('hearByWrap')?.classList.toggle('hidden', b.dataset.st !== 'applied');
    $('whenWrap')?.classList.toggle('hidden', b.dataset.st !== 'planning');
}
function appliedPanel(m) {
    let bits = [m.appliedAt ? `Applied ${shortDate(m.appliedAt)}` : '', m.hearBy ? `hear back by ${shortDate(m.hearBy)}` : ''].filter(Boolean).join(' · ');
    return `<div class="panel pendpanel" style="margin-top:12px"><h3 style="margin:0 0 4px">Waiting to hear back</h3><div class="pendtxt">${esc(bits ? bits + '. ' : '')}The booth cost isn't counted in Reports, and anything you pack stays available for other markets, until you're confirmed.</div><div class="actions"><button class="aqua" onclick="confirmMarket('${m.id}')">${ic('check', 18)} I got in</button><button class="danger" onclick="declineMarket('${m.id}')">Didn't get in</button></div><button class="linkbtn" style="margin-top:8px" onclick="setMarketStep('${m.id}','planning')">Haven't applied yet? Move back to Planning</button></div>`;
}
function planningPanel(m) {
    return `<div class="panel planpanel" style="margin-top:12px"><h3 style="margin:0 0 4px">Planning to apply</h3><div class="plantxt">${m.applyBy ? esc(`Apply by ${shortDate(m.applyBy)}. `) : ''}${m.whenNote ? esc('Usually ' + m.whenNote + '. ') : ''}Not counted in Reports, and nothing you pack holds stock yet.</div><div class="actions"><button onclick="appliedToMarket('${m.id}')">${ic('check', 18)} I applied</button></div></div>`;
}
// Market details: change the step either way (fixes a wrong tap). Saves straight away.
function marketStatusEditor(m) {
    let cur = isPlanning(m) ? 'planning' : isApplied(m) ? 'applied' : 'confirmed';
    const opt = (k, t, sub) => `<button type="button" class="segopt ${cur === k ? 'on' : ''}" role="radio" aria-checked="${cur === k}" onclick="setMarketStep('${m.id}','${k}')"><b>${t}</b><span class="muted">${sub}</span></button>`;
    return `<label id="stepLbl">Status</label><div class="statseg" role="radiogroup" aria-labelledby="stepLbl">${opt('planning', 'Planning', 'Not applied yet')}${opt('applied', 'Applied', 'Waiting to hear')}${opt('confirmed', 'Confirmed', "I'm in")}</div>`;
}
function setMarketStep(mid, k) {
    let m = data.markets.find(x => x.id === mid);
    if (!m || m.completed)
        return;
    let cur = isPlanning(m) ? 'planning' : isApplied(m) ? 'applied' : 'confirmed';
    if (cur === k)
        return;
    if (k === 'confirmed')
        return confirmMarket(mid);
    let snap = undoSnapshot();
    if (k === 'planning')
        m.status = 'planning';
    else {
        m.status = 'applied';
        m.appliedAt ||= localToday();
    }
    save();
    render();
    offerUndo(snap, `${m.name} moved to ${k === 'planning' ? 'Planning' : 'Applied'}.`);
}
function appliedToMarket(mid) {
    let m = data.markets.find(x => x.id === mid);
    if (!m)
        return;
    let snap = undoSnapshot();
    m.status = 'applied';
    m.appliedAt ||= localToday();
    save();
    render();
    scrollTo(0, 0);
    offerUndo(snap, `${m.name} moved to Applied.`);
}
function gonePanel(m) {
    return `<div class="panel gonecard"><div class="row"><h3 style="margin:0">${m.status === 'cancelled' ? 'Market cancelled' : 'Not accepted'}</h3><button class="alt small" onclick="reopenMarket('${m.id}')">Reopen</button></div>${marketStatusLines(m)}<p class="muted" style="margin-bottom:0">${skipInReports(m) ? 'Left out of Reports.' : 'Only its booth cost is in Reports.'} Anything packed for it went back to your available stock.</p></div>`;
}
// A choice pop-up with an optional note box. Resolves to { v, note } (v null if closed).
function appChoiceNote(message, buttons, title, noteLabel, placeholder) {
    return new Promise(res => {
        dlgDone?.(false);
        let o = document.createElement('div');
        o.id = 'appDialog';
        o.className = 'modal dialog';
        o.innerHTML = `<div class="panel modal-card dialog-card" role="alertdialog" aria-modal="true" aria-describedby="dlgMsg"><h3>${esc(title)}</h3><p id="dlgMsg" class="dlg-msg">${esc(message.text)}</p><label for="dlgNote">${esc(noteLabel)} <span class="muted">(optional)</span></label><textarea id="dlgNote" rows="2" maxlength="300" placeholder="${esc(placeholder)}"></textarea>${message.ask ? `<p class="dlg-msg dlg-ask">${esc(message.ask)}</p>` : ''}<div class="actions dlg-stack">${buttons.map(([v, l, c]) => `<button class="${c || ''}" data-c="${esc(v)}">${esc(l)}</button>`).join('')}<button class="linkbtn" data-c="">Go back</button></div></div>`;
        const key = e => {
            if (e.key === 'Escape') {
                e.preventDefault();
                finish(null);
            }
        };
        const finish = v => {
            if (dlgDone !== finish)
                return;
            let note = $('dlgNote')?.value.trim() || '';
            dlgDone = null;
            document.removeEventListener('keydown', key, true);
            o.remove();
            res({ v: v || null, note });
        };
        dlgDone = finish;
        o.addEventListener('click', e => {
            let b = e.target.closest('button[data-c]');
            if (b)
                finish(b.dataset.c);
            else if (e.target === o)
                finish(null);
        });
        document.addEventListener('keydown', key, true);
        document.body.appendChild(o);
        setTimeout(() => $('dlgNote')?.focus(), 30);
    });
}
function closeMarket(m, status) {
    m.status = status;
    m.completed = true;
    m.closedAt = m.completedAt = new Date().toISOString();
    m.packedAtCompletion = { ...(m.items || {}) };
    m.items = {};
    delete m.movedFrom;
    marketSaleMode = false;
    marketSaleDraft = {};
}
async function cancelMarket(mid) {
    let m = data.markets.find(x => x.id === mid);
    if (!m)
        return;
    let left = Object.values(m.items || {}).reduce((a, q) => a + num(q), 0), fee = num(m.cost);
    let text = `${m.name} will move to Cancelled & not accepted. ${left ? `The ${left} item${left > 1 ? 's' : ''} packed for it go back to your available stock.` : 'Nothing is packed for it.'}`;
    let r = await appChoiceNote({ text, ask: fee ? `Did you get your ${cash(fee)} booth fee back?` : '' }, fee ? [['refund', 'Yes, it was refunded', 'aqua'], ['keep', 'No, keep it as an expense', 'alt']] : [['refund', 'Mark as cancelled', 'aqua']], 'Market cancelled?', 'Why was it cancelled?', 'e.g. Organizer cancelled due to weather');
    if (!r.v)
        return;
    if (screen === 'marketInfo')
        goBack();
    closeMarket(m, 'cancelled');
    m.feeRefunded = r.v === 'refund';
    if (r.note)
        m.reason = r.note;
    save();
    render();
    scrollTo(0, 0);
    toast(`${m.name} marked as cancelled.`);
}
async function declineMarket(mid) {
    let m = data.markets.find(x => x.id === mid);
    if (!m)
        return;
    let r = await appChoiceNote({ text: `${m.name} will move to Cancelled & not accepted, so you still have a record of applying. Anything packed for it goes back to your available stock.` }, [['decline', 'Mark as not accepted', 'danger']], "Didn't get in?", 'Note', 'e.g. Too many crochet vendors this year');
    if (!r.v)
        return;
    if (screen === 'marketInfo')
        goBack();
    closeMarket(m, 'declined');
    if (r.note)
        m.reason = r.note;
    save();
    render();
    scrollTo(0, 0);
    toast(`${m.name} moved to Not accepted.`);
}
function confirmMarket(mid) {
    let m = data.markets.find(x => x.id === mid);
    if (!m)
        return;
    let snap = undoSnapshot();
    // Its packed items now hold stock: trim any that other markets have taken in the meantime
    let cut = 0;
    for (let [pid, q] of Object.entries(m.items || {})) {
        let room = Math.max(0, num(product(pid)?.stock) - packedFor(pid));
        if (num(q) > room) {
            cut += num(q) - room;
            if (room)
                m.items[pid] = room;
            else
                delete m.items[pid];
        }
    }
    delete m.status;
    delete m.hearBy;
    m.confirmedAt = localToday();
    save();
    render();
    offerUndo(snap, cut ? `You're in! ${cut} packed item${cut > 1 ? 's were' : ' was'} taken off (other markets use that stock).` : `You're in! ${m.name} is now confirmed.`);
}

// ---- Market to-do: Things to make (products and how many, saved to the list and to Reminders) ----
let makePickQty = {}, makePickSearch = '';
function makeTodoSub(x) {
    let r = (data.reminders || []).find(y => y.id === x.makeRid);
    if (!r)
        return `<span class="muted block">${x.done ? 'All made' : 'Taken off your reminders'}</span>`;
    return `<span class="muted block">${num(r.made)} of ${num(r.target)} made · ${makeLeft(r)} left</span>`;
}
function marketMakeReminders(mid) {
    return (data.reminders || []).filter(r => r.kind === 'product' && r.marketId === mid && !r.done);
}
function openMakePick() {
    let m = curMarket();
    if (!m)
        return;
    makePickQty = {};
    marketMakeReminders(m.id).forEach(r => makePickQty[r.refId] = makeLeft(r));
    makePickSearch = '';
    go('makePick');
}
function makePick() {
    let m = curMarket();
    if (!m)
        return '<p>Market not found.</p>';
    let n = Object.keys(makePickQty).length;
    return `${backBtn()}<div class="panel" style="margin-top:12px"><h2 style="margin-bottom:2px">Things to make</h2><div class="muted">${esc(m.name)} · ${marketDateLine(m)}</div><p class="hint">Tap each product you want to make for this market, then set how many with − and +.</p><label for="makeSearch" class="sr-only">Search products</label><input id="makeSearch" placeholder="Search products" value="${esc(makePickSearch)}" oninput="makePickSearch=this.value;$('makeList').innerHTML=makePickRows()"></div><div id="makeList" class="prodlist makelist">${makePickRows()}</div><div class="makebar"><span class="muted" id="makeCount">${n ? `${n} product${n > 1 ? 's' : ''} picked` : 'Nothing picked yet'}</span><button onclick="saveMakePick()">Save to to-do list</button></div>`;
}
function makePickRows() {
    let f = makePickSearch.trim().toLowerCase(), list = sortProducts(data.products.slice()).filter(p => !f || `${p.name} ${p.variation || ''}`.toLowerCase().includes(f));
    return list.map(p => {
        let q = makePickQty[p.id], on = q !== undefined;
        return `<div class="prow mkpick ${on ? 'on' : ''}"><button class="prow-open" aria-pressed="${on}" onclick="toggleMakePick('${p.id}')">${p.photo ? thumb(p.photo, 'width:42px;height:42px;border-radius:10px;flex:none') : `<span class="mkph">${ic('products', 18)}</span>`}<span class="grow"><b>${esc(p.name)}</b>${p.variation ? `<span class="muted"> · ${esc(p.variation)}</span>` : ''}<span class="muted block">${num(p.stock)} in stock</span></span><span class="mkcheck" aria-hidden="true">${on ? ic('check', 16) : ''}</span></button>${on ? `<div class="prow-step"><button class="alt small" aria-label="One fewer ${esc(p.name)}" onclick="stepMakePick('${p.id}',-1)">−</button><b>${q}</b><button class="small" aria-label="One more ${esc(p.name)}" onclick="stepMakePick('${p.id}',1)">+</button></div>` : ''}</div>`;
    }).join('') || '<p class="muted" style="padding:0 4px">No products match.</p>';
}
function refreshMakePick() {
    $('makeList').innerHTML = makePickRows();
    let n = Object.keys(makePickQty).length;
    $('makeCount').textContent = n ? `${n} product${n > 1 ? 's' : ''} picked` : 'Nothing picked yet';
}
function toggleMakePick(pid) {
    if (makePickQty[pid] !== undefined)
        delete makePickQty[pid];
    else
        makePickQty[pid] = 1;
    refreshMakePick();
}
function stepMakePick(pid, d) {
    let q = num(makePickQty[pid]) + d;
    if (q < 1)
        delete makePickQty[pid];
    else
        makePickQty[pid] = q;
    refreshMakePick();
}
function saveMakePick() {
    let m = curMarket();
    if (!m)
        return;
    data.reminders ||= [];
    m.todos ||= [];
    let have = marketMakeReminders(m.id), added = 0, changed = 0, removed = 0;
    for (let r of have)
        if (makePickQty[r.refId] === undefined) {
            data.reminders = data.reminders.filter(x => x !== r);
            m.todos = m.todos.filter(x => x.makeRid !== r.id);
            removed++;
        }
    for (let [pid, q] of Object.entries(makePickQty)) {
        let p = product(pid), r = have.find(x => x.refId === pid);
        if (!p)
            continue;
        if (r) {
            if (makeLeft(r) !== q) {
                r.target = num(r.made) + q;
                changed++;
            }
            continue;
        }
        r = { id: id(), kind: 'product', refId: pid, target: q, made: 0, marketId: m.id, done: false, created: new Date().toISOString() };
        data.reminders.push(r);
        m.todos.push({ id: id(), text: `Make ${p.name}${p.variation ? ' — ' + p.variation : ''}`, done: false, makeRid: r.id });
        added++;
    }
    save();
    goBack();
    toast(added || changed || removed ? [added ? `${added} added` : '', changed ? `${changed} changed` : '', removed ? `${removed} removed` : ''].filter(Boolean).join(', ') + '. Also on your reminders.' : 'Nothing changed.');
}

// Market details: the date that goes on the calendar for this step, and its reminder
function marketCalFields(m) {
    let f = isPlanning(m) ? `<label for="infoApplyBy">Apply by <span class="muted">(optional)</span></label><input id="infoApplyBy" type="date" value="${esc(m.applyBy || '')}">` : isApplied(m) ? `<label for="infoHearBy">Hear back by <span class="muted">(optional)</span></label><input id="infoHearBy" type="date" value="${esc(m.hearBy || '')}">` : '';
    let from = isPlanning(m) ? 'the apply-by date' : isApplied(m) ? 'the hear-back date' : 'the first market day';
    return `${f}<label for="infoRemind">Calendar reminder</label>${remindSelect('infoRemind', m.remindDays)}<div class="hint">Counts back from ${from}, and pops up when you open the app.</div>`;
}
