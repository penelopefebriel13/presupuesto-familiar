/* Presupuesto Familiar — formulario de gasto (moneda y cuotas), Apple Pay y categorías */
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
function openExpenseSheet(id, defaults, override) {
  const e = id ? S.expenses.find(x => x.id === id) : null;
  const d = e
    ? Object.assign({}, e)
    : Object.assign({ date: todayISO(), desc: '', amount: '', catId: '', accId: '', itbis: false, note: '', method: 'manual', cuotas: 1, currency: '' }, defaults || {});
  if (override) Object.assign(d, override);
  const cats = topCategories();
  const payables = payableAccounts(); // solo cuentas y tarjetas con las que se paga
  if (!d.catId && cats.length) d.catId = cats[0].id;
  if (!d.accId || !payables.some(a => a.id === d.accId)) d.accId = (payables[0] || {}).id || '';
  const acc = accById(d.accId);
  const curList = accCurrencies(acc);
  const isCard = !!(acc && acc.type === 'credito');
  // En tarjetas, la moneda del gasto es la de la tarjeta (una TC en dólares se registra en US$, sin convertir).
  // En cuentas en RD$ se puede elegir US$ o € y ahí sí se convierte con la tasa.
  const curChoices = isCard
    ? curList.slice()
    : ALL_CURS.slice().sort((a, b) => ((b === baseCur()) ? 1 : 0) - ((a === baseCur()) ? 1 : 0));
  if (!d.currency || curChoices.indexOf(d.currency) < 0) {
    // por defecto: la moneda con la que se usó esa cuenta la última vez; si no, la primera de la cuenta
    let lastCur = '', lastT = -1;
    (S.expenses || []).forEach(x => { if (x.accId === d.accId && x.currency && (x.createdAt || 0) > lastT) { lastCur = x.currency; lastT = x.createdAt || 0; } });
    d.currency = (lastCur && curChoices.indexOf(lastCur) >= 0) ? lastCur : (curList[0] || baseCur());
  }
  const multiCur = curList.length > 1;
  const instCard = !!(acc && acc.installments);
  const isAP = d.method === 'applepay' && (!e || e.method === 'applepay');
  const title = e ? 'Editar gasto' : (isAP ? 'Registro Apple Pay' : 'Nuevo gasto');
  const itbisRate = S.settings.itbis;

  let html = '<div class="grabber"></div>' +
    '<div class="sheet-head"><div><h2>' + esc(title) + '</h2>' +
    (isAP ? '<div class="small">Monto y comercio del pago; confirma o ajusta la categoría.</div>' : '') + '</div>' +
    '<button class="x" data-act="closeSheet" aria-label="Cerrar">✕</button></div>';

  html += '<div class="field"><div class="amount-wrap"><span class="cur">' + esc(curSym(d.currency)) + '</span>' +
    '<input data-fk="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="0" value="' + esc(amtStr(d.amount)) + '" aria-label="Monto"></div></div>';

  html += '<div class="field" style="margin-top:12px"><label>Fecha</label><input class="input" data-fk="date" type="date" value="' + esc(d.date) + '"></div>';

  html += '<div class="field"><span class="flabel">Pagado con</span><div class="chips" data-group="acc">' +
    (payables.length ? '' : '<div class="hint">Sin cuentas: agrega una en Cuentas.</div>');
  payables.forEach(a => {
    html += '<button type="button" class="chip' + (a.id === d.accId ? ' on' : '') + '" data-act="chip" data-group="acc" data-val="' + a.id + '">' + accIcon(a) + ' ' + esc(a.name) + '</button>';
  });
  html += '</div></div>';

  const rateMissing = curChoices.filter(c => c !== baseCur()).filter(c => !(fxRate(c) > 0));
  html += '<div class="field"><span class="flabel">Moneda del gasto</span><div class="chips" data-group="ecur">' +
    curChoices.map(c => '<button type="button" class="chip' + (c === d.currency ? ' on' : '') + '" data-act="chip" data-group="ecur" data-val="' + c + '">' + esc(CUR_LABEL[c] || c) + '</button>').join('') +
    '</div><div class="hint">' +
    (isCard
      ? (curChoices.length === 1
        ? '«' + esc(acc ? acc.name : '') + '» es una tarjeta en ' + esc(curSym(curChoices[0])) + ': el gasto se registra en ' + esc(curSym(curChoices[0])) + ', sin convertir. Solo para los totales del mes (que están en ' + esc(curSym(baseCur())) + ') se usa la tasa del Banco Central.'
        : '«' + esc(acc ? acc.name : '') + '» tiene saldo en ' + curList.map(c => esc(curSym(c))).join(' y ') + '; elige la moneda en que pagaste: cada moneda lleva su propio balance.')
      : 'Si el gasto fue en dólares (o euros), elige esa moneda: se convierte a ' + esc(curSym(baseCur())) + ' con la tasa' + (fxRate('USD') > 0 ? ' (1 US$ = ' + money(fxRate('USD'), 2, baseCur()) + ')' : '') + '.') +
    (isCard && acc && acc.dueDay && typeof cardDueText === 'function' ? '<br><b>' + esc(cardDueText(acc)) + '</b>' : '') +
    (rateMissing.length ? '<br>⚠️ Falta la tasa de ' + rateMissing.map(c => esc(curSym(c))).join(', ') + ': ponla en Ajustes → Tipo de cambio.' : '') +
    '</div></div>';

  html += '<div class="field"><label>Comercio o descripción</label>' +
    '<input class="input" data-fk="desc" type="text" placeholder="Ej.: Supermercado Bravo" value="' + esc(d.desc) + '" autocomplete="off" enterkeyhint="done"></div>';

  html += '<div class="field"><span class="flabel withlink"><span>Categoría</span><button type="button" class="link-btn" data-act="newCatInline">＋ Nueva</button></span><div class="chips" data-group="cat">';
  // la categoría elegida va primero para que siempre se vea
  const ordered = d.catId ? cats.slice().sort((a, b) => (b.id === d.catId ? 1 : 0) - (a.id === d.catId ? 1 : 0)) : cats;
  ordered.forEach(c => {
    html += '<button type="button" class="chip' + (c.id === d.catId ? ' on' : '') + '" data-act="chip" data-group="cat" data-val="' + c.id + '" data-itbis="' + (c.itbis ? '1' : '') + '">' + c.emoji + ' ' + esc(c.name) + '</button>';
  });
  html += '</div></div>';

  if (instCard) {
    html += '<div class="field"><div class="row2"><div><div class="flabel">¿A cuántas cuotas?</div>' +
      '<input class="input" data-fk="cuotas" type="number" inputmode="numeric" min="1" max="120" value="' + esc(String(Number(d.cuotas) > 1 ? d.cuotas : 1)) + '"></div>' +
      '<div style="display:flex;align-items:flex-end"><div id="cuotaHint" class="hint" style="margin:0 0 4px"></div></div></div>' +
      '<div class="hint">1 = al contado. Con más de una cuota el gasto queda como compra a plazos de esta tarjeta' + (Number(acc.instRate) > 0 ? ' (interés ' + acc.instRate + '% anual)' : ' (sin interés)') + '.</div></div>';
  }

  html += '<label class="check"><input type="checkbox" data-fk="payAP"' + (d.method === 'applepay' ? ' checked' : '') + '><span>Lo pagué con Apple Pay (desde el iPhone)</span></label>';
  html += '<label class="check"><input type="checkbox" data-fk="itbis"' + (d.itbis ? ' checked' : '') + '><span>El precio incluye ITBIS (' + itbisRate + '%)</span></label>';

  html += '<div class="field"><label>Nota (opcional)</label><textarea class="input" data-fk="note" rows="2" placeholder="Detalle, número de recibo…">' + esc(d.note || '') + '</textarea></div>';

  html += '<div class="btn-row sheet-foot">' +
    (e ? '<button class="btn danger" data-act="deleteExpense" data-id="' + e.id + '">Eliminar</button>' : '<button class="btn" data-act="closeSheet">Cancelar</button>') +
    '<button class="btn primary" data-act="saveExpense" data-id="' + (e ? e.id : '') + '">' + (e ? 'Guardar cambios' : 'Guardar gasto') + '</button></div>';
  if (!e) html += '<div style="text-align:center;padding-bottom:4px"><button class="link-btn" data-act="saveExpenseAnother">Guardar y registrar otro</button></div>';

  openSheet(html);
  updCuotaHint();
  const amtInput = document.querySelector('#sheetRoot [data-fk="amount"]');
  if (amtInput && (!e || defaults && defaults.focusAmount)) {
    setTimeout(() => { try { amtInput.focus(); } catch (err) { } }, 120);
  }
}

