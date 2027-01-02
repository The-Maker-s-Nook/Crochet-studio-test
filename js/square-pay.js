// Square card payments inside the app (Square Mobile Payments SDK): a Square Reader (tap or chip) or Tap to Pay on Android.
// Phone app only, and only when the SquareMobilePayments add-on is in the app (Android for now; iPhone comes next).
// Part of The Makers Nook app. Loads after stripe-pay.js.
//
// Each seller connects their own Square account once (Settings › Finances › Payments › Square › Connect Square).
// The server (supabase/functions/square) keeps the Square app secret and the seller's tokens, and hands this phone
// a token for the SDK. At checkout, Card becomes "Charge $X with Square": Square's own payment screen opens in the app,
// the customer taps or inserts their card, and the sale saves once the server confirms the payment with Square.
// The older way (opening the Square Point of Sale app) stays available as "Use the Square app instead".

const SQ_DEVICE = IS_APP && !!appPlugin('SquareMobilePayments');
let sqInfo = lsGet('csSquareInfo', null), sqLoading = false, sqBusy = false, sqErr = '', sqReaders = [], sqLocs = null;
const sqSdkOn = () => SQ_DEVICE && !!data.settings.squareEnabled && !data.settings.squarePos;
const SQ = () => appPlugin('SquareMobilePayments');

function squareApi(action, body = {}) {
    if (!signedIn())
        return Promise.reject(new Error('Sign in to your Makers Nook account first (Settings › Account). Square payments are linked to your account.'));
    return sbFetch('/functions/v1/square', { method: 'POST', body: { action, ...body } });
}
function sqMsg(e) {
    let m = String(e?.message || e || '');
    if (m === 'offline')
        return 'No internet connection. Square needs the internet to take a card payment.';
    return m || 'Something went wrong with Square.';
}
async function sqRefresh(quiet) {
    if (!signedIn())
        return null;
    sqLoading = true;
    try {
        sqInfo = await squareApi('status');
        lsSet('csSquareInfo', sqInfo);
        sqErr = '';
    }
    catch (e) {
        sqErr = sqMsg(e);
        if (!quiet)
            throw e;
    }
    finally {
        sqLoading = false;
    }
    return sqInfo;
}

// ---------- Getting the SDK ready on this phone ----------
let sqReady = null, sqListening = false;
async function sqPermissions() {
    let P = SQ(), s = await P.checkPermissions().catch(() => ({}));
    let need = ['location', 'bluetoothConnect', 'bluetoothScan', 'recordAudio', 'readPhoneState'].filter(k => s[k] && s[k] !== 'granted');
    if (need.length)
        s = await P.requestPermissions({ permissions: need }).catch(() => s);
    if (s.location && s.location !== 'granted')
        throw new Error('Square needs location access to take card payments (card networks require it). Allow location for The Makers Nook in your phone’s settings, then try again.');
}
// Authorizes the SDK with this seller's Square account (once per app start, or again if the token changed)
async function sqAuthorize() {
    let t = await squareApi('token');
    if (t.needLocation) {
        sqLocs = t.locations || [];
        throw Object.assign(new Error('location'), { needLocation: true });
    }
    let P = SQ(), key = t.locationId + ':' + String(t.accessToken).slice(-8);
    if (sqReady === key && (await P.isAuthorized().catch(() => ({}))).authorized)
        return t;
    await P.initialize({ locationId: t.locationId });
    if ((await P.isAuthorized().catch(() => ({}))).authorized)
        await P.deauthorize().catch(() => { });
    await P.authorize({ accessToken: t.accessToken });
    sqReady = key;
    sqListen();
    return t;
}
function sqListen() {
    if (sqListening)
        return;
    sqListening = true;
    let P = SQ();
    P.addListener('readerWasAdded', () => sqLoadReaders());
    P.addListener('readerWasRemoved', () => sqLoadReaders());
    P.addListener('readerDidChange', () => sqLoadReaders());
    P.addListener('readerPairingDidSucceed', () => { flash('Square Reader paired.'); sqLoadReaders(); });
    P.addListener('readerPairingDidFail', e => appAlert(`The reader didn’t pair${e?.message ? ': ' + e.message : ''}. Hold the button on the reader until the lights flash, then try again.`, 'Square Reader'));
    P.addListener('paymentDidFinish', e => sqPayDone?.({ ok: true, payment: e?.payment }));
    P.addListener('paymentDidFail', e => sqPayDone?.({ ok: false, code: e?.code, message: e?.message }));
    P.addListener('paymentDidCancel', () => sqPayDone?.({ ok: false, cancelled: true }));
}
async function sqLoadReaders() {
    try {
        sqReaders = (await SQ().getReaders()).readers || [];
    }
    catch {
        sqReaders = [];
    }
    if (screen === 'settingsPayments')
        render();
}

