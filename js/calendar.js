// Calendar: markets, store payouts and your own events in one place, with reminders that pop up in the app.
// Also the shared pop-up queue, so a reminder and the Android "new version" prompt show one after the other in the same box.
// Part of The Makers Nook app. Files load in the order listed in index.html.

// What shows on the calendar, and the colour each one starts with (theme colours, so they suit every app colour)
const CAL_TYPES = [['planning', 'Planning to apply', 'Apply-by dates, and market days you know'], ['applied', 'Applied', 'Hear-back dates and market days'], ['market', 'Confirmed markets', 'Market days you’re booked for'], ['store', 'Store payouts', 'When each store pays you'], ['shelf', 'Shelf fees due', 'When each store’s shelf fee is due'], ['event', 'My events', 'Anything you add yourself']];
const CAL_DEFAULT = { planning: 'var(--disc)', applied: 'var(--lav-deep)', market: 'var(--aqua-ring)', store: 'var(--pink)', shelf: '#7A5C3E', event: 'var(--ink2)' };
const CAL_SWATCHES = ['#E9A23B', '#D9534F', '#C2185B', '#8D6CCB', '#4F7CC4', '#2F7F8C', '#3E8E41', '#7A5C3E'];
const CAL_REMIND = [['', 'No reminder'], ['0', 'On the day'], ['1', '1 day before'], ['2', '2 days before'], ['3', '3 days before'], ['5', '5 days before'], ['7', '1 week before'], ['14', '2 weeks before'], ['30', '1 month before']];
const PAY_EVERY = [['', 'Not set'], ['week', 'Every week'], ['2weeks', 'Every 2 weeks'], ['month', 'Every month']];
const CAL_FIRST_YEAR = 2026;

