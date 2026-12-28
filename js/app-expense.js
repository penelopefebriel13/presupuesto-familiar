/* Presupuesto Familiar — formulario de gasto, Apple Pay, categorías y cuentas */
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
  if (!d.catId && cats.length) d.catId = cats[0].id;
  if (!d.accId) {
    const w = d.method === 'applepay' ? S.accounts.find(a => a.type === 'wallet') : null;
    d.accId = (w || S.accounts[0] || {}).id || '';
  }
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
    S.accounts.map(a => '<option value="' + a.id + '"' + (a.id === d.accId ? ' selected' : '') + '>' + esc(a.name) + '</option>').join('') +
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
  S.accounts.forEach(a => {
    const ico = ({ efectivo: '💵', debito: '💳', credito: '💳', wallet: '' })[a.type] || '💳';
    html += '<button type="button" class="chip' + (a.id === d.accId ? ' on' : '') + '" data-act="chip" data-group="acc" data-val="' + a.id + '">' + ico + ' ' + esc(a.name) + '</button>';
  });
  html += '</div></div>';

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
  const itbis = sh.querySelector('[data-fk="itbis"]').checked;
  const note = sh.querySelector('[data-fk="note"]').value.trim();
  return { amount: round2(amount), date: date, desc: desc, catId: catId, accId: accId, itbis: itbis, note: note };
}

