// Reminders: products to make more of, materials to buy, and your own checklist (not tied to a market)
// Part of The Makers Nook app. Files load in the order listed in index.html.

ICONS.bell = '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>';

// Open (not yet ticked) reminder for a product or material, if there is one.
function reminderFor(kind, refId) {
    return (data.reminders || []).find(r => r.kind === kind && r.refId === refId && !r.done);
}
// Reminders whose product or material still exists.
function liveReminders() {
    return (data.reminders || []).filter(r => r.kind === 'note' || (r.kind === 'product' ? product(r.refId) : material(r.refId)));
}
function openReminderCount() {
    return liveReminders().filter(r => !r.done).length;
}
// Bell in the header: shows how many reminders are still open.
function updateReminderBadge() {
    let b = $('remBadge'), n = openReminderCount();
    if (!b)
        return;
    b.textContent = n > 9 ? '9+' : String(n);
    b.classList.toggle('hidden', !n);
    $('remBtn')?.setAttribute('aria-label', n ? `Reminders, ${n} open` : 'Reminders');
}
// corner = true: a small round bell in the card's top-left corner (product cards); 'icon': bell only, colour shows it's on (material rows)
function reminderToggleBtn(kind, refId, label, corner) {
    let on = !!reminderFor(kind, refId), what = kind === 'product' ? 'make more' : 'buy more';
    if (corner === true)
        return `<button class="cornerbell ${on ? 'on' : ''}" aria-pressed="${on}" aria-label="${on ? 'On your reminders' : 'Remind me to ' + what}: ${esc(label)}" title="${on ? 'On your reminders (tap to remove)' : 'Remind me to ' + what}" onclick="event.stopPropagation();toggleReminderFor('${kind}','${refId}')">${ic('bell', 15)}</button>`;
    return `<button class="alt small rembtn ${corner === 'icon' ? 'iconly' : ''} ${on ? 'on' : ''}" aria-pressed="${on}" aria-label="${on ? 'On your reminders' : 'Remind me to ' + what}: ${esc(label)}" title="${on ? 'On your reminders (tap to remove)' : 'Remind me to ' + what}" onclick="event.stopPropagation();toggleReminderFor('${kind}','${refId}')">${ic('bell', 16)}${on && corner !== 'icon' ? (kind === 'product' && productReminders(refId).reduce((a, r) => a + makeLeft(r), 0) ? ` ${productReminders(refId).reduce((a, r) => a + makeLeft(r), 0)} left to make` : ' On reminders') : ''}</button>`;
}
function toggleReminderFor(kind, refId) {
    if (kind === 'product')
        return openMakeSheet(refId);
    data.reminders ||= [];
    let r = reminderFor(kind, refId), name = kind === 'product' ? product(refId)?.name : materialLabel(material(refId));
    if (r)
        data.reminders = data.reminders.filter(x => x !== r);
    else
        data.reminders.push({ id: id(), kind, refId, done: false, created: new Date().toISOString() });
    save();
    render();
    flash(r ? `${name} taken off your reminders.` : `${name} added to your reminders: ${kind === 'product' ? 'make more' : 'buy more'}.`);
}
function toggleReminder(rid) {
    let r = (data.reminders || []).find(x => x.id === rid);
    if (!r)
        return;
    r.done = !r.done;
    r.doneAt = r.done ? new Date().toISOString() : undefined;
    makeTodoSync(r);
    save();
    render();
}
function deleteReminder(rid) {
    data.reminders = (data.reminders || []).filter(x => x.id !== rid);
    save();
    render();
}
function addReminderNote() {
    let el = $('remText'), text = normName(el?.value);
    if (!text)
        return el?.focus();
    data.reminders ||= [];
    data.reminders.push({ id: id(), kind: 'note', text, done: false, created: new Date().toISOString() });
    save();
    render();
    $('remText')?.focus();
}
async function clearDoneReminders() {
    if (!await appConfirm('Remove all ticked reminders?'))
        return;
    data.reminders = (data.reminders || []).filter(r => !r.done);
    save();
    render();
}
function reminderRow(r) {
    let title, sub, open;
    if (r.kind === 'product') {
        let p = product(r.refId), mk = r.marketId && data.markets.find(m => m.id === r.marketId);
        title = p.name + (p.variation ? ' — ' + p.variation : '');
        sub = [r.target ? `${makeLeft(r)} left to make · ${num(r.made)} of ${num(r.target)} made` : 'Make more', `${num(p.stock)} in stock`, mk ? 'For ' + mk.name : ''].filter(Boolean).join(' · ');
        open = `detail('${p.id}')`;
    }
    else if (r.kind === 'material') {
        let m = material(r.refId);
        title = materialLabel(m);
        sub = `Buy more${stockCounts(m) && stockKnown(m) ? ' · ' + stockLine(m) : ''}${m.store ? ' · ' + m.store : ''}`;
        open = `editMaterial('${m.id}')`;
    }
    else {
        title = r.text;
        sub = '';
    }
    return `<div class="remrow ${r.done ? 'done' : ''}"><label class="check grow"><input type="checkbox" ${r.done ? 'checked' : ''} onchange="toggleReminder('${r.id}')"><span><b>${esc(title)}</b>${sub ? `<span class="muted block">${esc(sub)}</span>` : ''}</span></label>${open ? `<button class="alt small" onclick="${open}">Open</button>` : `<button class="iconbtn small" aria-label="Delete ${esc(title)}" onclick="deleteReminder('${r.id}')">${ic('x', 16)}</button>`}</div>`;
}
function reminders() {
    let all = liveReminders(), sec = (kind, title, empty) => {
        let list = all.filter(r => r.kind === kind).sort((a, b) => (a.done - b.done) || String(a.created).localeCompare(String(b.created)));
        return `<div class="panel"><h3>${title}</h3>${list.map(reminderRow).join('') || `<p class="muted">${empty}</p>`}${kind === 'note' ? `<div class="row addnote"><label for="remText" class="sr-only">New reminder</label><input id="remText" placeholder="e.g. Make 3 bees for Grandma" onkeydown="if(event.key==='Enter'){event.preventDefault();addReminderNote()}"><button onclick="addReminderNote()">Add</button></div>` : ''}</div>`;
    }, anyDone = all.some(r => r.done);
    return `<div class="row"><h2>Reminders</h2>${anyDone ? '<button class="alt small" onclick="clearDoneReminders()">Clear ticked</button>' : ''}</div>${sec('product', 'Make more', `Tap the ${ic('bell', 14)} on a product to add it here, or add Things to make on a market’s to-do list.`)}${sec('material', 'Buy more', `Tap the ${ic('bell', 14)} on a material to add it here.`)}${sec('note', 'My list', 'Anything else you want to remember, not tied to a market.')}`;
}

