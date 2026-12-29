// Accounts and cloud sync with Supabase: sign-in, upload/download, keeping devices and tabs in step
// Part of The Makers Nook app. Files load in the order listed in index.html.

// ===== Accounts & cloud sync (Supabase) =====
const SB_URL = 'https://jrxapujzegvsjgljzxrp.supabase.co', SB_KEY = 'sb_publishable_AV-UcJTr3h_YDD-lzLlJ7A_7MSUOq9a', SB_BUCKET = 'user-files', OTP_LEN = 6;
let session = lsGet('csSession', null), syncMeta = lsGet('csSync', {}), syncState = 'idle', syncError = '', applyingRemote = false, pushTimer = null, syncBusy = null, syncAgain = false, authFlow = {}, syncView = null, authBusy = false;
const signedIn = () => !!(session && session.user && session.user.id);
const tms = s => s ? Date.parse(s) || 0 : 0;
function saveSyncMeta() {
    lsSet('csSync', syncMeta);
}
class SbError extends Error {
    constructor(m, status, code) {
        super(m);
        this.status = status;
        this.code = code;
    }
}
async function sbFetch(path, { method = 'GET', body, headers = {}, auth = true, raw = false } = {}) {
    let h = { apikey: SB_KEY, ...headers };
    if (auth) {
        await ensureToken();
        if (!session?.access_token)
            throw new SbError('Please sign in again.', 401, 'no_session');
        h.Authorization = 'Bearer ' + session.access_token;
    }
    if (body !== undefined && !(body instanceof Blob)) {
        h['Content-Type'] = 'application/json';
        body = JSON.stringify(body);
    }
    let r;
    try {
        r = await fetch(SB_URL + path, { method, headers: h, body });
    }
    catch (e) {
        throw new SbError('offline', 0, 'network');
    }
    if (!r.ok) {
        let j = {};
        try {
            j = await r.json();
        }
        catch {
        }
        let err = new SbError(j.msg || j.message || j.error_description || j.error || ('Error ' + r.status), r.status, String(j.error_code || j.code || j.error || ''));
        err.reasons = j.weak_password?.reasons || [];
        throw err;
    }
    if (raw)
        return r;
    let t = await r.text();
    return t ? JSON.parse(t) : null;
}
function setSession(s) {
    if (s && s.access_token) {
        let u = s.user || session?.user || {};
        session = { access_token: s.access_token, refresh_token: s.refresh_token || session?.refresh_token, expires_at: Number(s.expires_at) || Math.floor(Date.now() / 1000) + (Number(s.expires_in) || 3600), user: { id: u.id, email: u.email } };
        if (u.email)
            lsSet('csLastEmail', u.email);
    }
    else
        session = null;
    lsSet('csSession', session);
}
let refreshing = null, lastUserCheck = 0, lostShown = false;
function ensureToken() {
    if (!session || session.expires_at - 90 > Date.now() / 1000)
        return Promise.resolve();
    if (!refreshing)
        refreshing = (async () => {
            try {
                setSession(await sbFetch('/auth/v1/token?grant_type=refresh_token', { method: 'POST', auth: false, body: { refresh_token: session.refresh_token } }));
            }
            catch (e) {
                if (e.status >= 400 && e.status < 500) {
                    setSession(null);
                    setTimeout(() => lostAccount('signedout'), 0);
                }
                throw e;
            }
            finally {
                refreshing = null;
            }
        })();
    return refreshing;
}
const authApi = {
    signUp: (email, password) => sbFetch('/auth/v1/signup', { method: 'POST', auth: false, body: { email, password } }),
    verify: (email, token, type) => sbFetch('/auth/v1/verify', { method: 'POST', auth: false, body: { email, token, type } }),
    resend: email => sbFetch('/auth/v1/resend', { method: 'POST', auth: false, body: { type: 'signup', email } }),
    signIn: (email, password) => sbFetch('/auth/v1/token?grant_type=password', { method: 'POST', auth: false, body: { email, password } }),
    recover: email => sbFetch('/auth/v1/recover', { method: 'POST', auth: false, body: { email } }),
    updatePassword: password => sbFetch('/auth/v1/user', { method: 'PUT', body: { password } }),
    signOut: () => sbFetch('/auth/v1/logout?scope=local', { method: 'POST' }).catch(() => {
    })
};
function friendlyAuth(e) {
    let m = String(e?.message || ''), c = String(e?.code || ''), st = e?.status || 0;
    if (c === 'network')
        return "Couldn't connect. Check your internet and try again.";
    if (c === 'invalid_credentials' || /invalid login/i.test(m))
        return "That email and password don't match. Try again, or tap Forgot password.";
    if (c === 'otp_expired' || /expired|invalid.*(token|otp|code)|(token|otp).*invalid/i.test(m))
        return 'That code is wrong or has expired. Check the newest email, or tap Send a new code.';
    if (c.includes('rate_limit') || st === 429)
        return 'Too many tries or emails in a short time. Please wait a few minutes and try again.';
    if (c === 'weak_password' || /password should|weak password/i.test(m)) {
        if (/pwned|leak|known|common/i.test(m) || (e?.reasons || []).includes('pwned'))
            return 'That password has shown up in a data leak elsewhere, so it isn’t safe. Please choose a different one.';
        if (/character of each|characters?:/i.test(m) || (e?.reasons || []).includes('characters')) {
            let need = [];
            if (/zABCDEFGHIJ/.test(m)) need.push('a letter');
            else {
                if (/abcdefghijklmnopqrstuvwxyz/.test(m)) need.push('a lowercase letter');
                if (/ABCDEFGHIJKLMNOPQRSTUVWXYZ/.test(m)) need.push('a capital letter');
            }
            if (/0123456789/.test(m)) need.push('a number');
            if (/!@#\$%\^&\*/.test(m)) need.push('a symbol like ! or @');
            return need.length ? `Your password needs at least ${need.length > 1 ? need.slice(0, -1).join(', ') + ' and ' + need[need.length - 1] : need[0]}, and at least 8 characters.` : 'Your password needs a mix of letters, numbers and symbols, and at least 8 characters.';
        }
        return 'Choose a stronger password with at least 8 characters.';
    }
    if (c === 'user_already_exists' || c === 'email_exists' || /already (registered|exists)/i.test(m))
        return 'An account with this email already exists. Sign in instead.';
    if (c === 'email_address_invalid' || /invalid.*email|email.*invalid/i.test(m))
        return "That email address doesn't look right.";
    if (c === 'manual_linking_disabled' || /manual linking/i.test(m))
        return 'Connecting Google isn’t switched on yet. Please try again later.';
    if (c === 'identity_already_exists' || /identity.*already/i.test(m))
        return 'That Google account is already used by a different Makers Nook account.';
    if (c === 'no_session')
        return 'You have been signed out. Please sign in again.';
    if (st >= 500)
        return "The cloud service isn't responding right now. Try again in a minute.";
    return m || 'Something went wrong. Please try again.';
}
// ---- Cloud storage ----
const filePath = pid => `${session.user.id}/patterns/${encodeURIComponent(pid)}`;
const patMeta = p => ({ id: p.id, name: p.name, date: p.date, mime: p.mime, thumb: p.thumb || '', thumbCustom: !!p.thumbCustom });
async function cloudGet() {
    let r = await sbFetch(`/rest/v1/app_data?select=data,updated_at&user_id=eq.${session.user.id}`);
    return r && r[0] || null;
}
async function cloudHead() {
    let r = await sbFetch(`/rest/v1/app_data?select=updated_at&user_id=eq.${session.user.id}`);
    return r && r[0] || null;
}
async function cloudPut(payload, at) {
    await sbFetch('/rest/v1/app_data?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: { user_id: session.user.id, data: payload, updated_at: at } });
}
async function fileUp(p) {
    await sbFetch(`/storage/v1/object/${SB_BUCKET}/${filePath(p.id)}`, { method: 'POST', headers: { 'Content-Type': p.mime || p.blob.type || 'application/octet-stream', 'x-upsert': 'true' }, body: p.blob });
}
async function fileDown(pid, mime) {
    let r = await sbFetch(`/storage/v1/object/authenticated/${SB_BUCKET}/${filePath(pid)}`, { raw: true });
    let b = await r.blob();
    return mime ? new Blob([b], { type: mime }) : b;
}
async function fileDel(paths) {
    if (paths.length)
        await sbFetch(`/storage/v1/object/${SB_BUCKET}`, { method: 'DELETE', body: { prefixes: paths } });
}
async function fileListAll() {
    let r = await sbFetch(`/storage/v1/object/list/${SB_BUCKET}`, { method: 'POST', body: { prefix: session.user.id + '/patterns/', limit: 1000, offset: 0 } });
    return (r || []).filter(o => o.name).map(o => `${session.user.id}/patterns/${o.name}`);
}
// ---- Change tracking (hooks into saving) ----
const _flushSave = flushSave, _pdfPut = pdfPut, _pdfDelete = pdfDelete;
flushSave = function () {
    let q = _flushSave();
    markDirty();
    return q;
};
pdfPut = async function (v) {
    await _pdfPut(v);
    markDirty();
};
pdfDelete = async function (pid) {
    await _pdfDelete(pid);
    if (!applyingRemote && syncMeta.userId) {
        syncMeta.pats = syncMeta.pats || {};
        if (syncMeta.pats[pid]) {
            (syncMeta.del = syncMeta.del || []).push(pid);
            delete syncMeta.pats[pid];
        }
        saveSyncMeta();
    }
    markDirty();
};
function markDirty() {
    if (applyingRemote || !syncMeta.userId)
        return;
    syncMeta.dirty = true;
    syncMeta.dirtyAt = new Date().toISOString();
    saveSyncMeta();
    schedulePush();
}
function schedulePush(ms = 3000) {
    if (!signedIn())
        return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(syncNow, ms);
}
// ---- Sync engine ----
function syncNow() {
    clearTimeout(pushTimer);
    if (loadFailed)
        return Promise.resolve();
    if (syncBusy) {
        syncAgain = true;
        return syncBusy;
    }
    syncBusy = (async () => {
        try {
            do {
                syncAgain = false;
                await syncOnce();
            } while (syncAgain);
        }
        finally {
            syncBusy = null;
        }
    })();
    return syncBusy;
}
async function syncOnce() {
    if (!signedIn() || syncMeta.userId !== session.user.id)
        return;
    if (!navigator.onLine)
        return setSync('offline');
    setSync('syncing');
    try {
        if (Date.now() - lastUserCheck > 60000) {
            try {
                await sbFetch('/auth/v1/user');
                lastUserCheck = Date.now();
            }
            catch (e) {
                if (e.code === 'user_not_found' || /does not exist|not found/i.test(e.message) || e.status === 404) {
                    setSync('idle');
                    return lostAccount('deleted');
                }
                throw e;
            }
        }
        // Any difference from the save this device last saw or sent means another device saved since.
        // (Compared for equality, not "newer", so a phone or computer with its clock set wrong can't hide changes.)
        let head = await cloudHead();
        if (head && tms(head.updated_at) !== tms(syncMeta.lastServerAt)) {
            // Another device saved changes since this one last synced. If this device also has changes it
            // hasn't sent (usually made offline), combine both; otherwise just take the account's version.
            if (syncMeta.dirty)
                await mergeRemote();
            else
                await pullApply();
        }
        else if ((syncMeta.retry || []).length)
            await retryDownloads();
        if (syncMeta.dirty)
            await pushAll();
        syncMeta.lastOkAt = Date.now();
        saveSyncMeta();
        setSync('ok');
    }
    catch (e) {
        console.warn('Sync', e);
        setSync(e.code === 'network' ? 'offline' : 'error', friendlyAuth(e));
    }
}
// ---- Combining changes from two devices (three-way merge) ----
// base = the account's data as this device last saw it; local = this device now; remote = the account now.
// Whatever only one side changed is kept. Records are matched by id, so new sales, receipts and products
// from both devices are all kept, and something deleted on one side stays deleted unless the other side edited it.
// Stock counts changed on both sides add up both changes (2 sold on the phone + 3 made on the tablet).
// Anything else changed on both sides: the account's (newest saved) version wins.
const mSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const mObj = v => v && typeof v === 'object' && !Array.isArray(v);
const mRecs = a => Array.isArray(a) && a.every(x => mObj(x) && x.id != null);
function merge3(base, local, remote, key = '', parent = '') {
    if (mSame(local, remote) || mSame(base, local))
        return remote;
    if (mSame(base, remote))
        return local;
    if (Array.isArray(local) && Array.isArray(remote) && mRecs(local) && mRecs(remote) && (base === undefined || mRecs(base)))
        return mergeById(base || [], local, remote, key);
    if (mObj(local) && mObj(remote)) {
        let b = mObj(base) ? base : {}, out = {};
        for (let k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
            let v = merge3(b[k], local[k], remote[k], k, key);
            if (v !== undefined)
                out[k] = v;
        }
        return out;
    }
    if (typeof local === 'number' && typeof remote === 'number' && typeof base === 'number' && (key === 'stock' || parent === 'items'))
        return Math.max(0, Math.round((base + (local - base) + (remote - base)) * 1000) / 1000);
    return remote === undefined ? local : remote;
}
function mergeById(base, local, remote, key) {
    let B = new Map(base.map(x => [x.id, x])), L = new Map(local.map(x => [x.id, x])), R = new Map(remote.map(x => [x.id, x])), out = [];
    for (let id of new Set([...R.keys(), ...L.keys()])) {
        let v = merge3(B.get(id), L.get(id), R.get(id), '', key);
        if (v !== undefined)
            out.push(v);
    }
    return out;
}
async function saveSyncBase(d) {
    try {
        await idbSet('app', 'syncBase', typeof d === 'string' ? JSON.parse(d) : JSON.parse(JSON.stringify(d)));
    }
    catch (e) {
        console.warn('Sync base', e);
    }
}
async function mergeRemote() {
    let row = await cloudGet();
    if (!row)
        return;
    let base = await idbGet('app', 'syncBase').catch(() => null);
    if (!base) {
        // No record of what the account looked like before (first sync after this update): old behaviour, but keep a copy
        await keepUnsyncedCopy();
        return pullApply(row);
    }
    let remote = { ...(row.data || {}) }, pats = remote._patterns;
    delete remote._patterns;
    const clean = d => normalizeData(JSON.parse(JSON.stringify(d)));
    let remoteN = clean(remote), merged = merge3(clean(base), clean(data), remoteN);
    // Safety copy of this device's version, in case anything needs checking later (not shown unless needed)
    await idbSet('app', 'unsynced', { at: new Date().toISOString(), since: syncMeta.lastServerAt || '', merged: true, data: JSON.parse(JSON.stringify(data)) }).catch(() => {});
    await pullApply({ ...row, data: { ...merged, _patterns: pats }, base: remoteN });
    // Send the combined version back so every device ends up with it
    syncMeta.dirty = true;
    syncMeta.dirtyAt = new Date().toISOString();
    saveSyncMeta();
}
async function keepUnsyncedCopy() {
    let at = new Date().toISOString();
    await idbSet('app', 'unsynced', { at, since: syncMeta.lastServerAt || '', data: JSON.parse(JSON.stringify(data)) });
    lsSet('csUnsynced', at);
    setTimeout(() => appAlert('Another of your devices saved newer changes, so this device now shows those.\n\nChanges made here that hadn’t been sent yet (for example while offline) were kept as a copy. Find it in Settings › Backup & import › Backup & restore.'), 0);
}
// replace = true only when the person chose to put this device's data into the account (first upload / Replace account data).
async function pushAll(onProgress, replace = false) {
    syncMeta.pats = syncMeta.pats || {};
    syncMeta.del = syncMeta.del || [];
    let startedAt = syncMeta.dirtyAt;
    if (syncMeta.del.length) {
        await fileDel(syncMeta.del.map(filePath));
        syncMeta.del = [];
        saveSyncMeta();
    }
    let local = await pdfAll(), up = local.filter(p => !syncMeta.pats[p.id] && p.blob), i = 0;
    onProgress?.(0, up.length);
    for (let p of up) {
        try {
            await fileUp(p);
            syncMeta.pats[p.id] = 1;
        }
        catch (e) {
            if (e.code === 'network' || e.status === 401 || e.status >= 500)
                throw e;
            console.warn('Upload skipped', p.name, e);
            syncMeta.pats[p.id] = 'skip';
            flash(`“${p.name}” is too large to save to your account. It stays on this phone.`);
        }
        saveSyncMeta();
        onProgress?.(++i, up.length);
    }
    // Photos go up once each as files (js/photos.js); the data row only carries their references
    await pushPhotos();
    // Last check right before saving: if another device saved in the meantime, combine its changes first
    // so this save never replaces something this device hasn't seen.
    let head = await cloudHead();
    if (!replace && head && tms(head.updated_at) !== tms(syncMeta.lastServerAt))
        await mergeRemote();
    let at = new Date().toISOString(), sent = JSON.stringify(data);
    await cloudPut({ ...JSON.parse(sent), _patterns: local.filter(p => syncMeta.pats[p.id] === 1).map(patMeta) }, at);
    syncMeta.lastServerAt = at;
    await saveSyncBase(sent);
    if (syncMeta.dirtyAt === startedAt)
        syncMeta.dirty = false;
    saveSyncMeta();
    cleanupPhotos().catch(e => console.warn('Photo cleanup', e));
}
async function pullApply(row, onProgress) {
    row = row || await cloudGet();
    if (!row)
        return;
    let d = { ...(row.data || {}) }, pats = Array.isArray(d._patterns) ? d._patterns : [];
    delete d._patterns;
    let baseSnap = row.base || JSON.parse(JSON.stringify(d));
    syncMeta.pats = syncMeta.pats || {};
    applyingRemote = true;
    try {
        data = normalizeData(d);
        // Data saved by an older version may still hold photos as text: move them out, then send the lighter data back
        let movedPhotos = externalizePhotos(data);
        await (saveQueue = saveQueue.then(photosWritten).then(() => idbSet('app', 'data', data)));
        let local = await pdfAll(), byId = Object.fromEntries(local.map(p => [p.id, p])), cloudIds = new Set(pats.map(p => p.id));
        for (let p of local)
            if (!cloudIds.has(p.id) && syncMeta.pats[p.id] === 1) {
                await _pdfDelete(p.id);
                delete syncMeta.pats[p.id];
            }
        for (let m of pats) {
            let l = byId[m.id];
            if (!l)
                continue;
            syncMeta.pats[m.id] = 1;
            if (l.name !== m.name || (m.thumb && l.thumb !== m.thumb))
                await _pdfPut({ ...l, name: m.name, thumb: m.thumb || l.thumb, thumbCustom: !!m.thumbCustom, thumbTried: true });
        }
        syncMeta.retry = pats.filter(m => !byId[m.id]);
        syncMeta.lastServerAt = row.updated_at;
        await saveSyncBase(baseSnap);
        syncMeta.dirty = false;
        if (movedPhotos || local.some(p => !cloudIds.has(p.id) && !syncMeta.pats[p.id])) {
            syncMeta.dirty = true;
            syncMeta.dirtyAt = new Date().toISOString();
        }
        saveSyncMeta();
    }
    finally {
        applyingRemote = false;
    }
    await refreshPdfs();
    onProgress?.(0, syncMeta.retry.length);
    await retryDownloads(onProgress);
    // Photos made on another device: bring them to this phone so they show offline too
    await fetchMissingPhotos().catch(e => console.warn('Photos', e));
    softRender();
}
async function retryDownloads(onProgress) {
    let list = syncMeta.retry || [], i = 0;
    for (let m of list.slice()) {
        try {
            let blob = await fileDown(m.id, m.mime);
            applyingRemote = true;
            try {
                await _pdfPut({ id: m.id, name: m.name, date: m.date, mime: m.mime, thumb: m.thumb || '', thumbCustom: !!m.thumbCustom, thumbTried: !!m.thumb, blob });
            }
            finally {
                applyingRemote = false;
            }
            syncMeta.pats[m.id] = 1;
            syncMeta.retry = syncMeta.retry.filter(x => x.id !== m.id);
            saveSyncMeta();
        }
        catch (e) {
            if (e.code === 'network')
                throw e;
            console.warn('Pattern download', m.name, e);
        }
        onProgress?.(++i, list.length);
    }
    if (list.length)
        await refreshPdfs();
}
function isBusyScreen() {
    let a = document.activeElement;
    return /^auth/.test(screen) || ['productForm', 'materialForm', 'marketForm', 'marketInfo', 'marketTodo', 'settingsPricing', 'settingsTax', 'settingsAccount'].includes(screen) || marketSaleMode || !!$('modal') || !!$('appDialog') || !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
}
function softRender() {
    if (isBusyScreen())
        return;
    try {
        render();
    }
    catch (e) {
        console.warn(e);
        view('home');
    }
}
function ago(t) {
    let s = (Date.now() - t) / 1000;
    if (s < 60)
        return 'just now';
    if (s < 3600)
        return Math.floor(s / 60) + ' min ago';
    return new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function syncText() {
    if (!signedIn())
        return '';
    if (syncMeta.userId !== session.user.id)
        return 'Setup not finished';
    if (syncState === 'syncing')
        return 'Syncing…';
    if (syncState === 'offline')
        return 'Offline · changes are saved on this phone and will sync later';
    if (syncState === 'error')
        return "Couldn't reach the cloud · your changes are saved on this phone";
    if (syncMeta.dirty)
        return 'Waiting to sync…';
    return syncMeta.lastOkAt ? 'All synced · ' + ago(syncMeta.lastOkAt) : 'Not synced yet';
}
function syncStripInner() {
    let ready = signedIn() && syncMeta.userId === session.user.id;
    return `${ic(syncState === 'ok' && !syncMeta.dirty ? 'cloud' : 'sync', 20)}<span class="grow">${esc(syncText())}</span>${ready ? (syncState === 'syncing' ? '' : '<button class="small alt" onclick="syncNow()">Sync now</button>') : '<button class="small" onclick="afterAuth()">Finish setup</button>'}`;
}
function setSync(s, msg) {
    syncState = s;
    syncError = msg || '';
    let e = $('syncStatus');
    if (e)
        e.innerHTML = syncStripInner();
}
// ---- Local data helpers ----
function countsOf() {
    let ph = 0;
    for (let x of [...data.products, ...data.materials])
        ph += Array.isArray(x.photos) && x.photos.length ? x.photos.length : (x.photo ? 1 : 0);
    return { products: data.products.length, materials: data.materials.length, markets: data.markets.length, sales: data.sales.length, photos: ph, patterns: pdfCache.length };
}
function hasLocalData() {
    let c = countsOf();
    return !!(c.products || c.materials || c.markets || c.sales || c.patterns);
}
function localSummary() {
    let c = countsOf();
    return [[c.products, 'product'], [c.materials, 'material'], [c.patterns, 'pattern'], [c.markets, 'market']].filter(x => x[0]).map(([n, w]) => `${n} ${w}${n === 1 ? '' : 's'}`).join(', ') || 'some data';
}
async function clearLocal() {
    clearTimeout(saveTimer);
    saveTimer = null;
    clearTimeout(pushTimer);
    await saveQueue;
    applyingRemote = true;
    try {
        await idbDel('app', 'data');
        await idbDel('app', 'syncBase').catch(() => {});
        await idbDel('app', 'unsynced').catch(() => {});
        lsSet('csUnsynced', null);
        for (let p of await pdfAll())
            await _pdfDelete(p.id);
        await photoClearLocal();
    }
    finally {
        applyingRemote = false;
    }
}
// ---- Google sign-in ----
// Website: Supabase sends the person to Google and back to this page with the sign-in in the address (#access_token=…).
// Phone app: the phone's own Google account picker gives an ID token, which Supabase turns into a session.
// An existing email account with the same Gmail address is joined automatically, so its data comes along.
const GOOGLE_WEB_CLIENT = '169547986205-394r6qtl5do07bqmllps3o2qi9nc1erh.apps.googleusercontent.com';
let socialReady = null, accountIds = null;
function nativeSocial() {
    return window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.SocialLogin : null;
}
function googleBtn(cls = 'btn-wide btn-white') {
    return `<button type="button" class="${cls} gbtn" onclick="googleSignIn()"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg> Continue with Google</button>`;
}
// Apple: switch on once the Apple Developer account, the Apple keys and Supabase's Apple provider are set up.
// Apple is offered in the iPhone/iPad app only (native sign-in); the website and the Android app show Google only.
const APPLE_READY = true, APP_BUNDLE_ID = 'ca.themakersnook.app';
// iPhone/iPad Google sign-in needs its own "iOS" client from Google Cloud (bundle ID ca.themakersnook.app). Paste it here.
const GOOGLE_IOS_CLIENT = '169547986205-9t18beqors8mcbj1objok15l3brjh811.apps.googleusercontent.com';
const PROVIDER_NAME = { google: 'Google', apple: 'Apple' };
const appPlatform = () => window.Capacitor?.getPlatform?.() || 'web';
function appleAvailable() {
    return APPLE_READY && appPlatform() === 'ios';
}
function appleBtn(cls = 'btn-wide btn-dark') {
    return appleAvailable() ? `<button type="button" class="${cls}" onclick="appleSignIn()">Continue with Apple</button>` : '';
}
async function sha256Hex(t) {
    let b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
// Phone app: asks the phone's own Google or Apple sign-in for an ID token. Returns null if the person closes it.
async function nativeIdToken(sl, provider) {
    let cfg = { google: { webClientId: GOOGLE_WEB_CLIENT } };
    if (appPlatform() === 'ios') {
        if (GOOGLE_IOS_CLIENT)
            cfg.google.iOSClientId = GOOGLE_IOS_CLIENT;
        cfg.apple = { clientId: APP_BUNDLE_ID };
    }
    socialReady = socialReady || sl.initialize(cfg);
    try {
        await socialReady;
    }
    catch (e) {
        socialReady = null;
        throw e;
    }
    let rawNonce = '', options = {};
    if (provider === 'apple') {
        rawNonce = [...crypto.getRandomValues(new Uint8Array(32))].map(x => x.toString(16).padStart(2, '0')).join('');
        options = { scopes: ['email', 'name'], nonce: await sha256Hex(rawNonce) };
    }
    let r;
    try {
        r = await sl.login({ provider, options });
    }
    catch (e) {
        // Closing the account picker is not an error.
        if (/cancel|dismiss|user.*(closed|abort)|1001/i.test(String(e?.message || e)))
            return null;
        throw new Error(`${PROVIDER_NAME[provider]} sign-in didn’t work: ` + (e?.message || e));
    }
    if (typeof repaintHeader === 'function')
        setTimeout(repaintHeader, 50);
    let res = r?.result || r || {}, tok = res.idToken || res.identityToken;
    if (!tok)
        throw new Error(`${PROVIDER_NAME[provider]} didn’t send a sign-in. Please try again.`);
    return { tok, rawNonce, givenName: res.profile?.givenName || '', code: res.authorizationCode || res.accessToken?.token || '' };  // the plugin's default mode passes Apple's authorization code as accessToken.token
}
function idTokenBody(provider, t, link) {
    let b = { provider, id_token: t.tok };
    if (t.rawNonce)
        b.nonce = t.rawNonce;
    if (link)
        b.link_identity = true;
    return b;
}
// Apple only shares the person's name the very first time, so keep it for the greeting.
function keepGivenName(n) {
    if (n && !data.settings.userName) {
        data.settings.userName = n;
        save();
    }
}
async function socialSignIn(provider) {
    if (!navigator.onLine)
        return appAlert("You're offline. Connect to the internet to sign in.");
    let sl = nativeSocial();
    if (!sl) {
        lsSet('csOAuth', 'signin:' + provider);
        location.href = `${SB_URL}/auth/v1/authorize?provider=${provider}&redirect_to=${encodeURIComponent(location.origin + '/')}`;
        return;
    }
    await busy(async () => {
        let t = await nativeIdToken(sl, provider);
        if (!t)
            return;
        setSession(await sbFetch('/auth/v1/token?grant_type=id_token', { method: 'POST', auth: false, body: idTokenBody(provider, t) }));
        authFlow = { purpose: 'signin', via: provider, email: session.user.email };
        accountIds = null;
        keepGivenName(t.givenName);
        await afterAuth();
    });
}
// Adds Google or Apple as another way into the account you're signed in to. Your data stays the same.
async function connectSocial(provider) {
    if (!navigator.onLine)
        return appAlert("You're offline. Connect to the internet first.");
    let sl = nativeSocial(), nm = PROVIDER_NAME[provider];
    if (sl)
        return busy(async () => {
            await ensureToken();
            let t = await nativeIdToken(sl, provider);
            if (!t)
                return;
            let uid = session.user.id, r = await sbFetch('/auth/v1/token?grant_type=id_token', { method: 'POST', body: idTokenBody(provider, t, true) });
            if (r?.access_token && r.user?.id === uid)
                setSession(r);
            accountIds = null;
            render();
            flash(`${nm} is connected. You can sign in with it next time.`);
        });
    await busy(async () => {
        await ensureToken();
        let r = await sbFetch(`/auth/v1/user/identities/authorize?provider=${provider}&skip_http_redirect=true&redirect_to=${encodeURIComponent(location.origin + '/')}`);
        if (!r?.url)
            throw new Error(`Couldn’t start connecting ${nm}. Please try again.`);
        lsSet('csOAuth', 'link:' + provider);
        location.href = r.url;
    });
}
const googleSignIn = () => socialSignIn('google'), appleSignIn = () => socialSignIn('apple');
const connectGoogle = () => connectSocial('google'), connectApple = () => connectSocial('apple');
async function loadAccountIds() {
    if (accountIds || !signedIn() || !navigator.onLine)
        return;
    accountIds = 'loading';
    try {
        let u = await sbFetch('/auth/v1/user');
        accountIds = (u?.identities || []).map(i => i.provider);
    }
    catch {
        accountIds = null;
        return;
    }
    if (screen === 'settingsAccount')
        render();
}
// Settings › Account: which sign-ins this account has, and buttons to add the others.
function googleRow() {
    if (!signedIn())
        return '';
    if (!Array.isArray(accountIds)) {
        loadAccountIds();
        return '';
    }
    const done = (p, sub) => `<div class="menu-row static"><span class="tic aqua">${ic('check', 18)}</span><span class="grow"><b>${PROVIDER_NAME[p]} connected</b><span class="muted">${sub}</span></span></div>`;
    let hasG = accountIds.includes('google'), hasA = accountIds.includes('apple'), rows = '';
    rows += hasG ? done('google', 'You can sign in with Google on any phone, tablet or computer')
        : menuRow('user', 'Connect Google', hasA ? 'Use an Android phone too? Connect Google to sign in there. Your data stays the same' : 'Sign in with Google next time. Your data stays the same', 'connectGoogle()');
    if (hasA)
        rows += done('apple', 'You can sign in with Apple in the iPhone and iPad app');
    else if (appleAvailable())
        rows += menuRow('user', 'Connect Apple', 'Sign in with Apple on iPhone and iPad. Your data stays the same', 'connectApple()');
    return rows;
}
// ---- Flow ----
async function busy(fn) {
    if (authBusy)
        return;
    authBusy = true;
    document.body.classList.add('busy');
    try {
        await fn();
    }
    catch (e) {
        console.warn(e);
        await appAlert(friendlyAuth(e));
    }
    finally {
        authBusy = false;
        document.body.classList.remove('busy');
    }
}
function authSwap(s) {
    let em = $('suEmail') || $('siEmail') || $('fpEmail');
    if (em)
        authFlow.email = em.value.trim();
    screen = s;
    render();
    scrollTo(0, 0);
}
function useLocalOnly() {
    lsSet('csLocalOnly', true);
    view('home');
}
function soon(n) {
    flash(`${n} sign-in is coming soon. Use email for now.`);
}
async function afterAuth() {
    if (!signedIn())
        return view('authWelcome');
    let uid = session.user.id;
    await refreshPdfs();
    if (syncMeta.userId === uid) {
        lsSet('csLocalOnly', null);
        view('home');
        syncNow();
        return;
    }
    let row;
    try {
        row = await cloudGet();
    }
    catch (e) {
        await appAlert(friendlyAuth(e) + '\n\nYou can finish setting up later in Settings › Account.');
        if (/^auth/.test(screen))
            view('home');
        return;
    }
    if (row) {
        if (hasLocalData()) {
            let useCloud = await appDialog({ title: 'This phone already has data', message: `Your account already has saved data, and this phone has its own (${localSummary()}).\n\nUse your account's data on this phone? The phone's current data will be replaced.`, ok: "Use account's data", cancel: "Keep this phone's" });
            if (!useCloud) {
                if (!await appConfirm("Replace everything saved in your account with this phone's data? This changes it on all your devices.", { ok: 'Replace account data', danger: true }))
                    return afterAuth();
                return startUpload();
            }
        }
        return startDownload(row);
    }
    view('authSetup');
}
async function startUpload() {
    syncMeta = { userId: session.user.id, pats: {}, del: [], dirty: true, dirtyAt: new Date().toISOString() };
    saveSyncMeta();
    lsSet('csLocalOnly', null);
    syncView = { mode: 'up', phase: 'patterns', i: 0, n: pdfCache.length };
    view('authSync');
    await runSyncView(() => pushAll((i, n) => {
        syncView.i = i;
        syncView.n = n;
        drawSync();
    }, true));
}
async function startDownload(row) {
    applyingRemote = true;
    try {
        for (let p of await pdfAll())
            await _pdfDelete(p.id);
        await photoClearLocal();
    }
    finally {
        applyingRemote = false;
    }
    await refreshPdfs();
    syncMeta = { userId: session.user.id, pats: {}, del: [] };
    saveSyncMeta();
    lsSet('csLocalOnly', null);
    syncView = { mode: 'down', phase: 'data', i: 0, n: (row?.data?._patterns || []).length };
    view('authSync');
    await runSyncView(() => pullApply(row, (i, n) => {
        syncView.phase = 'patterns';
        syncView.i = i;
        syncView.n = n;
        drawSync();
    }));
}
async function runSyncView(fn) {
    try {
        await fn();
        syncView.phase = 'done';
        syncMeta.lastOkAt = Date.now();
        saveSyncMeta();
        setSync('ok');
    }
    catch (e) {
        console.warn(e);
        syncView.phase = 'error';
        syncView.error = friendlyAuth(e);
    }
    drawSync();
}
function retrySyncView() {
    let up = syncView?.mode === 'up';
    syncView = { ...syncView, phase: up ? 'patterns' : 'data', i: 0, error: '' };
    drawSync();
    runSyncView(up ? () => pushAll((i, n) => {
        syncView.i = i;
        syncView.n = n;
        drawSync();
    }, true) : () => pullApply(null, (i, n) => {
        syncView.phase = 'patterns';
        syncView.i = i;
        syncView.n = n;
        drawSync();
    }));
}
function drawSync() {
    if (screen === 'authSync')
        render();
}
function finishAuth() {
    let nm = data.settings.userName;
    view('home');
    flash(nm ? `You're all set, ${nm}!` : "You're all set!");
}
// ---- Actions ----
async function doSignup() {
    let email = $('suEmail').value.trim().toLowerCase(), pw = $('suPass').value;
    if (!/^\S+@\S+\.\S+$/.test(email))
        return needField('suEmail', 'Enter your email address.');
    if (pw.length < 8)
        return needField('suPass', 'Choose a password with at least 8 characters.');
    if ($('suPass2') && $('suPass2').value !== pw)
        return needField('suPass2', 'The passwords don’t match. Type the same password in both boxes.');
    await busy(async () => {
        let r = await authApi.signUp(email, pw);
        authFlow = { purpose: 'signup', email, pw };
        if (r && r.access_token) {
            setSession(r);
            return afterAuth();
        }
        let u = r?.user || r;
        if (u && Array.isArray(u.identities) && !u.identities.length) {
            await appAlert('An account with this email already exists. Sign in instead.');
            return authSwap('authSignin');
        }
        go('authVerify');
    });
}
async function doSignin() {
    let email = $('siEmail').value.trim().toLowerCase(), pw = $('siPass').value;
    if (!/^\S+@\S+\.\S+$/.test(email))
        return needField('siEmail', 'Enter your email address.');
    if (!pw)
        return needField('siPass', 'Enter your password.');
    await busy(async () => {
        authFlow = { purpose: 'signin', email };
        try {
            setSession(await authApi.signIn(email, pw));
        }
        catch (e) {
            if (e.code === 'email_not_confirmed' || /not confirmed/i.test(e.message)) {
                authFlow.purpose = 'signup';
                authFlow.pw = pw;
                try {
                    await authApi.resend(email);
                }
                catch {
                }
                await appAlert('Please confirm your email first. We just sent you a new email.');
                return go('authVerify');
            }
            throw e;
        }
        await afterAuth();
    });
}
async function doForgot() {
    let email = $('fpEmail').value.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email))
        return needField('fpEmail', 'Enter the email address you signed up with.');
    await busy(async () => {
        await authApi.recover(email);
        authFlow = { purpose: 'recovery', email };
        go('authVerify');
    });
}
async function doLinkConfirmed() {
    if (!authFlow.pw) {
        await appAlert('Sign in with your email and password to continue.');
        return authSwap('authSignin');
    }
    await busy(async () => {
        try {
            setSession(await authApi.signIn(authFlow.email, authFlow.pw));
        }
        catch (e) {
            if (e.code === 'email_not_confirmed' || /not confirmed/i.test(e.message))
                return appAlert("Your email isn't confirmed yet. Open the newest email from The Makers Nook and tap the link in it, then try again.");
            throw e;
        }
        delete authFlow.pw;
        await afterAuth();
    });
}
function otpBoxes() {
    return [...document.querySelectorAll('#otp input')];
}
function otpInput(el, e) {
    let boxes = otpBoxes(), v = el.value.replace(/\D/g, '');
    if (e && e.inputType === 'insertText' && v.length === 2)
        v = v.slice(-1);
    if (v.length > 1) {
        let i = +el.dataset.i;
        for (let ch of v) {
            if (i >= boxes.length)
                break;
            boxes[i++].value = ch;
        }
        boxes[Math.min(i, boxes.length - 1)].focus();
    }
    else {
        el.value = v;
        if (v && el.nextElementSibling)
            el.nextElementSibling.focus();
    }
    if (boxes.every(b => b.value))
        doVerify();
}
function otpKey(e, el) {
    if (e.key === 'Backspace' && !el.value && el.previousElementSibling) {
        e.preventDefault();
        el.previousElementSibling.value = '';
        el.previousElementSibling.focus();
    }
}
async function doVerify() {
    let code = otpBoxes().map(b => b.value).join('');
    if (code.length < OTP_LEN)
        return appAlert(`Enter the ${OTP_LEN}-digit code from the email.`);
    await busy(async () => {
        let rec = authFlow.purpose === 'recovery', r;
        try {
            r = await authApi.verify(authFlow.email, code, rec ? 'recovery' : 'email');
        }
        catch (e) {
            if (rec || e.code === 'network')
                throw e;
            try {
                r = await authApi.verify(authFlow.email, code, 'signup');
            }
            catch {
                throw e;
            }
        }
        setSession(r);
        if (rec)
            return view('authNewPassword');
        await afterAuth();
    });
    if (screen === 'authVerify') {
        for (let b of otpBoxes())
            b.value = '';
        otpBoxes()[0]?.focus();
    }
}
async function resendCode() {
    await busy(async () => {
        if (authFlow.purpose === 'recovery')
            await authApi.recover(authFlow.email);
        else
            await authApi.resend(authFlow.email);
        flash('A new email is on its way.');
    });
}
async function saveNewPassword(fid, inModal) {
    let pw = $(fid).value;
    if (pw.length < 8)
        return needField(fid, 'Choose a password with at least 8 characters.');
    if ($(fid + '2') && $(fid + '2').value !== pw)
        return needField(fid + '2', 'The passwords don’t match. Type the same password in both boxes.');
    await busy(async () => {
        await authApi.updatePassword(pw);
        if (inModal) {
            closeModal();
            flash('Password changed.');
        }
        else if (authFlow.viaLink) {
            setSession(null);
            authFlow = { done: 'password' };
            view('authLinkDone');
        }
        else {
            flash('New password saved.');
            await afterAuth();
        }
    });
}
async function finishSetup(mode) {
    let nm = normName($('setName')?.value || '');
    if (mode === 'fresh' && !await appConfirm('Start fresh? The data on this phone will be removed. Download a backup first (Settings › Backup & import) if you want to keep a copy.', { ok: 'Start fresh', danger: true }))
        return;
    if (nm)
        data.settings.userName = nm;
    if (mode === 'fresh') {
        let s = data.settings;
        applyingRemote = true;
        try {
            for (let p of await pdfAll())
                await _pdfDelete(p.id);
        }
        finally {
            applyingRemote = false;
        }
        data = normalizeData({ settings: s });
        await refreshPdfs();
    }
    await (saveQueue = saveQueue.then(() => idbSet('app', 'data', data)));
    startUpload();
}
function openChangePassword() {
    openModal(`<div class="row"><h2 style="margin:0">Change password</h2>${closeX()}</div><label for="npw">New password</label>${pwField('npw', 'new-password', `onkeydown="if(event.key==='Enter')saveNewPassword('npw',true)"`)}<div class="hint">At least 8 characters</div><label for="npw2">Confirm new password</label>${pwField('npw2', 'new-password', `onkeydown="if(event.key==='Enter')saveNewPassword('npw',true)"`)}<div class="actions"><button onclick="saveNewPassword('npw',true)">Save password</button></div>`);
    setTimeout(() => $('npw')?.focus(), 60);
}
async function signOut() {
    if (syncMeta.dirty && navigator.onLine) {
        flash('Syncing your last changes…');
        await syncNow();
    }
    let unsynced = syncMeta.dirty;
    if (!await appDialog({ title: 'Sign out?', message: (unsynced ? "Some changes haven't synced yet. If you sign out now they will be lost.\n\n" : '') + 'Everything is saved in your account. Signing out removes it from this device; sign in again any time to get it back.', ok: 'Sign out', cancel: 'Cancel', danger: unsynced }))
        return;
    await authApi.signOut();
    await clearLocal();
    setSession(null);
    syncMeta = {};
    saveSyncMeta();
    lsSet('csLocalOnly', null);
    location.reload();
}
// Apple's rule: deleting an account that uses Sign in with Apple must also disconnect it from Apple.
// On iPhone/iPad, confirm once more with Apple to get a fresh code, and the server revokes the Apple tokens.
// Never blocks the deletion: if it can't be done, the person can still remove the app in their Apple ID settings.
async function appleRevokeBeforeDelete() {
    let sl = nativeSocial();
    if (!sl || !appleAvailable())
        return;
    try {
        let u = await sbFetch('/auth/v1/user');
        if (!(u?.identities || []).some(i => i.provider === 'apple'))
            return;
        await appAlert('Your account uses Sign in with Apple. Confirm with Apple one last time so The Makers Nook is also removed from your Apple ID.', 'One more step');
        let t = await nativeIdToken(sl, 'apple');
        if (!t)
            return;
        let r = t.code ? await sbFetch('/functions/v1/apple-revoke', { method: 'POST', body: { code: t.code } }) : null;
        if (!r?.ok || r.skipped)
            throw new Error(r?.error || 'no code');
    }
    catch (e) {
        console.warn('Apple revoke', e);
        await appAlert("The Makers Nook couldn't be removed from your Apple ID automatically. Your account will still be deleted. To remove it yourself: iPhone Settings › your name › Sign-In & Security › Sign in with Apple › The Makers Nook › Stop Using Apple ID.", 'Apple ID');
    }
}
async function deleteAccount() {
    if (!await appDialog({ title: 'Delete your account?', message: 'This permanently deletes your account and everything saved in it: products, materials, markets, sales, photos and patterns, on every device.\n\nDownload a backup first (Settings › Backup & import) if you might want any of it.', ok: 'Continue', cancel: 'Cancel', danger: true }))
        return;
    if (!await confirmTypedDelete())
        return;
    if (!navigator.onLine)
        return appAlert('You need an internet connection to delete your account.');
    await appleRevokeBeforeDelete();
    await busy(async () => {
        flash('Deleting your account…');
        let uid = session.user.id;
        await fileDel(await fileListAll());
        await fileDel(await photoListCloud());
        await sbFetch(`/rest/v1/app_data?user_id=eq.${uid}`, { method: 'DELETE' });
        await sbFetch('/rest/v1/rpc/delete_user', { method: 'POST', body: {} });
        await clearLocal();
        setSession(null);
        syncMeta = {};
        saveSyncMeta();
        lsSet('csLocalOnly', null);
        lsSet('csLastEmail', null);
        await appAlert('Your account and everything in it has been deleted.');
        location.reload();
    });
}
async function authBoot() {
    let h = new URLSearchParams(location.hash.slice(1)), q = new URLSearchParams(location.search), oauth = lsGet('csOAuth', null);
    if (oauth)
        lsSet('csOAuth', null);
    if (oauth && (h.get('access_token') || h.get('error_description') || q.get('error_description'))) {
        try {
            history.replaceState(null, '', location.pathname);
        }
        catch {
        }
        let err = h.get('error_description') || q.get('error_description');
        if (err)
            setTimeout(() => appAlert(friendlyAuth({ message: err, code: h.get('error_code') || q.get('error_code') || '' }) + (String(oauth).startsWith('link') ? '' : '\n\nYou can also sign in with your email and password.')), 300);
        else {
            let prevSession = session;
            setSession({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_in: h.get('expires_in'), expires_at: h.get('expires_at'), user: {} });
            try {
                let u = await sbFetch('/auth/v1/user');
                setSession({ ...session, user: { id: u.id, email: u.email } });
                accountIds = (u.identities || []).map(i => i.provider);
                authFlow = { purpose: 'signin', via: String(oauth).split(':')[1] || 'google', email: u.email };
                if (String(oauth).startsWith('link'))
                    setTimeout(() => flash(`${PROVIDER_NAME[String(oauth).split(':')[1]] || 'Google'} is connected. You can sign in with it next time.`), 400);
            }
            catch (e) {
                console.warn(e);
                setSession(prevSession);
                setTimeout(() => appAlert(friendlyAuth(e)), 300);
            }
        }
    }
    else if (h.get('access_token') || h.get('error_description')) {
        try {
            history.replaceState(null, '', location.pathname + location.search);
        }
        catch {
        }
        if (h.get('error_description'))
            setTimeout(() => appAlert((h.get('error_code') === 'otp_expired' ? 'That email link has expired or was already used. ' : '') + 'Please sign in, or ask for a new code.'), 300);
        else {
            let prevSession = session;
            setSession({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_in: h.get('expires_in'), expires_at: h.get('expires_at'), user: {} });
            try {
                let u = await sbFetch('/auth/v1/user');
                if (h.get('type') === 'recovery') {
                    session.user = { id: u.id, email: u.email };
                    lsSet('csSession', session);
                    authFlow = { purpose: 'recovery', email: u.email, viaLink: true };
                    screen = 'authNewPassword';
                    return;
                }
                lsSet('csLastEmail', u.email);
                let keep = signedIn() && session.user.id === u.id && syncMeta.userId === u.id;
                if (!keep)
                    setSession(prevSession);
                authFlow = { done: 'email', email: u.email };
                screen = 'authLinkDone';
                return;
            }
            catch (e) {
                console.warn(e);
                setSession(prevSession);
            }
        }
    }
    if (signedIn()) {
        if (syncMeta.userId === session.user.id) {
            syncNow();
            return;
        }
        await afterAuth();
        return;
    }
    if (!syncMeta.userId && !lsGet('csLocalOnly', false))
        screen = 'authWelcome';
}
// ---- Account deleted / signed out elsewhere ----
async function lostAccount(kind) {
    if (lostShown || !syncMeta.userId)
        return;
    lostShown = true;
    clearTimeout(pushTimer);
    let wasDeleted = kind === 'deleted';
    if (wasDeleted)
        setSession(null);
    let remove = await appDialog({ title: wasDeleted ? 'This account was deleted' : "You've been signed out", message: (wasDeleted ? 'It may have been deleted from another device.' : 'Your account may have been deleted on another device, or your sign-in expired.') + " The data on this phone hasn't been touched.\n\nKeep using it on this phone, or remove it?", ok: 'Remove it from this phone', cancel: 'Keep it on this phone', danger: true });
    if (remove && await appConfirm('Remove all products, materials, markets, sales, photos and patterns from this phone? This cannot be undone.', { ok: 'Remove', danger: true })) {
        await clearLocal();
        setSession(null);
        syncMeta = {};
        saveSyncMeta();
        lsSet('csLocalOnly', null);
        location.reload();
        return;
    }
    if (wasDeleted) {
        syncMeta = {};
        saveSyncMeta();
        lsSet('csLocalOnly', true);
    }
    lostShown = false;
    setSync('idle');
    if (/^auth/.test(screen))
        view('home');
    else
        softRender();
    flash(wasDeleted ? "You're now using the app without an account. Your data is on this phone." : 'Your data is on this phone. Sign in again any time in Settings › Account.');
}
// ===== Keep the installed app and browser tabs in step =====
let myStamp = '', lastSquareRef = null, tabReloading = false;
(() => {
    const _fs = flushSave;
    flushSave = function () {
        let q = _fs();
        q.then(() => {
            myStamp = Date.now() + ':' + Math.random().toString(36).slice(2);
            lsSet('csStamp', myStamp);
        });
        return q;
    };
})();
(() => {
    const _pp = pdfPut, _pd = pdfDelete;
    pdfPut = async function (v) {
        await _pp(v);
        myStamp = Date.now() + ':p';
        lsSet('csStamp', myStamp);
    };
    pdfDelete = async function (pid) {
        await _pd(pid);
        myStamp = Date.now() + ':d';
        lsSet('csStamp', myStamp);
    };
})();
async function reloadFromOtherTab() {
    if (tabReloading || !dataLoaded)
        return;
    tabReloading = true;
    try {
        clearTimeout(saveTimer);
        saveTimer = null;
        await saveQueue;
        await loadData();
        await refreshPdfs();
        myStamp = lsGet('csStamp', '');
        if (lastSquareRef && data.orders.some(o => o.payment?.ref === lastSquareRef)) {
            let quick = saleKind === 'quick', o = data.orders.find(o => o.payment.ref === lastSquareRef);
            lastSquareRef = null;
            marketSaleMode = false;
            resetSale();
            closeOverlays();
            navStack = [];
            if (quick)
                screen = 'quickSale';
            else {
                marketSelected = o.marketId || marketSelected;
                screen = 'marketDetail';
            }
            render();
            scrollTo(0, 0);
            toast(`Card payment approved · ${cash(o.total)}. Sale saved.`);
            return;
        }
        if (lastSquareRef && !lsGet('csSquarePending', null)) {
            lastSquareRef = null;
        }
        softRender();
    }
    catch (e) {
        console.warn('Reload from other tab', e);
    }
    finally {
        tabReloading = false;
    }
}
