/* Presupuesto Familiar — formulario de gasto, Apple Pay y categorías */
'use strict';

function topCategories() {
  const counts = {};
  S.expenses.forEach(e => { counts[e.catId] = (counts[e.catId] || 0) + 1; });
  return S.categories.slice().sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
}

function amtStr(v) {
  if (v === '' || v === null || v === undefined) return '';
  const n = Number(v);
  if (!isFinite(n)) return '';
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/* ---------- hoja de gasto (nuevo / editar / Apple Pay) ---------- */
function openExpenseSheet(id, defaults) {
  const e = id ? S.expenses.find(x => x.id === id) : null;
  const d = e
    ? Object.assign({}, e)
    : Object.assign({ date: todayISO(), desc: '', amount: '', catId: '', accId: '', itbis: false, note: '', method: 'manual' }, defaults || {});
  const cats = topCategories();
  const payables = payableAccounts(); // solo cuentas y tarjetas con las que se paga
  if (!d.catId && cats.length) d.catId = cats[0].id;
  if (!d.accId || !payables.some(a => a.id === d.accId)) d.accId = (payables[0] || {}).id || '';
  const isAP = d.method === 'applepay' && (!e || e.method === 'applepay');
  const title = e ? 'Editar gasto' : (isAP ? 'Registro Apple Pay' : 'Nuevo gasto');
  const itbisRate = S.settings.itbis;

  let html = '<div class="grabber"></div>' +
    '<div class="sheet-head"><div><h2>' + esc(title) + '</h2>' +
    (isAP ? '<div class="small">Monto y comercio del pago; confirma o ajusta la categoría.</div>' : '') + '</div>' +
    '<button class="x" data-act="closeSheet" aria-label="Cerrar">✕</button></div>';

  html += '<div class="field"><div class="amount-wrap"><span class="cur">' + esc(curSymbol()) + '</span>' +
    '<input data-fk="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="0" value="' + esc(amtStr(d.amount)) + '" aria-label="Monto"></div></div>';

  html += '<div class="row2" style="margin-top:12px">' +
    '<div><div class="flabel">Fecha</div><input class="input" data-fk="date" type="date" value="' + esc(d.date) + '"></div>' +
    '<div><div class="flabel">Cuenta / tarjeta</div><select class="input" data-fk="accId">' +
    (payables.length
      ? payables.map(a => '<option value="' + a.id + '"' + (a.id === d.accId ? ' selected' : '') + '>' + esc(a.name) + '</option>').join('')
      : '<option value="">Sin cuentas: agrega una en Ajustes</option>') +
    '</select></div></div>';

  html += '<div class="field"><label>Comercio o descripción</label>' +
    '<input class="input" data-fk="desc" type="text" placeholder="Ej.: Supermercado Bravo" value="' + esc(d.desc) + '" autocomplete="off" enterkeyhint="done"></div>';

  html += '<div class="field"><span class="flabel withlink"><span>Categoría</span><button type="button" class="link-btn" data-act="newCatInline">＋ Nueva</button></span><div class="chips scroll" data-group="cat">';
  // la categoría elegida va primero para que siempre se vea
  const ordered = d.catId ? cats.slice().sort((a, b) => (b.id === d.catId ? 1 : 0) - (a.id === d.catId ? 1 : 0)) : cats;
  ordered.forEach(c => {
    html += '<button type="button" class="chip' + (c.id === d.catId ? ' on' : '') + '" data-act="chip" data-group="cat" data-val="' + c.id + '" data-itbis="' + (c.itbis ? '1' : '') + '">' + c.emoji + ' ' + esc(c.name) + '</button>';
  });
  html += '</div></div>';

  html += '<div class="field"><span class="flabel">Pagado con</span><div class="chips" data-group="acc">';
  payables.forEach(a => {
    html += '<button type="button" class="chip' + (a.id === d.accId ? ' on' : '') + '" data-act="chip" data-group="acc" data-val="' + a.id + '">' + accIcon(a) + ' ' + esc(a.name) + '</button>';
  });
  html += '</div></div>';

  html += '<label class="check"><input type="checkbox" data-fk="payAP"' + (d.method === 'applepay' ? ' checked' : '') + '><span>Lo pagué con Apple Pay (desde el iPhone)</span></label>';
  html += '<label class="check"><input type="checkbox" data-fk="itbis"' + (d.itbis ? ' checked' : '') + '><span>El precio incluye ITBIS (' + itbisRate + '%)</span></label>';

  html += '<div class="field"><label>Nota (opcional)</label><textarea class="input" data-fk="note" rows="2" placeholder="Detalle, número de recibo…">' + esc(d.note || '') + '</textarea></div>';

  html += '<div class="btn-row sheet-foot">' +
    (e ? '<button class="btn danger" data-act="deleteExpense" data-id="' + e.id + '">Eliminar</button>' : '') +
    '<button class="btn primary" data-act="saveExpense" data-id="' + (e ? e.id : '') + '">' + (e ? 'Guardar cambios' : 'Guardar gasto') + '</button></div>';
  if (!e) html += '<div style="text-align:center;padding-bottom:4px"><button class="link-btn" data-act="saveExpenseAnother">Guardar y registrar otro</button></div>';

  openSheet(html);
  const amtInput = document.querySelector('#sheetRoot [data-fk="amount"]');
  if (amtInput && (!e || defaults && defaults.focusAmount)) {
    setTimeout(() => { try { amtInput.focus(); } catch (err) { } }, 120);
  }
}

function readExpenseForm() {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return null;
  const rawAmt = sh.querySelector('[data-fk="amount"]').value;
  const amount = PFParsers.parseAmount(rawAmt);
  if (amount === null || !(amount > 0)) { toast('Escribe un monto mayor que cero'); return null; }
  const date = sh.querySelector('[data-fk="date"]').value || todayISO();
  const desc = sh.querySelector('[data-fk="desc"]').value.trim();
  const catEl = sh.querySelector('.chip.on[data-group="cat"]');
  const catId = catEl ? catEl.getAttribute('data-val') : null;
  const accId = sh.querySelector('[data-fk="accId"]').value || null;
  const payAPEl = sh.querySelector('[data-fk="payAP"]');
  const itbis = sh.querySelector('[data-fk="itbis"]').checked;
  const note = sh.querySelector('[data-fk="note"]').value.trim();
  return { amount: round2(amount), date: date, desc: desc, catId: catId, accId: accId, itbis: itbis, note: note, payAP: !!(payAPEl && payAPEl.checked) };
}

function saveExpenseFromSheet(id, another) {
  const data = readExpenseForm();
  if (!data) return;
  if (id) {
    const e = S.expenses.find(x => x.id === id);
    if (!e) return;
    const method = data.payAP ? 'applepay' : (e.method === 'importado' ? 'importado' : 'manual');
    Object.assign(e, data, { method: method });
  } else {
    S.expenses.push(Object.assign({ id: uid(), createdAt: Date.now() }, data, { method: data.payAP ? 'applepay' : 'manual' }));
  }
  if (data.payAP && data.accId) S.settings.apLastCardId = data.accId;
  saveState();
  UI.month = monthKey(data.date);
  if (another) {
    openExpenseSheet(null, { date: data.date, catId: data.catId, accId: data.accId, method: 'manual' });
    toast('Guardado. Registra el siguiente.');
  } else {
    closeSheet();
    render();
    toast(id ? 'Gasto actualizado' : 'Gasto guardado');
  }
}

function deleteExpense(id) {
  const e = S.expenses.find(x => x.id === id);
  if (!e) return;
  if (!confirm('¿Eliminar «' + (e.desc || catName(e.catId)) + '» por ' + money(e.amount) + '?')) return;
  S.expenses = S.expenses.filter(x => x.id !== id);
  saveState();
  closeSheet();
  render();
  toast('Gasto eliminado');
}

function openApplePaySheet(preset) {
  const m = matchCardAccount((preset && preset.card) || '');
  const defaults = Object.assign({ method: 'applepay', focusAmount: true }, preset || {});
  if (!defaults.accId && m.acc) defaults.accId = m.acc.id;
  openExpenseSheet(null, defaults);
}

/* registro automático desde el Atajo de Apple Pay (sin confirmar) */
function autoRegisterApplePay(info) {
  const m = matchCardAccount(info.card || '');
  const acc = m.acc;
  const merchant = (info.merchant || '').trim() || 'Pago con Apple Pay';
  const amt = round2(info.amount);
  // si el mismo pago llega dos veces en menos de 2 minutos, no se duplica
  const dup = S.expenses.find(e => e.method === 'applepay' && e.date === todayISO() && e.desc === merchant && Math.abs(e.amount - amt) < 0.01 && (Date.now() - (e.createdAt || 0)) < 120000);
  if (dup) { showApplePayBanner(dup, 'Este pago ya se había registrado hace un momento: no se duplicó.'); return dup; }
  const catId = guessCategory(merchant);
  const cat = catById(catId);
  const exp = {
    id: uid(), date: todayISO(), desc: merchant, amount: round2(info.amount),
    catId: catId, accId: acc ? acc.id : null, method: 'applepay',
    itbis: !!(cat && cat.itbis), note: 'Registrado automáticamente desde el Atajo (Apple Pay)',
    createdAt: Date.now()
  };
  S.expenses.push(exp);
  if (acc) S.settings.apLastCardId = acc.id;
  saveState();
  UI.month = monthKey(exp.date);
  if (UI.view !== 'inicio' && UI.view !== 'gastos' && UI.view !== 'reporte') UI.view = 'inicio';
  render();
  // aviso con opciones de corregir o deshacer
  let warn = '';
  if (!acc) warn = 'No tienes tarjetas registradas: agrega tu tarjeta en Ajustes → Cuentas y patrimonio.';
  else if (m.why !== 'last4' && m.why !== 'name' && (info.card || '').trim()) warn = 'La tarjeta «' + info.card + '» no coincide con ninguna; se registró en ' + acc.name + '.';
  showApplePayBanner(exp, warn);
  return exp;
}

/* crear una categoría sin cerrar el formulario de gasto */
function addCategoryInline() {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return;
  const saveBtn = document.querySelector('#sheetRoot [data-act="saveExpense"]');
  const editId = saveBtn ? saveBtn.getAttribute('data-id') : '';
  const keep = {
    amount: sh.querySelector('[data-fk="amount"]').value,
    date: sh.querySelector('[data-fk="date"]').value,
    desc: sh.querySelector('[data-fk="desc"]').value,
    note: sh.querySelector('[data-fk="note"]').value,
    itbis: sh.querySelector('[data-fk="itbis"]').checked,
    accId: sh.querySelector('[data-fk="accId"]').value
  };
  const name = (prompt('Nombre de la nueva categoría:', '') || '').trim();
  if (!name) return;
  const cat = { id: uid(), name: name.slice(0, 60), emoji: '📦', budget: null, itbis: false };
  S.categories.push(cat);
  saveState();
  const amt = PFParsers.parseAmount(keep.amount);
  if (editId) {
    const e = S.expenses.find(x => x.id === editId);
    if (e) {
      Object.assign(e, {
        amount: amt !== null && amt > 0 ? round2(amt) : e.amount,
        date: keep.date || e.date, desc: keep.desc.trim(), note: keep.note.trim(),
        itbis: keep.itbis, accId: keep.accId || e.accId, catId: cat.id
      });
      saveState();
    }
    openExpenseSheet(editId);
  } else {
    openExpenseSheet(null, {
      amount: amt !== null && amt > 0 ? amt : '', date: keep.date || todayISO(), desc: keep.desc,
      note: keep.note, itbis: keep.itbis, accId: keep.accId, catId: cat.id, method: 'manual'
    });
  }
  toast('Categoría «' + cat.name + '» creada. Puedes cambiarle el emoji y el presupuesto en Categorías.');
}

/* ---------- categorías y presupuestos ---------- */
const EMOJIS = ['🛒', '🍽️', '⛽', '🏠', '💡', '📱', '🏥', '🎓', '👕', '🎬', '🚗', '💳', '🧾', '🐶', '🔧', '✈️', '🎁', '📦', '☕', '🍼', '🏋️', '🎵', '💧', '🧹', '💊', '🎨', '📚', '🛠️', '🧸', '🎂'];

function viewCategorias() {
  const budget = S.categories.reduce((a, c) => a + (Number(c.budget) || 0), 0);
  const used = {};
  S.expenses.forEach(e => { used[e.catId] = (used[e.catId] || 0) + e.amount; });
  let html = vhead('Categorías', { back: true, right: '<button class="icon-btn" data-act="openCat" aria-label="Nueva categoría">＋</button>' });
  html += '<div class="vbody">';
  html += '<div class="card"><div class="small">Presupuesto mensual total</div><div style="font-size:28px;font-weight:800;letter-spacing:-.02em">' + money(budget, 0) + '</div>' +
    '<div class="small" style="margin-top:4px">Asigna un tope mensual a cada categoría. Lo que quede vacío no cuenta en el total.</div></div>';
  html += '<div class="rows" style="margin-top:12px">';
  S.categories.forEach(c => {
    const b = Number(c.budget) || 0;
    const spent = used[c.id] || 0;
    const sub = (b > 0 ? 'Presupuesto ' + m0(b) + ' · usado ' + m0(spent) : 'Sin presupuesto') + (c.itbis ? ' · ITBIS' : '');
    html += '<button class="row" data-act="openCat" data-id="' + c.id + '"><span class="ricon">' + c.emoji + '</span>' +
      '<span class="rmain"><span class="rtitle">' + esc(c.name) + '</span><span class="rsub">' + esc(sub) + '</span></span>' +
      '<span class="ramt" style="font-size:13.5px;color:var(--muted)">' + (b > 0 ? m0(b) : '—') + '</span></button>';
  });
  html += '</div></div>';
  return html;
}

function openCatSheet(id) {
  const c = id ? catById(id) : null;
  const d = c || { name: '', emoji: '📦', budget: '', itbis: false };
  let html = sheetHead(c ? 'Editar categoría' : 'Nueva categoría') + '';
  html += '<div class="field"><label>Nombre</label><input class="input" data-fk="name" type="text" value="' + esc(d.name) + '" placeholder="Ej.: Colegio de los niños"></div>';
  html += '<div class="field"><label>Emoji</label><div class="row2"><input class="input" data-fk="emoji" type="text" maxlength="4" value="' + esc(d.emoji) + '" style="font-size:22px;text-align:center" aria-label="Emoji">' +
    '<div class="chips" style="max-height:86px;overflow-y:auto">' + EMOJIS.map(x => '<button type="button" class="chip" data-act="pickEmoji" data-val="' + x + '" style="padding:6px 9px">' + x + '</button>').join('') + '</div></div></div>';
  html += '<div class="field"><label>Presupuesto mensual (' + esc(curSymbol()) + ')</label><input class="input" data-fk="budget" type="text" inputmode="decimal" value="' + esc(d.budget === null || d.budget === undefined ? '' : String(d.budget)) + '" placeholder="Déjalo vacío si no quieres tope"></div>';
  html += '<label class="check"><input type="checkbox" data-fk="itbis"' + (d.itbis ? ' checked' : '') + '><span>En esta categoría los precios normalmente incluyen ITBIS</span></label>';
  html += '<div class="btn-row sheet-foot">' + (c ? '<button class="btn danger" data-act="deleteCat" data-id="' + c.id + '">Eliminar</button>' : '') +
    '<button class="btn primary" data-act="saveCat" data-id="' + (c ? c.id : '') + '">' + (c ? 'Guardar' : 'Crear categoría') + '</button></div>';
  openSheet(html);
}

function saveCatFromSheet(id) {
  const sh = document.querySelector('#sheetRoot .sheet');
  const name = sh.querySelector('[data-fk="name"]').value.trim();
  if (!name) { toast('Escribe un nombre'); return; }
  const emoji = sh.querySelector('[data-fk="emoji"]').value.trim() || '📦';
  const bRaw = sh.querySelector('[data-fk="budget"]').value.trim();
  const budget = bRaw === '' ? null : PFParsers.parseAmount(bRaw);
  const itbis = sh.querySelector('[data-fk="itbis"]').checked;
  if (id) {
    const c = catById(id);
    if (c) Object.assign(c, { name: name, emoji: emoji, budget: budget, itbis: itbis });
  } else {
    S.categories.push({ id: uid(), name: name, emoji: emoji, budget: budget, itbis: itbis });
  }
  saveState();
  closeSheet();
  render();
  toast('Categoría guardada');
}

function deleteCat(id) {
  const c = catById(id);
  if (!c) return;
  const n = S.expenses.filter(e => e.catId === id).length;
  if (n > 0 && !confirm('«' + c.name + '» tiene ' + n + ' gasto' + (n === 1 ? '' : 's') + '. Se moverán a «Otros». ¿Eliminar la categoría?')) return;
  if (n === 0 && !confirm('¿Eliminar la categoría «' + c.name + '»?')) return;
  const other = S.categories.find(x => x.id !== id && x.name === 'Otros') || null;
  S.expenses.forEach(e => { if (e.catId === id) e.catId = other ? other.id : null; });
  S.categories = S.categories.filter(x => x.id !== id);
  saveState();
  closeSheet();
  render();
  toast('Categoría eliminada');
}
