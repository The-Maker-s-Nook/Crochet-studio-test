// Home screen, quick stock buttons, backup reminder, install card, rotating messages
// Part of The Makers Nook app. Files load in the order listed in index.html.

function upcomingMarket() {
    let today = new Date().toISOString().slice(0, 10), best = null;
    for (let m of data.markets) {
        if (m.completed || isPending(m))
            continue;
        let days = (m.days?.length ? m.days : (m.date ? [{ date: m.date }] : [])).filter(d => d.date >= today).sort((a, b) => a.date.localeCompare(b.date));
        if (days[0] && (!best || days[0].date < best.day.date))
            best = { m, day: days[0] };
    }
    return best;
}
function home() {
    let stock = data.products.reduce((a, p) => a + num(p.stock), 0), value = data.products.reduce((a, p) => a + num(p.stock) * num(p.price), 0), now = new Date(), monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime(), profit = marketFigures(completedBetween(monthStart, new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime()), quickBetween(monthStart, new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime()), looseExpensesBetween(monthStart, new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime())).profit, hr = now.getHours(), greet = (hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening') + (data.settings.userName ? ', ' + esc(data.settings.userName) : '') + '!';
    let nm = upcomingMarket(), next;
    if (nm) {
        let m = nm.m, alloc = Object.entries(m.items || {}).reduce((a, [pid, q]) => a + num(q) * num(product(pid)?.price), 0), t = num(m.target), pct = t ? Math.min(100, Math.round(alloc / t * 100)) : 0, daysAway = Math.round((new Date(nm.day.date + 'T12:00:00') - new Date(now.toISOString().slice(0, 10) + 'T12:00:00')) / 864e5), when = daysAway === 0 ? 'today' : daysAway === 1 ? 'tomorrow' : `in ${daysAway} days`;
        next = `<div class="row" style="align-items:flex-start"><div class="eyebrow" style="padding-top:4px">Next market · ${when}</div><div class="pillcol">${num(m.cost) ? `<span class="pill">${cash(m.cost)} booth</span>` : ''}${todoPill(m)}</div></div><div style="font-family:var(--display);font-size:22px;margin:6px 0 2px">${esc(m.name)}</div><div class="muted" style="font-size:14px;font-weight:600">${esc(formatMarketDay(nm.day))}${m.location ? ' · ' + esc(m.location.split(',').slice(0, 2).join(',')) : ''}</div>${t ? `<div class="row" style="font-size:13px;font-weight:700;margin:12px 0 6px"><span>Packed ${cash(alloc)} of ${cash(t)} goal</span><span>${pct}%</span></div><div class="bar"><div style="width:${pct}%"></div></div>` : `<div class="hint">Packed so far: ${cash(alloc)}</div>`}<div class="actions"><button class="aqua" onclick="openMarket('${m.id}')">Open market</button><button class="alt" onclick="openTodo('${m.id}')">${ic('check', 17)} To-do list</button></div>`;
    }
    else
        next = `<div class="eyebrow">Next market</div><div style="font-family:var(--display);font-size:20px;margin:6px 0">No markets coming up</div><div class="muted">Plan one to start packing inventory.</div><div class="actions"><button class="aqua" onclick="newMarket()">+ Plan a market</button></div>`;
    let empty = !data.products.length && !data.materials.length;
    return `<div class="hero"><div class="date">${now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</div><div class="greet">${greet}<br>${homeMessage()}</div></div>${moveNotice()}<div class="panel nextcard">${next}</div><div class="grid keep2 tiles" style="margin-bottom:14px"><div class="panel tile"><span class="tic pink">${ic('heart', 18)}</span><div class="muted">Finished items</div><div class="stat">${stock}</div></div><div class="panel tile"><span class="tic aqua">${ic('tag', 18)}</span><div class="muted">Stock value</div><div class="stat">${cash(value).replace('.00', '')}</div></div><div class="panel tile"><span class="tic lav">${ic('trend', 18)}</span><div class="muted">Profit this month</div><div class="stat ${profit < 0 ? 'bad' : ''}">${signedCash(profit).replace('.00', '')}</div></div><div class="panel tile linktile" role="button" tabindex="0" aria-label="Open Patterns" onclick="view('patterns')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();view('patterns')}"><span class="tic gold">${ic('book', 18)}</span><span class="tilego">${ic('chevr', 16)}</span><div class="muted">Patterns</div><div class="stat" id="patternCount">…</div></div></div><div class="quick"><button onclick="newProduct()">+ New product</button><button class="outline" onclick="newMaterial()">+ New material</button></div>${homeReceiptButtons()}${yearEndHomeNote()}${taxRateReminder()}${backupReminder()}${installCard()}${empty ? `<div class="panel"><h3>Getting started</h3><p class="muted">1. Add your materials and supplies. 2. Create a product with materials, time and a photo. 3. Plan a market and pack inventory. 4. Import patterns and link them to products.</p><p class="hint">${signedIn() ? 'Your data is saved in your account and synced to your other devices.' : 'Your data is saved on this device only. Create a free account in Settings › Account to keep it safe in the cloud, or back it up regularly.'}</p></div>` : ''}`;
}
function quickAdd(pid) {
    adjust(pid, 1, 'production');
}
function quickRemove(pid) {
    let p = product(pid);
    if (!p)
        return;
    if (num(p.stock) < 1)
        return toast(`${p.name} is already at 0.`);
    adjust(pid, -1, 'correction');
}
// New US setups start without a rate (it depends on the state and city), so ask for one.
function taxRateReminder() {
    let s = data.settings;
    if (!(s.taxRate === null || s.taxRate === undefined || s.taxRate === '') || (s.productTax === 'none' && s.materialTax === 'none'))
        return '';
    return `<div class="strip">${ic('percent', 18)}<span class="grow">Add your sales tax rate so prices and reports work out tax correctly.</span><button onclick="go('settingsTax')">Set rate</button></div>`;
}
function backupReminder() {
    if (signedIn())
        return '';
    let hasData = data.products.length || data.materials.length;
    if (!hasData)
        return '';
    let last = data.lastBackup ? new Date(data.lastBackup) : null, days = last ? (Date.now() - last) / 864e5 : Infinity;
    if (days < 14)
        return '';
    return `<div class="strip">${ic('clock', 18)}<span class="grow">${last ? `Last backup ${Math.floor(days)} days ago` : 'No backup yet'}</span><button onclick="go('settingsBackup')">Back up</button></div>`;
}
let installPromptEvent = null;
// The store apps (Android / iPhone) count as installed, so no "install / add to home screen" tips show there.
const isStandalone = () => !!window.Capacitor?.isNativePlatform?.() || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function installCard() {
    if (isStandalone() || IS_APP)
        return '';
    if (installPromptEvent)
        return `<div class="panel"><h3>Install the app</h3><p class="muted">Add The Makers Nook to your home screen so it opens like a normal app and works without internet.</p><button onclick="installApp()">Install</button></div>`;
    if (isIOS() && location.protocol.startsWith('http'))
        return `<div class="panel"><h3>Install on ${/ipad/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iPad' : 'iPhone'}</h3><p class="muted">In Safari, tap the Share button (square with an arrow), then <b>Add to Home Screen</b>. The app will open full screen and work without internet.</p></div>`;
    return '';
}
async function installApp() {
    if (!installPromptEvent)
        return;
    installPromptEvent.prompt();
    try {
        await installPromptEvent.userChoice;
    }
    catch {
    }
    installPromptEvent = null;
    render();
}
// ---- Home messages ----
const HOME_MSGS = ['Ready to make something today?', 'Every handmade piece tells a story.', 'Market day is coming. Time to pack?', 'New make? Snap a photo before it sells.', 'Check your supplies before the next big project.', 'Small business, big heart.', 'Stretch, sip some water, then create.', 'Your next best seller might start today.', 'Tip: back up your data in Settings.', 'Thanks for keeping handmade alive!'];
let homeMsgIdx = null;
function homeMessage() {
    if (homeMsgIdx === null) {
        let i = Number(lsGet('csMsgIdx', -1));
        homeMsgIdx = ((Number.isFinite(i) ? i : -1) + 1) % HOME_MSGS.length;
        lsSet('csMsgIdx', homeMsgIdx);
    }
    return esc(HOME_MSGS[homeMsgIdx]);
}

// ---- Moving from crochetstudiotest.netlify.app to app.themakersnook.ca ----
// MOVE_DATE: the day app.themakersnook.ca went live. Before it the old address says "We're moving", from it "We've moved".
const NEW_HOME = 'app.themakersnook.ca', MOVE_DATE = '2026-11-24';
function appHost() {
    return window.TEST_HOST || location.hostname;
}
function moveNotice() {
    let h = appHost();
    if (/\.netlify\.app$/.test(h)) {
        let moved = !MOVE_DATE || new Date() >= new Date(MOVE_DATE + 'T00:00:00');
        let open = `<a class="btnlink primary" href="https://${NEW_HOME}/" target="_blank" rel="noopener">Open the new address</a>`;
        if (!moved) {
            let d = new Date(MOVE_DATE + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
            let how = signedIn() ? 'You’re signed in, so your data comes with you. After the move, open the new address and add it to your home screen again.' : 'Sign in so your data comes with you. No account? Download a backup and restore it at the new address.';
            return `<div class="panel movenote" role="status"><b>We’re moving to ${NEW_HOME} on ${esc(d)}</b><p>${how}</p>${signedIn() ? '' : `<div class="actions"><button onclick="go('settingsAccount')">Sign in</button><button class="alt" onclick="go('settingsBackup')">${ic('download', 15)} Download backup</button></div>`}</div>`;
        }
        if (signedIn())
            return `<div class="panel movenote" role="status"><b>We’ve moved to ${NEW_HOME}</b><p>Your data is saved in your account. Open the new address, sign in, and everything will be there. Then add it to your home screen and delete this old icon.</p><p class="hint">Keep this page open with internet for a moment first so your latest changes finish saving.</p><div class="actions">${open}</div></div>`;
        return `<div class="panel movenote" role="status"><b>We’ve moved to ${NEW_HOME}</b><p>Your data is only on this phone, at this old address. To bring it with you, download a backup here, then open the new address and tap Restore backup. Or sign in here first, then sign in at the new address.</p><div class="actions"><button onclick="go('settingsBackup')">${ic('download', 15)} Download backup</button>${open.replace(" primary", "")}<button class="alt" onclick="go('settingsAccount')">Sign in</button></div></div>`;
    }
    if (h === NEW_HOME && !signedIn() && !data.products.length && !data.materials.length && !lsGet('csMoveSeen', false))
        return `<div class="panel movenote" role="status"><div class="row" style="align-items:flex-start"><b>Coming from the old crochetstudiotest address?</b><button class="iconbtn sm" aria-label="Hide this" onclick="lsSet('csMoveSeen', true);render()">${ic('x', 16)}</button></div><p>Sign in to get your data back, or restore the backup you downloaded.</p><div class="actions"><button onclick="go('settingsAccount')">Sign in</button><button class="alt" onclick="go('settingsBackup')">Restore backup</button></div></div>`;
    return '';
}