// ---------- Settings › Finances › Payments ----------
function sqReaderLine(r) {
    let name = r.model === 'TAP_TO_PAY' || r.connectionType === 'EMBEDDED' ? 'Tap to Pay on this phone' : r.model === 'CONTACTLESS_AND_CHIP' ? 'Square Reader (tap and chip)' : r.model === 'STAND' ? 'Square Stand' : r.model === 'MAGSTRIPE' ? 'Square Reader (swipe)' : 'Square Reader';
    let st = r.status === 'READY' ? '<span class="pill ok">Ready</span>' : r.status === 'CONNECTING_TO_SQUARE' || r.status === 'CONNECTING_TO_DEVICE' ? '<span class="pill">Connecting…</span>' : r.status === 'FAULTY' ? '<span class="pill">Needs attention</span>' : '<span class="pill">Not ready</span>';
    return `<div class="row" style="margin-top:8px"><span>${ic('card', 16)} ${name}${r.batteryLevel != null ? ` <span class="muted">· ${Math.round(r.batteryLevel)}% battery</span>` : ''}</span>${st}</div>`;
}
function squareSdkPanel() {
    if (!signedIn())
        return `<div class="panel"><h3>Square</h3><p class="hint">Square payments are linked to your Makers Nook account, so sign in first.</p><button onclick="go('settingsAccount')">Sign in</button></div>`;
    let i = sqInfo;
    if (!i && !sqLoading && !sqErr)
        sqRefresh(true).then(render);
    if (!i)
        return `<div class="panel"><h3>Square</h3><p class="muted">${sqErr ? esc(sqErr) : 'Checking your Square setup…'}</p>${sqErr ? `<button class="alt" onclick="sqErr='';sqRefresh(true).then(render);render()">Try again</button>` : ''}</div>`;
    let fee = i.paid ? '<b>Pro:</b> no app fee. You pay only Square’s normal card fee.' : !i.feePct ? '<b>No app fee while testing.</b> You pay only Square’s normal card fee. (At launch, Free-plan card sales have a small app fee; Pro has none.)' : `<b>Free plan:</b> a ${i.feePct}% app fee comes out of each card sale, as well as Square’s normal card fee. Pro has no app fee.`;
    if (!i.connected)
        return `<div class="panel"><div class="row"><h3 style="margin:0">Square</h3><span class="pill">Not connected</span></div><p class="hint">Connect the Square account you already use. Square opens in your browser: sign in and tap Allow. Your money goes straight to your Square account, the same as always.</p><button onclick="squareConnect()">${ic('card', 18)} Connect Square</button><p class="hint" style="margin-top:10px">${fee}</p></div>`;
    let readers = sqReaders.length ? sqReaders.map(sqReaderLine).join('') : '<p class="muted" style="margin:8px 0 0">No reader paired yet. Android phones with Tap to Pay show up here on their own.</p>';
    return `<div class="panel"><div class="row"><h3 style="margin:0">Square</h3><span class="pill ok">Connected</span></div><div class="row" style="margin-top:8px"><span class="muted">Location</span><span>${esc(i.locationName || 'Picked at your first sale')}</span></div><div class="linkrow"><button class="linkbtn" onclick="squarePickLocation()">Change location</button></div><h3 style="margin:16px 0 0">Card readers</h3>${readers}<div class="actions"><button class="alt" onclick="squarePair()">+ Pair a Square Reader</button><button class="alt" onclick="squareReadersCheck()">${ic('sync', 16)} Check readers</button></div><p class="hint">Square Reader (tap and chip): press and hold its button until the lights flash, then tap Pair. Keep Bluetooth and location on.</p><button class="alt" style="margin-top:6px" onclick="squareTest()">${ic('card', 18)} Test with $1.00</button><p class="hint" style="margin-top:10px">${fee}</p><p class="hint">Refunds: open the sale and tap <b>Refund</b>, or refund it in your Square Dashboard. Deleting a sale in the app doesn’t refund the card.</p><div class="linkrow"><button class="linkbtn" onclick="squareDisconnect()">Disconnect Square</button></div></div>`;
}
function squareModeLink() {
    return `<div class="panel muted">${data.settings.squarePos ? 'Card opens the Square Point of Sale app. <button class="linkbtn" style="min-height:0;padding:0" onclick="data.settings.squarePos=false;save();render()">Take Square payments inside the app instead</button>' : 'Prefer the Square app? <button class="linkbtn" style="min-height:0;padding:0" onclick="data.settings.squarePos=true;save();render()">Open the Square Point of Sale app instead</button>'}</div>`;
}
if (SQ_DEVICE) {
    const providerPickerSq = providerPicker;
    providerPicker = function () {
        let h = providerPickerSq();
        return data.settings.squarePos ? h : h.replace('<b>Square</b><span>Square app</span>', '<b>Square</b><span>Reader or tap</span>').replace('Card opens the Square Point of Sale app with the total ready.', 'Card opens Square’s payment screen in the app: the customer taps or inserts their card on your Square Reader, or taps on this phone.');
    };
    const settingsPaymentsSq = settingsPayments;
    settingsPayments = function () {
        if (!data.settings.squareEnabled || stripeChosen())
            return settingsPaymentsSq();
        if (data.settings.squarePos)
            return settingsPaymentsSq().replace(/(<div class="panel"><div class="eyebrow">Take card payments with<\/div>[\s\S]*?<\/p><\/div>)/, '$1' + squareModeLink());
        if (signedIn() && sqInfo?.connected && !sqReaders.length)
            setTimeout(() => sqAuthorize().then(sqLoadReaders).catch(() => { }), 0);
        return `${backBtn()}<h2 style="margin-top:12px">Payments</h2>${providerPicker()}${squareSdkPanel()}${squareModeLink()}<div class="panel muted">Cash, card on your own reader and e-transfer can always be recorded at checkout.</div>${etransferPanel()}`;
    };
}
async function squareConnect() {
    try {
        flash('Opening Square…');
        let r = await squareApi('connect');
        await appOpenUrl(r.url);
    }
    catch (e) {
        appAlert(sqMsg(e), 'Square');
    }
}
async function squareDisconnect() {
    if (!await appConfirm('Disconnect your Square account from The Makers Nook?\n\nYour past sales stay. Card payments stop until you connect Square again.', { ok: 'Disconnect', danger: true }))
        return;
    try {
        await squareApi('disconnect');
        await SQ()?.deauthorize?.().catch(() => { });
        sqReady = null;
        sqReaders = [];
        await sqRefresh(true);
        render();
        flash('Square disconnected.');
    }
    catch (e) {
        appAlert(sqMsg(e), 'Square');
    }
}
async function squarePickLocation(note) {
    try {
        let list = sqLocs || (await squareApi('locations')).locations || [];
        sqLocs = null;
        if (!list.length)
            return appAlert('Your Square account has no location that can take card payments yet. Set one up in your Square Dashboard.', 'Square');
        openModal(`<div class="row"><h2 style="margin:0">Square location</h2>${closeX()}</div>${note ? `<p class="hint">${esc(note)}</p>` : ''}<p class="muted">Card sales from the app go to this Square location.</p>${list.map(l => `<button class="alt btn-wide" style="margin-top:8px;text-align:left" onclick="squareSetLocation('${esc(l.id)}')"><b>${esc(l.name)}</b>${l.currency ? ` <span class="muted">· ${esc(l.currency)}</span>` : ''}</button>`).join('')}`);
    }
    catch (e) {
        appAlert(sqMsg(e), 'Square');
    }
}
async function squareSetLocation(lid) {
    try {
        await squareApi('location', { id: lid });
        closeModal();
        sqReady = null;
        await sqRefresh(true);
        render();
        flash('Square location saved.');
    }
    catch (e) {
        appAlert(sqMsg(e), 'Square');
    }
}
async function squareReady() {
    await sqPermissions();
    try {
        return await sqAuthorize();
    }
    catch (e) {
        if (e.needLocation) {
            squarePickLocation('One-time step: pick the Square location for your sales, then try again.');
            return null;
        }
        throw e;
    }
}
async function squarePair() {
    try {
        if (!await squareReady())
            return;
        await SQ().startPairing();
        flash('Looking for your Square Reader… press and hold its button.');
    }
    catch (e) {
        appAlert(sqFriendly(e), 'Square Reader');
    }
}
async function squareReadersCheck() {
    try {
        if (!await squareReady())
            return;
        await sqLoadReaders();
        flash(sqReaders.some(r => r.status === 'READY') ? 'A reader is ready.' : 'No reader is ready yet.');
    }
    catch (e) {
        appAlert(sqFriendly(e), 'Square');
    }
}
function sqFriendly(e) {
    let m = sqMsg(e);
    if (/LOCATION_SERVICES_DISABLED/i.test(m))
        return 'Turn on Location on this phone (swipe down from the top, tap Location), then try again. Card networks require it.';
    if (/DEVICE_CLOCK_SKEWED/i.test(m))
        return 'This phone’s clock is off. Turn on automatic date and time in your phone’s settings, then try again.';
    if (/NO_NETWORK|network|offline/i.test(m))
        return 'No internet connection. Square needs the internet to take a card payment.';
    if (/NOT_AUTHORIZED|authoriz/i.test(m))
        return 'Square isn’t connected on this phone yet. Check Settings › Finances › Payments, then try again.';
    return m;
}