/* cuota mensual estimada de la compra a plazos */
function updCuotaHint() {
  const hint = document.getElementById('cuotaHint');
  if (!hint) return;
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return;
  const amtEl = sh.querySelector('[data-fk="amount"]');
  const cuEl = sh.querySelector('[data-fk="cuotas"]');
  const accEl = sh.querySelector('.chips[data-group="acc"] .chip.on');
  const amt = PFParsers.parseAmount(amtEl ? amtEl.value : '') || 0;
  const n = Math.max(1, Math.round(num(cuEl ? cuEl.value : 1) || 1));
  const acc = accById(accEl ? accEl.getAttribute('data-val') : '');
  const rate = acc ? Number(acc.instRate) || 0 : 0;
  const curEl = sh.querySelector('.chip.on[data-group="ecur"]');
  const cur = curEl ? curEl.getAttribute('data-val') : (accCurrencies(acc)[0] || baseCur());
  if (n > 1 && amt > 0) {
    const pay = installmentPayment(amt, rate, n);
    hint.innerHTML = '<b>' + money(pay, 2, cur) + '</b> × ' + n + ' meses';
  } else if (n > 1) {
    hint.textContent = 'Escribe el monto para ver la cuota.';
  } else {
    hint.textContent = '';
  }
}

/* valores escritos en la hoja (para reabrirla sin perder nada) */
function expSheetRead() {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return null;
  const v = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.value : ''; };
  const chk = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.checked : false; };
  const catEl = sh.querySelector('.chip.on[data-group="cat"]');
  const curEl = sh.querySelector('.chip.on[data-group="ecur"]');
  const saveBtn = sh.querySelector('[data-act="saveExpense"]');
  return {
    id: saveBtn ? saveBtn.getAttribute('data-id') : '',
    amount: v('amount'), date: v('date'), desc: v('desc'), note: v('note'),
    accId: (sh.querySelector('.chips[data-group="acc"] .chip.on') || { getAttribute: function () { return ''; } }).getAttribute('data-val'), catId: catEl ? catEl.getAttribute('data-val') : '',
    itbis: chk('itbis'), payAP: chk('payAP'), cuotas: v('cuotas'),
    currency: curEl ? curEl.getAttribute('data-val') : ''
  };
}