// ---- Make more: how many to make, counted down as you add stock ----
function productReminders(pid) {
    return (data.reminders || []).filter(r => r.kind === 'product' && r.refId === pid && !r.done);
}
function makeLeft(r) {
    return r.target ? Math.max(0, num(r.target) - num(r.made)) : 0;
}
// The bell on each product row, just left of the − / + stock buttons. Shows how many are left to make.
function productBell(p) {
    let rs = productReminders(p.id), left = rs.reduce((a, r) => a + makeLeft(r), 0);
    return `<button class="rowbell ${rs.length ? 'on' : ''}" aria-pressed="${!!rs.length}" aria-label="${rs.length ? `${left ? left + ' left to make' : 'On your reminders'}, ${esc(p.name)}` : 'Remind me to make more ' + esc(p.name)}" title="${rs.length ? 'On your reminders' : 'Remind me to make more'}" onclick="event.stopPropagation();openMakeSheet('${p.id}')">${ic('bell', 17)}${left ? `<span class="bellnum">${left > 99 ? '99+' : left}</span>` : ''}</button>`;
}
function openMakeSheet(pid) {
    let p = product(pid);
    if (!p)
        return;
    let rs = productReminders(pid), gen = rs.find(r => !r.marketId), mks = rs.filter(r => r.marketId), left = gen ? (gen.target ? makeLeft(gen) : 1) : 1;
    let mkLines = mks.map(r => { let m = data.markets.find(x => x.id === r.marketId); return `<div class="entry"><b>${esc(m?.name || 'A market')}</b><div class="muted">${makeLeft(r)} left to make · ${num(r.made)} of ${num(r.target)} made</div></div>`; }).join('');
    openModal(`<div class="row"><h2 style="margin:0">${gen ? 'Making more' : 'Make more'}</h2>${closeX()}</div><p class="muted" style="margin:4px 0 0">${esc(p.name)}${p.variation ? ' · ' + esc(p.variation) : ''} · ${num(p.stock)} in stock</p><label for="makeQty">${gen ? 'How many more do you want to make?' : 'How many do you want to make?'}</label><div class="makestep"><button type="button" class="alt" aria-label="One fewer" onclick="stepMake(-1)">−</button><input id="makeQty" type="number" inputmode="numeric" min="1" step="1" value="${left}"><button type="button" class="alt" aria-label="One more" onclick="stepMake(1)">+</button></div>${gen && num(gen.made) ? `<p class="hint">${num(gen.made)} made so far toward ${num(gen.target)}.</p>` : ''}<p class="hint">It stays on your reminders until you remove it, or until you’ve added this many to your stock. Each one you add counts down what’s left.</p>${mkLines ? `<h3 style="margin:16px 0 0">For markets</h3>${mkLines}<p class="hint">Change these on the market’s to-do list.</p>` : ''}<div class="actions"><button onclick="saveMakeSheet('${pid}')">${gen ? 'Save' : 'Add to reminders'}</button>${gen ? `<button class="danger" onclick="removeMakeReminder('${gen.id}')">Remove reminder</button>` : ''}</div>`);
    setTimeout(() => $('makeQty')?.select(), 60);
}
function stepMake(d) {
    let e = $('makeQty');
    e.value = Math.max(1, Math.floor(num(e.value) + d));
}
function saveMakeSheet(pid) {
    let q = Number($('makeQty').value), p = product(pid);
    if (!Number.isInteger(q) || q < 1)
        return needField('makeQty', 'Enter a whole number, 1 or more.');
    data.reminders ||= [];
    let gen = productReminders(pid).find(r => !r.marketId);
    if (gen) {
        gen.made = gen.target ? num(gen.made) : 0;
        gen.target = gen.made + q;
    }
    else
        data.reminders.push({ id: id(), kind: 'product', refId: pid, target: q, made: 0, done: false, created: new Date().toISOString() });
    save();
    closeModal();
    toast(`Make ${q} ${p.name}: on your reminders.`);
}
function removeMakeReminder(rid) {
    let r = (data.reminders || []).find(x => x.id === rid), name = product(r?.refId)?.name || 'It';
    data.reminders = (data.reminders || []).filter(x => x.id !== rid);
    save();
    closeModal();
    toast(`${name} taken off your reminders.`);
}
// New stock counts toward what's left to make: market lists first (soonest market first), then general ones.
// Returns a short note for the "added" message.
function creditMade(pid, qty) {
    let first = r => { let m = r.marketId && data.markets.find(x => x.id === r.marketId); return m ? (marketSortDate(m) || '9998') : '9999'; };
    let rs = productReminders(pid).filter(r => r.target).sort((a, b) => first(a).localeCompare(first(b)) || String(a.created).localeCompare(String(b.created))), finished = 0;
    for (let r of rs) {
        if (qty <= 0)
            break;
        let take = Math.min(makeLeft(r), qty);
        r.made = num(r.made) + take;
        qty -= take;
        if (!makeLeft(r)) {
            finished++;
            makeTodoSync(r, true);
            data.reminders = data.reminders.filter(x => x !== r);
        }
    }
    let left = productReminders(pid).reduce((a, r) => a + makeLeft(r), 0);
    return rs.length ? (left ? ` ${left} left to make.` : ' That’s all of them made, so it’s off your reminders.') : '';
}
// A market's "Make …" to-do follows its reminder
function makeTodoSync(r, doneNow) {
    if (!r.marketId)
        return;
    let t = data.markets.find(m => m.id === r.marketId)?.todos?.find(x => x.makeRid === r.id);
    if (t)
        t.done = doneNow ? true : !!r.done;
}