// ---------- Taking a payment ----------
let sqPayDone = null;
// Runs one payment with Square's own payment screen. Returns { id, amount, fee, squareFee, brand, last4 } once the server confirms it, or null.
async function squareCollect(total, note, ref, test, snap) {
    let cents = Math.round(total * 100);
    if (cents < 100) {
        await appAlert('Square needs a total of at least $1.00.');
        return null;
    }
    sqBusy = true;
    try {
        let t = await squareReady();
        if (!t)
            return null;
        let cur = (t.currency || sqCurrency() || 'CAD').toUpperCase(), fee = Math.round(cents * num(t.feePct) / 100), attempt = id() + id();
        if (snap)
            sqPendingAdd(ref, { ...snap, attempt });
        let done = new Promise(res => { sqPayDone = res; });
        await SQ().startPayment({
            paymentParameters: { amountMoney: { amount: cents, currency: cur }, paymentAttemptId: attempt, processingMode: 'ONLINE_ONLY', referenceId: ref, note: String(note || '').slice(0, 500), autocomplete: true, ...(fee > 0 ? { applicationFee: { amount: fee, currency: cur } } : {}) },
            promptParameters: { mode: 'DEFAULT', additionalMethods: [] },
        });
        let r = await done;
        sqPayDone = null;
        if (!r.ok) {
            if (snap)
                sqPendingDrop(ref);
            if (!r.cancelled)
                await appAlert(sqFriendly(new Error(r.message || r.code || 'The payment didn’t go through.')) + (test ? '' : '\n\nThe sale is still open.'), 'Square');
            return null;
        }
        let pid = r.payment?.id;
        if (!pid)
            throw new Error('Square didn’t return the payment. Check your Square Dashboard before charging again.');
        flash('Checking the payment with Square…');
        let c = await squareApi('confirm', { id: pid });
        if (c.status !== 'COMPLETED' && c.status !== 'APPROVED')
            throw new Error(`Square didn’t complete the payment (${c.status}).`);
        return { id: pid, amount: c.amount / 100, fee: (c.fee || 0) / 100, squareFee: c.squareFee == null ? null : c.squareFee / 100, brand: c.brand, last4: c.last4, currency: c.currency, entry: c.entry };
    }
    catch (e) {
        await appAlert(sqFriendly(e), 'Square');
        return null;
    }
    finally {
        sqBusy = false;
        sqPayDone = null;
    }
}
async function squareTest() {
    let r = await squareCollect(1, 'The Makers Nook test payment', 'test-' + id(), true);
    if (r)
        appAlert(`Square worked! ${r.brand ? `${r.brand.replace(/_/g, ' ').toUpperCase()} •••• ${r.last4}. ` : ''}Refund the $1.00 in your Square Dashboard.`, 'Square is connected');
}
async function squareCharge() {
    if (sqBusy)
        return;
    let mid = saleKind === 'quick' ? null : marketSelected, m = mid ? data.markets.find(x => x.id === mid) : null, o = computeOrder(marketSaleDraft, saleAdj);
    if ((mid && !m) || !o.items)
        return;
    if (stockProblem(mid, marketSaleDraft))
        return appAlert('Stock has changed since this sale started. Please check the items and try again.');
    let draft = JSON.parse(JSON.stringify(marketSaleDraft)), adj = JSON.parse(JSON.stringify(saleAdj)), kind = saleKind, ref = id();
    let snap = { mid, draft, adj, kind, total: o.total, at: new Date().toISOString() };
    let r = await squareCollect(o.total, squareNote(o, saleAdj), ref, false, snap);
    if (!r)
        return;
    let oid = sqSaveSale(snap, r);
    sqPendingDrop(ref);
    if (!oid)
        return appAlert(`The ${cash(o.total)} payment went through, but the sale couldn’t be saved. Please add it by hand.`);
    saleKind = kind;
    afterSale(o.total);
}
function sqSaveSale(snap, r) {
    if (data.orders.some(o => o.payment?.squarePay === r.id))
        return 'already';
    return finalizeOrder(snap.mid, snap.draft, snap.adj, { method: 'card', via: 'square-sdk', squarePay: r.id, charged: r.amount, appFee: r.fee, squareFee: r.squareFee, cardBrand: (r.brand || '').replace(/_/g, ' '), cardLast4: r.last4 || '' }, true);
}
if (SQ_DEVICE) {
    const completeSaleSq = completeSale;
    completeSale = function () {
        if (payTmp.method === 'card' && sqSdkOn())
            return squareCharge();
        return completeSaleSq();
    };
    const saleReviewSq = saleReview;
    saleReview = function () {
        let h = saleReviewSq();
        if (!sqSdkOn() || payTmp.method !== 'card')
            return h;
        return h.replace(/<p class="hint">Square opens with [\s\S]*?<\/p>/, '<p class="hint">Square’s payment screen opens: the customer taps or inserts their card on your Square Reader, or taps on this phone. The sale saves once Square approves it.</p>');
    };
}