/* al cambiar de cuenta: la moneda disponible y/o las cuotas cambian → reabrir la hoja */
function changeExpenseAccount(accId) {
  if (!document.querySelector('#sheetRoot [data-act="saveExpense"]')) return; // solo la hoja de gasto
  const cur = expSheetRead();
  if (!cur) return;
  const acc = accById(accId);
  const list = accCurrencies(acc);
  const cardCurs = (acc && acc.type === 'credito') ? list : ALL_CURS;
  const currency = (cur.currency && cardCurs.indexOf(cur.currency) >= 0) ? cur.currency : (list[0] || baseCur());
  const amt = PFParsers.parseAmount(cur.amount);
  openExpenseSheet(cur.id || null, null, {
    accId: accId, currency: currency,
    amount: amt !== null && amt > 0 ? round2(amt) : cur.amount,
    date: cur.date, desc: cur.desc, note: cur.note, catId: cur.catId, itbis: cur.itbis,
    method: cur.payAP ? 'applepay' : 'manual', cuotas: cur.cuotas || 1
  });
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
  const accChip = sh.querySelector('.chips[data-group="acc"] .chip.on');
  const accId = (accChip ? accChip.getAttribute('data-val') : '') || null;
  const payAPEl = sh.querySelector('[data-fk="payAP"]');
  const itbis = sh.querySelector('[data-fk="itbis"]').checked;
  const note = sh.querySelector('[data-fk="note"]').value.trim();
  const acc = accById(accId);
  const curEl = sh.querySelector('.chip.on[data-group="ecur"]');
  const currency = curEl ? curEl.getAttribute('data-val') : (accCurrencies(acc)[0] || baseCur());
  const cuotasEl = sh.querySelector('[data-fk="cuotas"]');
  const cuotas = Math.max(1, Math.round(num(cuotasEl ? cuotasEl.value : 1) || 1));
  if (currency !== baseCur() && !(fxRate(currency) > 0)) { toast('Escribe el tipo de cambio de ' + curSym(currency) + ' en Ajustes'); return null; }
  const fx = currency === baseCur() ? 1 : fxRate(currency);
  let cuotaMensual = null;
  if (cuotas > 1) cuotaMensual = installmentPayment(amount, acc ? acc.instRate : 0, cuotas);
  return {
    amount: round2(amount), date: date, desc: desc, catId: catId, accId: accId, itbis: itbis, note: note,
    payAP: !!(payAPEl && payAPEl.checked), currency: currency, fx: fx, amountBase: round2(amount * fx),
    cuotas: cuotas, cuotaMensual: cuotaMensual
  };
}

