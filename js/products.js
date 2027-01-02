// Products: list, folders/tags, sort, detail, add/edit form, supplies used
// Part of The Makers Nook app. Files load in the order listed in index.html.

function productDetail() {
    let p = product(selected);
    if (!p)
        return '<p>Product not found.</p>';
    return `${backBtn()}<div class="panel" style="margin-top:12px"><div class="item">${photoSlot(p.photo || '', "", 'product', p.id, p.name)}<div class="grow"><h2 style="margin:0">${esc(p.name)}</h2><div class="muted">${esc(p.variation || 'Standard')} · ${cash(p.price)} each</div>${ptags(p).map(c => `<span class="chip" style="display:inline-block;margin:6px 4px 0 0">${ic('tag', 13)} ${esc(c.name)}</span>`).join('')}<div style="margin-top:8px">${reminderToggleBtn('product', p.id, p.name)}</div></div></div><div class="divider"></div><div class="eyebrow">Finished inventory</div><div class="big">${num(p.stock)}</div><label>Quantity to add or remove</label><div class="row" style="justify-content:flex-start"><button class="alt" onclick="changeQty(-1)">−</button><input id="adjustQty" type="number" min="1" step="1" value="1" style="width:100px;text-align:center"><button class="alt" onclick="changeQty(1)">+</button></div><div class="actions"><button onclick="adjustFromField(1)">+ Add quantity</button><button class="alt" onclick="adjustFromField(-1)">− Remove quantity</button></div>${skipMaterialsBox(p)}<div class="hint">${productStockHint(p)}</div></div>${p.notes ? `<div class="panel notespanel"><div class="row"><h3 style="margin:0">${ic('patterns', 18)} Notes</h3><button class="alt small" onclick="editProduct('${p.id}')">Edit</button></div><div class="pnotes">${esc(p.notes)}</div></div>` : ''}<div class="panel"><h3>Saved formula</h3>${(p.materials || []).map(x => {
        let m = material(x.materialId);
        return `<div class="muted">${m ? `<b>${esc(mcat(m.categoryId)?.name || '')}:</b> ${esc(materialLabel(m))}` : 'Deleted material'} — ${x.amount} ${esc(num(x.amount) === 1 && m?.unit === 'pair' ? 'pair' : unitShort(m?.unit))}</div>`;
    }).join('') || '<div class="muted">No materials saved.</div>'}<p class="muted">Hook: ${esc(p.hook || '—')}${p.hook && /^[\d.]+$/.test(p.hook) ? ' mm' : ''} · Time: ${timeText(p)}</p><div>Materials: <b>${cash(recipeCost(p))}</b> · ${labourInfo(p).label}: <b>${labourInfo(p).text}</b> · Suggested: <b>${cash(suggest(p))}</b> · Selling: <b>${cash(p.price)}</b></div><div class="actions"><button class="alt" onclick="editProduct('${p.id}')">Edit product</button><button class="alt" onclick="makeVariation('${p.id}')">${ic('products', 16)} Make a variation</button>${productPatternBtn(p)}<button class="danger" onclick="deleteProduct('${p.id}')">Delete</button></div></div><div class="panel"><h3>Production history</h3>${(p.batches || []).slice().reverse().map(b => `<div class="entry"><b>+${b.qty} made</b> · ${new Date(b.date).toLocaleDateString()}<div class="muted">Material cost each: ${cash(b.unitCost)} · ${b.deducted ? 'Materials deducted' : 'No material deduction'}</div></div>`).join('') || '<div class="muted">No production entries yet.</div>'}</div>`;
}
function changeQty(d) {
    let e = $('adjustQty');
    e.value = Math.max(1, Math.floor(num(e.value) + d));
}
function adjustFromField(d) {
    let q = Number($('adjustQty').value);
    if (!Number.isInteger(q) || q < 1)
        return appAlert('Enter a whole number greater than zero.');
    adjust(selected, q * d, d > 0 ? 'production' : 'correction', { skipMaterials: d > 0 && !!$('skipMats')?.checked });
}
async function adjust(pid, delta, reason, opts = {}) {
    let p = product(pid);
    if (!p)
        return;
    if (p.stock + delta < 0)
        return appAlert('You can’t remove more than you have in stock.');
    let packed = packedFor(pid), after = num(p.stock) + delta;
    if (delta < 0 && after < packed && !await appConfirm(`${packed} ${p.name} ${packed > 1 ? 'are' : 'is'} packed for a market.\n\nRemoving stock will also take ${packed - after} off the market packing list. Continue?`))
        return;
    let took = { ok: true, deducted: false };
    if (delta > 0 && !p.noStockUse && !opts.skipMaterials)
        took = await takeMaterials(p, delta);
    if (!took.ok)
        return;
    p.stock += delta;
    let makeNote = delta > 0 && reason === 'production' ? creditMade(pid, delta) : '';
    if (delta < 0)
        trimAllocations(pid);
    p.batches ||= [];
    if (delta > 0)
        p.batches.push({ id: id(), qty: delta, unitCost: recipeCost(p), date: new Date().toISOString(), deducted: took.deducted });
    save();
    toast(`${Math.abs(delta)} ${delta > 0 ? 'added to' : 'removed from'} ${p.name} inventory.${makeNote}`);
}
async function deleteProduct(pid) {
    if (!await appConfirm('Delete this product?'))
        return;
    let snap = undoSnapshot(), name = product(pid)?.name || 'Product';
    removeProducts([pid]);
    view('products');
    offerUndo(snap, `${name} deleted.`);
}
// Remove products and anything that only made sense with them. Past sales stay in Reports.
function removeProducts(ids) {
    ids = new Set(ids);
    data.products = data.products.filter(p => !ids.has(p.id));
    for (let m of data.markets)
        if (!m.completed && m.items)
            for (let pid of ids)
                delete m.items[pid];
    data.reminders = (data.reminders || []).filter(r => !(r.kind === 'product' && ids.has(r.refId)));
    save();
}
// Swipe left on a product card, then tap Delete
function swipeDeleteProduct(pid) {
    let p = product(pid);
    if (!p)
        return;
    let snap = undoSnapshot();
    removeProducts([pid]);
    render();
    offerUndo(snap, `${p.name} deleted.`);
}
// ---- Delete several products at once (trash button beside + Tag) ----
let productSelectMode = false, productPicked = new Set();
function startProductSelect() {
    productSelectMode = true;
    productPicked = new Set();
    render();
}
function endProductSelect() {
    productSelectMode = false;
    productPicked = new Set();
    render();
}
function togglePickProduct(pid) {
    productPicked.has(pid) ? productPicked.delete(pid) : productPicked.add(pid);
    refreshProductList();
}
function pickAllProducts() {
    let shown = data.products.filter(p => productMatches(p, productFilter) && chipMatch(p, prodTools() ? productChip : 'all'));
    productPicked = shown.every(p => productPicked.has(p.id)) ? new Set() : new Set(shown.map(p => p.id));
    refreshProductList();
}
function productPickBar() {
    let n = productPicked.size;
    if (prodTools())
        return `<div class="pickbar bulkbar" id="pickBar"><div class="bulktop"><b>${n} selected</b><span class="grow"></span><button class="linkbtn" onclick="pickAllProducts()">Select all</button><button class="small" onclick="endProductSelect()">Done</button></div><div class="bulkacts">${[['tag', 'Tag', 'bulkTag()'], ['products', 'Stock', 'bulkStock()'], ['percent', 'Price', 'bulkPrice()'], ['trash', 'Delete', 'deletePickedProducts()']].map(([i, l, f]) => `<button class="bulkbtn ${l === 'Delete' ? 'del' : ''}" ${n ? '' : 'disabled'} onclick="${f}">${ic(i, 20)}<span>${l}</span></button>`).join('')}</div></div>`;
    return `<div class="pickbar" id="pickBar"><span class="grow"><b>${n}</b> selected</span><button class="alt small" onclick="pickAllProducts()">Select all</button><button class="danger small" ${n ? '' : 'disabled'} onclick="deletePickedProducts()">${ic('trash', 16)} Delete</button><button class="alt small" onclick="endProductSelect()">Cancel</button></div>`;
}
async function deletePickedProducts() {
    let n = productPicked.size;
    if (!n)
        return;
    if (!await appConfirm(`Delete ${n} product${n > 1 ? 's' : ''}?\n\nPast sales of ${n > 1 ? 'them' : 'it'} stay in Reports.`, { ok: `Delete ${n}`, danger: true }))
        return;
    let snap = undoSnapshot();
    removeProducts([...productPicked]);
    productSelectMode = false;
    productPicked = new Set();
    render();
    offerUndo(snap, `${n} product${n > 1 ? 's' : ''} deleted.`);
}
function productForm() {
    let copy = !editing && product(productCopyOf), p = product(editing) || (copy ? { ...copy, variation: '' } : {});
    return `${backBtn()}<div class="panel" style="margin-top:12px"><h2>${editing ? 'Edit product' : copy ? 'New variation' : 'Create product'}</h2>${copy ? `<div class="tip" style="margin:0 0 12px">Copied from <b>${esc(copy.name)}${copy.variation ? ' · ' + esc(copy.variation) : ''}</b>: materials, time, hook, price, tags and pattern. Change what's different. Stock starts at 0, and photos and sales aren't copied.</div>` : ''}<label>Product name</label><input id="pname" value="${esc(p.name || '')}" placeholder="e.g. Small bee"><label>Variation / colour (optional)</label><input id="pvariation" value="${esc(p.variation || '')}" placeholder="${copy ? 'e.g. Blue' : 'e.g. Yellow'}"><label>Product photo (optional)</label><button class="alt" onclick="photoMenu(loadPhoto,true)">${ic('camera', 16)} Add photo</button><div id="photoPreview">${photoGallery("product")}</div><div class="divider"></div><h3 style="font-size:22px">Materials used</h3><div id="supplies">${suppliesHtml()}</div><div class="divider"></div><div class="two"><div><label>Hook size (mm)</label><input id="phook" value="${esc(p.hook || '')}" placeholder="6"></div><div><label>Time to make</label><div class="timefield"><input id="phours" type="number" step="any" min="0" inputmode="decimal" placeholder="Optional" aria-label="Time to make" value="${timeInputValue(p)}" oninput="updatePrice()"><select id="ptimeunit" class="fancy" aria-label="Time unit" onchange="switchTimeUnit(this.value)">${[['min', 'minutes'], ['h', 'hours']].map(([k, t]) => `<option value="${k}" ${timeUnitOf(p) === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div></div><label>Tags (optional, pick any)</label>${tagPicker()}<label for="ppattern">Linked pattern (optional)</label><select id="ppattern" class="fancy"><option value="">No pattern</option></select><button type="button" class="linkbtn addpat" onclick="addPatternFromProduct()">+ Add a new pattern</button><label for="pnotes">Notes <span class="muted">(optional)</span></label><textarea id="pnotes" rows="3" maxlength="2000" placeholder="Pattern changes, yarn swaps, sizing tips… e.g. Add extra rounds of (4 inc) and (4 dec) to make it larger">${esc(p.notes || '')}</textarea><div class="hint">Only you see these. Handy for changes you made to a pattern.</div><div class="divider"></div><h3>Pricing</h3><label>Pricing method</label><select id="pmethod" onchange="updatePrice()"><option value="labour">Materials + hourly labour</option><option value="multiply">Materials × multiplier</option><option value="markup">Materials with markup + labour</option></select><div id="multiplierControls"><label>Material cost multiplier</label><input id="pmultiplier" type="number" min="0" step="any" value="${p.multiplier ?? data.settings.multiplier}" oninput="updatePrice()"></div><div id="markupControls"><label>Markup: <b id="markupLabel">${p.markup ?? data.settings.markup}%</b></label><input id="pmarkup" type="range" min="0" max="300" step="5" value="${p.markup ?? data.settings.markup}" oninput="updatePrice()"><div class="muted">Slide to change the suggested price live (0–300%).</div></div><div class="panel" style="background:var(--card2);margin-top:15px"><div>Material cost: <b id="materialTotal">—</b></div><div><span id="labourLabel">Labour</span>: <b id="labourTotal">—</b></div><div>Suggested selling price: <b id="suggestTotal">—</b></div></div><label>Actual selling price ($) — editable</label><div class="row"><input id="pprice" type="number" min="0" step="0.01" value="${p.price ?? ''}" oninput="updatePrice()"><button class="alt small" onclick="useSuggested()">Use suggested</button></div><div id="profitLine" class="profitline" aria-live="polite"></div><div class="hint">Suggestions update as you change materials. Your selling price stays editable.</div>${taxOverrideField('p', p, 'product', 'updatePrice()')}${noStockUseField(p)}<label>Finished inventory to add now</label><div class="row" style="justify-content:flex-start"><button class="alt" onclick="stepNumber('pinitialStock',-1)">−</button><input id="pinitialStock" type="number" min="0" step="1" value="0" style="width:95px;text-align:center"><button class="alt" onclick="stepNumber('pinitialStock',1)">+</button></div><div class="hint">Leave at 0 if you have not made this product yet. On existing products, this adds to current stock.</div><div class="actions"><button onclick="saveProduct()">${copy ? 'Save variation' : 'Save product'}</button><button type="button" class="alt" onclick="goBack()">Cancel</button></div></div>`;
}
function updatePrice() {
    let method = $('pmethod').value;
    $('multiplierControls').style.display = method === 'multiply' ? 'block' : 'none';
    $('markupControls').style.display = method === 'markup' ? 'block' : 'none';
    $('markupLabel').textContent = $('pmarkup').value + '%';
    let p = getDraft();
    $('materialTotal').textContent = cash(recipeCost(p));
    let lb = labourInfo(p);
    $('labourLabel').textContent = lb.label;
    $('labourTotal').textContent = lb.text;
    $('suggestTotal').textContent = cash(suggest(p));
    let pl = $('profitLine');
    if (pl)
        pl.innerHTML = profitLineHtml(p, $('pprice').value);
}
function useSuggested() {
    $('pprice').value = suggest(getDraft());
    updatePrice();
}
// Profit per item at the price typed in: price (before tax) minus materials. Labour isn't a cost here, it's what
// the maker earns, so it's shown as pay per hour against their hourly rate. Shown live on the product form.
// Time to make: saved in hours (for the maths), shown in minutes or hours, whichever they picked
const timeUnitOf = p => p?.timeUnit || (p?.hours != null && p.hours !== '' && num(p.hours) > 0 && num(p.hours) < 1 ? 'min' : 'h');
function timeInputValue(p) {
    if (p?.hours == null || p.hours === '')
        return '';
    return timeUnitOf(p) === 'min' ? Math.round(num(p.hours) * 60 * 100) / 100 : num(p.hours);
}
function formHours() {
    let v = $('phours')?.value.trim();
    if (!v)
        return 0;
    return $('ptimeunit')?.value === 'min' ? Math.round(num(v) / 60 * 10000) / 10000 : num(v);
}
// Switching the unit converts what's typed, so 90 minutes becomes 1.5 hours
function switchTimeUnit(u) {
    let el = $('phours'), v = el?.value.trim();
    if (v && Number(v) >= 0)
        el.value = u === 'min' ? Math.round(Number(v) * 60 * 100) / 100 : Math.round(Number(v) / 60 * 100) / 100;
    updatePrice();
}
function timeText(p) {
    let h = num(p?.hours);
    if (!h)
        return '—';
    if (timeUnitOf(p) === 'min' || h < 1) {
        let m = Math.round(h * 60);
        return `${m} min`;
    }
    return `${Math.round(h * 100) / 100} hour${h === 1 ? '' : 's'}`;
}
function productProfit(p, price) {
    if (price === '' || price == null || !(Number(price) >= 0))
        return null;
    let pre = num(price), t = productTaxInfo(p);
    if (t.mode === 'included')
        pre -= taxInside(pre, t.rate);
    let profit = round2(pre - recipeCost(p)), hrs = num(p.hours);
    return { profit, perHour: hrs > 0 ? round2(profit / hrs) : null, below: num(price) < suggest(p) };
}
function profitLineHtml(p, price) {
    let r = productProfit(p, price);
    if (!r)
        return '';
    let rate = num(data.settings.hourly), hr = r.perHour === null ? '' : ` · <b class="${r.perHour < rate ? 'neg' : 'pos'}">${cash(r.perHour)}/hour</b> for your time <span class="muted">(your rate ${cash(rate)})</span>`;
    return `<div>Profit per item: <b class="${r.profit < 0 ? 'neg' : 'pos'}">${cash(r.profit)}</b>${hr}</div>${r.below ? `<div class="muted">Below the suggested price of ${cash(suggest(p))}.</div>` : ''}<div class="muted">Selling price${productTaxInfo(p).mode === 'included' ? ' without the tax inside it' : ''} minus materials.</div>`;
}
async function saveProduct() {
    if (screen !== 'productForm' || !$('pname'))
        return; // a second tap after the form already closed
    let p = getDraft();
    if (!p.name)
        return needField('pname', 'Enter a product name.');
    if (badTaxOverride('p'))
        return needField('pTaxRate', 'Enter a tax rate between 0 and 100 for this product, or untick Override tax settings.');
    if ($('phours').value.trim() !== '' && !(Number($('phours').value) >= 0))
        return needField('phours', 'Enter how long this takes to make, or leave it empty.');
    let missing = productLines.find(l => l.materialId && !(num(l.amount) > 0));
    if (missing) {
        $('amt_' + missing.key)?.focus();
        return appAlert(`Enter how much ${materialLabel(material(missing.materialId))} this product uses.`);
    }
    if (!p.materials.length && !await appConfirm('No materials added yet, so the material cost will be $0. Save anyway?'))
        return;
    if (!$('pprice'))
        return;
    let price = $('pprice').value === '' ? suggest(p) : num($('pprice').value);
    let initial = Number($('pinitialStock').value);
    if (!Number.isInteger(initial) || initial < 0)
        return appAlert('Enter a valid finished inventory quantity.');
    let twin = data.products.find(x => x.id !== editing && normName(x.name).toLowerCase() === p.name.toLowerCase() && normName(x.variation).toLowerCase() === p.variation.toLowerCase());
    if (twin && !await appConfirm(`You already have ${p.name}${p.variation ? ' · ' + p.variation : ''}. Save another one with the same name${p.variation ? ' and variation' : ''}?${productCopyOf && !p.variation ? '\n\nTip: type a variation (like a colour or size) so you can tell them apart.' : ''}`, { ok: 'Save anyway' }))
        return productCopyOf && !p.variation ? $('pvariation')?.focus() : undefined;
    let wasCopy = !editing && productCopyOf;
    let pid;
    if (editing) {
        Object.assign(product(editing), p, { price });
        delete product(editing).yarns;
        delete product(editing).extras;
        pid = editing;
    }
    else {
        pid = id();
        data.products.push({ ...p, id: pid, price, stock: 0, batches: [] });
    }
    save();
    for (let t of p.tagIds || [])
        productFolderOpen.add(t);
    if (initial > 0)
        await adjust(pid, initial, 'production');
    productCopyOf = null;
    goBack();
    toast(wasCopy ? 'Variation saved.' : 'Product saved.');
}
function loadPhoto(e) {
    resizePhotos(e.target.files, src => {
        productPhotos.push(src);
        refreshPhotos('product');
    }, 600);
}
function pcat(cid) {
    return cid ? data.productCategories.find(c => c.id === cid) : null;
}
// ===== Product form: material sections =====
let productLines = [], productSecs = [], productCatPreset = '', productCopyOf = null;
function lineByFid(fid) {
    return productLines.find(l => 'ln_' + l.key === fid);
}
function initLines(p) {
    productLines = (p?.materials || []).filter(x => material(x.materialId)).map(x => ({ key: id(), catId: material(x.materialId).categoryId, materialId: x.materialId, amount: x.amount }));
    let used = new Set(productLines.map(l => l.catId));
    productSecs = data.materialCategories.filter(c => c.onProducts || used.has(c.id)).map(c => c.id);
    for (let cid of productSecs)
        if (!productLines.some(l => l.catId === cid)) {
            let def = !p && material(mcat(cid)?.defaultMaterialId) ? mcat(cid).defaultMaterialId : '';
            productLines.push({ key: id(), catId: cid, materialId: def, amount: '' });
        }
}
function newProduct(catId) {
    go('productForm', () => {
        editing = null;
        productCopyOf = null;
        photo = '';
        productPhotos = [];
        productCatPreset = catId || '';
        productTagDraft = catId ? [catId] : [];
        initLines(null);
    });
}
function editProduct(pid) {
    go('productForm', () => {
        editing = pid;
        productCopyOf = null;
        let p = product(pid);
        photo = p.photo || '';
        productPhotos = [...(p.photos || (photo ? [photo] : []))];
        productCatPreset = '';
        productTagDraft = ptagIds(p);
        initLines(p);
    });
}
// Make a variation: a new product filled in from this one (no stock, photos, sales or reminders)
function makeVariation(pid) {
    let p = product(pid);
    if (!p)
        return;
    go('productForm', () => {
        editing = null;
        productCopyOf = pid;
        photo = '';
        productPhotos = [];
        productCatPreset = '';
        productTagDraft = ptagIds(p);
        initLines(p);
    });
}
function supplyPicker(fid, cid, selectedId) {
    let c = mcat(cid), m = material(selectedId), noun = (c?.name || 'material').toLowerCase();
    return `<input type="hidden" id="${fid}" value="${m ? m.id : ''}">${comboField({ id: fid + 'Q', value: materialLabel(m), placeholder: `Start typing to find ${noun}`, currentLabel: () => materialLabel(material($(fid)?.value)), source: () => data.materials.filter(x => x.categoryId === cid).map(x => ({ label: materialLabel(x), id: x.id, photo: x.photo || x.photos?.[0] || '', sub: `${cash(x.price)} / ${num(x.weight)} ${unitShort(x.unit)}${stockCounts(x) && stockKnown(x) ? ' · ' + stockLine(x) : ''}` })), emptyText: `No ${noun} saved yet. Type a name to add one.`, onPick: it => setPicker(fid, it.id), onCommit: txt => {
            let cur = material($(fid)?.value);
            if (!txt) {
                if (cur)
                    setPicker(fid, '');
                return;
            }
            if (cur && txt === materialLabel(cur))
                return;
            let hit = data.materials.find(x => x.categoryId === cid && materialLabel(x).toLowerCase() === txt.toLowerCase());
            if (hit)
                setPicker(fid, hit.id);
            else {
                let q = $(fid + 'Q');
                if (q)
                    q.value = materialLabel(cur);
            }
        }, onNew: q => openQuickMaterial(cid, q, fid) })}`;
}
function setPicker(fid, mid) {
    let h = $(fid);
    if (h)
        h.value = mid || '';
    let q = $(fid + 'Q');
    if (q)
        q.value = materialLabel(material(mid));
    let l = lineByFid(fid);
    if (l) {
        l.materialId = mid || '';
        let u = $('unit_' + l.key);
        if (u)
            u.textContent = unitShort(material(mid)?.unit || mcat(l.catId)?.unit);
    }
    updatePrice();
}
function lineHtml(l, c) {
    return `<div class="entry line">${supplyPicker('ln_' + l.key, c.id, l.materialId)}<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start"><label for="amt_${l.key}" style="margin:0;white-space:nowrap">Amount used</label><input id="amt_${l.key}" type="number" min="0" step="any" inputmode="decimal" value="${esc(l.amount ?? '')}" oninput="setLineAmount('${l.key}',this.value)" style="flex:1;min-width:0"><span class="unit" id="unit_${l.key}">${esc(unitShort(material(l.materialId)?.unit || c.unit))}</span><button class="iconbtn sm" aria-label="Remove this ${esc(c.name.toLowerCase())}" onclick="removeLine('${l.key}')">${ic('x', 16)}</button></div></div>`;
}
function suppliesHtml() {
    let secs = data.materialCategories.filter(c => productSecs.includes(c.id)), others = data.materialCategories.filter(c => !productSecs.includes(c.id));
    return secs.map(c => {
        let lines = productLines.filter(l => l.catId === c.id), noun = esc(c.name.toLowerCase());
        return `<div class="supsec"><div class="sechead"><h3>${esc(c.name)}</h3><button class="alt small" onclick="openQuickMaterial('${c.id}')">+ New ${noun}</button></div>${lines.map(l => lineHtml(l, c)).join('')}<div class="actions" style="margin-top:8px"><button class="alt small" onclick="addLine('${c.id}')">+ Add ${lines.length ? 'another ' : ''}${noun}</button><button class="alt small" onclick="removeSec('${c.id}')">Not needed</button></div></div>`;
    }).join('<div class="divider"></div>') + `<div class="divider"></div><div class="hint" style="font-weight:800">Need something else?</div><div class="actions" style="margin-top:6px">${others.map(c => `<button class="alt small" onclick="addSec('${c.id}')">+ ${esc(c.name)}</button>`).join('')}<button class="alt small" onclick="openMatCategoryModal(null,true)">+ New material category</button></div>`;
}
function redrawSupplies() {
    let e = $('supplies');
    if (e)
        e.innerHTML = suppliesHtml();
}
function setLineAmount(key, v) {
    let l = productLines.find(x => x.key === key);
    if (l)
        l.amount = v;
    updatePrice();
}
function addLine(cid) {
    productLines.push({ key: id(), catId: cid, materialId: '', amount: '' });
    redrawSupplies();
}
function removeLine(key) {
    productLines = productLines.filter(l => l.key !== key);
    redrawSupplies();
    updatePrice();
}
function addSec(cid) {
    if (!productSecs.includes(cid))
        productSecs.push(cid);
    if (!productLines.some(l => l.catId === cid))
        productLines.push({ key: id(), catId: cid, materialId: '', amount: '' });
    redrawSupplies();
}
async function removeSec(cid) {
    let n = productLines.filter(l => l.catId === cid && l.materialId).length;
    if (n && !await appConfirm(`Remove ${mcat(cid)?.name} from this product?`))
        return;
    productSecs = productSecs.filter(x => x !== cid);
    productLines = productLines.filter(l => l.catId !== cid);
    redrawSupplies();
    updatePrice();
}
function getDraft() {
    return { name: $('pname').value.trim(), variation: $('pvariation').value.trim(), photo: productPhotos[0] || "", photos: [...productPhotos], hook: $('phook').value, hours: formHours(), timeUnit: $('ptimeunit')?.value || 'h', materials: productLines.filter(l => l.materialId && num(l.amount) > 0).map(l => ({ materialId: l.materialId, amount: num(l.amount) })), tagIds: [...productTagDraft], categoryId: productTagDraft[0] || '', taxOverride: readTaxOverride('p'), method: $('pmethod').value, multiplier: num($('pmultiplier').value), markup: num($('pmarkup').value), patternId: $('ppattern').value, notes: $('pnotes')?.value.trim() || '', noStockUse: !!$('pnostock')?.checked };
}
function categoryPicker(selId) {
    let c = pcat(selId);
    return `<input type="hidden" id="pcat" value="${c ? c.id : ''}">${comboField({ id: 'pcatQ', value: c?.name || '', placeholder: 'None — type to pick or create one', currentLabel: () => pcat($('pcat')?.value)?.name || '', source: () => data.productCategories.slice().sort(byName).map(x => ({ label: x.name, id: x.id, sub: `${data.products.filter(p => p.categoryId === x.id).length} product(s)` })), emptyText: 'No categories yet. Type a name to create one.', onPick: it => {
            $('pcat').value = it.id;
        }, onCommit: txt => {
            let cur = pcat($('pcat').value);
            if (!txt) {
                $('pcat').value = '';
                return;
            }
            if (cur && txt === cur.name)
                return;
            let hit = data.productCategories.find(x => x.name.toLowerCase() === txt.toLowerCase());
            if (hit) {
                $('pcat').value = hit.id;
                $('pcatQ').value = hit.name;
            }
            else
                $('pcatQ').value = cur?.name || '';
        }, onNew: q => {
            let nm = normName(q), c2 = data.productCategories.find(x => x.name.toLowerCase() === nm.toLowerCase()) || (() => {
                let n = { id: id(), name: nm };
                data.productCategories.push(n);
                save();
                return n;
            })();
            $('pcat').value = c2.id;
            $('pcatQ').value = c2.name;
            flash(`Category “${c2.name}” ready.`);
        } })}`;
}
// ===== Products page with folders =====
let productFolderOpen = new Set();
function products() {
    return `<div class="row"><h2>Products</h2></div><div class="actions toprow" style="margin:-6px 0 12px"><button onclick="newProduct()">+ Product</button><button class="aqua" onclick="startQuickSale()">Sell</button><button class="alt" onclick="openCategoryModal()">+ Tag</button>${prodTools() ? `<button class="alt" onclick="${productSelectMode ? 'endProductSelect()' : 'startProductSelect()'}" aria-pressed="${productSelectMode}">${ic('check', 16)} Select</button>` : `<button class="alt iconsq" aria-label="Delete products" title="Delete products" onclick="${productSelectMode ? 'endProductSelect()' : 'startProductSelect()'}">${ic('trash', 18)}</button>`}</div>${productSelectMode ? productPickBar() + `<p class="hint" style="margin:-4px 0 8px">${prodTools() ? 'Tap products to pick them (or Select all to pick everything shown), then choose what to change.' : 'Tap the products to delete, then tap Delete.'} Open a tag to pick products inside it.</p>` : ''}<input placeholder="Search products (name, variation, tag)" aria-label="Search products" value="${esc(productFilter)}" oninput="productFilter=this.value;document.getElementById('productList').innerHTML=productRows()">${prodTools() ? '<div class="row sortrow">' : ''}<select class="fancy" aria-label="Sort products" style="margin-top:10px" onchange="setProductSort(this.value)">${PROD_SORTS.map(([v, l]) => `<option value="${v}" ${productSort === v ? 'selected' : ''}>Sort: ${l}</option>`).join('')}</select>${prodTools() ? `</div><div id="prodChips">${productChipRow()}</div>` : ''}<div id="productList" class="${prodTools() ? 'picktools' : ''}" style="margin-top:12px">${productRows()}</div>`;
}
function toggleFolder(cid) {
    productFolderOpen.has(cid) ? productFolderOpen.delete(cid) : productFolderOpen.add(cid);
    let e = $('productList');
    if (e)
        e.innerHTML = productRows();
}
let productSort = lsGet('csProductSort', 'custom');
const PROD_SORTS = [['custom', 'Custom order'], ['name', 'Name (A–Z)'], ['new', 'Newest first'], ['priceHigh', 'Price (high–low)'], ['priceLow', 'Price (low–high)'], ['profitHigh', 'Profit (high–low)'], ['profitLow', 'Profit (low–high)'], ['stockLow', 'Stock (low–high)'], ['stockHigh', 'Stock (high–low)']];
function sortProducts(list) {
    const nm = p => (p.name || '') + ' ' + (p.variation || ''), pf = p => productProfit(p, p.price)?.profit, last = (x, y, f) => x == null ? (y == null ? 0 : 1) : y == null ? -1 : f(x, y);
    const f = { name: (a, b) => nm(a).localeCompare(nm(b), undefined, { numeric: true, sensitivity: 'base' }), priceHigh: (a, b) => num(b.price) - num(a.price), priceLow: (a, b) => num(a.price) - num(b.price), profitHigh: (a, b) => last(pf(a), pf(b), (x, y) => y - x), profitLow: (a, b) => last(pf(a), pf(b), (x, y) => x - y), stockLow: (a, b) => num(a.stock) - num(b.stock), stockHigh: (a, b) => num(b.stock) - num(a.stock) }[productSort];
    if (productSort === 'new')
        return list.slice().reverse();
    if (productSort === 'custom') {
        // Your own order (press and hold, then drag); products not placed yet go at the end, A–Z
        let o = data.settings.productOrder || [], at = p => { let i = o.indexOf(p.id); return i < 0 ? 1e9 : i; };
        return list.slice().sort((a, b) => at(a) - at(b) || nm(a).localeCompare(nm(b), undefined, { numeric: true, sensitivity: 'base' }));
    }
    return f ? list.slice().sort(f) : list;
}
function setProductSort(v) {
    productSort = v;
    lsSet('csProductSort', v);
    $('productList').innerHTML = productRows();
}
// Dragging only works on Custom order, and not while searching or filtering
const canArrange = () => productSort === 'custom' && !productFilter.trim() && (!prodTools() || productChip === 'all') && !productSelectMode;
reorderHandlers.prod = ids => {
    // Put the dragged group's products back into the same slots of the full order, in their new order
    let full = sortProducts(data.products).map(p => p.id), slots = ids.map(i => full.indexOf(i)).filter(i => i >= 0).sort((a, b) => a - b);
    slots.forEach((slot, k) => full[slot] = ids[k]);
    data.settings.productOrder = full;
    save();
    refreshProductList();
    flash('Product order saved.');
};
// ---- Tags (product categories can now be several per product) ----
// A-Z until you press and hold a tag and drag it; then your own order is kept
function tagsInOrder() {
    return data.settings.tagOrder === 'custom' && productSort === 'custom' ? data.productCategories.slice() : data.productCategories.slice().sort(byName);
}
reorderHandlers.ptag = ids => {
    let by = new Map(data.productCategories.map(c => [c.id, c]));
    data.productCategories = [...ids.map(i => by.get(i)).filter(Boolean), ...data.productCategories.filter(c => !ids.includes(c.id))];
    data.settings.tagOrder = 'custom';
    save();
    refreshProductList();
    flash('Tag order saved.');
};
let productTagDraft = [];
function ptagIds(p) {
    let t = Array.isArray(p?.tagIds) ? p.tagIds : (p?.categoryId ? [p.categoryId] : []);
    return t.filter(x => pcat(x));
}
function ptags(p) {
    let o = tagsInOrder();
    return ptagIds(p).map(pcat).sort((a, b) => o.indexOf(a) - o.indexOf(b));
}
function hasTag(p, cid) {
    return ptagIds(p).includes(cid);
}
function setTags(p, ids) {
    p.tagIds = [...new Set(ids)].filter(x => pcat(x));
    p.categoryId = p.tagIds[0] || '';
}
function productMatches(p, q) {
    q = String(q || '').toLowerCase().trim();
    if (!q)
        return true;
    return [p.name, p.variation, ...ptags(p).map(c => c.name)].some(x => String(x || '').toLowerCase().includes(q));
}
function productCard(p, inTag) {
    if (productSelectMode) {
        let on = productPicked.has(p.id);
        return `<button type="button" class="panel item pickcard ${on ? 'on' : ''}" aria-pressed="${on}" onclick="togglePickProduct('${p.id}')"><span class="pickbox" aria-hidden="true">${on ? ic('check', 16) : ''}</span>${p.photo ? thumb(p.photo, '') : '<div class="thumb thumb-empty"></div>'}<span class="grow"><span class="item-title">${esc(p.name)}${p.variation ? `<span class="itemvar"> · ${esc(p.variation)}</span>` : ''}</span><span class="muted block">${cash(p.price)} · ${num(p.stock)} in stock</span></span></button>`;
    }
    let others = inTag ? ptags(p).filter(c => c.id !== inTag) : [];
    return swipeWrap(`<div class="panel item hasbell">${reminderToggleBtn('product', p.id, p.name, true)}${photoSlot(p.photo || '', "", 'product', p.id, p.name)}<div class="grow"><div class="row titlerow"><div class="item-title">${esc(p.name)}${p.variation ? `<span class="itemvar"> · ${esc(p.variation)}</span>` : ''}</div>${ptagIds(p).length ? '' : `<button class="alt small addcat" onclick="openAddToCategory('${p.id}')">${ic('tag', 14)} Add tag</button>`}</div><div class="muted">${cash(p.price)} · ${num(p.stock)} in stock${/^profit/.test(productSort) && productProfit(p, p.price) ? ` · <b class="${productProfit(p, p.price).profit < 0 ? 'neg' : 'pos'}">${cash(productProfit(p, p.price).profit)} profit</b>` : ''}</div>${others.length ? `<span class="chip tagchip">Also tagged ${others.map(c => esc(c.name)).join(', ')}</span>` : ''}<div class="actions"><button class="alt small" onclick="quickRemove('${p.id}')" aria-label="Remove one ${esc(p.name)} from stock">−1</button><button class="small" onclick="quickAdd('${p.id}')" aria-label="Add one ${esc(p.name)} to stock">+1</button><button class="alt small" onclick="detail('${p.id}')">Open / adjust</button></div></div></div>`, `swipeDeleteProduct('${p.id}')`, p.name);
}
function productRows() {
    let q = productFilter, chip = prodTools() ? productChip : 'all', match = p => productMatches(p, q) && chipMatch(p, chip), narrowed = q.trim() || chip !== 'all', loose = sortProducts(data.products.filter(p => !ptagIds(p).length && match(p))), cats = tagsInOrder(), folders = '';
    for (let c of cats) {
        let items = sortProducts(data.products.filter(p => hasTag(p, c.id) && match(p)));
        if (narrowed && !items.length && (chip !== 'all' || !c.name.toLowerCase().includes(q.toLowerCase().trim())))
            continue;
        let open = (narrowed && items.length) || productFolderOpen.has(c.id);
        folders += `<div class="folder ${open ? 'open' : ''}" data-rid="${c.id}"><button class="folder-head" onclick="toggleFolder('${c.id}')" aria-expanded="${!!open}">${ic('tag', 22)}<span class="grow"><b>${esc(c.name)}</b><span class="muted">${items.length} product${items.length === 1 ? '' : 's'}</span></span><span class="chev" aria-hidden="true">›</span></button>${open ? `<div class="folder-body">${items.length ? productGroup(items, c.id) : '<p class="muted" style="margin:4px 4px 10px">No products with this tag yet.</p>'}<div class="actions" style="margin:4px 0 2px"><button class="small" onclick="openTagAdd('${c.id}')">+ Add products</button><button class="alt small" onclick="newProduct('${c.id}')">+ New product here</button><button class="alt small" onclick="openCategoryModal('${c.id}')">Rename / delete</button></div></div>` : ''}</div>`;
    }
    if (!loose.length && !folders)
        return '<div class="panel muted">' + (narrowed ? `No products match${q.trim() ? ' your search' : ''}${chip !== 'all' ? ` the ${esc(PROD_CHIPS.find(x => x[0] === chip)[1])} filter` : ''}.` : 'No products yet. Tap + Product to add your first one.') + '</div>';
    return (loose.length ? productGroup(loose) : '') + (folders ? (loose.length ? '<div class="section-label">Tags</div>' : '') + `<div class="folders" data-reorder-list="ptag" data-handle=".folder-head" ${canArrange() ? '' : 'data-reorder-off="1"'}>${folders}</div>` : '');
}
function tagModalHtml(pid) {
    let pr = product(pid), cats = tagsInOrder(), on = new Set(ptagIds(pr));
    return `<div class="row"><h2 style="margin:0">Tags</h2>${closeX()}</div><p class="muted">${esc(pr.name)} · pick any</p>${cats.map(c => `<button class="rowbtn" aria-pressed="${on.has(c.id)}" onclick="toggleProductTag('${pid}','${c.id}')"><div class="row"><b>${on.has(c.id) ? '✓ ' : ''}${esc(c.name)}</b><span class="muted">${data.products.filter(x => hasTag(x, c.id)).length}</span></div></button>`).join('') || '<p class="muted">No tags yet.</p>'}<label for="ncName">${cats.length ? 'Or create a new tag' : 'Create a tag'}</label><div class="row"><input id="ncName" placeholder="e.g. Gifts, Easter" autocapitalize="words" onkeydown="if(event.key==='Enter')createAndAssign('${pid}')"><button onclick="createAndAssign('${pid}')">Add</button></div><div class="actions"><button onclick="closeModal();render()">Done</button></div>`;
}
function openAddToCategory(pid) {
    if (!product(pid))
        return;
    openModal(tagModalHtml(pid));
}
function toggleProductTag(pid, cid) {
    let pr = product(pid);
    if (!pr)
        return;
    let ids = ptagIds(pr);
    setTags(pr, ids.includes(cid) ? ids.filter(x => x !== cid) : [...ids, cid]);
    save();
    openModal(tagModalHtml(pid));
}
function setProductCategory(pid, cid) {
    let pr = product(pid);
    if (!pr || !pcat(cid))
        return;
    setTags(pr, [...ptagIds(pr), cid]);
    save();
    closeModal();
    render();
    flash(`${pr.name} tagged ${pcat(cid).name}.`);
}
function createAndAssign(pid) {
    let nm = normName($('ncName').value);
    if (!nm)
        return needField('ncName', 'Enter a name for the new tag.');
    let c = data.productCategories.find(x => x.name.toLowerCase() === nm.toLowerCase());
    if (!c) {
        c = { id: id(), name: nm };
        data.productCategories.push(c);
    }
    let pr = product(pid);
    if (pr)
        setTags(pr, [...ptagIds(pr), c.id]);
    save();
    openModal(tagModalHtml(pid));
}
function openCategoryModal(cid) {
    let c = pcat(cid);
    openModal(`<div class="row"><h2 style="margin:0">${c ? 'Edit' : 'New'} tag</h2>${closeX()}</div><label for="pcName">Tag name</label><input id="pcName" value="${esc(c?.name || '')}" placeholder="e.g. Gifts, Easter, Keychains" onkeydown="if(event.key==='Enter')savePCategory('${c?.id || ''}')"><div class="actions"><button onclick="savePCategory('${c?.id || ''}')">Save</button>${c ? `<button class="danger" onclick="deletePCategory('${c.id}')">Delete tag</button>` : ''}</div>${c ? '<p class="hint">Deleting a tag keeps its products. It’s just removed from them.</p>' : '<p class="hint">A product can have more than one tag. It shows under each one, but it’s still one product with one stock count.</p>'}`);
    setTimeout(() => {
        if (!c)
            $('pcName')?.focus();
    }, 60);
}
function savePCategory(cid) {
    let nm = normName($('pcName').value);
    if (!nm)
        return appAlert('Enter a tag name.');
    let dup = data.productCategories.find(c => c.id !== cid && c.name.toLowerCase() === nm.toLowerCase());
    if (dup)
        return appAlert(`You already have a “${dup.name}” tag.`);
    let c = pcat(cid);
    if (c)
        c.name = nm;
    else {
        c = { id: id(), name: nm };
        data.productCategories.push(c);
        productFolderOpen.add(c.id);
    }
    save();
    closeModal();
    render();
    flash(`Tag “${nm}” saved.`);
}
async function deletePCategory(cid) {
    let c = pcat(cid);
    if (!c)
        return;
    let n = data.products.filter(p => hasTag(p, cid)).length;
    if (!await appConfirm(`Delete the “${c.name}” tag?${n ? `\n\nIts ${n} product${n > 1 ? 's' : ''} will stay, just without this tag.` : ''}`))
        return;
    for (let p of data.products)
        if (hasTag(p, cid))
            setTags(p, ptagIds(p).filter(x => x !== cid));
    data.productCategories = data.productCategories.filter(x => x.id !== cid);
    save();
    closeModal();
    render();
    flash('Tag deleted.');
}
function tagPicker() {
    return `<div id="ptags" class="chips">${tagChips()}</div><div id="ptagNewRow" class="row hidden" style="margin-top:8px"><input id="ptagNew" placeholder="New tag name" aria-label="New tag name" autocapitalize="words" onkeydown="if(event.key==='Enter'){event.preventDefault();addDraftTag()}"><button type="button" onclick="addDraftTag()">Add</button></div>`;
}
function tagChips() {
    let cats = tagsInOrder();
    return cats.map(c => {
        let on = productTagDraft.includes(c.id);
        return `<button type="button" class="chipbtn ${on ? 'on' : ''}" aria-pressed="${on}" onclick="toggleDraftTag('${c.id}')">${on ? '✓ ' : ''}${esc(c.name)}</button>`;
    }).join('') + `<button type="button" class="chipbtn newtag" onclick="$('ptagNewRow').classList.remove('hidden');$('ptagNew').focus()">+ New tag</button>`;
}
function toggleDraftTag(cid) {
    productTagDraft = productTagDraft.includes(cid) ? productTagDraft.filter(x => x !== cid) : [...productTagDraft, cid];
    $('ptags').innerHTML = tagChips();
}
function addDraftTag() {
    let nm = normName($('ptagNew').value);
    if (!nm)
        return needField('ptagNew', 'Enter a name for the new tag.');
    let c = data.productCategories.find(x => x.name.toLowerCase() === nm.toLowerCase());
    if (!c) {
        c = { id: id(), name: nm };
        data.productCategories.push(c);
        save();
    }
    if (!productTagDraft.includes(c.id))
        productTagDraft.push(c.id);
    $('ptagNew').value = '';
    $('ptagNewRow').classList.add('hidden');
    $('ptags').innerHTML = tagChips();
}
// Add existing products to a tag
let tagAddId = null, tagAddPicked = new Set(), tagAddSearch = '';
function openTagAdd(cid) {
    go('tagAdd', () => {
        tagAddId = cid;
        tagAddPicked = new Set();
        tagAddSearch = '';
    });
}
function tagAdd() {
    let c = pcat(tagAddId);
    if (!c)
        return `${backBtn()}<p class="muted">Tag not found.</p>`;
    return `${backBtn()}<h2 style="margin-top:12px">Add products to ${esc(c.name)}</h2><p class="muted" style="margin-top:-6px;font-weight:600">Tick the products to tag ${esc(c.name)}. They keep any other tags they have.</p><input id="tagAddQ" placeholder="Search your products" aria-label="Search your products" value="${esc(tagAddSearch)}" oninput="tagAddSearch=this.value;$('tagAddList').innerHTML=tagAddRows()"><div id="tagAddList" class="panel" style="margin-top:12px;padding:6px 10px">${tagAddRows()}</div><div class="actions"><button id="tagAddBtn" onclick="applyTagAdd()">${tagAddLabel()}</button></div>`;
}
function tagAddRows() {
    let list = data.products.filter(p => productMatches(p, tagAddSearch)).sort((a, b) => (a.name + ' ' + (a.variation || '')).localeCompare(b.name + ' ' + (b.variation || ''), undefined, { numeric: true, sensitivity: 'base' }));
    if (!list.length)
        return '<p class="muted">No products match.</p>';
    return list.map(p => {
        let here = hasTag(p, tagAddId), on = here || tagAddPicked.has(p.id), others = ptags(p).filter(c => c.id !== tagAddId).map(c => c.name);
        return `<label class="tagrow ${here ? 'here' : ''}"><input type="checkbox" ${on ? 'checked' : ''} ${here ? 'disabled' : ''} onchange="tagAddToggle('${p.id}',this.checked)">${thumb(p.photo || '', 'width:44px;height:44px')}<span class="grow"><b>${esc(p.name)}${p.variation ? ' · ' + esc(p.variation) : ''}</b><span class="muted">${here ? 'Already tagged ' + esc(pcat(tagAddId).name) : (others.length ? 'Tagged ' + esc(others.join(', ')) : 'No tags')} · ${num(p.stock)} in stock</span></span></label>`;
    }).join('');
}
function tagAddToggle(pid, on) {
    on ? tagAddPicked.add(pid) : tagAddPicked.delete(pid);
    $('tagAddBtn').textContent = tagAddLabel();
}
function tagAddLabel() {
    let n = tagAddPicked.size;
    return n ? `Add ${n} product${n === 1 ? '' : 's'}` : 'Tick products to add';
}
function applyTagAdd() {
    let c = pcat(tagAddId);
    if (!c)
        return;
    if (!tagAddPicked.size)
        return appAlert('Tick at least one product first.');
    let n = 0;
    for (let pid of tagAddPicked) {
        let p = product(pid);
        if (p && !hasTag(p, c.id)) {
            setTags(p, [...ptagIds(p), c.id]);
            n++;
        }
    }
    productFolderOpen.add(c.id);
    save();
    goBack();
    toast(`${n} product${n === 1 ? '' : 's'} tagged ${c.name}.`);
}

// ---- Products page tools for big catalogs (Dec 2026, app only for now) ----
// List view (slim rows), filter chips and Select with bulk changes. On the website the page stays as it was.
Object.assign(ICONS, { grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>', list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1" fill="currentColor"/><circle cx="3.5" cy="12" r="1" fill="currentColor"/><circle cx="3.5" cy="18" r="1" fill="currentColor"/>' });
const prodTools = () => (typeof IS_APP !== 'undefined' && IS_APP) || !!lsGet('csProdTools', false);
const LOW_STOCK = 2;
const productView = 'list'; // list is the only view now
let productChip = 'all';
const PROD_CHIPS = [['all', 'All'], ['in', 'In stock'], ['low', 'Low stock'], ['out', 'Out of stock'], ['notag', 'No tag'], ['look', 'Needs a look']];
// Needs a look: no price, no photo, or a material line with no amount or no price
function productNeedsLook(p) {
    return !num(p.price) || !p.photo || (p.materials || []).some(x => !num(x.amount) || !material(x.materialId) || !num(material(x.materialId)?.price));
}
function chipMatch(p, chip) {
    let s = num(p.stock);
    return chip === 'in' ? s > 0 : chip === 'low' ? s > 0 && s <= LOW_STOCK : chip === 'out' ? s <= 0 : chip === 'notag' ? !ptagIds(p).length : chip === 'look' ? productNeedsLook(p) : true;
}
function productChipRow() {
    return `<div class="chiprow" role="group" aria-label="Filter products" data-reorder-list="pchip" data-axis="x">${chipsInOrder().map(([k, l]) => {
        let n = k === 'all' ? data.products.length : data.products.filter(p => chipMatch(p, k)).length;
        return `<button class="fchip ${productChip === k ? 'on' : ''}" data-rid="${k}" aria-pressed="${productChip === k}" onclick="setProductChip('${k}')">${l} <span>${n}</span></button>`;
    }).join('')}</div>`;
}
// Filter chips keep the order you drag them into (press and hold, then drag)
function chipsInOrder() {
    let o = data.settings.chipOrder || [];
    return PROD_CHIPS.slice().sort((a, b) => (o.indexOf(a[0]) + 1 || 99) - (o.indexOf(b[0]) + 1 || 99));
}
reorderHandlers.pchip = ids => {
    data.settings.chipOrder = ids;
    save();
    refreshProductList();
    flash('Filter order saved.');
};
function setProductChip(k) {
    productChip = productChip === k ? 'all' : k;
    refreshProductList();
}
function refreshProductList() {
    let keepH = saveHScroll(), e = $('productList');
    if (e)
        e.innerHTML = productRows();
    let c = $('prodChips');
    if (c)
        c.innerHTML = productChipRow();
    restoreHScroll(keepH);
    let b = $('pickBar');
    if (b)
        b.outerHTML = productPickBar();
}
// A group of products: cards, or slim rows in list view
function productGroup(items, inTag) {
    if (prodTools() && productView === 'list' && !productSelectMode)
        return `<div class="prodlist" ${canArrange() ? 'data-reorder-list="prod" data-handle=".prow-open"' : ''}>${items.map(p => productListRow(p)).join('')}</div>`;
    return `<div class="cardgrid ${productSelectMode && productView === 'list' && prodTools() ? 'picklist-slim' : ''}">${items.map(p => productCard(p, inTag)).join('')}</div>`;
}
function productListRow(p) {
    let s = num(p.stock), pr = /^profit/.test(productSort) ? productProfit(p, p.price) : null;
    return `<div class="prow" data-rid="${p.id}">${p.photo ? '' : photoSlot('', 'width:42px;height:42px;border-radius:10px;flex:none', 'product', p.id, p.name, true)}<button class="prow-open" onclick="detail('${p.id}')" aria-label="Open ${esc(p.name)}">${p.photo ? thumb(p.photo, 'width:42px;height:42px;border-radius:10px;flex:none') : ''}<span class="grow"><b>${esc(p.name)}</b>${p.variation ? `<span class="muted"> · ${esc(p.variation)}</span>` : ''}<span class="muted block">${cash(p.price)} · <span class="${s <= 0 ? 'outst' : s <= LOW_STOCK ? 'lowst' : ''}">${s <= 0 ? 'Out of stock' : s + ' in stock'}</span>${pr ? ` · <b class="${pr.profit < 0 ? 'neg' : 'pos'}">${cash(pr.profit)} profit</b>` : ''}</span></span></button>${productBell(p)}<div class="prow-step"><button class="alt small" onclick="quickRemove('${p.id}')" aria-label="Remove one ${esc(p.name)} from stock">−</button><b aria-hidden="true">${s}</b><button class="small" onclick="quickAdd('${p.id}')" aria-label="Add one ${esc(p.name)} to stock">+</button></div></div>`;
}
const pickedProducts = () => [...productPicked].map(product).filter(Boolean);
function afterBulk(snap, msg) {
    save();
    productSelectMode = false;
    productPicked = new Set();
    closeModal();
    render();
    offerUndo(snap, msg);
}
function bulkTag() {
    let n = productPicked.size;
    openModal(`<div class="row"><h2 style="margin:0">Add a tag to ${n} product${n === 1 ? '' : 's'}</h2>${closeX()}</div>${data.productCategories.length ? `<div class="actions" style="gap:8px">${tagsInOrder().map(c => `<button class="alt" onclick="applyBulkTag('${c.id}')">${ic('tag', 14)} ${esc(c.name)}</button>`).join('')}</div>` : '<p class="muted">No tags yet. Make one below.</p>'}<label for="bulkTagName">Or a new tag</label><div class="row" style="gap:8px"><input id="bulkTagName" placeholder="Owls" style="flex:1;min-width:0" enterkeyhint="done" onkeydown="if(event.key==='Enter'){event.preventDefault();applyBulkTag()}"><button style="flex:none;white-space:nowrap" onclick="applyBulkTag()">Add</button></div>`);
}
function applyBulkTag(cid) {
    let snap = undoSnapshot();
    if (!cid) {
        let name = normName($('bulkTagName')?.value);
        if (!name)
            return needField('bulkTagName', 'Type a name for the new tag.');
        let c = data.productCategories.find(x => x.name.toLowerCase() === name.toLowerCase());
        if (!c) {
            c = { id: id(), name };
            data.productCategories.push(c);
        }
        cid = c.id;
    }
    let ps = pickedProducts();
    for (let p of ps)
        setTags(p, ptagIds(p).concat(cid));
    afterBulk(snap, `Tagged ${ps.length} product${ps.length === 1 ? '' : 's'} ${pcat(cid)?.name || ''}.`);
}
function bulkStock() {
    let n = productPicked.size;
    openModal(`<div class="row"><h2 style="margin:0">Set stock for ${n} product${n === 1 ? '' : 's'}</h2>${closeX()}</div><label for="bulkStockVal">How many of each do you have?</label><input id="bulkStockVal" type="number" inputmode="numeric" min="0" step="1" value="0"><p class="hint">Every picked product is set to this number. This is a count correction: it doesn't use up materials.</p><div class="actions"><button onclick="applyBulkStock()">Set stock</button></div>`);
}
function applyBulkStock() {
    let v = Number($('bulkStockVal').value);
    if (!Number.isInteger(v) || v < 0)
        return needField('bulkStockVal', 'Enter a whole number, 0 or more.');
    let snap = undoSnapshot(), ps = pickedProducts();
    for (let p of ps) {
        let d = v - num(p.stock);
        if (!d)
            continue;
        p.stock = v;
        if (d < 0)
            trimAllocations(p.id);
        else {
            p.batches ||= [];
            p.batches.push({ id: id(), qty: d, unitCost: recipeCost(p), date: new Date().toISOString(), deducted: false });
            creditMade(p.id, d);
        }
    }
    afterBulk(snap, `Stock set to ${v} for ${ps.length} product${ps.length === 1 ? '' : 's'}.`);
}
function bulkPrice() {
    let n = productPicked.size;
    openModal(`<div class="row"><h2 style="margin:0">Change price of ${n} product${n === 1 ? '' : 's'}</h2>${closeX()}</div><label for="bulkPriceMode">How</label><select id="bulkPriceMode" class="fancy" onchange="$('bulkPriceLbl').textContent=this.value==='pct'?'Percent (use − to lower)':this.value==='add'?'Dollars (use − to lower)':'New price ($)'"><option value="pct">Raise or lower by %</option><option value="add">Raise or lower by $</option><option value="set">Set one price for all</option></select><label for="bulkPriceVal" id="bulkPriceLbl">Percent (use − to lower)</label><input id="bulkPriceVal" type="number" inputmode="decimal" step="0.01" placeholder="10"><p class="hint">Prices are rounded to the cent. Past sales keep the price they sold for.</p><div class="actions"><button onclick="applyBulkPrice()">Change prices</button></div>`);
}
function applyBulkPrice() {
    let mode = $('bulkPriceMode').value, raw = $('bulkPriceVal').value.trim(), v = Number(raw);
    if (raw === '' || !Number.isFinite(v) || (mode === 'set' && v < 0))
        return needField('bulkPriceVal', mode === 'set' ? 'Enter the new price.' : 'Enter an amount, like 10 or −10.');
    let snap = undoSnapshot(), ps = pickedProducts();
    for (let p of ps)
        p.price = Math.max(0, round2(mode === 'pct' ? num(p.price) * (1 + v / 100) : mode === 'add' ? num(p.price) + v : v));
    afterBulk(snap, `Changed the price of ${ps.length} product${ps.length === 1 ? '' : 's'}.`);
}