// ---------- Safety net: a payment that went through while the app closed ----------
const sqPending = () => lsGet('csSquareSdkPending', {}) || {};
function sqPendingAdd(ref, snap) {
    let p = sqPending();
    p[ref] = snap;
    lsSet('csSquareSdkPending', p);
}
function sqPendingDrop(ref) {
    let p = sqPending();
    delete p[ref];
    lsSet('csSquareSdkPending', p);
}

// ---------- Saved sales paid in the app with Square ----------
function sqOrder(key) {
    let o = data.orders.find(x => x.id === key);
    return o?.payment?.via === 'square-sdk' ? o : null;
}
async function squareRefund(key) {
    let o = sqOrder(key);
    if (!o)
        return;
    let p = o.payment, paid = num(p.charged || o.total), left = Math.round((paid - num(p.refunded)) * 100) / 100;
    if (left <= 0)
        return appAlert('This payment has already been fully refunded.');
    if (!await appConfirm(`Refund ${cash(left)} to the customer’s card (${p.cardBrand ? p.cardBrand.toUpperCase() + ' •••• ' + (p.cardLast4 || '') : 'card'})?\n\nIt usually reaches them in 5–10 business days. ${num(p.appFee) ? 'The app fee for it is returned to you.' : ''}`, { ok: `Refund ${cash(left)}` }))
        return;
    try {
        flash('Refunding…');
        let r = await squareApi('refund', { id: p.squarePay, amount: Math.round(left * 100) });
        p.refunded = Math.round((num(p.refunded) + left) * 100) / 100;
        p.appFee = Math.max(0, Math.round((num(p.appFee) - (r.feeReturned || 0) / 100) * 100) / 100);
        p.refundedAt = new Date().toISOString();
        save();
        if (await appConfirm(`Refund sent (${cash(left)}). Remove this sale from your records and put the items back in stock?`, { ok: 'Remove sale', cancel: 'Keep it' }))
            return deleteSaleBase(key, true);
        render();
    }
    catch (e) {
        appAlert(sqMsg(e), 'Refund');
    }
}
{
    const saleEditSq = saleEdit;
    saleEdit = function () {
        let h = saleEditSq(), o = sqOrder(selected);
        if (!o)
            return h;
        let p = o.payment, card = p.cardBrand ? `${esc(p.cardBrand.toUpperCase())} •••• ${esc(p.cardLast4 || '')}` : 'Card';
        let refunded = num(p.refunded), full = refunded >= num(p.charged || o.total) - 0.004;
        let paid = `<div class="eyebrow">Paid by</div><p class="muted" style="margin:6px 0 0">${card} · Square (in the app)</p><p class="muted" style="margin:4px 0 0">Fees taken from your payout: Square ${p.squareFee == null ? 'not recorded' : cash(p.squareFee)} · app fee ${cash(num(p.appFee))}</p>${refunded ? `<p style="margin:6px 0 0"><span class="pill">${full ? 'Refunded' : 'Partly refunded'} · ${cash(refunded)}</span></p>` : ''}${full || !SQ_DEVICE ? '' : `<div class="actions"><button class="alt small" onclick="squareRefund('${esc(selected)}')">${ic('card', 15)} Refund${refunded ? ' the rest' : ''}</button></div>`}<p class="hint">Changing the price or discount here doesn't change what Square charged. Use Refund to give money back.</p></div>`;
        return h.replace(/<div class="eyebrow">Paid by<\/div><div class="paygrid">[\s\S]*?<\/div><\/div>/, paid);
    };
    const setPayMethodSq = setPayMethod;
    setPayMethod = function (key, k) {
        if (sqOrder(key))
            return appAlert('This sale was paid with Square in the app, so its payment method can’t be changed.');
        return setPayMethodSq(key, k);
    };
}

// Square sends the seller back to makersnook://squarelink?state=done (connected), cancelled, expired or failed
if (IS_APP)
    appPlugin('App')?.addListener?.('appUrlOpen', async e => {
        let u = e?.url || '';
        if (!/^makersnook:\/\/squarelink/i.test(u))
            return;
        try {
            appPlugin('Browser')?.close?.();
        }
        catch {
        }
        let st = (u.match(/state=(\w+)/) || [])[1] || '';
        sqReady = null;
        await sqRefresh(true);
        if (screen !== 'settingsPayments')
            go('settingsPayments');
        else
            render();
        if (st === 'done')
            flash('Square is connected.');
        else if (st === 'cancelled')
            flash('Square wasn’t connected.');
        else
            appAlert(st === 'expired' ? 'That Square sign-in took too long. Tap Connect Square again.' : 'Square couldn’t be connected. Please try again.', 'Square');
    });