let PENDING_EXP = null;

/* guarda de verdad el gasto (lo llaman saveExpenseFromSheet y el aviso de presupuesto) */
function persistExpense(id, data, another) {
  const payAP = data.payAP;
  const copy = Object.assign({}, data);
  delete copy.payAP;
  let saved = null;
  if (id) {
    const e = S.expenses.find(x => x.id === id);
    if (!e) return null;
    const method = payAP ? 'applepay' : (e.method === 'importado' ? 'importado' : 'manual');
    Object.assign(e, copy, { method: method });
    saved = e;
  } else {
    saved = Object.assign({ id: uid(), createdAt: Date.now() }, copy, { method: payAP ? 'applepay' : 'manual' });
    S.expenses.push(saved);
  }
  if (payAP && copy.accId) S.settings.apLastCardId = copy.accId;
  saveState();
  UI.month = monthKey(copy.date);
  if (another) {
    openExpenseSheet(null, { date: copy.date, catId: copy.catId, accId: copy.accId, method: 'manual', currency: copy.currency });
    toast('Guardado. Registra el siguiente.');
  } else {
    closeSheet();
    render();
    toast(id ? 'Gasto actualizado' : 'Gasto guardado');
  }
  // aviso de presupuesto de la categoría (80% o excedida)
  try {
    const st = budgetStatusForCat(copy.catId, monthKey(copy.date));
    if (st && st.budget > 0 && st.ratio >= 0.8) { showBudgetBanner(st); markBudgetNotified(st); }
  } catch (e) { }
  return saved;
}

/* aviso antes de guardar: la categoría ya consumió el 100% o este gasto la pasa del tope */
function openBudgetWarningSheet(w) {
  const pctPrev = Math.round(w.ratioPrev * 100);
  const pctNext = Math.round(w.ratioNext * 100);
  let html = sheetHead('⚠️ Presupuesto de ' + w.cat.name, 'Puedes registrarlo igual');
  html += '<div class="card tight" style="background:var(--warn-soft);border-color:transparent;color:var(--warn)">' +
    '<b>' + (w.alreadyFull ? 'Ya consumiste el 100% del presupuesto de ' + esc(w.cat.name) + ' este mes.' : 'Este gasto te pasa del presupuesto de ' + esc(w.cat.name) + '.') + '</b>' +
    '<div class="small" style="color:inherit;margin-top:4px">Presupuesto ' + money(w.budget, 0) + ' · gastado ' + money(w.prev, 0) + ' (' + pctPrev + '%) → con este gasto ' + money(w.next, 0) + ' (' + pctNext + '%).</div></div>';
  html += '<p class="small" style="margin:10px 2px 0">Si lo registras, la categoría seguirá marcada en rojo en Inicio y en Categorías hasta que ajustes el tope o cambie el mes.</p>';
  html += '<div class="btn-row sheet-foot"><button class="btn" data-act="cancelPending">Cancelar</button>' +
    '<button class="btn primary" data-act="forceSaveExpense">Registrar de todos modos</button></div>';
  openSheet(html);
}

