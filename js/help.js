// Settings › Backup & import, Help & privacy, Common questions, and the typed DELETE confirmation
// Part of The Makers Nook app. Files load in the order listed in index.html.

// Test versions show a "Testing" box at the top of Settings (Send feedback, Tester guide). Set to false at launch.
const TEST_VERSION = true;
const SITE = 'https://themakersnook.ca';

function settingsBackupImport() {
    return `${backBtn()}<h2 style="margin-top:12px">Backup &amp; import</h2><div class="panel menu">${menuRow('download', 'Backup & restore', data.lastBackup ? 'Last backup ' + new Date(data.lastBackup).toLocaleDateString() : 'No backup yet', "go('settingsBackup')")}${menuRow('upload', 'Import from spreadsheet', 'Bring in products and materials from the CrochetWBay pricing spreadsheet', "go('settingsImport')")}</div>`;
}
function settingsHelp() {
    return `${backBtn()}<h2 style="margin-top:12px">Help &amp; privacy</h2><div class="panel menu">${menuRow('help', 'Common questions', 'Quick answers about the app, payments and your data', "go('settingsFaq')")}${menuRow('mail', 'Contact support', 'Questions, problems or ideas', "go('settingsFeedback')")}${menuRow('lock', 'Privacy policy', 'What we collect and how we protect it', "openPolicy('privacy')")}${menuRow('book', 'Terms of service', 'The rules for using the app', "openPolicy('terms')")}</div><p class="hint" style="margin:0 6px">The privacy policy and terms open on themakersnook.ca.</p>`;
}
function openPolicy(k) {
    let url = `${SITE}/${k}/`;
    if (IS_APP)
        return appOpenUrl(url);
    window.open(url, '_blank', 'noopener');
}
// ---- Common questions ----
const FAQ = [
    ['Getting started', [
        ['How do I get my things on a new phone or tablet?', 'Sign in with the same Google or Apple account you used before. Everything in your account comes down to the new device, including photos and patterns.'],
        ['I use Android and an iPhone or iPad. Which sign-in should I use?', 'Use Google on all of them. Apple sign-in only works on iPhone and iPad, so Google keeps every device on the same account. You can also connect both in Settings › Account.'],
        ['I signed in and my account is empty.', 'You may have signed in with a different account than last time. Sign out, then sign in with the other one (Google or Apple). If you’re still stuck, contact support and we’ll find your account.'],
        ['Does the app work without internet?', 'Yes. Everything is saved on your device first, so you can sell at a market with no signal. If you’re signed in, it syncs when you’re back online. Card payments need a connection.']
    ]],
    ['Selling and payments', [
        ['How do I take card payments?', 'Choose Stripe (Tap to Pay on Android) or Square in Settings › Finances › Payments. At checkout, pick Card and follow the steps. You can always record cash, e-transfer or a card on your own reader.'],
        ['What are the fees?', 'Stripe and Square charge their own card fees. On the Free plan, The Makers Nook adds a 1% app fee to Stripe card payments. Pro has no app fee, and there is never an app fee on Square payments.'],
        ['How do I refund a sale?', 'Stripe: open the sale and tap Refund. Square: refund it in the Square app. Deleting a sale in The Makers Nook doesn’t refund the customer.'],
        ['How is the suggested price worked out?', 'Materials, plus your time times your hourly rate, plus tax if you add it. Change the method and rate in Settings › Finances › Pricing defaults.']
    ]],
    ['Your plan and your data', [
        ['What’s the difference between Free and Pro?', TEST_VERSION ? 'Pro adds extra features and removes the app fee on Stripe payments. While testing, everyone has every feature, so you can try it all.' : 'Pro adds extra features and removes the app fee on Stripe payments. See Settings › Account › Subscription.'],
        ['How do I cancel Pro?', 'In your App Store or Google Play subscription settings. Deleting the app doesn’t cancel it.'],
        ['Who can see my information?', 'Only you. Nobody else using the app can see it, and we don’t sell it or show ads. The privacy policy has the details.'],
        ['How do I back up or delete my data?', 'Download a backup in Settings › Backup & import. Delete your account in Settings › Account.']
    ]]
];
function settingsFaq() {
    return `${backBtn()}<h2 style="margin-top:12px">Common questions</h2><div class="panel menu">${menuRow('help', 'New to the app? Try the tutorials', 'A minute per page', "go('tutorials')")}</div>${FAQ.map(([h, qs]) => `<div class="panel faq"><h3>${esc(h)}</h3>${qs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p class="muted">${esc(a)}</p></details>`).join('')}</div>`).join('')}<p class="muted" style="text-align:center;font-weight:700">Didn’t find your answer? <button class="linkbtn" onclick="go('settingsFeedback')">Contact support</button></p>`;
}
// ---- Delete account: type DELETE to confirm ----
function confirmTypedDelete() {
    return new Promise(res => {
        dlgDone?.(false);
        let o = document.createElement('div');
        o.id = 'appDialog';
        o.className = 'modal dialog';
        o.innerHTML = `<div class="panel modal-card dialog-card" role="alertdialog" aria-modal="true"><h3>Are you completely sure?</h3><p class="dlg-msg">Your account and everything in it will be gone for good. This can’t be undone.</p><label for="delWord">Type <b>DELETE</b> to confirm</label><input id="delWord" autocomplete="off" autocapitalize="characters" spellcheck="false"><div class="actions dlg-actions"><button class="alt" data-c="keep">Keep my account</button><button class="dangerfill" data-c="del" disabled>Delete forever</button></div></div>`;
        const finish = v => {
            if (dlgDone !== finish)
                return;
            dlgDone = null;
            o.remove();
            res(v);
        };
        dlgDone = finish;
        let inp = o.querySelector('#delWord'), del = o.querySelector('[data-c=del]');
        inp.addEventListener('input', () => del.disabled = inp.value.trim().toUpperCase() !== 'DELETE');
        o.addEventListener('click', e => {
            let b = e.target.closest('button[data-c]');
            if (b && !b.disabled)
                finish(b.dataset.c === 'del');
            else if (e.target === o)
                finish(false);
        });
        document.body.appendChild(o);
        setTimeout(() => inp.focus(), 30);
    });
}
