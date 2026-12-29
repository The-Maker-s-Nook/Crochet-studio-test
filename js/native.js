// Phone app (Android / iPhone store versions): small adjustments so the web app works inside the app wrapper.
// Part of the Crochet Studio app. Files load in the order listed in index.html.
// On the website none of this runs: IS_APP is false there.

const IS_APP = !!(window.Capacitor && typeof Capacitor.isNativePlatform === 'function' && Capacitor.isNativePlatform());
function appPlugin(name) {
    return window.Capacitor?.Plugins?.[name];
}
function blobToBase64(blob) {
    return new Promise((ok, fail) => {
        let r = new FileReader();
        r.onload = () => ok(String(r.result).split(',')[1] || '');
        r.onerror = () => fail(r.error);
        r.readAsDataURL(blob);
    });
}
// Saves a file to the app's cache and opens the phone's share sheet (Save to Drive, Files, email...).
async function appShareFile(blob, name, title) {
    let fs = appPlugin('Filesystem'), sh = appPlugin('Share');
    if (!fs || !sh)
        throw new Error('Sharing is not available in this version of the app.');
    let safe = String(name || 'file').replace(/[^\w.\- ]+/g, '_'), w = await fs.writeFile({ path: safe, data: await blobToBase64(blob), directory: 'CACHE' });
    try {
        await sh.share({ title: title || safe, files: [w.uri] });
    }
    catch (e) {
        // Closing the share sheet without picking anything is not an error.
        if (!/cancel/i.test(String(e?.message || e)))
            throw e;
    }
}
// Web links open in the phone's browser, or straight in the YouTube / Instagram app when installed.
async function appOpenUrl(url) {
    let al = appPlugin('AppLauncher');
    try {
        if (al)
            return await al.openUrl({ url });
    }
    catch (e) {
        console.warn('Open link', e);
    }
    let b = appPlugin('Browser');
    if (b)
        return b.open({ url });
}
async function appOpenBlobUrl(u, name) {
    let blob = await (await fetch(u)).blob();
    return appShareFile(blob, name || viewerItem?.name || 'pattern', 'Open with');
}
if (IS_APP) {
    document.documentElement.classList.add('in-app');
    // Downloads (backups, reports) and new-tab links
    document.addEventListener('click', e => {
        let a = e.target.closest?.('a[href]');
        if (!a)
            return;
        let href = a.getAttribute('href') || '';
        if (a.hasAttribute('download') && /^(blob|data):/.test(href)) {
            e.preventDefault();
            fetch(href).then(r => r.blob()).then(b => appShareFile(b, a.getAttribute('download'))).catch(err => appAlert('Couldn’t save the file: ' + (err?.message || err)));
        }
        else if (/^https?:/i.test(href) && (a.target === '_blank' || new URL(href, location.href).host !== location.host)) {
            e.preventDefault();
            appOpenUrl(a.href);
        }
        else if (/^blob:/.test(href) && a.target === '_blank') {
            e.preventDefault();
            appOpenBlobUrl(href).catch(err => appAlert('Couldn’t open the file: ' + (err?.message || err)));
        }
    }, true);
    const webOpen = window.open.bind(window);
    window.open = function (url, target, features) {
        let u = String(url || '');
        if (/^https?:/i.test(u)) {
            appOpenUrl(u);
            return {};
        }
        if (/^blob:/.test(u)) {
            appOpenBlobUrl(u).catch(err => appAlert('Couldn’t open the file: ' + (err?.message || err)));
            return {};
        }
        return webOpen(url, target, features);
    };
    // Android back button: close a pop-up first, then step back one screen; from Home it leaves the app.
    appPlugin('App')?.addListener('backButton', ({ canGoBack }) => {
        if ($('playUpd'))
            return; // the update question needs an answer
        if (closeTopOverlay())
            return;
        if ($('viewer') || navStack.length || canGoBack)
            return history.back();
        if (screen !== 'home')
            return view('home');
        let a = appPlugin('App');
        a?.minimizeApp ? a.minimizeApp() : a?.exitApp();
    });
    // Share sheet for files: the app version supports it even where the phone's web view doesn't.
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: data => !!(data && (data.files?.length || data.url || data.text)) });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async data => {
        if (data?.files?.length) {
            for (let f of data.files)
                await appShareFile(f, f.name, data.title);
            return;
        }
        let sh = appPlugin('Share');
        if (sh)
            return sh.share({ title: data?.title, text: data?.text, url: data?.url });
    } });
}