function confirmBudgetSave() {
  if (!PENDING_EXP) return;
  const p = PENDING_EXP;
  PENDING_EXP = null;
  persistExpense(p.id, p.data, p.another);
}
function cancelPendingExpense() {
  PENDING_EXP = null;
  closeSheet();
}

function saveExpenseFromSheet(id, another, force) {
  const data = readExpenseForm();
  if (!data) return;
  if (!force) {
    let w = null;
    try { w = budgetWarningFor(data, id || null); } catch (e) { w = null; }
    if (w) { PENDING_EXP = { id: id || null, another: !!another, data: data }; openBudgetWarningSheet(w); return; }
  }
  persistExpense(id || null, data, !!another);
}

function deleteExpense(id) {
  const e = S.expenses.find(x => x.id === id);
  if (!e) return;
  if (!confirm('¿Eliminar «' + (e.desc || catName(e.catId)) + '» por ' + money(e.amount, 2, e.currency) + '?')) return;
  markTomb(id); S.expenses = S.expenses.filter(x => x.id !== id);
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
  const currency = accCurrencies(acc)[0] || baseCur();
  const exp = {
    id: uid(), date: todayISO(), desc: merchant, amount: amt,
    catId: catId, accId: acc ? acc.id : null, method: 'applepay',
    itbis: !!(cat && cat.itbis), note: 'Registrado automáticamente desde el Atajo (Apple Pay)',
    currency: currency, fx: currency === baseCur() ? 1 : (fxRate(currency) || 1), amountBase: round2(amt * (currency === baseCur() ? 1 : (fxRate(currency) || 1))),
    cuotas: 1, createdAt: Date.now()
  };
  S.expenses.push(exp);
  if (acc) S.settings.apLastCardId = acc.id;
  saveState();
  UI.month = monthKey(exp.date);
  if (UI.view !== 'inicio' && UI.view !== 'gastos' && UI.view !== 'reporte') UI.view = 'inicio';
  render();
  // aviso con opciones de corregir o deshacer
  let warn = '';
  if (!acc) warn = 'No tienes tarjetas registradas: agrega tu tarjeta en Cuentas.';
  else if (m.why !== 'last4' && m.why !== 'name' && (info.card || '').trim()) warn = 'La tarjeta «' + info.card + '» no coincide con ninguna; se registró en ' + acc.name + '.';
  showApplePayBanner(exp, warn);
  return exp;
}

/* crear una categoría sin cerrar el formulario de gasto */
function addCategoryInline() {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return;
  const keep = expSheetRead();
  if (!keep) return;
  const name = (prompt('Nombre de la nueva categoría:', '') || '').trim();
  if (!name) return;
  const cat = { id: uid(), name: name.slice(0, 60), emoji: '📦', budget: null, itbis: false };
  S.categories.push(cat);
  saveState();
  const amt = PFParsers.parseAmount(keep.amount);
  const ov = {
    amount: amt !== null && amt > 0 ? round2(amt) : keep.amount,
    date: keep.date, desc: keep.desc, note: keep.note, itbis: keep.itbis,
    accId: keep.accId, catId: cat.id, method: keep.payAP ? 'applepay' : 'manual',
    currency: keep.currency, cuotas: keep.cuotas || 1
  };
  openExpenseSheet(keep.id || null, null, ov);
  toast('Categoría «' + cat.name + '» creada. Puedes cambiarle el emoji y el presupuesto en Categorías.');
}

/* ---------- categorías y presupuestos (pestaña Categorías) ---------- */
const EMOJIS = ['🛒', '🍽️', '⛽', '🏠', '💡', '📱', '🏥', '🎓', '👕', '🎬', '🚗', '💳', '🧾', '🐶', '🔧', '✈️', '🎁', '📦', '☕', '🍼', '🏋️', '🎵', '💧', '🧹', '💊', '🎨', '📚', '🛠️', '🧸', '🎂'];

