// Pattern viewer: pencil, eraser and note circles drawn on a pattern, kept with the account (data.patternInk).
// Stored per pattern as { s: strokes, n: notes }. Positions are fractions of the page (0–1), so they stay put at any zoom.
//   stroke: { p: page index, c: colour, pts: [x, y, x, y, …] }
//   note:   { id, p: page index, x, y, c: colour, t: text }
const INK_COLOURS = [['#2f80ed', 'Blue'], ['#d6336c', 'Pink'], ['#2f9e44', 'Green'], ['#f08c00', 'Orange'], ['#222222', 'Black'], ['#ffffff', 'White']];
Object.assign(ICONS, {
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    eraser: '<path d="M7 20h13"/><path d="M4.5 15.5 14 6a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 19H8z"/><path d="m9.5 10.5 5 5"/>',
    note: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/><path d="M9 11h6M9 14h4"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'
});
let inkTool = '', inkUndo = [], inkStroke = null, inkOpenNote = '', inkErasing = false, inkChanged = false;
function inkColour() {
    let c = lsGet('csInkColour', INK_COLOURS[0][0]);
    return INK_COLOURS.some(x => x[0] === c) ? c : INK_COLOURS[0][0];
}
function inkPid() {
    return $('viewer')?.dataset.pattern || '';
}
function inkData(pid = inkPid()) {
    let d = data.patternInk?.[pid];
    return { s: Array.isArray(d?.s) ? d.s : [], n: Array.isArray(d?.n) ? d.n : [] };
}
function setInkData(pid, d) {
    data.patternInk ||= {};
    if (d.s.length || d.n.length)
        data.patternInk[pid] = d;
    else
        delete data.patternInk[pid];
}
function inkToolsHtml() {
    let b = (t, icon, label) => `<button type="button" class="small alt inktool ${inkTool === t ? 'on' : ''}" aria-pressed="${inkTool === t}" onclick="setInkTool('${t}')">${ic(icon, 15)} ${label}</button>`;
    return `<div class="inkbar" id="inkBar">${b('pencil', 'pencil', 'Pencil')}${b('eraser', 'eraser', 'Eraser')}${b('note', 'note', 'Add note')}<span class="grow"></span><button type="button" class="small alt inkicon" onclick="inkUndoLast()" aria-label="Undo">${ic('undo', 17)}</button><button type="button" class="small alt inkicon inkdot" onclick="toggleInkColours()" aria-label="Colour" aria-expanded="false"><span style="background:${inkColour()}"></span></button><div class="inkcolours hidden" id="inkColours" role="group" aria-label="Colour">${INK_COLOURS.map(([c, n]) => `<button type="button" aria-label="${n}" aria-pressed="${c === inkColour()}" class="${c === inkColour() ? 'on' : ''}" style="background:${c}" onclick="pickInkColour('${c}')"></button>`).join('')}</div></div>`;
}
function drawInkBar() {
    let bar = $('inkBar');
    if (bar)
        bar.outerHTML = inkToolsHtml();
    let b = $('vbody');
    b?.classList.toggle('inking', inkTool === 'pencil' || inkTool === 'eraser');
}
function setInkTool(t) {
    inkTool = inkTool === t ? '' : t;
    if (inkTool && patArm)
        armPatternMark();
    drawInkBar();
    patVtip(inkTool === 'pencil' ? 'Draw on the pattern. Tap Pencil again to scroll.' : inkTool === 'eraser' ? 'Rub over a mark to erase it. Tap Eraser again to scroll.' : inkTool === 'note' ? 'Tap the spot on the pattern where you want the note.' : '', inkTool ? 3500 : 0);
}
function toggleInkColours(force) {
    let p = $('inkColours'), btn = document.querySelector('.inkdot');
    if (!p)
        return;
    let open = force ?? p.classList.contains('hidden');
    p.classList.toggle('hidden', !open);
    btn?.setAttribute('aria-expanded', String(open));
}
function pickInkColour(c) {
    lsSet('csInkColour', c);
    let open = inkOpenNote && inkData().n.find(x => x.id === inkOpenNote);
    if (open) {
        // Picking a colour while a note is open changes that note's circle
        inkSnap();
        open.c = c;
        inkSave();
    }
    drawInkBar();
    drawInk();
}
// One undo step per stroke, erase or note change, for the pattern that's open
function inkSnap() {
    let pid = inkPid();
    if (!pid)
        return;
    inkUndo.push({ pid, d: JSON.stringify(inkData(pid)) });
    if (inkUndo.length > 40)
        inkUndo.shift();
}
function inkUndoLast() {
    let pid = inkPid(), i = inkUndo.map(x => x.pid).lastIndexOf(pid);
    if (i < 0)
        return patVtip('Nothing to undo.', 1800);
    let step = inkUndo.splice(i, 1)[0];
    setInkData(pid, JSON.parse(step.d));
    inkOpenNote = '';
    save();
    drawInk();
}
function inkSave() {
    let pid = inkPid();
    if (!pid)
        return;
    setInkData(pid, inkData(pid));
    save();
}
// ---- Drawing the layer on each page ----
function inkPageLayer(box, i) {
    let L = box.querySelector(':scope > .inklayer');
    if (!L) {
        L = document.createElement('div');
        L.className = 'inklayer';
        L.dataset.page = i;
        box.appendChild(L);
    }
    return L;
}
function drawInk() {
    let pid = inkPid(), b = $('vbody');
    if (!pid || !b)
        return;
    let d = inkData(pid), pages = patPages();
    pages.forEach((box, i) => {
        let w = box.clientWidth, h = box.clientHeight;
        if (!w || !h)
            return;
        let L = inkPageLayer(box, i), sw = Math.max(2, w * 0.006);
        let strokes = d.s.filter(s => s.p === i).map(s => {
            let pts = [];
            for (let k = 0; k + 1 < s.pts.length; k += 2)
                pts.push((s.pts[k] * w).toFixed(1) + ',' + (s.pts[k + 1] * h).toFixed(1));
            return pts.length === 1 ? `<circle cx="${pts[0].split(',')[0]}" cy="${pts[0].split(',')[1]}" r="${sw / 2}" fill="${s.c}"/>` : `<polyline points="${pts.join(' ')}" fill="none" stroke="${s.c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
        }).join('');
        let notes = d.n.filter(n => n.p === i), num1 = id => d.n.findIndex(x => x.id === id) + 1;
        L.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${strokes}</svg>${notes.map(n => `<button type="button" class="inknote ${n.c === '#ffffff' ? 'light' : ''}" style="left:${n.x * w}px;top:${n.y * h}px;background:${n.c}" onclick="openInkNote('${n.id}')" aria-label="Note ${num1(n.id)}">${num1(n.id)}</button>`).join('')}${notes.filter(n => n.id === inkOpenNote).map(n => inkNoteBox(n, w, h, num1(n.id))).join('')}`;
    });
}
function inkNoteBox(n, w, h, k) {
    let bw = Math.min(250, w - 16), left = Math.max(8, Math.min(w - bw - 8, n.x * w - bw / 2)), below = n.y * h + 20, top = below + 170 > h ? Math.max(8, n.y * h - 190) : below;
    return `<div class="inkbox" style="left:${left}px;top:${top}px;width:${bw}px;border-color:${n.c === '#ffffff' ? '#b9add3' : n.c}" onpointerdown="event.stopPropagation()"><b style="color:${n.c === '#ffffff' ? 'var(--ink)' : n.c}">Note ${k}</b><label for="inkText" class="sr">Note</label><textarea id="inkText" maxlength="500" placeholder="Type your note" oninput="inkNoteText('${n.id}', this.value)">${esc(n.t || '')}</textarea><div class="row"><button type="button" class="small alt" onclick="deleteInkNote('${n.id}')">Delete</button><button type="button" class="small" onclick="closeInkNote()">Minimize</button></div></div>`;
}
function openInkNote(nid) {
    if (inkTool === 'eraser' || inkTool === 'pencil')
        return;
    inkOpenNote = inkOpenNote === nid ? '' : nid;
    drawInk();
    if (inkOpenNote)
        setTimeout(() => $('inkText')?.focus(), 30);
}
function inkNoteText(nid, t) {
    let n = inkData().n.find(x => x.id === nid);
    if (!n)
        return;
    if (!inkChanged) {
        inkSnap();
        inkChanged = true;
    }
    n.t = t.slice(0, 500);
    clearTimeout(inkNoteText.t);
    inkNoteText.t = setTimeout(inkSave, 500);
}
function closeInkNote() {
    let pid = inkPid(), d = inkData(pid), n = d.n.find(x => x.id === inkOpenNote);
    // A note left empty is removed when it's closed
    if (n && !String(n.t || '').trim())
        d.n = d.n.filter(x => x !== n);
    setInkData(pid, d);
    inkOpenNote = '';
    inkChanged = false;
    save();
    drawInk();
}
function deleteInkNote(nid) {
    inkSnap();
    let pid = inkPid(), d = inkData(pid);
    d.n = d.n.filter(x => x.id !== nid);
    setInkData(pid, d);
    inkOpenNote = '';
    save();
    drawInk();
    patVtip('Note deleted. Tap Undo to bring it back.', 2500);
}
// ---- Touch: draw, erase, place notes ----
function inkPointOn(e) {
    let pages = patPages();
    for (let i = 0; i < pages.length; i++) {
        let r = pages[i].getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom)
            return { i, x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, r };
    }
    return null;
}
function inkDown(e) {
    if (!inkTool || !inkPid() || e.target.closest('.inknote,.inkbox'))
        return;
    toggleInkColours(false);
    let at = inkPointOn(e);
    if (!at)
        return;
    if (inkTool === 'note') {
        if (inkOpenNote)
            closeInkNote();
        inkSnap();
        let pid = inkPid(), d = inkData(pid), n = { id: id(), p: at.i, x: +at.x.toFixed(4), y: +at.y.toFixed(4), c: inkColour(), t: '' };
        d.n.push(n);
        setInkData(pid, d);
        inkOpenNote = n.id;
        inkTool = '';
        drawInkBar();
        patVtip('', 0);
        save();
        drawInk();
        setTimeout(() => $('inkText')?.focus(), 30);
        e.preventDefault();
        return;
    }
    e.preventDefault();
    $('vbody').setPointerCapture?.(e.pointerId);
    inkSnap();
    if (inkTool === 'pencil') {
        inkStroke = { p: at.i, c: inkColour(), pts: [+at.x.toFixed(4), +at.y.toFixed(4)] };
        let d = inkData();
        d.s.push(inkStroke);
        setInkData(inkPid(), d);
        drawInk();
    }
    else {
        inkErasing = false;
        inkEraseAt(e);
    }
}
function inkMove(e) {
    if (!inkTool || !e.buttons && e.pointerType === 'mouse')
        return;
    if (inkTool === 'pencil' && inkStroke) {
        let at = inkPointOn(e);
        if (!at || at.i !== inkStroke.p)
            return;
        let n = inkStroke.pts.length, dx = (at.x - inkStroke.pts[n - 2]) * at.r.width, dy = (at.y - inkStroke.pts[n - 1]) * at.r.height;
        if (dx * dx + dy * dy < 4)
            return;
        inkStroke.pts.push(+at.x.toFixed(4), +at.y.toFixed(4));
        drawInk();
        e.preventDefault();
    }
    else if (inkTool === 'eraser' && e.buttons !== 0)
        inkEraseAt(e);
}
function inkUp() {
    if (inkStroke) {
        inkStroke = null;
        inkSave();
    }
    if (inkTool === 'eraser') {
        if (inkErasing)
            inkSave();
        else
            inkUndo.pop(); // nothing was erased: no undo step
        inkErasing = false;
    }
}
// Removes any pencil mark that passes within a finger's width of the touch
function inkEraseAt(e) {
    let at = inkPointOn(e);
    if (!at)
        return;
    let pid = inkPid(), d = inkData(pid), rad = 18, before = d.s.length;
    d.s = d.s.filter(s => {
        if (s.p !== at.i)
            return true;
        for (let k = 0; k + 1 < s.pts.length; k += 2) {
            let dx = (s.pts[k] - at.x) * at.r.width, dy = (s.pts[k + 1] - at.y) * at.r.height;
            if (dx * dx + dy * dy < rad * rad)
                return false;
        }
        return true;
    });
    if (d.s.length !== before) {
        inkErasing = true;
        setInkData(pid, d);
        drawInk();
    }
    e.preventDefault?.();
}
function inkAttach() {
    let b = $('vbody');
    if (!b || b.dataset.ink)
        return;
    b.dataset.ink = '1';
    b.addEventListener('pointerdown', inkDown);
    b.addEventListener('pointermove', inkMove);
    b.addEventListener('pointerup', inkUp);
    b.addEventListener('pointercancel', inkUp);
}
// Hook into the viewer: add the tool row for patterns, draw marks once pages are laid out or zoom changes
const _openItemInk = openViewerItem;
openViewerItem = function (p, o = {}) {
    inkTool = '';
    inkOpenNote = '';
    _openItemInk(p, o);
    if (o.pattern) {
        $('viewer')?.querySelector('.vbar')?.insertAdjacentHTML('afterend', inkToolsHtml());
        inkAttach();
    }
};
const _afterInk = afterViewerRender;
afterViewerRender = function () {
    _afterInk();
    drawInk();
};
// Pages are laid out (sized) before they're drawn, so marks can show as soon as the "stopped here" mark does
const _markInk = drawPatMark;
drawPatMark = function () {
    _markInk();
    drawInk();
};
const _closeInk = closeViewer;
closeViewer = function () {
    if (inkOpenNote)
        closeInkNote();
    inkTool = '';
    _closeInk();
};
addEventListener('resize', () => {
    clearTimeout(drawInk.t);
    drawInk.t = setTimeout(drawInk, 150);
});