// ---- Android: "A new version is ready" (Google Play in-app updates) ----
// When the Play Store has a newer build, offer it right in the app so testers don't have to find it in the store.
// Asks at most every 6 hours, never in the middle of a sale or over another pop-up.
let playUpdBusy = false;
async function checkPlayUpdate() {
    if (!IS_APP || playUpdBusy || window.Capacitor?.getPlatform?.() !== 'android')
        return;
    let U = appPlugin('AppUpdate');
    if (!U)
        return;
    playUpdBusy = true;
    try {
        let i = await U.getAppUpdateInfo();
        // An update that was started but not finished (app closed during it): pick it back up
        if (i.updateAvailability === 3) {
            await U.performImmediateUpdate();
            return;
        }
        if (i.updateAvailability !== 2)
            return;
        let last = Number(localStorage.getItem('csPlayUpdAsked') || 0);
        if (Date.now() - last < 6 * 3600e3)
            return;
        if (typeof marketSaleMode !== 'undefined' && marketSaleMode)
            return;
        // Its own pop-up (not the shared one), so changing screens or the back button can't close it: Update or Later must be picked
        if (!await askPlayUpdate()) {
            localStorage.setItem('csPlayUpdAsked', String(Date.now()));
            return;
        }
        if (i.immediateUpdateAllowed)
            await U.performImmediateUpdate();
        else
            await U.openAppStore();
    }
    catch (e) {
        console.warn('Play update check', e);
    }
    finally {
        playUpdBusy = false;
    }
}
function askPlayUpdate() {
    return new Promise(res => {
        document.getElementById('playUpd')?.remove();
        let o = document.createElement('div');
        o.id = 'playUpd';
        o.className = 'modal dialog';
        o.style.zIndex = '200';
        o.innerHTML = `<div class="panel modal-card dialog-card" role="alertdialog" aria-modal="true" aria-labelledby="playUpdT" aria-describedby="playUpdM"><h3 id="playUpdT">A new version is ready</h3><p id="playUpdM" class="dlg-msg">Update now to get the latest fixes and features. It takes about a minute, and your data stays safe.</p><div class="actions"><button class="alt" data-v="0">Later</button><button class="aqua" data-v="1">Update</button></div></div>`;
        o.addEventListener('click', e => {
            let b = e.target.closest('button[data-v]');
            if (!b)
                return;
            o.remove();
            res(b.dataset.v === '1');
        });
        document.body.appendChild(o);
        setTimeout(() => o.querySelector('button[data-v="1"]')?.focus(), 30);
    });
}
// Check as soon as the app opens or comes back (Google Play answers in about a second)
if (IS_APP && window.Capacitor?.getPlatform?.() === 'android') {
    if (document.readyState === 'loading')
        document.addEventListener('DOMContentLoaded', () => checkPlayUpdate());
    else
        setTimeout(checkPlayUpdate, 0);
    appPlugin('App')?.addListener?.('resume', () => checkPlayUpdate());
}

// Store app build number (0.24.<build>), shown in Settings and added to feedback emails
let nativeBuild = '';
if (IS_APP)
    appPlugin('App')?.getInfo?.().then(i => { nativeBuild = String(i?.build || '').trim(); }).catch(() => { });

// iPhone/iPad: after coming back from another app or Apple's sign-in sheet, iOS sometimes leaves the pinned top bar
// blank (white) until the page scrolls. Nudge it to redraw whenever the app comes back.
function repaintHeader() {
    let h = document.querySelector('header');
    if (!h)
        return;
    h.style.transform = 'translateZ(0)';
    requestAnimationFrame(() => {
        h.style.display = 'none';
        void h.offsetHeight;
        h.style.display = '';
    });
}
if (IS_APP) {
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible')
            setTimeout(repaintHeader, 50);
    });
    appPlugin('App')?.addListener?.('resume', () => setTimeout(repaintHeader, 50));
    addEventListener('focus', () => setTimeout(repaintHeader, 50));
}