function saveExpenseFromSheet(id, another) {
  const data = readExpenseForm();
  if (!data) return;
  if (id) {
    const e = S.expenses.find(x => x.id === id);
    if (!e) return;
    Object.assign(e, data);
  } else {
    const wallet = S.accounts.find(a => a.id === data.accId);
    S.expenses.push(Object.assign({ id: uid(), method: wallet && wallet.type === 'wallet' ? 'applepay' : 'manual', createdAt: Date.now() }, data));
  }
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
  openExpenseSheet(null, Object.assign({ method: 'applepay', focusAmount: true }, preset || {}));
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

/* ---------- cuentas y tarjetas ---------- */
const ACC_TYPES = [
  { v: 'efectivo', n: 'Efectivo', i: '💵' },
  { v: 'debito', n: 'Débito', i: '🏧' },
  { v: 'credito', n: 'Crédito', i: '💳' },
  { v: 'wallet', n: 'Apple Pay', i: '' }
];
function accTypeLabel(t) { const f = ACC_TYPES.find(x => x.v === t); return f ? f.n : 'Cuenta'; }

function viewCuentas() {
  const k = UI.month;
  const spentByAcc = {};
  expensesOfMonth(k).forEach(e => { spentByAcc[e.accId] = (spentByAcc[e.accId] || 0) + e.amount; });
  let html = vhead('Cuentas y tarjetas', { back: true, right: '<button class="icon-btn" data-act="openAcc" aria-label="Nueva cuenta">＋</button>' });
  html += '<div class="vbody">';
  if (!S.accounts.length) html += '<div class="card"><div class="empty"><div class="e-ico">💳</div><p>Agrega tus tarjetas y cuentas para saber con qué pagaste cada gasto.</p><button class="btn primary sm" data-act="openAcc">＋ Agregar tarjeta o cuenta</button></div></div>';
  html += '<div class="rows">';
  S.accounts.forEach(a => {
    const sub = [accTypeLabel(a.type), a.bank, a.last4 ? '•••• ' + a.last4 : null].filter(Boolean).join(' · ');
    const extra = a.type === 'credito' && a.limit ? ' · límite ' + m0(a.limit) : '';
    html += '<button class="row" data-act="openAcc" data-id="' + a.id + '"><span class="ricon">' + ((ACC_TYPES.find(x => x.v === a.type) || {}).i || '💳') + '</span>' +
      '<span class="rmain"><span class="rtitle">' + esc(a.name) + '</span><span class="rsub">' + esc(sub + extra) + '</span></span>' +
      '<span class="ramt" style="font-size:13px;color:var(--muted)">' + (spentByAcc[a.id] ? m0(spentByAcc[a.id]) + ' este mes' : '') + '</span></button>';
  });
  html += '</div>';
  html += '<p class="small" style="margin:14px 2px 0">El nombre «Apple Pay» se usa para los pagos registrados por Atajo. Para importar estados de cuenta, cada tarjeta debe tener su cuenta aquí.</p>';
  html += '</div>';
  return html;
}

function openAccSheet(id) {
  const a = id ? accById(id) : null;
  const d = a || { name: '', type: 'credito', bank: '', last4: '', limit: '', cutDay: '' };
  let html = sheetHead(a ? 'Editar cuenta' : 'Nueva cuenta o tarjeta');
  html += '<div class="field"><label>Nombre</label><input class="input" data-fk="name" type="text" value="' + esc(d.name) + '" placeholder="Ej.: Visa Popular"></div>';
  html += '<div class="field"><span class="flabel">Tipo</span><div class="chips" data-group="atype">' +
    ACC_TYPES.map(t => '<button type="button" class="chip' + (t.v === d.type ? ' on' : '') + '" data-act="chip" data-group="atype" data-val="' + t.v + '">' + t.i + ' ' + t.n + '</button>').join('') + '</div></div>';
  html += '<div class="row2" style="margin-top:14px"><div><div class="flabel">Banco (opcional)</div><input class="input" data-fk="bank" type="text" value="' + esc(d.bank || '') + '" placeholder="Popular, BHD…"></div>' +
    '<div><div class="flabel">Últimos 4 dígitos</div><input class="input" data-fk="last4" type="text" inputmode="numeric" maxlength="4" value="' + esc(d.last4 || '') + '" placeholder="1234"></div></div>';
  html += '<div class="row2"><div><div class="flabel">Límite de crédito</div><input class="input" data-fk="limit" type="text" inputmode="decimal" value="' + esc(d.limit === null || d.limit === undefined ? '' : String(d.limit)) + '" placeholder="Opcional"></div>' +
    '<div><div class="flabel">Día de corte</div><input class="input" data-fk="cutDay" type="number" min="1" max="31" value="' + esc(d.cutDay || '') + '" placeholder="Opcional"></div></div>';
  html += '<div class="btn-row sheet-foot">' + (a ? '<button class="btn danger" data-act="deleteAcc" data-id="' + a.id + '">Eliminar</button>' : '') +
    '<button class="btn primary" data-act="saveAcc" data-id="' + (a ? a.id : '') + '">' + (a ? 'Guardar' : 'Agregar') + '</button></div>';
  openSheet(html);
}

function saveAccFromSheet(id) {
  const sh = document.querySelector('#sheetRoot .sheet');
  const name = sh.querySelector('[data-fk="name"]').value.trim();
  if (!name) { toast('Escribe un nombre'); return; }
  const typeEl = sh.querySelector('.chip.on[data-group="atype"]');
  const limRaw = sh.querySelector('[data-fk="limit"]').value.trim();
  const data = {
    name: name,
    type: typeEl ? typeEl.getAttribute('data-val') : 'credito',
    bank: sh.querySelector('[data-fk="bank"]').value.trim(),
    last4: sh.querySelector('[data-fk="last4"]').value.trim(),
    limit: limRaw === '' ? null : PFParsers.parseAmount(limRaw),
    cutDay: sh.querySelector('[data-fk="cutDay"]').value ? Number(sh.querySelector('[data-fk="cutDay"]').value) : null
  };
  if (id) { const a = accById(id); if (a) Object.assign(a, data); }
  else S.accounts.push(Object.assign({ id: uid() }, data));
  saveState();
  closeSheet();
  render();
  toast('Cuenta guardada');
}

function deleteAcc(id) {
  const a = accById(id);
  if (!a) return;
  const n = S.expenses.filter(e => e.accId === id).length;
  if (n > 0) { toast('No se puede eliminar: tiene ' + n + ' gasto' + (n === 1 ? '' : 's') + ' asociado' + (n === 1 ? '' : 's')); return; }
  if (!confirm('¿Eliminar «' + a.name + '»?')) return;
  S.accounts = S.accounts.filter(x => x.id !== id);
  saveState();
  closeSheet();
  render();
  toast('Cuenta eliminada');
}