function viewCategorias() {
  const k = UI.month;
  const used = {}, cnt = {};
  expensesOfMonth(k).forEach(e => {
    const id = e.catId || '_none';
    used[id] = (used[id] || 0) + amtBase(e);
    cnt[id] = (cnt[id] || 0) + 1;
  });
  const budget = round2(S.categories.reduce((a, c) => a + (Number(c.budget) || 0), 0));
  const spent = round2(Object.keys(used).reduce((a, id) => a + used[id], 0));
  const ratio = budget > 0 ? spent / budget : 0;

  let html = vhead('Categorías', { right: '<button class="icon-btn" data-act="openCat" aria-label="Nueva categoría">＋</button>' });
  html += '<div class="vbody">';
  html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">' + monthNav() + '</div>';

  html += '<div class="card" style="margin-top:12px">' +
    '<div class="small">Presupuesto de ' + esc(MONTHS[Number(k.slice(5, 7)) - 1]) + '</div>' +
    '<div style="font-size:28px;font-weight:800;letter-spacing:-.02em">' + money(spent, 0) + ' <span class="small" style="font-weight:600">de ' + money(budget, 0) + '</span></div>' +
    (budget > 0
      ? '<div class="bar dark' + (ratio > 1 ? ' over' : '') + '" style="margin-top:8px"><i style="width:' + Math.min(100, ratio * 100).toFixed(1) + '%"></i></div>' +
        '<div class="small" style="margin-top:6px">' + (ratio > 1 ? 'Excedido por ' + money(spent - budget, 0) : 'Quedan ' + money(budget - spent, 0)) + ' · ' + pct(ratio, 0) + ' usado</div>'
      : '<div class="small" style="margin-top:6px">Toca una categoría para asignarle un tope mensual. Lo que quede vacío no cuenta en el total.</div>') +
    '</div>';

  const cats = S.categories.slice().sort((a, b) => (used[b.id] || 0) - (used[a.id] || 0) || (Number(b.budget) || 0) - (Number(a.budget) || 0));
  html += '<div class="rows" style="margin-top:12px">';
  cats.forEach(c => {
    const b = Number(c.budget) || 0;
    const sp = round2(used[c.id] || 0);
    const n = cnt[c.id] || 0;
    const r = b > 0 ? sp / b : 0;
    const over = b > 0 && sp > b;
    const sub = (n ? n + ' movimiento' + (n === 1 ? '' : 's') : 'Sin gastos este mes') + (b > 0 ? ' · presupuesto ' + m0(b) : '');
    html += '<button class="row wrap" data-act="openCat" data-id="' + c.id + '"><span class="ricon">' + c.emoji + '</span>' +
      '<span class="rmain"><span class="rtitle">' + esc(c.name) + '</span><span class="rsub">' + esc(sub) + '</span>' +
      (b > 0 ? '<span class="bar dark' + (over ? ' over' : '') + '" style="margin-top:6px"><i style="width:' + Math.min(100, r * 100).toFixed(1) + '%"></i></span>' : '') +
      '</span>' +
      '<span class="ramt" style="text-align:right">' + (sp > 0 ? money(sp, 0) : '—') +
      (b > 0 ? '<small style="display:block;font-weight:500;color:var(--muted);font-size:11px">' + (over ? 'excedida' : pct(r, 0)) + '</small>' : '') + '</span></button>';
  });
  if (used['_none']) {
    html += '<div class="row"><span class="ricon">📦</span><span class="rmain"><span class="rtitle">Sin categoría</span><span class="rsub">' + (cnt['_none'] || 0) + ' movimiento' + ((cnt['_none'] || 0) === 1 ? '' : 's') + '</span></span><span class="ramt">' + money(used['_none'], 0) + '</span></div>';
  }
  html += '</div>';
  html += '<p class="small" style="margin:14px 2px 0">Toca una categoría para cambiar su emoji, su presupuesto mensual o si sus precios incluyen ITBIS. El botón ＋ crea categorías nuevas.</p>';
  html += '</div>';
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
  html += '<div class="btn-row sheet-foot">' + (c ? '<button class="btn danger" data-act="deleteCat" data-id="' + c.id + '">Eliminar</button>' : '<button class="btn" data-act="closeSheet">Cancelar</button>') +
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
  markTomb(id); S.categories = S.categories.filter(x => x.id !== id);
  saveState();
  closeSheet();
  render();
  toast('Categoría eliminada');
}