// ---- Dates (calendar days as 'YYYY-MM-DD', read at noon so time zones can't shift the day) ----
const calD = s => new Date(s + 'T12:00:00');
const calYmd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const calAdd = (s, n) => { let d = calD(s); d.setDate(d.getDate() + n); return calYmd(d); };
const calDiff = (a, b) => Math.round((calD(b) - calD(a)) / 864e5);
const calTime = v => v ? new Date('2000-01-01T' + v).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
const calLong = s => calD(s).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const calShort = s => calD(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

// Each kind can be turned on or off on its own (older setting: one switch for all markets)
function calSet() {
    let c = data.settings.cal || {}, mk = c.markets !== false;
    return { planning: c.planning ?? mk, applied: c.applied ?? mk, market: c.market ?? mk, store: c.stores !== false, shelf: c.shelf !== false, event: true, colors: c.colors || {} };
}
function calColor(t) {
    return calSet().colors[t] || CAL_DEFAULT[t];
}
function remindSelect(fid, val) {
    let v = val === undefined || val === null ? '' : String(val);
    return `<select id="${fid}" class="fancy">${CAL_REMIND.map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
}
const readRemind = fid => { let v = $(fid)?.value; return v === '' || v === undefined ? null : Number(v); };
function remindLabel(v) {
    return CAL_REMIND.find(([k]) => k === String(v ?? ''))?.[1] || 'No reminder';
}

// ---- Store payouts: every week, every 2 weeks or every month, counted from one payout date ----
function storePayouts(st, from, to) {
    if (!st.payEvery || !st.payNext)
        return [];
    let out = [];
    if (st.payEvery === 'month') {
        let dom = calD(st.payNext).getDate(), d = calD(from), end = calD(to);
        d.setDate(1);
        while (d <= end) {
            let last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(), s = calYmd(new Date(d.getFullYear(), d.getMonth(), Math.min(dom, last), 12));
            if (s >= from && s <= to)
                out.push(s);
            d.setMonth(d.getMonth() + 1);
        }
        return out;
    }
    let step = st.payEvery === 'week' ? 7 : 14, s = calAdd(st.payNext, Math.ceil(calDiff(st.payNext, from) / step) * step);
    for (; s <= to; s = calAdd(s, step))
        out.push(s);
    return out;
}
// Shelf fee due dates: from the day you started paying it (the same schedule Reports counts), until you stop it
function shelfDueDates(st, from, to) {
    if (!num(st.shelfFee))
        return [];
    let start = st.shelfFrom || st.created || (st.lots || []).map(l => l.added).sort()[0];
    if (!start)
        return [];
    let end = st.shelfEnd && st.shelfEnd < to ? st.shelfEnd : to, f = from > start ? from : start;
    if (f > end)
        return [];
    return storePayouts({ payEvery: st.shelfFreq === 'week' ? 'week' : st.shelfFreq === '2weeks' ? '2weeks' : 'month', payNext: start }, f, end);
}
function nextPayout(st) {
    let t = localToday();
    return storePayouts(st, t, calAdd(t, 62))[0] || '';
}
function payScheduleText(st) {
    if (!st.payEvery)
        return st.payFreq || '';
    let n = nextPayout(st);
    return PAY_EVERY.find(([k]) => k === st.payEvery)[1] + (n ? ` · next ${shortDate(n)}` : '');
}

// ---- Everything on the calendar between two dates ----
function calItems(from, to) {
    let out = [], set = calSet(), inR = s => s && s >= from && s <= to;
    for (let m of data.markets) {
            if (m.status === 'cancelled' || m.status === 'declined')
                continue;
            let type = isPlanning(m) ? 'planning' : isApplied(m) ? 'applied' : 'market';
            if (!set[type])
                continue;
            let days = m.days?.length ? m.days : m.date ? [{ date: m.date }] : [];
            if (type === 'planning' && inR(m.applyBy))
                out.push({ key: 'apply:' + m.id, type, date: m.applyBy, title: 'Apply: ' + m.name, sub: 'Last day to apply', mid: m.id, remind: m.remindDays });
            if (type === 'applied' && inR(m.hearBy))
                out.push({ key: 'hear:' + m.id, type, date: m.hearBy, title: 'Hear back: ' + m.name, sub: 'Should hear back by today', mid: m.id, remind: m.remindDays });
            days.forEach((d, i) => {
                if (inR(d.date))
                    out.push({ key: 'mkt:' + m.id + ':' + i, type, date: d.date, time: d.start || '', end: d.end || '', title: m.name, sub: (type === 'market' ? (m.completed ? 'Market · completed' : 'Market') : type === 'applied' ? 'Market · applied, waiting to hear' : 'Market · planning to apply') + (days.length > 1 ? ` · day ${i + 1} of ${days.length}` : ''), mid: m.id, remind: type === 'market' && i === 0 && !m.completed ? m.remindDays : null });
            });
        }
    if (set.store)
        for (let st of data.stores || [])
            for (let s of storePayouts(st, from, to))
                out.push({ key: 'pay:' + st.id, type: 'store', date: s, title: st.name + ' payout', sub: `Payout · ${PAY_EVERY.find(([k]) => k === st.payEvery)[1].toLowerCase()}`, sid: st.id, remind: st.remindDays });
    if (set.shelf)
        for (let st of data.stores || [])
            for (let s of shelfDueDates(st, from, to))
                out.push({ key: 'shelf:' + st.id, type: 'shelf', date: s, title: st.name + ' shelf fee', sub: `Shelf fee ${cash(st.shelfTax ? shelfWithTax(st) : num(st.shelfFee))} · ${({ week: 'every week', '2weeks': 'every 2 weeks' })[st.shelfFreq] || 'every month'}`, sid: st.id, shelf: true, remind: st.shelfRemindDays });
    for (let e of data.events || [])
        if (inR(e.date))
            out.push({ key: 'ev:' + e.id, type: 'event', date: e.date, time: e.time || '', title: e.name, sub: 'My event', eid: e.id, remind: e.remindDays });
    return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99') || a.title.localeCompare(b.title));
}

// Reminders that have come due: from "X days before" up to the day itself
function calDue() {
    let t = localToday();
    return calItems(t, calAdd(t, 31)).filter(i => i.remind !== null && i.remind !== undefined && i.remind !== '' && calDiff(t, i.date) <= num(i.remind)).map(i => ({ ...i, rkey: i.key + '|' + i.date }));
}
function calUnseen() {
    let seen = data.calSeen || {};
    return calDue().filter(i => !seen[i.rkey]);
}
function updateCalBadge() {
    let b = $('calBadge'), n = dataLoaded ? calUnseen().length : 0;
    if (!b)
        return;
    b.classList.toggle('hidden', !n);
    $('calBtn')?.setAttribute('aria-label', n ? `Calendar, ${n} reminder${n > 1 ? 's' : ''} to look at` : 'Calendar');
}
function whenText(i) {
    let d = calDiff(localToday(), i.date), at = i.time ? ' at ' + calTime(i.time) : '';
    return d === 0 ? `Today${at}` : d === 1 ? `Tomorrow, ${calShort(i.date)}${at}` : `In ${d} days, ${calShort(i.date)}${at}`;
}

// ---- The calendar page ----
let calMode = lsGet('csCalMode', 'month') === 'week' ? 'week' : 'month', calSel = '', calMonth = '';
function openCalendar(day) {
    if (screen === 'calendar' && !day)
        return;
    go('calendar', () => {
        calSel = day || localToday();
        calMonth = calSel.slice(0, 7);
    });
}
function calendar() {
    calSel ||= localToday();
    calMonth ||= calSel.slice(0, 7);
    // Opening the calendar counts as having looked at the reminders that are due
    let due = calUnseen();
    if (due.length) {
        data.calSeen ||= {};
        due.forEach(i => data.calSeen[i.rkey] = 1);
        save();
        setTimeout(updateCalBadge, 0);
    }
    let [y, mo] = calMonth.split('-').map(Number), years = [];
    for (let k = CAL_FIRST_YEAR; k <= Math.max(new Date().getFullYear() + 5, y); k++)
        years.push(k);
    let months = Array.from({ length: 12 }, (_, k) => new Date(2000, k, 1).toLocaleDateString(undefined, { month: 'long' }));
    const arrow = (d, l) => `<button class="iconbtn sm calarrow ${d < 0 ? 'flip' : ''}" aria-label="${l}" onclick="calStep(${d})">${ic('chevr', 20)}</button>`;
    let head = `<div class="calnav">${arrow(-1, calMode === 'week' ? 'Previous week' : 'Previous month')}<div class="calpick"><span class="calselwrap"><span aria-hidden="true">${months[mo - 1]}</span><select id="calMonthSel" aria-label="Month" onchange="calPick(${y},this.value)">${months.map((n, k) => `<option value="${k + 1}" ${k + 1 === mo ? 'selected' : ''}>${n}</option>`).join('')}</select></span><span class="calselwrap"><span aria-hidden="true">${y}</span><select id="calYearSel" aria-label="Year" onchange="calPick(this.value,${mo})">${years.map(k => `<option ${k === y ? 'selected' : ''}>${k}</option>`).join('')}</select></span></div>${arrow(1, calMode === 'week' ? 'Next week' : 'Next month')}</div><div class="seg calmode" role="radiogroup" aria-label="Calendar view">${[['month', 'Month'], ['week', 'Week']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${calMode === k}" class="${calMode === k ? 'on' : ''}" onclick="setCalMode('${k}')">${l}</button>`).join('')}</div>`;
    return `<div class="row"><h2>Calendar</h2><button class="iconbtn sm" aria-label="Calendar settings" title="Calendar settings" onclick="openCalSettings()">${ic('gear', 21)}</button></div><div class="panel calpanel">${head}${calMode === 'week' ? calWeek() : calGrid(y, mo)}</div>${calDayPanel()}${calLegend()}`;
}
function calGrid(y, mo) {
    let first = new Date(y, mo - 1, 1, 12), start = calAdd(calYmd(first), -first.getDay()), t = localToday(), end = calAdd(start, 41), items = calItems(start, end), by = {};
    items.forEach(i => (by[i.date] ||= []).push(i));
    let wk = Array.from({ length: 7 }, (_, k) => new Date(2000, 9, 1 + k).toLocaleDateString(undefined, { weekday: 'narrow' })), cells = '';
    // 2000-10-01 was a Sunday
    let rows = calDiff(start, calYmd(new Date(y, mo, 0, 12))) >= 35 ? 6 : 5;
    for (let k = 0; k < rows * 7; k++) {
        let s = calAdd(start, k), list = by[s] || [], out = s.slice(0, 7) !== calMonth;
        cells += `<button type="button" class="calday ${out ? 'out' : ''} ${s === t ? 'today' : ''} ${s === calSel ? 'sel' : ''}" aria-label="${esc(calLong(s))}${list.length ? `, ${list.length} on the calendar` : ''}" aria-pressed="${s === calSel}" onclick="calPickDay('${s}')"><span class="calnum">${calD(s).getDate()}</span>${list.slice(0, 2).map(i => `<span class="calbar" style="--c:${calColor(i.type)}">${esc(i.title)}</span>`).join('')}${list.length > 2 ? `<span class="calmore">+${list.length - 2}</span>` : ''}</button>`;
    }
    return `<div class="calgrid calwk">${wk.map(w => `<span aria-hidden="true">${w}</span>`).join('')}</div><div class="calgrid">${cells}</div>`;
}
function calWeek() {
    let sd = calD(calSel), start = calAdd(calSel, -sd.getDay()), t = localToday(), items = calItems(start, calAdd(start, 6)), by = {};
    items.forEach(i => (by[i.date] ||= []).push(i));
    let rows = '';
    for (let k = 0; k < 7; k++) {
        let s = calAdd(start, k), list = by[s] || [], d = calD(s);
        rows += `<div class="calwrow ${s === t ? 'today' : ''} ${s === calSel ? 'sel' : ''}"><button type="button" class="calwday" aria-label="${esc(calLong(s))}" onclick="calPickDay('${s}')"><span class="muted">${d.toLocaleDateString(undefined, { weekday: 'short' })}</span><b>${d.getDate()}</b></button><div class="calwitems">${list.map(i => calChip(i)).join('') || `<button type="button" class="linkbtn calwempty" onclick="calPickDay('${s}')">Nothing planned</button>`}</div></div>`;
    }
    return `<div class="calweek">${rows}</div>`;
}
function calChip(i) {
    return `<button type="button" class="calchip" style="--c:${calColor(i.type)}" onclick="openCalItem('${esc(i.key)}','${i.date}')"><span class="caldot" aria-hidden="true"></span><span class="grow"><b>${esc(i.title)}</b>${i.time ? `<span class="muted block">${calTime(i.time)}${i.end ? ' – ' + calTime(i.end) : ''}</span>` : ''}</span></button>`;
}
function calDayPanel() {
    let list = calItems(calSel, calSel), t = localToday();
    return `<div class="panel calday-panel"><div class="row"><h3 style="margin:0">${esc(calSel === t ? 'Today · ' + calShort(calSel) : calLong(calSel))}</h3><button class="small" onclick="openEventForm('','${calSel}')">+ Add event</button></div><div class="callist">${list.map(i => `<button type="button" class="calrow" style="--c:${calColor(i.type)}" onclick="openCalItem('${esc(i.key)}','${i.date}')"><span class="caldot" aria-hidden="true"></span><span class="grow"><b>${esc(i.title)}</b><span class="muted block">${esc([i.time ? calTime(i.time) + (i.end ? ' – ' + calTime(i.end) : '') : '', i.sub].filter(Boolean).join(' · '))}${i.remind !== null && i.remind !== undefined && i.remind !== '' ? ` · ${ic('bell', 12)} ${esc(remindLabel(i.remind))}` : ''}</span></span><span aria-hidden="true" class="calgo">›</span></button>`).join('') || '<p class="muted" style="margin:10px 0 0">Nothing on this day.</p>'}</div></div>`;
}
function calLegend() {
    let set = calSet(), shown = CAL_TYPES.filter(([k]) => set[k]);
    return `<div class="callegend">${shown.map(([k, l]) => `<span><i style="--c:${calColor(k)}"></i>${l}</span>`).join('')}</div>`;
}
function calStep(d) {
    if (calMode === 'week') {
        calSel = calAdd(calSel, 7 * d);
        calMonth = calSel.slice(0, 7);
    }
    else {
        let [y, m] = calMonth.split('-').map(Number), n = new Date(y, m - 1 + d, 1, 12);
        if (n.getFullYear() < CAL_FIRST_YEAR)
            return;
        calMonth = calYmd(n).slice(0, 7);
        calSel = calSel.slice(0, 7) === calMonth ? calSel : (calMonth === localToday().slice(0, 7) ? localToday() : calMonth + '-01');
    }
    render();
}
function calPick(y, m) {
    calMonth = `${y}-${String(m).padStart(2, '0')}`;
    let day = Math.min(num(calSel.slice(8)) || 1, new Date(y, m, 0).getDate());
    calSel = calMonth === localToday().slice(0, 7) ? localToday() : `${calMonth}-${String(day).padStart(2, '0')}`;
    render();
}
function calPickDay(s) {
    calSel = s;
    if (calMode === 'month')
        calMonth = s.slice(0, 7);
    render();
}
function setCalMode(k) {
    calMode = k;
    lsSet('csCalMode', k);
    calMonth = calSel.slice(0, 7);
    render();
}

// ---- Tapping something on the calendar ----
function openCalItem(key, date) {
    let i = calItems(date, date).find(x => x.key === key);
    if (!i)
        return;
    let when = `${calLong(i.date)}${i.time ? ' · ' + calTime(i.time) + (i.end ? ' – ' + calTime(i.end) : '') : ''}`, body = '', acts = '';
    if (i.mid) {
        let m = data.markets.find(x => x.id === i.mid);
        body = `<p class="muted" style="margin:2px 0 0">${esc(i.sub)}</p>${m.location ? `<p class="muted" style="margin:4px 0 0">${ic('pin', 13)} ${esc(m.location)}</p>` : ''}${m.completed ? '' : `<label for="calRem">Reminder</label>${remindSelect('calRem', m.remindDays)}<div class="hint">${isPlanning(m) ? 'Counts back from the apply-by date.' : isApplied(m) ? 'Counts back from the hear-back date.' : 'Counts back from the first market day.'} It pops up when you open the app.</div>`}`;
        acts = `<button onclick="closeModal();openMarket('${m.id}')">Go to market</button>${m.completed ? '' : `<button class="alt" onclick="saveItemRemind('m','${m.id}')">Save reminder</button>`}`;
    }
    else if (i.sid) {
        let st = (data.stores || []).find(x => x.id === i.sid);
        body = i.shelf ? `<p class="muted" style="margin:2px 0 0">${esc(i.sub)}</p><label for="calRem">Reminder</label>${remindSelect('calRem', st.shelfRemindDays)}<div class="hint">Counts back from each due date. Change the fee or how often it’s paid on the store’s Edit screen.</div>` : `<p class="muted" style="margin:2px 0 0">${esc(i.sub)}${st.payFreq ? ' · ' + esc(st.payFreq) : ''}</p><label for="calRem">Reminder</label>${remindSelect('calRem', st.remindDays)}<div class="hint">Counts back from each payout date. Payout dates are just for your reference.</div>`;
        acts = `<button onclick="closeModal();openStoreFromCal('${st.id}')">Go to store</button><button class="alt" onclick="saveItemRemind('${i.shelf ? 'sh' : 's'}','${st.id}')">Save reminder</button>`;
    }
    else {
        let e = data.events.find(x => x.id === i.eid);
        body = `${e.remindDays !== null && e.remindDays !== undefined ? `<p class="muted" style="margin:4px 0 0">${ic('bell', 13)} ${esc(remindLabel(e.remindDays))}</p>` : ''}`;
        acts = `<button onclick="openEventForm('${e.id}')">Edit</button><button class="danger" onclick="deleteEvent('${e.id}')">Delete</button>`;
    }
    openModal(`<div class="row" style="align-items:flex-start"><div class="grow"><span class="calkind" style="--c:${calColor(i.type)}">${esc(CAL_TYPES.find(([k]) => k === i.type)[1])}</span><h2 style="margin:8px 0 2px">${esc(i.title)}</h2><div style="font-weight:700">${esc(when)}</div></div>${closeX()}</div>${body}<div class="actions">${acts}</div>`);
}
function saveItemRemind(kind, rid) {
    let rec = kind === 'm' ? data.markets.find(x => x.id === rid) : (data.stores || []).find(x => x.id === rid), v = readRemind('calRem'), f = kind === 'sh' ? 'shelfRemindDays' : 'remindDays';
    if (!rec)
        return;
    if (v === null)
        delete rec[f];
    else
        rec[f] = v;
    save();
    closeModal();
    toast(v === null ? 'Reminder turned off.' : `Reminder set: ${remindLabel(v).toLowerCase()}.`);
}
function openStoreFromCal(sid) {
    go('storeDetail', () => { storeSelected = sid; });
}

// ---- Your own events ----
function openEventForm(eid, date) {
    let e = eid ? data.events.find(x => x.id === eid) : { date: date || calSel || localToday(), time: '' };
    if (!e)
        return;
    openModal(`<div class="row"><h2 style="margin:0">${eid ? 'Edit event' : 'Add event'}</h2>${closeX()}</div><label for="evName">Name</label><input id="evName" maxlength="80" placeholder="e.g. Pick up yarn order" value="${esc(e.name || '')}"><div class="grid keep2"><div><label for="evDate">Date</label><input id="evDate" type="date" min="${CAL_FIRST_YEAR}-01-01" value="${esc(e.date)}"></div><div><label for="evTime">Time <span class="muted">(optional)</span></label><input id="evTime" type="time" value="${esc(e.time || '')}"></div></div><label for="evRem">Reminder</label>${remindSelect('evRem', e.remindDays)}<div class="hint">A reminder pops up when you open the app, and the calendar shows a ! until you look.</div><div class="actions"><button onclick="saveEvent('${eid || ''}')">${eid ? 'Save event' : 'Add event'}</button><button class="alt" onclick="closeModal()">Cancel</button></div>`);
    if (!eid)
        setTimeout(() => $('evName')?.focus(), 60);
}
function saveEvent(eid) {
    let name = normName($('evName').value), date = $('evDate').value;
    if (!name)
        return needField('evName', 'Give the event a name.');
    if (!date)
        return needField('evDate', 'Pick a date.');
    data.events ||= [];
    let e = eid ? data.events.find(x => x.id === eid) : { id: id(), created: new Date().toISOString() };
    if (!eid)
        data.events.push(e);
    Object.assign(e, { name, date, time: $('evTime').value || '' });
    let r = readRemind('evRem');
    if (r === null)
        delete e.remindDays;
    else
        e.remindDays = r;
    // A changed date or reminder can come due again
    if (data.calDismissed)
        for (let k of Object.keys(data.calDismissed))
            if (k.startsWith('ev:' + e.id + '|'))
                delete data.calDismissed[k];
    save();
    closeModal();
    calSel = date;
    calMonth = date.slice(0, 7);
    toast(eid ? 'Event saved.' : `${name} added to your calendar.`);
}
async function deleteEvent(eid) {
    let e = data.events.find(x => x.id === eid);
    if (!e)
        return;
    closeModal();
    let snap = undoSnapshot();
    data.events = data.events.filter(x => x.id !== eid);
    save();
    render();
    offerUndo(snap, `${e.name} deleted.`);
}

// ---- Calendar settings: what syncs, and colours ----
function openCalSettings() {
    let set = calSet();
    const sw = (t) => `<div class="calsw" role="radiogroup" aria-label="${esc(CAL_TYPES.find(([k]) => k === t)[1])} colour"><button type="button" role="radio" aria-checked="${!set.colors[t]}" class="swatch ${!set.colors[t] ? 'on' : ''}" style="--c:${CAL_DEFAULT[t]}" title="App colour" onclick="setCalColor('${t}','')"><span class="sr-only">App colour</span></button>${CAL_SWATCHES.map(c => `<button type="button" role="radio" aria-checked="${set.colors[t] === c}" class="swatch ${set.colors[t] === c ? 'on' : ''}" style="--c:${c}" title="${c}" onclick="setCalColor('${t}','${c}')"><span class="sr-only">${c}</span></button>`).join('')}</div>`;
    const row = ([k, l, sub]) => `<div class="calsetrow ${set[k] ? '' : 'off'}"><div class="row" style="align-items:flex-start">${k === 'event' ? `<span><b>${l}</b><span class="muted block">${sub}. Always shown.</span></span>` : `<label class="check calshow"><input type="checkbox" ${set[k] ? 'checked' : ''} onchange="setCalSync('${k}',this.checked)"><span><b>${l}</b><span class="muted block">${sub}</span></span></label>`}<span class="calkind" style="--c:${calColor(k)}">Colour</span></div>${set[k] ? sw(k) : ''}</div>`;
    openModal(`<div class="row"><h2 style="margin:0">Calendar settings</h2>${closeX()}</div><p class="hint" style="margin-top:6px">Tick what shows on your calendar, and pick a colour for each. The first circle follows your app colour. Store payout and shelf fee dates come from each store’s Edit screen.</p>${CAL_TYPES.map(row).join('')}<div class="actions"><button onclick="closeModal()">Done</button></div>`);
}
function calSaveSet(fn) {
    let c = { ...(data.settings.cal || {}) };
    c.colors = { ...(c.colors || {}) };
    fn(c);
    data.settings.cal = c;
    save();
    render();
    openCalSettings();
}
function setCalSync(k, on) {
    calSaveSet(c => {
        // Splitting the old all-markets switch into one per step
        if (c.markets === false) {
            c.planning ??= false;
            c.applied ??= false;
            c.market ??= false;
        }
        delete c.markets;
        c[k === 'store' ? 'stores' : k] = !!on;
    });
}
function setCalColor(t, c) {
    calSaveSet(s => {
        if (c)
            s.colors[t] = c;
        else
            delete s.colors[t];
    });
}

// ---- Pop-ups, one at a time in the same box (only the words change between them) ----
let promptQ = [], promptOn = false;
function queuePrompt(p) {
    return new Promise(res => {
        promptQ.push({ ...p, res });
        if (!promptOn)
            nextPrompt();
    });
}
function nextPrompt() {
    let p = promptQ.shift(), o = $('appPrompt');
    if (!p) {
        o?.remove();
        promptOn = false;
        return;
    }
    promptOn = true;
    if (!o) {
        o = document.createElement('div');
        o.id = 'appPrompt';
        o.className = 'modal dialog';
        o.style.zIndex = '1200';
        o.innerHTML = `<div class="panel modal-card dialog-card promptcard" role="alertdialog" aria-modal="true" aria-labelledby="prT" aria-describedby="prM"><span class="prkind" id="prK"></span><h3 id="prT"></h3><p id="prM" class="dlg-msg"></p><div class="actions dlg-actions" id="prA"></div></div>`;
        document.body.appendChild(o);
    }
    $('prK').innerHTML = `${ic(p.icon || 'bell', 15)} ${esc(p.kind || '')}`;
    $('prT').textContent = p.title;
    $('prM').textContent = p.msg;
    $('prA').innerHTML = p.buttons.map(([v, l, c]) => `<button class="${c || ''}" data-v="${esc(v)}">${esc(l)}</button>`).join('');
    $('prA').onclick = e => {
        let b = e.target.closest('button[data-v]');
        if (!b)
            return;
        $('prA').onclick = null;
        p.res(b.dataset.v);
        nextPrompt();
    };
    setTimeout(() => $('prA')?.lastElementChild?.focus(), 30);
}

// ---- Checking for reminders: 1.5 seconds after the app opens or comes back, and each minute while it's open ----
let calGateOpen, calTimer = null, calQueued = new Set();
window.calGate = new Promise(r => calGateOpen = r);
setTimeout(() => calGateOpen(), 8000);
function calCheckSoon() {
    clearTimeout(calTimer);
    calTimer = setTimeout(calCheck, 1500);
}
function calCheck() {
    if (!dataLoaded || loadFailed || String(screen).startsWith('auth') || document.hidden)
        return calGateOpen();
    // Wait for a tutorial to finish first
    if ($('tutLayer')) {
        calTimer = setTimeout(calCheck, 5000);
        return;
    }
    let t = localToday(), gone = k => (k.split('|')[1] || '') < calAdd(t, -1), dirty = false;
    for (let o of [data.calDismissed, data.calSeen])
        if (o)
            for (let k of Object.keys(o))
                if (gone(k)) {
                    delete o[k];
                    dirty = true;
                }
    if (dirty)
        save();
    let done = data.calDismissed || {};
    for (let i of calDue()) {
        if (done[i.rkey] || calQueued.has(i.rkey))
            continue;
        calQueued.add(i.rkey);
        queuePrompt({ kind: 'Reminder', icon: 'bell', title: i.title, msg: whenText(i) + (i.type === 'store' ? '. A payout is due.' : '.'), buttons: [['open', 'Open calendar', 'alt'], ['ok', 'Got it', 'aqua']] }).then(v => {
            calQueued.delete(i.rkey);
            data.calDismissed ||= {};
            data.calDismissed[i.rkey] = 1;
            save();
            if (v === 'open') {
                promptQ.forEach(q => q.kind === 'Reminder' && q.res('later'));
                promptQ = promptQ.filter(q => q.kind !== 'Reminder');
                openCalendar(i.date);
            }
        });
    }
    updateCalBadge();
    calGateOpen();
}
(function calBoot() {
    let tries = 0, w = setInterval(() => {
        if (dataLoaded || ++tries > 120) {
            clearInterval(w);
            calCheckSoon();
        }
    }, 250);
    setInterval(() => !document.hidden && !promptOn && calCheck(), 60e3);
    document.addEventListener('visibilitychange', () => !document.hidden && calCheckSoon());
})();
