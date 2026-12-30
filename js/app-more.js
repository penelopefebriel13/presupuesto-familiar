/* Presupuesto Familiar — transferencias y pagos, gastos fijos (recurrentes) y vencimientos */
'use strict';

/* ============================================================
   1. SALDOS: ajuste de un saldo por moneda
   ============================================================ */
function recalcCreditBalance(a) {
  if (!a || a.type !== 'credito') return;
  a.balance = round2(Object.keys(a.balances || {}).reduce((s, c) => s + (Number(a.balances[c]) || 0) * (c === baseCur() ? 1 : (fxRate(c) || 1)), 0));
}
/* suma delta al saldo/deuda de la cuenta en la moneda cur; devuelve el cambio aplicado (para poder deshacer) */
function accBalanceDelta(a, cur, delta) {
  if (!a || !delta) return null;
  if (a.type === 'credito') {
    a.balances = a.balances || {};
    const list = accCurrencies(a);
    const c = (cur && list.indexOf(cur) >= 0) ? cur : (list[0] || baseCur());
    const before = Number(a.balances[c]) || 0;
    const after = Math.max(0, round2(before + delta));
    a.balances[c] = after;
    a.balTs = Date.now();
    recalcCreditBalance(a);
    return { accId: a.id, cur: c, delta: round2(after - before) };
  }
  if (isCashAcc(a) && typeof a.openingBalance === 'number') {
    // el saldo de las cuentas de dinero se calcula: saldo inicial + movimientos (applied)
    return { accId: a.id, cur: baseCur(), delta: round2(delta) };
  }
  const before = Number(a.balance) || 0;
  const after = round2(before + delta);
  a.balance = after;
  a.balTs = Date.now();
  return { accId: a.id, cur: baseCur(), delta: round2(after - before) };
}

/* ============================================================
   2. TRANSFERENCIAS ENTRE CUENTAS Y PAGOS (TC, préstamo, deuda)
   ============================================================ */
function migratePrestamosLegacy() {
  if (!S || !S.settings || S.settings.migPrest50) return;
  S.transfers = Array.isArray(S.transfers) ? S.transfers : [];
  S.transfers.forEach(t => {
    if (t.kind !== 'prestamo') return;
    t.kind = 'loanpay';
    const accD = (S.accounts || []).find(a => a.id === t.toId);
    if (accD && accD.type === 'prestamo' && accD.loanId && typeof loanById === 'function' && !t.loanPaid) {
      const l = loanById(accD.loanId);
      if (l) {
        const sL = PFFin.loanSummary(l, todayISO());
        const totL = (sL.rows || []).length || 9999;
        if ((sL.paidCount || 0) < totL) { l.paidCount = Math.min((sL.paidCount || 0) + 1, totL); l.paidTs = Date.now(); t.loanPaid = true; t.loanId = l.id; t.loanApply = 'cuota'; }
      }
    }
  });
  S.settings.migPrest50 = true;
  if (typeof saveState === 'function') saveState();
}
const TR_KINDS = [
  { v: 'transfer', n: 'Transferencia', i: '⇄' },
  { v: 'ccpay', n: 'Pago de tarjeta', i: '💳' },
  { v: 'loanpay', n: 'Pago de préstamo', i: '🏠' },
  { v: 'debtpay', n: 'Pago de deuda', i: '🤝' }
];
const TR_META = { transfer: { i: '⇄', n: 'Transferencia' }, ccpay: { i: '💳', n: 'Pago de tarjeta' }, loanpay: { i: '🏠', n: 'Pago de préstamo' }, debtpay: { i: '🤝', n: 'Pago de deuda' }, ajuste: { i: '⚖️', n: 'Cuadre' } };

function cashAccounts() { return S.accounts.filter(a => ['efectivo', 'corriente', 'ahorro', 'debito'].indexOf(a.type) >= 0); }
function transferFromOptions(kind) {
  return kind === 'transfer' ? S.accounts.filter(a => ['efectivo', 'corriente', 'ahorro', 'debito', 'credito'].indexOf(a.type) >= 0) : cashAccounts();
}
function transferToOptions(kind) {
  if (kind === 'ccpay') return S.accounts.filter(a => a.type === 'credito');
  if (kind === 'loanpay') return S.accounts.filter(a => a.type === 'prestamo');
  if (kind === 'debtpay') return S.accounts.filter(a => a.type === 'deuda');
  return cashAccounts();
}

function transferSheetRead() {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return null;
  const v = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.value : ''; };
  const kindEl = sh.querySelector('.chip.on[data-group="tkind"]');
  const curEl = sh.querySelector('.chip.on[data-group="tcur"]');
  const apEl = sh.querySelector('.chip.on[data-group="tapply"]');
  return {
    kind: kindEl ? kindEl.getAttribute('data-val') : 'transfer',
    fromId: v('tfrom'), toId: v('tto'), amount: v('tamount'), date: v('tdate'), note: v('tnote'),
    cur: curEl ? curEl.getAttribute('data-val') : '',
    apply: apEl ? apEl.getAttribute('data-val') : ''
  };
}

function openTransferSheet(preset) {
  const p = preset || {};
  const kind = p.kind || 'transfer';
  const froms = transferFromOptions(kind);
  const tos = transferToOptions(kind);
  if (!froms.length || !tos.length) {
    toast(kind === 'transfer' ? 'Agrega al menos dos cuentas en la pestaña Cuentas' : 'Primero agrega la tarjeta, préstamo o deuda en Cuentas');
    return;
  }
  let fromId = froms.some(a => a.id === p.fromId) ? p.fromId : null;
  if (!fromId) {
    const lastF = S.settings && S.settings.lastPayFrom;
    if (lastF && froms.some(a => a.id === lastF)) fromId = lastF;
    else {
      const sinEfect = froms.filter(a => a.type !== 'efectivo');
      const ahorro = sinEfect.filter(a => a.type === 'ahorro' || a.type === 'corriente');
      fromId = ((ahorro.length ? ahorro : (sinEfect.length ? sinEfect : froms))[0] || froms[0]).id;
    }
  }
  let toId = tos.some(a => a.id === p.toId) ? p.toId : tos[0].id;
  if (fromId === toId) {
    const alt = tos.find(a => a.id !== fromId);
    if (alt) toId = alt.id; else { const alt2 = froms.find(a => a.id !== toId); if (alt2) fromId = alt2.id; }
  }
  const from = accById(fromId), to = accById(toId);
  const curs = (to && to.type === 'credito') ? accCurrencies(to) : [baseCur()];
  const cur = curs.indexOf(p.cur) >= 0 ? p.cur : curs[0];
  const linked = to && to.type === 'prestamo' && !!to.loanId;
  const isCC = !!(to && to.type === 'credito');
  const ccInfo = isCC && typeof cardCutInfo === 'function' ? cardCutInfo(to, todayISO()) : null;
  const owedCur = ccInfo ? round2(Number((ccInfo.bal || {})[cur]) || 0) : 0;
  const preAmt = (p.amount === undefined || p.amount === null || p.amount === '') ? ((kind === 'ccpay' && owedCur > 0) ? owedCur : '') : p.amount;

  let html = sheetHead('Transferencia o pago', 'Mueve saldo entre tus cuentas sin registrar un gasto');
  html += '<div class="field"><span class="flabel">¿Qué vas a hacer?</span><div class="chips" data-group="tkind">' +
    TR_KINDS.map(k => '<button type="button" class="chip' + (k.v === kind ? ' on' : '') + '" data-act="chip" data-group="tkind" data-val="' + k.v + '">' + k.i + ' ' + k.n + '</button>').join('') +
    '</div></div>';

  html += '<div class="row2" style="margin-top:10px">' +
    '<div><div class="flabel">De (origen)</div><select class="input" data-fk="tfrom">' +
    froms.map(a => '<option value="' + a.id + '"' + (a.id === fromId ? ' selected' : '') + '>' + esc(accIcon(a) + ' ' + a.name) + '</option>').join('') + '</select></div>' +
    '<div><div class="flabel">A (destino)</div><select class="input" data-fk="tto">' +
    tos.map(a => '<option value="' + a.id + '"' + (a.id === toId ? ' selected' : '') + '>' + esc(accIcon(a) + ' ' + a.name) + '</option>').join('') + '</select></div></div>';

  html += '<div class="field" style="margin-top:12px"><div class="amount-wrap"><span class="cur">' + esc(curSym(cur)) + '</span>' +
    '<input data-fk="tamount" type="text" inputmode="decimal" autocomplete="off" placeholder="0" value="' + esc(preAmt === '' ? '' : String(preAmt)) + '" aria-label="Monto"></div></div>';
  if (linked) {
    const lLink = loanById(to.loanId);
    const sLink = lLink ? PFFin.loanSummary(lLink, todayISO()) : null;
    const nr = sLink && sLink.nextRow;
    const cuotaL = nr ? nr.cuota : (sLink ? sLink.cuotaInicial : 0);
    const esCuota = preAmt !== '' && Math.abs(Number(preAmt) - Number(cuotaL)) < 1;
    const apply = p.apply || (esCuota ? 'cuota' : 'capital');
    html += '<div class="field" style="margin-top:10px"><span class="flabel">¿A qué se aplica este pago?</span><div class="chips" data-group="tapply">' +
      '<button type="button" class="chip' + (apply === 'cuota' ? ' on' : '') + '" data-act="chip" data-group="tapply" data-val="cuota">📅 Cuota' + (nr ? ' ' + nr.n : '') + '</button>' +
      '<button type="button" class="chip' + (apply === 'capital' ? ' on' : '') + '" data-act="chip" data-group="tapply" data-val="capital">🏦 Abono a capital</button>' +
      '</div><div class="hint">' + esc(nr ? ('Cuota ' + nr.n + ' de ' + ((sLink && sLink.rows) ? sLink.rows.length : '') + ': ' + money(cuotaL) + ' · vence ' + fmtDay(nr.date, true) + '. Si pagas la cuota, queda marcada como pagada en la tabla; un abono a capital baja el saldo sin marcar cuota.') : 'Elige si este pago cubre una cuota del préstamo o es un abono a capital.') + '</div></div>';
  }
  if (isCC && ccInfo) {
    const ccDue = cardPayDue(to);
    html += '<div class="hint" id="trOwed" style="margin-top:-4px">' + esc(cardOwedLine(to, ccInfo, cur)) + '</div>' +
      (ccDue ? '<div class="hint" style="margin-top:-6px"><b>Vence el pago: ' + esc(fmtDay(ccDue.due, true)) + ' (' + (ccDue.days === 0 ? 'hoy' : ccDue.days === 1 ? 'mañana' : 'en ' + ccDue.days + ' días') + ')</b> · pon esa fecha abajo en «Fecha» y te queda registrado el día del pago.</div>' : '') +
      '<div class="btn-row" style="margin-top:8px"><button class="btn sm" data-act="payCardFull" data-id="' + to.id + '">Pagar todo lo que debo de esta tarjeta</button></div>';
  }

  if (curs.length > 1) {
    html += '<div class="field"><span class="flabel">Moneda del pago</span><div class="chips" data-group="tcur">' +
      curs.map(c => '<button type="button" class="chip' + (c === cur ? ' on' : '') + '" data-act="chip" data-group="tcur" data-val="' + c + '">' + esc(CUR_LABEL[c] || c) + '</button>').join('') +
      '</div><div class="hint">«' + esc(to ? to.name : '') + '» tiene saldo en ' + curs.map(c => esc(curSym(c))).join(' y ') + '.</div></div>';
  }

  const defDate = (isCC && p.date === undefined && cardPayDue(to)) ? cardPayDue(to).due : (p.date || todayISO());
  html += '<div class="row2">' +
    '<div><div class="flabel">Fecha' + (isCC ? ' de pago' : '') + '</div><input class="input" data-fk="tdate" type="date" value="' + esc(defDate) + '"></div>' +
    '<div><div class="flabel">Nota (opcional)</div><input class="input" data-fk="tnote" type="text" placeholder="Ej.: pago mínima" value="' + esc(p.note || '') + '"></div></div>';

  html += '<div class="hint" id="trHint" style="margin-top:10px">' + esc(transferHint(from, to, cur, linked)) + '</div>';

  html += '<div class="btn-row sheet-foot"><button class="btn" data-act="closeSheet">Cancelar</button>' +
    '<button class="btn primary" data-act="saveTransfer">Guardar</button></div>';
  openSheet(html);
}

function transferHint(from, to, cur, linked) {
  if (!from || !to) return '';
  const c = cur && cur !== baseCur() ? ' ' + cur : '';
  if (linked) return 'Se descuenta de ' + from.name + ' el monto en ' + (baseCur()) + '. El saldo de ' + to.name + ' lo lleva su tabla de amortización (marca las cuotas pagadas en la tabla).';
  if (to.type === 'credito') return 'Se descuenta de ' + from.name + ' y baja la deuda de ' + to.name + ' (' + (cur || baseCur()) + ').';
  if (to.type === 'prestamo' || to.type === 'deuda') return 'Se descuenta de ' + from.name + ' y baja el saldo de ' + to.name + '.';
  return 'Se descuenta de ' + from.name + ' y se suma a ' + to.name + '.';
}

function updTransferHint() {
  const box = document.getElementById('trHint');
  const f = transferSheetRead();
  if (!box || !f) return;
  const from = accById(f.fromId), to = accById(f.toId);
  const cur = f.cur || ((to && to.type === 'credito') ? (accCurrencies(to)[0] || baseCur()) : baseCur());
  box.textContent = transferHint(from, to, cur, to && to.type === 'prestamo' && !!to.loanId);
  const owed = document.getElementById('trOwed');
  if (owed && to && to.type === 'credito' && typeof cardCutInfo === 'function') {
    const info = cardCutInfo(to, todayISO());
    if (info) owed.textContent = cardOwedLine(to, info, cur);
  }
}

/* pagar el saldo completo de la tarjeta (rellena el monto con lo que se debe en la moneda elegida) */
function payCardFull(id) {
  const f = transferSheetRead();
  if (!f) return;
  const to = accById(id);
  if (!to) return;
  const cur = f.cur || ((accCurrencies(to)[0]) || baseCur());
  const info = cardCutInfo(to, todayISO());
  const owed = round2(Number((info && info.bal || {})[cur]) || 0);
  if (!(owed > 0)) { toast('Esa tarjeta no tiene saldo pendiente en ' + cur); return; }
  openTransferSheet(Object.assign({}, f, { kind: 'ccpay', toId: id, cur: cur, amount: owed, date: (cardPayDue(to) || {}).due }));
}
function changeTransferKind(kind) {
  const cur = transferSheetRead();
  if (!cur) return;
  openTransferSheet(Object.assign({}, cur, { kind: kind, fromId: '', toId: '' }));
}
function transferAccountChanged() {
  const cur = transferSheetRead();
  if (!cur) return;
  openTransferSheet(cur);
}

function saveTransferFromSheet() {
  const f = transferSheetRead();
  if (!f) return;
  const amount = PFParsers.parseAmount(f.amount);
  if (amount === null || !(amount > 0)) { toast('Escribe un monto mayor que cero'); return; }
  const from = accById(f.fromId), to = accById(f.toId);
  if (!from || !to) { toast('Elige la cuenta de origen y la de destino'); return; }
  if (from.id === to.id) { toast('El origen y el destino no pueden ser la misma cuenta'); return; }
  const cur = f.cur || ((to.type === 'credito') ? (accCurrencies(to)[0] || baseCur()) : baseCur());
  const amountBase = round2(amount * (cur === baseCur() ? 1 : (fxRate(cur) || 1)));
  const applied = [];
  const push = (acc, c, d) => { const r = accBalanceDelta(acc, c, d); if (r) applied.push(r); };

  // origen
  if (from.type === 'credito') {
    const fcur = accCurrencies(from)[0] || baseCur();
    const amt = (fcur === cur) ? amount : round2(amountBase / (fxRate(fcur) || 1));
    push(from, fcur, +amt);            // avance de efectivo: sube la deuda
  } else if (['efectivo', 'corriente', 'ahorro', 'debito'].indexOf(from.type) >= 0) {
    push(from, baseCur(), -amountBase);
  }

  // destino
  if (to.type === 'credito') {
    const list = accCurrencies(to);
    const tcur = list.indexOf(cur) >= 0 ? cur : (list[0] || baseCur());
    const amt = (tcur === cur) ? amount : round2(amountBase / (fxRate(tcur) || 1));
    push(to, tcur, -amt);              // pago: baja la deuda
  } else if (to.type === 'prestamo' && to.loanId) {
    // tabla de amortización: no se toca el saldo
  } else if (to.type === 'prestamo' || to.type === 'deuda') {
    push(to, baseCur(), -amountBase);
  } else {
    push(to, baseCur(), +amountBase);
  }

  let avanzoPrest = false;
  const aplicaL = (f.apply === 'cuota') || (!f.apply && (f.kind === 'loanpay' || f.kind === 'transfer' || f.kind === 'prestamo'));
  if (to.type === 'prestamo' && to.loanId && aplicaL) {
    const lP = loanById(to.loanId);
    if (lP) {
      const sP = PFFin.loanSummary(lP, todayISO());
      const totP = (sP.rows || []).length || 9999;
      if ((sP.paidCount || 0) < totP) { lP.paidCount = Math.min((sP.paidCount || 0) + 1, totP); lP.paidTs = Date.now(); avanzoPrest = true; }
    }
  }
  const rec = {
    id: uid(), date: f.date || todayISO(), kind: f.kind, fromId: from.id, toId: to.id,
    amount: round2(amount), cur: cur, amountBase: amountBase, note: (f.note || '').trim(),
    applied: applied, createdAt: Date.now(),
    loanId: (to.type === 'prestamo' && to.loanId) ? to.loanId : null, loanPaid: avanzoPrest,
    loanApply: (to.type === 'prestamo' && to.loanId) ? (f.apply || 'cuota') : null
  };
  S.transfers = Array.isArray(S.transfers) ? S.transfers : [];
  S.transfers.push(rec);
  if (from && from.id) S.settings.lastPayFrom = from.id;
  saveState();
  closeSheet();
  UI.month = monthKey(rec.date);
  render();
  toast(TR_META[rec.kind].n + ' guardada');
}

function deleteTransfer(id) {
  const t = (S.transfers || []).find(x => x.id === id);
  if (!t) return;
  const tipoT = TR_META[t.kind] || TR_META.transfer;
  if (!confirm('¿Eliminar esta ' + tipoT.n.toLowerCase() + ' de ' + money(t.amount, 2, t.cur) + '? Se devuelven los saldos a como estaban.')) return;
  (t.applied || []).forEach(ap => { const a = accById(ap.accId); if (a) accBalanceDelta(a, ap.cur, -ap.delta); });
  if (t.loanPaid && t.loanId && typeof loanById === 'function') {
    const l = loanById(t.loanId);
    if (l) { l.paidCount = Math.max(0, Math.round(Number(l.paidCount) || 0) - 1); l.paidTs = Date.now(); }
  }
  markTomb(id); S.transfers = S.transfers.filter(x => x.id !== id);
  saveState();
  closeSheet();
  render();
  toast('Eliminada: los saldos volvieron atrás');
}

/* reconstruye las patas de un pago (applied) según su origen y destino, sobre los saldos actuales */
function rebuildTransferApplied(t, newFromId) {
  if (!t || t.kind === 'ajuste' || !t.toId) return false;
  const from = accById(newFromId || t.fromId);
  if (!from) return false;
  (t.applied || []).forEach(ap => { const a = accById(ap.accId); if (a) accBalanceDelta(a, ap.cur, -ap.delta); });
  const amount = Number(t.amount) || 0;
  const cur = t.cur || baseCur();
  const amountBase = round2(cur === baseCur() ? amount : amount * (fxRate(cur) || 1));
  const applied = [];
  const push = (acc, c, d) => { const x = accBalanceDelta(acc, c, d); if (x) applied.push(x); };
  if (from.type === 'credito') push(from, accCurrencies(from)[0] || baseCur(), +amount);
  else push(from, baseCur(), -amountBase);
  const to = accById(t.toId);
  if (to) {
    if (to.type === 'credito') push(to, cur, -amount);
    else if (to.type === 'prestamo' && to.loanId) { /* lo lleva la tabla */ }
    else if (to.type === 'prestamo' || to.type === 'deuda') push(to, baseCur(), -amountBase);
    else push(to, baseCur(), +amountBase);
  }
  t.fromId = from.id;
  t.amountBase = amountBase;
  t.applied = applied;
  return true;
}

/* arregla los pagos ya registrados que quedaron sin restar (o restando a la cuenta equivocada) */
function repairTransfersLedger() {
  if (!S || !S.settings || S.settings.repLedger56) return;
  let n = 0;
  (S.transfers || []).forEach(t => {
    if (!t || t.kind === 'ajuste' || !t.toId) return;
    const from = accById(t.fromId), to = accById(t.toId);
    if (!from || !to) return;
    // solo los pagos a tarjeta, préstamo o deuda (los demás traspasos no se tocan)
    if (!(t.kind === 'ccpay' || t.kind === 'loanpay' || t.kind === 'debtpay' || t.kind === 'prestamo')) return;
    const tieneSalida = (t.applied || []).some(ap => ap && ap.accId === from.id);
    const faltaSalida = !tieneSalida;
    const faltaDestino = !(to.type === 'prestamo' && to.loanId) && !(t.applied || []).some(ap => ap && ap.accId === to.id);
    if (faltaSalida || faltaDestino) { if (rebuildTransferApplied(t)) n++; }
  });
  S.settings.repLedger56 = true;
  if (n) { try { saveState(); toast(n + ' pago' + (n === 1 ? '' : 's') + ' aplicado' + (n === 1 ? '' : 's') + ' a los saldos'); } catch (e) { } }
  return n;
}

/* cambia la cuenta de origen de un pago ya registrado y reasienta los saldos */
function changeTransferFrom(id, newFromId) {
  const t = (S.transfers || []).find(x => x.id === id);
  if (!t || t.kind === 'ajuste' || !t.toId) return false;
  const from = accById(newFromId);
  if (!from || newFromId === t.fromId) return false;
  if (!rebuildTransferApplied(t, newFromId)) return false;
  if (S.settings) S.settings.lastPayFrom = from.id;
  saveState();
  return true;
}

function openTransferDetail(id) {
  const t = (S.transfers || []).find(x => x.id === id);
  if (!t) return;
  const from = accById(t.fromId), to = accById(t.toId);
  const meta = TR_META[t.kind] || TR_META.transfer;
  let html = sheetHead(meta.n, fmtDay(t.date, true));
  html += '<div class="card tight"><div style="font-size:28px;font-weight:800;letter-spacing:-.02em">' +
    (t.kind === 'ajuste' ? ((Number(t.delta) || 0) > 0 ? '+' : '−') : '') + money(t.amount, 2, t.cur) + '</div>' +
    '<div class="small" style="margin-top:4px">' + esc(t.kind === 'ajuste' ? ((from ? from.name : '—') + ' · ajuste de saldo' + ((Number(t.delta) || 0) < 0 ? ' (bajó)' : ' (subió)')) : ((from ? from.name : '—') + ' → ' + (to ? to.name : '—'))) + '</div>' +
    (t.note ? '<div class="small" style="margin-top:2px">' + esc(t.note) + '</div>' : '') + '</div>';
  // asiento contable: qué cuenta sale (crédito) y qué deuda o cuenta entra (débito)
  if (t.kind !== 'ajuste') {
    const legs = [];
    const apical = (t.applied || []).filter(ap => ap && accById(ap.accId));
    apical.forEach(ap => {
      const a = accById(ap.accId);
      if (a.type === 'credito') {
        const bal = accBalances(a); const after = Number(bal[ap.cur]) || 0; const before = round2(after - ap.delta);
        legs.push({ rol: 'Débito', que: 'Baja la deuda de ' + a.name, acc: a, cur: ap.cur, delta: ap.delta, before: before, after: after });
      } else if (a.type === 'prestamo') {
        const after = accBalance(a); const before = round2(after - ap.delta);
        legs.push({ rol: 'Débito', que: 'Baja la deuda de ' + a.name, acc: a, cur: baseCur(), delta: ap.delta, before: before, after: after });
      } else if (ap.delta < 0) {
        const after = accBalance(a); const before = round2(after - ap.delta);
        legs.push({ rol: 'Crédito', que: 'Sale de ' + a.name, acc: a, cur: baseCur(), delta: ap.delta, before: before, after: after });
      } else {
        const after = accBalance(a); const before = round2(after - ap.delta);
        legs.push({ rol: 'Débito', que: 'Entra en ' + a.name, acc: a, cur: baseCur(), delta: ap.delta, before: before, after: after });
      }
    });
    // préstamo con tabla: la cuota se marca en la tabla (no toca un saldo guardado)
    const toAcc = accById(t.toId);
    if (toAcc && toAcc.type === 'prestamo' && toAcc.loanId && typeof loanById === 'function' && !apical.some(x => x.accId === toAcc.id)) {
      const lD = loanById(toAcc.loanId);
      if (lD) {
        const sumL = PFFin.loanSummary(lD, todayISO());
        const filasL = sumL.rows || [];
        const idxL = Math.min(Math.max((sumL.paidCount || 0) - 1, 0), Math.max(filasL.length - 1, 0));
        const fila = filasL[idxL];
        if (fila) {
          legs.push({ rol: 'Débito', que: 'Baja la deuda de ' + toAcc.name, acc: toAcc, cur: baseCur(), delta: -round2(fila.principal), before: round2(fila.opening), after: round2(fila.balance),
            nota: 'De los ' + money(t.amount, 2, t.cur) + ' pagados: ' + money(fila.principal, 2) + ' a capital y ' + money(fila.interest + (fila.insurance || 0), 2) + ' de intereses' + ((fila.insurance || 0) > 0 ? ' y seguro' : '') + '.' });
        } else {
          const saldoHoy = round2(sumL.saldo);
          legs.push({ rol: 'Débito', que: 'Baja la deuda de ' + toAcc.name, acc: toAcc, cur: baseCur(), delta: -round2(t.amount), before: round2(saldoHoy + Number(t.amountBase || t.amount)), after: saldoHoy });
        }
      }
    }
    if (legs.length) {
      html += '<div class="section-title" style="margin-top:14px"><h2>Asiento del pago</h2></div><div class="card tight">' +
        legs.map(lg => '<div style="display:flex;justify-content:space-between;gap:10px;align-items:baseline;padding:6px 0">' +
          '<div style="min-width:0"><div style="font-weight:600;font-size:13px">' + esc(lg.rol + ' · ' + lg.que) + '</div>' +
          '<div class="small">Saldo ' + money(lg.before, 2, lg.cur) + ' → ' + money(lg.after, 2, lg.cur) + '</div>' +
          (lg.nota ? '<div class="small">' + esc(lg.nota) + '</div>' : '') + '</div>' +
          '<div style="font-weight:700;white-space:nowrap">' + (lg.delta > 0 ? '+' : '−') + money(Math.abs(lg.delta), 2, lg.cur) + '</div></div>').join('') +
        '</div><p class="small" style="margin:6px 2px 0">Doble registro: lo que sale de una cuenta entra (baja la deuda) en la otra. Si el saldo no es el que esperabas, revisa la cuenta de origen del pago.</p>';
    }
  }
  if (t.kind !== 'ajuste' && t.toId) {
    const optsF = (t.kind === 'transfer' ? transferFromOptions('transfer') : cashAccounts()).filter(x => x.id !== t.toId);
    if (optsF.length) {
      html += '<div class="field" style="margin-top:12px"><div class="flabel">¿De qué cuenta salió realmente?</div>' +
        '<select class="input" data-fk="trFrom">' + optsF.map(x => '<option value="' + x.id + '"' + (x.id === t.fromId ? ' selected' : '') + '>' + esc(accIcon(x) + ' ' + x.name) + '</option>').join('') + '</select></div>' +
        '<div class="btn-row"><button class="btn sm block" data-act="setTransferFrom" data-id="' + t.id + '">Cambiar la cuenta de origen y ajustar saldos</button></div>';
    }
  }
  html += '<div class="btn-row sheet-foot"><button class="btn danger" data-act="deleteTransfer" data-id="' + t.id + '">Eliminar</button>' +
    '<button class="btn" data-act="closeSheet">Cerrar</button></div>';
  openSheet(html);
}

function viewTransferencias() {
  const k = UI.month;
  const list = (S.transfers || []).filter(t => String(t.date || '').slice(0, 7) === k).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0)));
  let html = vhead('Transferencias y pagos', { back: true, right: '<button class="icon-btn" data-act="openTransfer" aria-label="Nueva transferencia">＋</button>' });
  html += '<div class="vbody">';
  html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">' + monthNav() + '</div>';
  html += '<div class="btn-row" style="margin-top:12px"><button class="btn primary block" data-act="openTransfer">＋ Transferir o pagar</button></div>';
  if (!list.length) {
    const otrosT = {};
    (S.transfers || []).forEach(t => { const kk = String(t.date || '').slice(0, 7); if (kk && kk !== k) otrosT[kk] = (otrosT[kk] || 0) + 1; });
    const keysT = Object.keys(otrosT).sort().reverse();
    html += '<div class="card" style="margin-top:12px"><div class="empty"><div class="e-ico">⇄</div>' +
      '<p>Registra aquí los traspasos entre tus cuentas (de ahorro a corriente, etc.) y los pagos de tarjetas, préstamos y deudas personales.</p>' +
      '<p class="small" style="margin-top:-4px">Al guardar, el saldo de las cuentas se ajusta solo; si lo eliminas, los saldos vuelven a como estaban.</p>' +
      (keysT.length ? '<div class="small" style="margin-top:6px">Pagos y transferencias en otros meses:</div><div class="chips" style="margin-top:6px">' +
        keysT.slice(0, 8).map(kk => '<button type="button" class="chip" data-act="goMonth" data-k="' + kk + '">' + esc(monthLabel(kk)) + ' · ' + otrosT[kk] + '</button>').join('') + '</div>' : '') +
      '<button class="btn primary sm" data-act="openTransfer">＋ Hacer el primero</button></div></div>';
  } else {
    html += '<div class="rows" style="margin-top:12px">' + list.map(t => {
      const from = accById(t.fromId), to = accById(t.toId);
      const meta = TR_META[t.kind] || TR_META.transfer;
      const esAj = t.kind === 'ajuste';
      const title = esAj ? ('Cuadre · ' + (from ? from.name : '—')) : (t.kind === 'transfer' ? ((from ? from.name : '—') + ' → ' + (to ? to.name : '—')) : (meta.n + ' · ' + (to ? to.name : '—')));
      const sub = esAj
        ? fmtDay(t.date) + ' · ' + ((Number(t.delta) || 0) > 0 ? 'subió ' : 'bajó ') + money(t.amount, 2, t.cur) + (t.note ? ' · ' + t.note : '')
        : fmtDay(t.date) + ' · de ' + (from ? from.name : '—') + (t.note ? ' · ' + t.note : '');
      const signo = esAj ? ((Number(t.delta) || 0) > 0 ? '+' : '−') : '';
      return '<button class="row" data-act="openTransferRow" data-id="' + t.id + '"><span class="ricon">' + meta.i + '</span>' +
        '<span class="rmain"><span class="rtitle">' + esc(title) + '</span><span class="rsub">' + esc(sub) + '</span></span>' +
        '<span class="ramt">' + signo + money(t.amount, 2, t.cur) + '</span></button>';
    }).join('') + '</div>';
    const total = round2(list.filter(t => t.kind !== 'ajuste').reduce((a, t) => a + (Number(t.amountBase) || 0), 0));
    html += '<div class="card tight" style="margin-top:12px;display:flex;justify-content:space-between;align-items:center"><span class="small">Total movido en ' + esc(MONTHS[Number(k.slice(5, 7)) - 1]) + '</span><b>' + money(total, 0) + '</b></div>';
  }
  html += '</div>';
  return html;
}

/* ============================================================
   3. GASTOS FIJOS (RECURRENTES)
   ============================================================ */
const REC_UNITS = [
  { v: 'semana', n: 'semana' },
  { v: 'mes', n: 'mes' },
  { v: 'ano', n: 'año' },
  { v: 'dia', n: 'día' }
];
function addPeriodISO(iso, every, unit) {
  const n = Math.max(1, Math.round(Number(every) || 1));
  if (unit === 'dia') return isoAddDays(iso, n);
  if (unit === 'semana') return isoAddDays(iso, 7 * n);
  if (unit === 'ano') return PFFin.addMonthsISO(iso, 12 * n);
  return PFFin.addMonthsISO(iso, n);
}
function recEveryLabel(every, unit) {
  const n = Math.max(1, Math.round(Number(every) || 1));
  const u = { dia: 'día', semana: 'semana', mes: 'mes', ano: 'año' }[unit] || 'mes';
  return 'cada ' + n + ' ' + u + (n === 1 ? '' : (u === 'mes' ? 'es' : 's'));
}
function recMonthlyEq(amount, every, unit) {
  const e = Math.max(1, Number(every) || 1);
  const a = Number(amount) || 0;
  if (unit === 'dia') return a * 30.44 / e;
  if (unit === 'semana') return a * 4.345 / e;
  if (unit === 'ano') return a / (12 * e);
  return a / e;
}

/* fecha de vencimiento de la tarjeta dentro del mes de la fecha dada (o el siguiente si ya pasó) */
function alignToDay(iso, day) {
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7));
  const dd = Math.min(day, new Date(y, m, 0).getDate());
  const cand = y + '-' + pad2(m) + '-' + pad2(dd);
  if (cand >= iso) return cand;
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return ny + '-' + pad2(nm) + '-' + pad2(Math.min(day, new Date(ny, nm, 0).getDate()));
}

/* próximo pago de un préstamo (su próxima cuota de la tabla de amortización) */
function loanPayDue(acc) {
  if (!acc || acc.type !== 'prestamo' || !acc.loanId || typeof loanById !== 'function') return null;
  const l = loanById(acc.loanId);
  if (!l) return null;
  const s = PFFin.loanSummary(l, todayISO());
  if (!s.nextRow) return null;
  return { due: s.nextRow.date, cuota: round2(s.nextRow.cuota), days: daysBetween(todayISO(), s.nextRow.date), loan: l, paidCount: s.paidCount };
}

/* ---------- pago de tarjeta como fijo (recurrente): saca el dinero de una cuenta y baja la deuda ---------- */
function recTransferParts(r) {
  const to = accById(r.toId);
  if (!to) return [];
  if (to.type === 'prestamo' && to.loanId) {
    if (r.autoAmount) {
      const lp = loanPayDue(to);
      return lp ? [{ cur: baseCur(), amount: lp.cuota }] : [];
    }
    const amtL = round2(Number(r.amount) || 0);
    return amtL > 0 ? [{ cur: baseCur(), amount: amtL }] : [];
  }
  const payCur = r.payCur || 'all';
  if (r.autoAmount) {
    const bal = accBalances(to);
    const out = [];
    Object.keys(bal).forEach(c => {
      if (payCur !== 'all' && c !== payCur) return;
      const v = Number(bal[c]) || 0;
      if (v > 0) out.push({ cur: c, amount: round2(v) });
    });
    return out;
  }
  const cur = (payCur !== 'all') ? payCur : (r.currency || (accCurrencies(to)[0] || baseCur()));
  const amt = round2(Number(r.amount) || 0);
  return amt > 0 ? [{ cur: cur, amount: amt }] : [];
}
function createRecurringTransfer(r, dateISO) {
  const from = accById(r.fromId), to = accById(r.toId);
  if (!from || !to) return null;
  const parts = recTransferParts(r);
  S.transfers = Array.isArray(S.transfers) ? S.transfers : [];
  let last = null;
  parts.forEach(p => {
    const cur = p.cur, amount = p.amount;
    const amountBase = round2(amount * (cur === baseCur() ? 1 : (fxRate(cur) || 1)));
    const applied = [];
    let avanzoPrestamo = false;
    const push = (acc, c, d) => { const x = accBalanceDelta(acc, c, d); if (x) applied.push(x); };
    if (from.type === 'credito') push(from, accCurrencies(from)[0] || baseCur(), +amount);
    else push(from, baseCur(), -amountBase);
    if (to.type === 'credito') push(to, cur, -amount);
    else if (to.type === 'prestamo' && to.loanId) {
      // la cuota queda pagada en la tabla de amortización
      const l = to.loanId ? loanById(to.loanId) : null;
      if (l) {
        const sL = PFFin.loanSummary(l, todayISO());
        const totL = (sL.rows || []).length || 9999;
        if ((sL.paidCount || 0) < totL) { l.paidCount = Math.min((sL.paidCount || 0) + 1, totL); l.paidTs = Date.now(); avanzoPrestamo = true; }
      }
    }
    else if (to.type === 'prestamo' || to.type === 'deuda') push(to, baseCur(), -amountBase);
    else push(to, baseCur(), +amountBase);
    const tipoRec = to.type === 'prestamo' ? 'loanpay' : (to.type === 'deuda' ? 'debtpay' : 'ccpay');
    const rec = {
      id: uid(), date: dateISO, kind: tipoRec, fromId: from.id, toId: to.id, amount: amount, cur: cur,
      amountBase: amountBase, note: r.name || 'Pago fijo', applied: applied, createdAt: Date.now(), recId: r.id,
      loanId: (to.type === 'prestamo' && to.loanId) ? to.loanId : null, loanPaid: avanzoPrestamo
    };
    S.transfers.push(rec);
    last = rec;
  });
  if (from && from.id && S.settings) S.settings.lastPayFrom = from.id;
  return last;
}

/* siguiente fecha del fijo: en préstamos sigue la próxima cuota de la tabla */
function recNextAfter(r) {
  if (r.kind === 'transfer') {
    const tA = accById(r.toId);
    if (tA && tA.type === 'prestamo' && tA.loanId) {
      const lp = loanPayDue(tA);
      if (lp) return lp.due;
      r.auto = false; r.remind = false;
    }
  }
  return addPeriodISO(r.next, r.every, r.unit);
}

function createRecurringExpense(r, dateISO) {
  if (r.kind === 'transfer') return createRecurringTransfer(r, dateISO);
  const acc = accById(r.accId);
  const cur = r.currency || ((acc && acc.type === 'credito') ? (accCurrencies(acc)[0] || baseCur()) : baseCur());
  const fx = cur === baseCur() ? 1 : (fxRate(cur) || 1);
  const amt = round2(Number(r.amount) || 0);
  if (r.kind === 'ingreso') {
    S.incomes = Array.isArray(S.incomes) ? S.incomes : [];
    const inc = {
      id: uid(), date: dateISO, desc: r.name, amount: amt, accId: r.accId || null,
      method: 'recurrente', note: r.note || '', currency: cur, fx: fx, amountBase: round2(amt * fx),
      createdAt: Date.now(), recId: r.id
    };
    S.incomes.push(inc);
    return inc;
  }
  const exp = {
    id: uid(), date: dateISO, desc: r.name, amount: amt, catId: r.catId || null, accId: r.accId || null,
    method: 'recurrente', itbis: !!r.itbis, note: r.note || '', currency: cur, fx: fx,
    amountBase: round2(amt * fx), cuotas: 1, createdAt: Date.now(), recId: r.id
  };
  S.expenses.push(exp);
  return exp;
}

/* ¿ya terminó? (por fecha de fin o por número de veces) */
function recEnded(r) {
  if (!r) return false;
  if (r.endDate && r.next && r.next > r.endDate) return true;
  if (Number(r.times) > 0 && (Number(r.done) || 0) >= Number(r.times)) return true;
  return false;
}

/* registra los gastos fijos automáticos que ya vencieron (se llama al abrir la app) */
function runRecurring() {
  if (!Array.isArray(S.recurring) || !S.recurring.length) return 0;
  const today = todayISO();
  let created = 0;
  S.recurring.forEach(r => {
    if (!r.auto) return;
    let guard = 0;
    while (r.next && r.next <= today && guard < 60 && !recEnded(r)) {
      const hecho = createRecurringExpense(r, r.next);
      if (r.kind === 'transfer' && !hecho) break;   // nada que pagar (saldo 0 o préstamo ya pagado)
      r.next = recNextAfter(r);
      r.done = (Number(r.done) || 0) + 1;
      created++; guard++;
    }
  });
  if (created) saveState();
  return created;
}

function runRecurringItem(id) {
  const r = (S.recurring || []).find(x => x.id === id);
  if (!r) return;
  if (recEnded(r)) { toast('Este fijo ya terminó'); return; }
  const esTr = r.kind === 'transfer';
  createRecurringExpense(r, esTr ? r.next : (r.next <= todayISO() ? r.next : todayISO()));
  r.next = recNextAfter(r);
  r.done = (Number(r.done) || 0) + 1;
  saveState();
  closeSheet();
  UI.month = monthKey(todayISO());
  render();
  toast((r.kind === 'ingreso' ? 'Ingreso' : (r.kind === 'transfer' ? (((accById(r.toId) || {}).type === 'prestamo') ? 'Pago de préstamo' : 'Pago de tarjeta') : 'Gasto')) + ' «' + r.name + '» registrado');
}

function openRecurringSheet(id, preset) {
  const r = id ? (S.recurring || []).find(x => x.id === id) : null;
  const d = Object.assign({ kind: 'gasto', name: '', amount: '', currency: '', catId: '', accId: '', every: 1, unit: 'mes', next: todayISO(), endDate: '', times: '', done: 0, auto: false, remind: true, itbis: false, note: '' }, r || {}, preset || {});
  const payables = payableAccounts();
  if (!d.accId || !payables.some(a => a.id === d.accId)) d.accId = (payables[0] || {}).id || '';
  const cats = topCategories();
  if (!d.catId && cats.length) d.catId = cats[0].id;

  const isTr = d.kind === 'transfer';
  const cashList = S.accounts.filter(a => ['efectivo', 'corriente', 'ahorro', 'debito'].indexOf(a.type) >= 0);
  const cardsList = S.accounts.filter(a => a.type === 'credito' || (a.type === 'prestamo' && a.loanId));
  if (isTr) {
    if (!d.fromId || !cashList.some(a => a.id === d.fromId)) d.fromId = (cashList[0] || {}).id || '';
    if (!d.toId || !cardsList.some(a => a.id === d.toId)) d.toId = (cardsList[0] || {}).id || '';
    // la próxima fecha y el pago caen en el día de vencimiento (TC) o de la próxima cuota (préstamo)
    const tCard = accById(d.toId);
    const tIsLoan = !!(tCard && tCard.type === 'prestamo' && tCard.loanId);
    const lp0 = tIsLoan ? loanPayDue(tCard) : null;
    if (!(r && r.next) && !(preset && preset.next)) {
      if (tCard && tCard.dueDay) d.next = alignToDay(d.next || todayISO(), Math.round(Number(tCard.dueDay) || 1));
      else if (lp0) d.next = lp0.due;
    }
  }
  let html = sheetHead(r ? (isTr ? 'Editar pago fijo de tarjeta o préstamo' : (d.kind === 'ingreso' ? 'Editar ingreso fijo' : 'Editar gasto fijo')) : (isTr ? 'Pago fijo de tarjeta o préstamo' : (d.kind === 'ingreso' ? 'Nuevo ingreso fijo' : 'Nuevo gasto fijo')),
    isTr ? 'Cada mes saca el dinero de una cuenta y paga tu tarjeta o tu préstamo' : (d.kind === 'ingreso' ? 'Se repite solo: sueldo, alquiler que cobras, mesada…' : 'Se repite solo: alquiler, colegio, suscripciones…'));
  html += '<div class="field"><span class="flabel">¿Qué es?</span><div class="chips" data-group="rkind">' +
    '<button type="button" class="chip' + (d.kind === 'gasto' || !d.kind ? ' on' : '') + '" data-act="chip" data-group="rkind" data-val="gasto">🧾 Gasto fijo</button>' +
    '<button type="button" class="chip' + (d.kind === 'ingreso' ? ' on' : '') + '" data-act="chip" data-group="rkind" data-val="ingreso">💰 Ingreso (sueldo)</button>' +
    '<button type="button" class="chip' + (isTr ? ' on' : '') + '" data-act="chip" data-group="rkind" data-val="transfer">💳 Pago TC / préstamo</button>' +
    '</div></div>';
  html += '<div class="field"><label>Nombre</label><input class="input" data-fk="name" type="text" value="' + esc(d.name) + '" placeholder="' + (isTr ? 'Ej.: Pago Visa Popular' : (d.kind === 'ingreso' ? 'Ej.: Sueldo, Alquiler de apartamento' : 'Ej.: Alquiler, Netflix, Colegio')) + '"></div>';
  if (isTr) {
    html += '<div class="row2"><div><div class="flabel">De (sale el dinero)</div><select class="input" data-fk="recFrom">' +
      (cashList.length ? cashList.map(a => '<option value="' + a.id + '"' + (a.id === d.fromId ? ' selected' : '') + '>' + esc(accIcon(a) + ' ' + a.name) + '</option>').join('') : '<option value="">Sin cuentas</option>') + '</select></div>' +
      '<div><div class="flabel">A (tarjeta o préstamo)</div><select class="input" data-fk="recTo">' +
      (cardsList.length ? cardsList.map(a => '<option value="' + a.id + '"' + (a.id === d.toId ? ' selected' : '') + '>' + esc(accIcon(a) + ' ' + a.name) + '</option>').join('') : '<option value="">Sin tarjetas ni préstamos</option>') + '</select></div></div>';
    const tCardObj = accById(d.toId);
    const tIsLoan0 = !!(tCardObj && tCardObj.type === 'prestamo' && tCardObj.loanId);
    const tLoan = tIsLoan0 ? loanPayDue(tCardObj) : null;
    const tDue = (tCardObj && !tIsLoan0 && typeof cardPayDue === 'function') ? cardPayDue(tCardObj) : null;
    if (tLoan) {
      html += '<div class="hint" style="margin-top:-4px"><b>Próxima cuota: ' + esc(fmtDay(tLoan.due, true)) + ' (' + (tLoan.days === 0 ? 'hoy' : tLoan.days === 1 ? 'mañana' : 'en ' + tLoan.days + ' días') + ') · ' + esc(money(tLoan.cuota, 2, baseCur())) + '</b> · el pago se registra en la fecha de la cuota y la marca pagada en la tabla del préstamo.</div>';
    } else if (tDue) {
      const cuantas = Object.keys(tDue.bal || {}).filter(c => Number(tDue.bal[c]) > 0).length;
      html += '<div class="hint" style="margin-top:-4px"><b>Vence el pago: ' + esc(fmtDay(tDue.due, true)) + ' (' + (tDue.days === 0 ? 'hoy' : tDue.days === 1 ? 'mañana' : 'en ' + tDue.days + ' días') + ')' + (tDue.hasDebt ? ' · debes ' + esc(curJoin(tDue.bal, 2)) : '') + '</b> · el pago se registra con la fecha de vencimiento de la tarjeta.' + (cuantas > 1 ? ' Si pagas las dos monedas se hace un pago por cada una.' : '') + '</div>';
    }
    const tCurs = tCardObj ? accCurrencies(tCardObj) : [];
    if (tCurs.length > 1) {
      const pc = d.payCur || 'all';
      html += '<div class="field"><span class="flabel">Moneda que paga este fijo</span><div class="chips" data-group="rpaycur">' +
        '<button type="button" class="chip' + (pc === 'all' ? ' on' : '') + '" data-act="chip" data-group="rpaycur" data-val="all">Las dos</button>' +
        tCurs.map(c => '<button type="button" class="chip' + (pc === c ? ' on' : '') + '" data-act="chip" data-group="rpaycur" data-val="' + c + '">solo ' + esc(curSym(c)) + '</button>').join('') +
        '</div><div class="hint">Cada moneda de la tarjeta lleva su propio balance y su propio límite: puedes dejar un fijo que pague solo la de US$ (así el saldo en pesos lo pagas con otro fijo o a mano) o uno que pague las dos. Si pagas en US$ desde una cuenta en RD$, se descuenta la cuenta con la tasa del Banco Central.</div></div>';
    }
    html += '<label class="check" style="margin-top:8px"><input type="checkbox" data-fk="recAuto"' + (d.autoAmount ? ' checked' : '') + '><span>Calcular el monto solo cada mes ' + (tIsLoan0 ? 'con la cuota del préstamo' : 'con el saldo que debes en la tarjeta') + '</span></label>';
    html += '<div class="field"><label>Monto fijo (si no es automático)</label><div class="amount-wrap"><span class="cur">' + esc(curSymbol((d.payCur && d.payCur !== 'all') ? d.payCur : baseCur())) + '</span>' +
      '<input data-fk="amount" type="text" inputmode="decimal" placeholder="0" value="' + esc(amtStr(d.amount)) + '"></div>' +
      '<div class="hint">Si marcas «calcular solo», cada mes se paga ' + (tIsLoan0 ? 'la cuota del préstamo que toque en su tabla' : 'el saldo a pagar que tenga la tarjeta en ese momento' + (d.payCur && d.payCur !== 'all' ? ' en ' + esc(curSym(d.payCur)) : ' (en todas sus monedas)')) + '. Si un mes cambió, edita el pago registrado o crea el fijo con monto manual.</div></div>';
  } else {
  html += '<div class="field"><label>Monto (' + esc(curSymbol(d.currency || baseCur())) + ')</label><div class="amount-wrap"><span class="cur">' + esc(curSymbol(d.currency || baseCur())) + '</span>' +
    '<input data-fk="amount" type="text" inputmode="decimal" placeholder="0" value="' + esc(amtStr(d.amount)) + '"></div></div>';
  html += '<div class="field"><span class="flabel">Moneda</span><div class="chips" data-group="rcur">' +
    ALL_CURS.map(c => '<button type="button" class="chip' + ((d.currency || baseCur()) === c ? ' on' : '') + '" data-act="chip" data-group="rcur" data-val="' + c + '">' + esc(CUR_LABEL[c] || c) + '</button>').join('') +
    '</div><div class="hint">Si es en dólares (o euros) se convierte a ' + esc(curSym(baseCur())) + ' con la tasa' + (fxRate('USD') > 0 ? ' (1 US$ = ' + money(fxRate('USD'), 2, baseCur()) + ')' : '') + '.</div></div>';
  }
  if (isTr) {
    // el pago de tarjeta no lleva categoría ni cuenta de gasto
  } else if (d.kind === 'ingreso') {
    // los ingresos no llevan categoría: solo a qué cuenta entran (efectivo, banco o ahorro)
    const assetAccs = S.accounts.filter(a => ['efectivo', 'corriente', 'ahorro', 'debito'].indexOf(a.type) >= 0);
    if (!assetAccs.some(a => a.id === d.accId)) d.accId = (assetAccs[0] || {}).id || '';
    html += '<div class="field"><div class="flabel">Cuenta donde entra</div><select class="input" data-fk="accId">' +
      (assetAccs.length ? assetAccs.map(a => '<option value="' + a.id + '"' + (a.id === d.accId ? ' selected' : '') + '>' + esc(accIcon(a) + ' ' + a.name) + '</option>').join('') : '<option value="">Sin cuentas</option>') + '</select></div>';
  } else {
    html += '<div class="field"><span class="flabel">Categoría</span><div class="chips" data-group="cat">' +
      cats.map(c => '<button type="button" class="chip' + (c.id === d.catId ? ' on' : '') + '" data-act="chip" data-group="cat" data-val="' + c.id + '" data-itbis="' + (c.itbis ? '1' : '') + '">' + c.emoji + ' ' + esc(c.name) + '</button>').join('') + '</div></div>';
    html += '<div class="field"><div class="flabel">Cuenta con la que se paga</div><select class="input" data-fk="accId">' +
      (payables.length ? payables.map(a => '<option value="' + a.id + '"' + (a.id === d.accId ? ' selected' : '') + '>' + esc(accIcon(a) + ' ' + a.name) + '</option>').join('') : '<option value="">Sin cuentas</option>') + '</select></div>';
  }
  html += '<div class="row2"><div><div class="flabel">Se repite cada</div><input class="input" data-fk="every" type="number" inputmode="numeric" min="1" max="365" value="' + esc(String(Math.max(1, Number(d.every) || 1))) + '"></div>' +
    '<div><div class="flabel">Periodo</div><div class="chips" data-group="runit">' + REC_UNITS.map(u => '<button type="button" class="chip' + (u.v === d.unit ? ' on' : '') + '" data-act="chip" data-group="runit" data-val="' + u.v + '" style="padding:7px 10px;font-size:13px">' + u.n + '</button>').join('') + '</div></div></div>';
  html += '<div class="row2"><div><div class="flabel">Próxima fecha</div><input class="input" data-fk="next" type="date" value="' + esc(d.next || todayISO()) + '"></div>' +
    '<div><div id="recEq" class="hint" style="margin:22px 0 0"></div></div></div>';
  html += '<div class="row2"><div><div class="flabel">Termina el (opcional)</div><input class="input" data-fk="endDate" type="date" value="' + esc(d.endDate || '') + '"></div>' +
    '<div><div class="flabel">…o tras N veces</div><input class="input" data-fk="times" type="number" inputmode="numeric" min="1" max="600" placeholder="sin límite" value="' + esc(d.times ? String(d.times) : '') + '"></div></div>' +
    '<div class="hint">Déjalo vacío si no termina nunca. Ejemplo: compra en Amazon a 6 cuotas → «Se repite cada 1 mes» y en «tras N veces» escribe 6: se registra 6 meses y para solo.' +
    (Number(d.times) > 0 ? ' Llevas <b>' + (Number(d.done) || 0) + ' de ' + Number(d.times) + '</b>.' : '') + '</div>';
  html += '<label class="check"><input type="checkbox" data-fk="auto"' + (d.auto ? ' checked' : '') + '><span>Registrarlo automáticamente cuando llegue la fecha</span></label>';
  html += '<label class="check"><input type="checkbox" data-fk="remind"' + (d.remind !== false ? ' checked' : '') + '><span>Recordármelo en «Próximos pagos»</span></label>';
  if (d.kind === 'gasto' || !d.kind) html += '<label class="check"><input type="checkbox" data-fk="itbis"' + (d.itbis ? ' checked' : '') + '><span>El precio incluye ITBIS</span></label>';
  html += '<div class="field"><label>Nota (opcional)</label><input class="input" data-fk="note" type="text" value="' + esc(d.note || '') + '" placeholder="Ej.: contrato hasta diciembre"></div>';
  html += '<div class="btn-row sheet-foot">' + (r ? '<button class="btn danger" data-act="deleteRec" data-id="' + r.id + '">Eliminar</button>' : '<button class="btn" data-act="closeSheet">Cancelar</button>') +
    '<button class="btn primary" data-act="saveRec" data-id="' + (r ? r.id : '') + '">' + (r ? 'Guardar' : (d.kind === 'ingreso' ? 'Crear ingreso fijo' : (d.kind === 'transfer' ? 'Crear pago fijo' : 'Crear gasto fijo'))) + '</button></div>';
  if (r) html += '<div style="text-align:center;padding-bottom:4px"><button class="link-btn" data-act="runRec" data-id="' + r.id + '">Registrarlo ahora como ' + (d.kind === 'ingreso' ? 'ingreso' : 'gasto') + '</button></div>';
  openSheet(html);
  updRecEq();
}

function updRecEq() {
  const box = document.getElementById('recEq');
  if (!box) return;
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return;
  const amt = PFParsers.parseAmount((sh.querySelector('[data-fk="amount"]') || {}).value || '') || 0;
  const every = Math.max(1, Math.round(num((sh.querySelector('[data-fk="every"]') || {}).value) || 1));
  const unitEl = sh.querySelector('.chip.on[data-group="runit"]');
  const unit = unitEl ? unitEl.getAttribute('data-val') : 'mes';
  const curEl = sh.querySelector('.chip.on[data-group="rcur"]');
  const cur = curEl ? curEl.getAttribute('data-val') : baseCur();
  const fx = cur === baseCur() ? 1 : (fxRate(cur) || 1);
  if (amt > 0) box.innerHTML = 'Equivale a <b>' + money(recMonthlyEq(amt * fx, every, unit), 0) + '</b> al mes';
  else box.textContent = '';
}

function saveRecurringFromSheet(id) {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return;
  const v = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.value : ''; };
  const ck = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.checked : false; };
  const name = v('name').trim();
  const kindEl0 = sh.querySelector('.chip.on[data-group="rkind"]');
  const kind0 = kindEl0 ? kindEl0.getAttribute('data-val') : 'gasto';
  const amountRaw = PFParsers.parseAmount(v('amount'));
  const autoAmount = kind0 === 'transfer' ? ck('recAuto') : false;
  if (!name) { toast('Escribe un nombre'); return; }
  if (!(kind0 === 'transfer' && autoAmount) && (amountRaw === null || !(amountRaw > 0))) { toast('Escribe un monto mayor que cero'); return; }
  const catEl = sh.querySelector('.chip.on[data-group="cat"]');
  const unitEl = sh.querySelector('.chip.on[data-group="runit"]');
  const kindEl = sh.querySelector('.chip.on[data-group="rkind"]');
  const kind = kindEl ? kindEl.getAttribute('data-val') : 'gasto';
  const rcurEl = sh.querySelector('.chip.on[data-group="rcur"]');
  const rcur = rcurEl ? rcurEl.getAttribute('data-val') : baseCur();
  const rpayEl = sh.querySelector('.chip.on[data-group="rpaycur"]');
  const payCur = rpayEl ? rpayEl.getAttribute('data-val') : 'all';
  const isTr = kind === 'transfer';
  if (!isTr && rcur !== baseCur() && !(fxRate(rcur) > 0)) { toast('Escribe el tipo de cambio de ' + curSym(rcur) + ' en Ajustes'); return; }
  const data = {
    kind: kind, currency: kind === 'ingreso' ? rcur : (isTr ? (payCur !== 'all' ? payCur : '') : rcur), name: name.slice(0, 60), amount: round2(amountRaw || 0), catId: (kind === 'ingreso' || isTr) ? null : (catEl ? catEl.getAttribute('data-val') : null),
    accId: v('accId') || null, fromId: v('recFrom') || null, toId: v('recTo') || null, autoAmount: isTr ? ck('recAuto') : false, payCur: isTr ? payCur : 'all',
    every: Math.max(1, Math.round(num(v('every')) || 1)), unit: unitEl ? unitEl.getAttribute('data-val') : 'mes',
    next: v('next') || todayISO(), endDate: v('endDate') || '', times: Math.max(0, Math.round(num(v('times')) || 0)),
    auto: ck('auto'), remind: ck('remind'), itbis: kind === 'gasto' ? ck('itbis') : false, note: v('note').trim()
  };
  if (isTr) {
    if (!data.fromId) { toast('Elige la cuenta de donde sale el dinero'); return; }
    if (!data.toId) { toast('Elige la tarjeta que se paga'); return; }
    if (!data.autoAmount && !(Number(data.amount) > 0)) { toast('Escribe el monto o marca «calcular solo»'); return; }
    const tCardS = accById(data.toId);
    if (tCardS && tCardS.dueDay) data.next = alignToDay(data.next || todayISO(), Math.round(Number(tCardS.dueDay) || 1));
    else if (tCardS && tCardS.type === 'prestamo' && tCardS.loanId) { const lpS = loanPayDue(tCardS); if (lpS) data.next = lpS.due; }
  }
  S.recurring = Array.isArray(S.recurring) ? S.recurring : [];
  if (id) {
    const r = S.recurring.find(x => x.id === id);
    if (r) Object.assign(r, data); else S.recurring.push(Object.assign({ id: uid(), createdAt: Date.now() }, data));
  } else {
    S.recurring.push(Object.assign({ id: uid(), createdAt: Date.now() }, data));
  }
  saveState();
  closeSheet();
  render();
  toast(id ? 'Actualizado' : (data.kind === 'ingreso' ? 'Ingreso fijo creado' : 'Gasto fijo creado'));
}

function deleteRecurring(id) {
  const r = (S.recurring || []).find(x => x.id === id);
  if (!r) return;
  if (!confirm('¿Eliminar el gasto fijo «' + r.name + '»? Los gastos ya registrados se quedan.')) return;
  markTomb(id); S.recurring = S.recurring.filter(x => x.id !== id);
  saveState();
  closeSheet();
  render();
  toast('Gasto fijo eliminado');
}

function recKindChanged(kind) {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return;
  const v = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.value : ''; };
  const ck = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.checked : false; };
  const unitEl = sh.querySelector('.chip.on[data-group="runit"]');
  const catEl = sh.querySelector('.chip.on[data-group="cat"]');
  const saveBtn = sh.querySelector('[data-act="saveRec"]');
  const curId = saveBtn ? saveBtn.getAttribute('data-id') : '';
  openRecurringSheet(curId || null, {
    kind: kind, name: v('name'), amount: v('amount'), accId: v('accId'), every: v('every'),
    unit: unitEl ? unitEl.getAttribute('data-val') : 'mes', next: v('next'), auto: ck('auto'),
    remind: ck('remind'), itbis: ck('itbis'), note: v('note'), catId: catEl ? catEl.getAttribute('data-val') : '',
    endDate: v('endDate'), times: v('times'), currency: (sh.querySelector('.chip.on[data-group="rcur"]') || { getAttribute: function () { return ''; } }).getAttribute('data-val') || '',
    fromId: v('recFrom'), toId: v('recTo'), autoAmount: ck('recAuto'),
    payCur: (sh.querySelector('.chip.on[data-group="rpaycur"]') || { getAttribute: function () { return ''; } }).getAttribute('data-val') || 'all',
    done: (curId && (S.recurring || []).find(x => x.id === curId) || {}).done || 0
  });
}

/* al cambiar la tarjeta destino del pago fijo, la próxima fecha pasa a su día de vencimiento */
function recTargetChanged() {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return;
  const v = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.value : ''; };
  const toId = v('recTo');
  const tCard = accById(toId);
  let next = v('next');
  if (tCard && tCard.dueDay) next = alignToDay(next || todayISO(), Math.round(Number(tCard.dueDay) || 1));
  else if (tCard && tCard.type === 'prestamo' && tCard.loanId) { const lpTs = loanPayDue(tCard); if (lpTs) next = lpTs.due; }
  const saveBtn = sh.querySelector('[data-act="saveRec"]');
  const curId = saveBtn ? saveBtn.getAttribute('data-id') : '';
  const unitEl = sh.querySelector('.chip.on[data-group="runit"]');
  const autoEl = sh.querySelector('[data-fk="auto"]'), remEl = sh.querySelector('[data-fk="remind"]'), raEl = sh.querySelector('[data-fk="recAuto"]');
  openRecurringSheet(curId || null, {
    kind: 'transfer', name: v('name'), amount: v('amount'), every: v('every'),
    unit: unitEl ? unitEl.getAttribute('data-val') : 'mes', next: next,
    auto: autoEl ? autoEl.checked : false, remind: remEl ? remEl.checked : true,
    note: v('note'), endDate: v('endDate'), times: v('times'),
    fromId: v('recFrom'), toId: toId, autoAmount: raEl ? raEl.checked : false,
    payCur: (sh.querySelector('.chip.on[data-group="rpaycur"]') || { getAttribute: function () { return ''; } }).getAttribute('data-val') || 'all',
    done: (curId && (S.recurring || []).find(x => x.id === curId) || {}).done || 0
  });
}

/* ¿qué quieres registrar? gasto, ingreso o transferencia/pago */
function openRecordPicker() {
  let html = sheetHead('¿Qué quieres registrar?', 'Gasto, ingreso o transferencia entre tus cuentas');
  html += '<div class="rows" style="margin-top:6px">' +
    '<button class="row" data-act="newExpense"><span class="ricon">🧾</span><span class="rmain"><span class="rtitle">Gasto</span><span class="rsub">Lo que pagaste: supermercado, colegio, cuotas…</span></span></button>' +
    '<button class="row" data-act="openIncome"><span class="ricon">💰</span><span class="rmain"><span class="rtitle">Ingreso</span><span class="rsub">Lo que entra: sueldo, intereses de una inversión, cobros…</span></span></button>' +
    '<button class="row" data-act="openTransfer"><span class="ricon">⇄</span><span class="rmain"><span class="rtitle">Transferencia o pago</span><span class="rsub">Mover entre tus cuentas o pagar una TC, préstamo o deuda</span></span></button>' +
    '</div>';
  html += '<div class="btn-row sheet-foot"><button class="btn" data-act="closeSheet">Cancelar</button>' +
    '<button class="btn" data-act="goTransfer">Ver pagos y transferencias</button></div>';
  openSheet(html);
}

/* ---------- ingresos (sueldo, alquileres, intereses, etc.) ---------- */
function incomesOfMonth(k) { return (S.incomes || []).filter(i => String(i.date || '').slice(0, 7) === k); }
function openIncomeSheet(id) {
  const inc = id ? (S.incomes || []).find(x => x.id === id) : null;
  const d = Object.assign({ date: todayISO(), desc: '', amount: '', accId: '', note: '', sumToBalance: true }, inc || {});
  const accs = S.accounts.filter(a => ['efectivo', 'corriente', 'ahorro', 'debito', 'inversion'].indexOf(a.type) >= 0);
  if (!d.accId || !accs.some(a => a.id === d.accId)) d.accId = (accs[0] || {}).id || '';
  let html = sheetHead(inc ? 'Editar ingreso' : 'Nuevo ingreso', 'Dinero que entra: sueldo, cobros, bonos…');
  html += '<div class="field"><label>Monto (' + esc(curSymbol()) + ')</label><div class="amount-wrap"><span class="cur">' + esc(curSymbol()) + '</span>' +
    '<input data-fk="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="0" value="' + esc(amtStr(d.amount)) + '"></div></div>';
  html += '<div class="field"><label>¿De dónde viene?</label><input class="input" data-fk="desc" type="text" value="' + esc(d.desc || '') + '" placeholder="Ej.: Sueldo, Intereses de certificado, Alquiler"></div>';
  html += '<div class="field"><label>Fecha</label><input class="input" data-fk="date" type="date" value="' + esc(d.date) + '"></div>';
  html += '<div class="field"><div class="flabel">Cuenta donde entra</div><select class="input" data-fk="accId">' +
    (accs.length ? accs.map(a => '<option value="' + a.id + '"' + (a.id === d.accId ? ' selected' : '') + '>' + esc(accIcon(a) + ' ' + a.name) + '</option>').join('') : '<option value="">Sin cuentas</option>') + '</select></div>';
  html += '<label class="check"><input type="checkbox" data-fk="sumToBalance"' + (d.sumToBalance !== false ? ' checked' : '') + '><span>Sumar este monto al saldo de la cuenta (intereses que se acumulan, sueldo que entra, etc.)</span></label>';
  html += '<div class="field"><label>Nota (opcional)</label><input class="input" data-fk="note" type="text" value="' + esc(d.note || '') + '"></div>';
  html += '<div class="btn-row sheet-foot">' + (inc ? '<button class="btn danger" data-act="deleteIncome" data-id="' + inc.id + '">Eliminar</button>' : '<button class="btn" data-act="closeSheet">Cancelar</button>') +
    '<button class="btn primary" data-act="saveIncome" data-id="' + (inc ? inc.id : '') + '">' + (inc ? 'Guardar' : 'Registrar ingreso') + '</button></div>';
  openSheet(html);
}
function saveIncomeFromSheet(id) {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return;
  const v = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.value : ''; };
  const amount = PFParsers.parseAmount(v('amount'));
  if (amount === null || !(amount > 0)) { toast('Escribe un monto mayor que cero'); return; }
  const desc = v('desc').trim() || 'Ingreso';
  const sumEl = sh.querySelector('[data-fk="sumToBalance"]');
  const sumar = sumEl ? sumEl.checked : true;
  const acc = accById(v('accId'));
  const rec = {
    id: id || uid(), date: v('date') || todayISO(), desc: desc.slice(0, 60), amount: round2(amount),
    accId: v('accId') || null, note: v('note').trim(), method: 'manual', currency: baseCur(), fx: 1,
    amountBase: round2(amount), createdAt: Date.now(), sumToBalance: sumar, applied: []
  };
  S.incomes = Array.isArray(S.incomes) ? S.incomes : [];
  const prev = id ? S.incomes.find(x => x.id === id) : null;
  if (prev && Array.isArray(prev.applied)) {
    prev.applied.forEach(ap => { const a = accById(ap.accId); if (a) accBalanceDelta(a, ap.cur, -ap.delta); });
  }
  if (sumar && acc) {
    const ap = accBalanceDelta(acc, baseCur(), round2(amount));
    if (ap) rec.applied.push(ap);
  }
  if (prev) Object.assign(prev, rec); else S.incomes.push(rec);
  saveState();
  closeSheet();
  UI.month = monthKey(rec.date);
  render();
  toast('Ingreso registrado' + (rec.applied.length ? ' y sumado a ' + (acc ? acc.name : 'la cuenta') : ''));
}
function deleteIncome(id) {
  const inc = (S.incomes || []).find(x => x.id === id);
  if (!confirm('¿Eliminar este ingreso?' + (inc && inc.applied && inc.applied.length ? ' Se descontará de la cuenta.' : ''))) return;
  if (inc && Array.isArray(inc.applied)) inc.applied.forEach(ap => { const a = accById(ap.accId); if (a) accBalanceDelta(a, ap.cur, -ap.delta); });
  markTomb(id); S.incomes = (S.incomes || []).filter(x => x.id !== id);
  saveState();
  closeSheet();
  render();
  toast('Ingreso eliminado');
}

function viewRecurrentes() {
  const list = (S.recurring || []).slice().sort((a, b) => (a.next < b.next ? -1 : 1));
  const gastos = list.filter(r => (r.kind || 'gasto') === 'gasto' && !recEnded(r));
  const fijos = list.filter(r => r.kind === 'ingreso' && !recEnded(r));
  const pagos = list.filter(r => r.kind === 'transfer');
  const recBase = r => { const c = r.currency || baseCur(); return (Number(r.amount) || 0) * (c === baseCur() ? 1 : (fxRate(c) || 1)); };
  const monthEq = round2(gastos.reduce((a, r) => a + recMonthlyEq(recBase(r), r.every, r.unit), 0));
  const incEq = round2(fijos.reduce((a, r) => a + recMonthlyEq(recBase(r), r.every, r.unit), 0));
  const today = todayISO();
  const k = UI.month || monthKey(today);
  const incs = incomesOfMonth(k);
  let html = vhead('Fijos e ingresos', { back: true, right: '<button class="icon-btn" data-act="openRec" aria-label="Nuevo fijo o ingreso">＋</button>' });
  html += '<div class="vbody">';
  if (!list.length) {
    html += '<div class="card" style="margin-top:4px"><div class="empty"><div class="e-ico">🔁</div>' +
      '<p>Registra lo que se repite cada mes: tus gastos fijos (alquiler, teléfono, Netflix) y tus ingresos (sueldo). Eliges cada cuánto y la app los registra sola o te avisa.</p>' +
      '<button class="btn primary sm" data-act="openRec" data-kind="gasto">＋ Agregar un gasto fijo</button>' +
      '<button class="btn sm" style="margin-top:8px" data-act="openRec" data-kind="ingreso">＋ Agregar un ingreso (sueldo)</button>' +
      '<button class="btn sm" style="margin-top:8px" data-act="openRec" data-kind="transfer">＋ Pago fijo de tarjeta (sale de tu cuenta y paga la TC)</button></div></div>';
  } else {
    html += '<div class="card"><div class="small">Gastos fijos al mes (equivalente)</div>' +
      '<div style="font-size:28px;font-weight:800;letter-spacing:-.02em">' + money(monthEq, 0) + '</div>' +
      (incEq > 0 ? '<div class="small" style="margin-top:4px">Ingresos fijos al mes: <b>' + money(incEq, 0) + '</b> · sobraría <b>' + money(incEq - monthEq, 0) + '</b></div>' : '') +
      '<div class="small" style="margin-top:4px">' + gastos.length + ' gasto' + (gastos.length === 1 ? '' : 's') + ' fijo' + (gastos.length === 1 ? '' : 's') + (fijos.length ? ' · ' + fijos.length + ' ingreso' + (fijos.length === 1 ? '' : 's') + ' fijo' + (fijos.length === 1 ? '' : 's') : '') + (pagos.length ? ' · ' + pagos.length + ' pago' + (pagos.length === 1 ? '' : 's') + ' de TC o préstamo' : '') + ' · al año ' + money(monthEq * 12, 0) + '</div>' +
      '<div class="btn-row" style="margin-top:10px"><button class="btn sm" data-act="openRec" data-kind="gasto">＋ Gasto fijo</button><button class="btn sm" data-act="openRec" data-kind="ingreso">＋ Ingreso fijo</button><button class="btn sm" data-act="openRec" data-kind="transfer">＋ Pago TC o préstamo</button></div></div>';
    html += '<div class="rows" style="margin-top:12px">' + list.map(r => {
      const due = r.next <= today;
      const isInc = r.kind === 'ingreso';
      const isTr = r.kind === 'transfer';
      const ended = recEnded(r);
      const flags = [];
      if (r.auto) flags.push('automático');
      if (r.remind !== false) flags.push('me avisa');
      let sub;
      if (isTr) {
        const fA = accById(r.fromId), tA = accById(r.toId);
        const esPrest = !!(tA && tA.type === 'prestamo' && tA.loanId);
        const soloCur = (r.payCur && r.payCur !== 'all') ? r.payCur : '';
        sub = ended ? 'terminado' : (esPrest ? 'Pago de préstamo' : 'Pago de tarjeta') + ' · ' + (fA ? fA.name : '—') + ' → ' + (tA ? tA.name : '—') + ' · ' + (r.autoAmount ? (esPrest ? 'monto: cuota' : (soloCur ? 'monto: saldo en ' + soloCur : 'monto: saldo de la tarjeta')) : 'monto fijo' + (soloCur ? ' en ' + soloCur : '')) + ' · ' + (due ? 'toca registrarlo' : ((esPrest || (tA && tA.dueDay) ? 'vence ' : 'próximo ') + fmtDay(r.next, true)));
      } else {
        sub = ended
          ? 'terminado' + (Number(r.times) > 0 ? ' · ' + (Number(r.done) || 0) + ' de ' + Number(r.times) : '')
          : recEveryLabel(r.every, r.unit) + ' · ' + (due ? 'toca registrarlo' : 'próximo ' + fmtDay(r.next)) +
            (Number(r.times) > 0 ? ' · ' + (Number(r.done) || 0) + ' de ' + Number(r.times) : (r.endDate ? ' · hasta ' + fmtDay(r.endDate) : '')) +
            (flags.length ? ' · ' + flags.join(' · ') : '');
      }
      const amt = isTr
        ? (r.autoAmount ? ((accById(r.toId) || {}).type === 'prestamo' ? 'cuota' : 'saldo') : money(r.amount, 2, r.currency || baseCur()))
        : ((isInc ? '+' : '') + money(r.amount, 2, r.currency || baseCur()));
      return '<button class="row wrap" data-act="openRec" data-id="' + r.id + '"><span class="ricon">' + (isTr ? '💳' : (isInc ? '💰' : catEmoji(r.catId))) + '</span>' +
        '<span class="rmain"><span class="rtitle">' + esc(r.name) + (isInc ? ' <span class="badge ok">ingreso</span>' : '') + (ended ? ' <span class="badge">terminado</span>' : '') + '</span><span class="rsub"' + (due && !ended ? ' style="color:var(--danger);font-weight:600"' : '') + '>' + esc(sub) + '</span></span>' +
        '<span class="ramt"' + (ended ? ' style="opacity:.45"' : '') + '>' + amt + '</span></button>';
    }).join('') + '</div>';
  }
  html += '<div class="section-title"><h2>Ingresos de ' + esc(MONTHS[Number(k.slice(5, 7)) - 1]) + '</h2><span class="small">' + money(incs.reduce((a, i) => a + (Number(i.amountBase) || Number(i.amount) || 0), 0), 0) + '</span></div>';
  if (!incs.length) {
    html += '<div class="card tight" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span class="small">Sin ingresos registrados en ' + esc(MONTHS[Number(k.slice(5, 7)) - 1]) + '.</span><button class="btn sm" data-act="openIncome">＋ Registrar</button></div>';
  } else {
    html += '<div class="rows">' + incs.map(i => '<button class="row" data-act="openIncome" data-id="' + i.id + '"><span class="ricon">💰</span>' +
      '<span class="rmain"><span class="rtitle">' + esc(i.desc || 'Ingreso') + '</span><span class="rsub">' + fmtDay(i.date, true) + (i.method === 'recurrente' ? ' · 🔁 fijo' : '') + '</span></span>' +
      '<span class="ramt" style="color:var(--accent)">+' + money(i.amount, 2, i.currency || baseCur()) + '</span></button>').join('') + '</div>';
  }
  html += '<p class="small" style="margin:14px 2px 0">Lo que marcas como automático se registra al abrir la app cuando ya llegó su fecha. Lo demás queda como pendiente en Inicio → Próximos pagos.</p>';
  html += '</div>';
  return html;
}

/* ============================================================
   4. VENCIMIENTOS Y RECORDATORIOS
   ============================================================ */
function nextDueDate(day, fromISO) {
  const d = Math.round(Number(day) || 0);
  if (!d) return null;
  const from = fromISO || todayISO();
  let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7));
  const dd = Math.min(Math.max(1, d), new Date(y, m, 0).getDate());
  let iso = y + '-' + pad2(m) + '-' + pad2(dd);
  if (iso < from) {
    m += 1; if (m > 12) { m = 1; y += 1; }
    const nd = Math.min(Math.max(1, d), new Date(y, m, 0).getDate());
    iso = y + '-' + pad2(m) + '-' + pad2(nd);
  }
  return iso;
}
function daysBetween(fromISO, toISO) {
  const a = new Date(fromISO + 'T00:00:00'), b = new Date(toISO + 'T00:00:00');
  return Math.round((b - a) / 86400000);
}
function dueLabel(days) {
  if (days === 0) return 'hoy';
  if (days === 1) return 'mañana';
  if (days === -1) return 'ayer';
  if (days > 0) return 'en ' + days + ' días';
  return 'hace ' + Math.abs(days) + ' días';
}

/* lista de próximos pagos (TC, préstamos, deudas personales y gastos fijos) */
function dueIsSkipped(ref) {
  return !!(ref && S.settings && S.settings.paidSkip && S.settings.paidSkip[ref]);
}
function dueItems(daysAhead) {
  const today = todayISO();
  const ahead = daysAhead === undefined ? 60 : daysAhead;
  const hayFijo = id => (S.recurring || []).some(r => r.kind === 'transfer' && r.toId === id && r.remind !== false && !recEnded(r));
  const out = [];
  S.accounts.forEach(a => {
    if (a.type === 'credito' && a.dueDay) {
      if (hayFijo(a.id)) return;                    // ya se avisa por su pago fijo
      const bal = accBalances(a);
      const conSaldo = Object.keys(bal).filter(c => (Number(bal[c]) || 0) > 0);
      if (!conSaldo.length) return;                  // no hay nada que pagar
      const txt = conSaldo.map(c => money(bal[c], 0, c)).join(' · ');
      let dt = nextDueDate(a.dueDay, today);
      let vueltas = 0;
      while (dueIsSkipped('skip|' + a.id + '|' + dt) && vueltas < 24) { dt = nextDueDate(a.dueDay, isoAddDays(dt, 1)); vueltas++; }
      out.push({ kind: 'credito', icon: '💳', title: 'Pago de ' + a.name, sub: 'Tarjeta · saldo ' + txt, date: dt, amount: accBalance(a), ref: 'skip|' + a.id + '|' + dt });
    }
    if (a.type === 'prestamo' && a.dueDay && !a.loanId) {
      const montoP = Number(a.payment) || Number(a.balance) || 0;
      if (!(montoP > 0)) return;                    // no hay nada que pagar
      let dt = nextDueDate(a.dueDay, today);
      let vueltas = 0;
      while (dueIsSkipped('skip|' + a.id + '|' + dt) && vueltas < 24) { dt = nextDueDate(a.dueDay, isoAddDays(dt, 1)); vueltas++; }
      out.push({ kind: 'prestamo', icon: '🏠', title: 'Cuota de ' + a.name, sub: 'Préstamo · pago día ' + a.dueDay, date: dt, amount: montoP, ref: 'skip|' + a.id + '|' + dt });
    }
    if (a.type === 'deuda' && a.dueDate && (Number(a.balance) || 0) > 0) {
      out.push({ kind: 'deuda', icon: '🤝', title: 'Deuda: ' + a.name, sub: (a.bank ? a.bank + ' · ' : '') + 'debo ' + money(a.balance, 0), date: a.dueDate, amount: Number(a.balance) || 0, ref: 'skip|' + a.id + '|' + a.dueDate });
    }
  });
  S.loans.forEach(l => {
    const acc = accForLoan(l.id);
    if (acc && hayFijo(acc.id)) return;             // ya se avisa por su pago fijo
    const day = (acc && acc.dueDay) || Number(String(l.startDate || '').slice(8, 10)) || null;
    if (!day) return;
    const s = PFFin.loanSummary(l, today);
    if (s.saldo <= 0) return;
    const next = s.nextRow;
    if (!next || !((Number(next.cuota) || 0) > 0)) return;   // no hay cuota pendiente
    const dtL = (next && next.date) ? next.date : nextDueDate(day, today);
    out.push({ kind: 'prestamo', icon: '🏠', title: 'Cuota de ' + (l.name || 'préstamo'), sub: 'Cuota ' + (next ? next.n : '') + ' de ' + l.months + ' · tabla de amortización', date: dtL, amount: next ? next.cuota : 0, ref: 'loan|' + l.id + '|' + dtL });
  });
  (S.recurring || []).forEach(r => {
    if (r.remind === false || recEnded(r)) return;
    if (r.kind === 'transfer') {
      const tA = accById(r.toId);
      const esPrestD = !!(tA && tA.type === 'prestamo' && tA.loanId);
      const soloD = (r.payCur && r.payCur !== 'all') ? r.payCur : '';
      const amtD = r.autoAmount
        ? (esPrestD ? ((loanPayDue(tA) || {}).cuota || 0)
          : (tA ? (soloD ? ((accBalances(tA)[soloD] || 0) * (fxRate(soloD) || 1)) : accBalance(tA)) : 0))
        : ((Number(r.amount) || 0) * (r.currency && r.currency !== baseCur() ? (fxRate(r.currency) || 1) : 1));
      out.push({ kind: 'fijo', icon: '💳', title: r.name, sub: (esPrestD ? 'Pago de préstamo · ' : 'Pago de tarjeta · ') + (tA ? tA.name : '—') + (r.autoAmount ? (esPrestD ? ' · monto: cuota' : (soloD ? ' · monto: saldo en ' + soloD : ' · monto: saldo')) : (soloD ? ' · fijo en ' + soloD : '')), date: r.next, amount: amtD, ref: 'rec|' + r.id + '|' + r.next });
      return;
    }
    const esIngreso = r.kind === 'ingreso';
    const rc = r.currency || baseCur();
    out.push({ kind: 'fijo', icon: esIngreso ? '💰' : '🔁', title: r.name, sub: (esIngreso ? 'Ingreso fijo · ' : 'Gasto fijo · ') + recEveryLabel(r.every, r.unit), date: r.next, amount: (Number(r.amount) || 0) * (rc === baseCur() ? 1 : (fxRate(rc) || 1)), ref: 'rec|' + r.id + '|' + r.next });
  });
  return out
    .filter(x => x.date && !dueIsSkipped(x.ref) && (Number(x.amount) || 0) > 0 && daysBetween(today, x.date) <= ahead && daysBetween(today, x.date) >= -400)
    .map(x => Object.assign(x, { days: daysBetween(today, x.date) }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/* crea y aplica un pago/transferencia sin pasar por la hoja (para el ✓ de Próximos pagos) */
function createTransferProgrammatic(o) {
  const from = accById(o.fromId), to = accById(o.toId);
  if (!from || !to) return null;
  let cur = o.cur;
  if (!cur) {
    if (to.type === 'credito') {
      const cb = accBalances(to);
      cur = accCurrencies(to).find(c => (Number(cb[c]) || 0) > 0) || accCurrencies(to)[0] || baseCur();
    } else cur = baseCur();
  }
  const amount = round2(Number(o.amount) || 0);
  if (!(amount > 0)) return null;
  const amountBase = round2(cur === baseCur() ? amount : amount * (fxRate(cur) || 1));
  const applied = [];
  const push = (acc, c, d) => { const x = accBalanceDelta(acc, c, d); if (x) applied.push(x); };
  if (from.type === 'credito') push(from, accCurrencies(from)[0] || baseCur(), +amount);
  else push(from, baseCur(), -amountBase);
  let avanzo = false;
  if (to.type === 'credito') push(to, cur, -amount);
  else if (to.type === 'prestamo' && to.loanId) {
    const l = loanById(to.loanId);
    if (l && o.apply !== 'capital') {
      const sumL = PFFin.loanSummary(l, todayISO());
      const tot = (sumL.rows || []).length || 9999;
      if ((sumL.paidCount || 0) < tot) { l.paidCount = Math.min((sumL.paidCount || 0) + 1, tot); l.paidTs = Date.now(); avanzo = true; }
    }
  }
  else if (to.type === 'prestamo' || to.type === 'deuda') push(to, baseCur(), -amountBase);
  else push(to, baseCur(), +amountBase);
  const rec = {
    id: uid(), date: o.date || todayISO(), kind: o.kind, fromId: from.id, toId: to.id, amount: amount, cur: cur,
    amountBase: amountBase, note: String(o.note || '').trim(), applied: applied, createdAt: Date.now(),
    loanId: (to.type === 'prestamo' && to.loanId) ? to.loanId : null, loanPaid: avanzo,
    loanApply: (to.type === 'prestamo' && to.loanId) ? (o.apply || 'cuota') : null
  };
  S.transfers = Array.isArray(S.transfers) ? S.transfers : [];
  S.transfers.push(rec);
  if (S.settings) S.settings.lastPayFrom = from.id;
  return rec;
}

/* ¿qué hago con este pago? — pregunta antes de registrar nada */
function defaultPayFromId() {
  const cash = cashAccounts();
  const last = S.settings && S.settings.lastPayFrom;
  if (last && cash.some(a => a.id === last)) return last;
  const pref = cash.filter(a => a.type === 'ahorro' || a.type === 'corriente');
  return ((pref.length ? pref : cash)[0] || {}).id || '';
}

function openDueAsk(ref) {
  const it = dueItems(400).find(x => x.ref === ref);
  if (!it) { toast('Ese pago ya no está en la lista'); return; }
  const p = String(ref).split('|');
  const tipo = p[0];
  let html = sheetHead(it.title, 'Registrar el pago');
  html += '<div class="card tight"><div style="font-size:24px;font-weight:800;letter-spacing:-.02em">' + (it.amount ? money(it.amount, 2, baseCur()) : '') + '</div>' +
    '<div class="small" style="margin-top:2px">' + esc(fmtDay(it.date, true) + ' · ' + dueLabel(it.days) + (it.sub ? ' · ' + it.sub : '')) + '</div></div>';
  html += '<div class="field" style="margin-top:10px"><div class="flabel">Fecha</div><input class="input" data-fk="dueDate" type="date" value="' + esc(it.date) + '"></div>';
  if (tipo === 'rec') {
    const r = (S.recurring || []).find(x => x.id === p[1]);
    const esTr = r && r.kind === 'transfer';
    html += '<div class="btn-row" style="margin-top:4px"><button class="btn primary block" data-act="dueAct" data-ref="' + esc(ref) + '" data-do="reg">' +
      (esTr ? 'Registrar el pago ahora' : (r && r.kind === 'ingreso' ? 'Registrar el ingreso ahora' : 'Registrar el gasto ahora')) + '</button></div>';
    html += '<div class="hint">Se anota el movimiento con esa fecha y el aviso pasa al próximo mes. Si todavía no lo has pagado, toca Cancelar.</div>';
  } else {
    const dest = tipo === 'loan' ? accForLoan(p[1]) : accById(p[1]);
    if (!dest) { toast('No encontré la cuenta de ese pago'); return; }
    const multiCur = dest.type === 'credito' && accCurrencies(dest).length > 1 && Object.keys(accBalances(dest)).filter(c => (Number(accBalances(dest)[c]) || 0) > 0).length > 1;
    if (multiCur) {
      html += '<div class="btn-row" style="margin-top:4px"><button class="btn primary block" data-act="dueAct" data-ref="' + esc(ref) + '" data-do="pay">Ir a pagar la tarjeta (tiene saldo en varias monedas)…</button></div>';
      html += '<div class="hint">Esta tarjeta tiene saldo en más de una moneda: en la hoja de pago eliges la moneda y ves el saldo de cada una.</div>';
    } else {
      const cash = cashAccounts();
      const fromId = defaultPayFromId();
      html += '<div class="field"><div class="flabel">Sale de</div><select class="input" data-fk="dueFrom">' +
        cash.map(a => '<option value="' + a.id + '"' + (a.id === fromId ? ' selected' : '') + '>' + esc(accIcon(a) + ' ' + a.name) + ' · ' + esc(money(accBalance(a), 2)) + '</option>').join('') + '</select></div>';
      html += '<div class="field"><div class="flabel">Monto</div><div class="amount-wrap"><span class="cur">' + esc(curSym(baseCur())) + '</span>' +
        '<input data-fk="dueAmount" type="text" inputmode="decimal" autocomplete="off" value="' + esc(String(round2(it.amount || 0))) + '"></div></div>';
      html += '<div class="btn-row" style="margin-top:4px"><button class="btn primary block" data-act="dueAct" data-ref="' + esc(ref) + '" data-do="reg">Registrar el pago ahora</button></div>';
      const destinoTxt = dest.type === 'credito' ? 'baja la deuda de la tarjeta' : (dest.type === 'deuda' ? 'baja la deuda' : 'marca la cuota pagada');
      html += '<div class="hint">Al registrarlo se <b>resta de la cuenta que elijas</b> y se ' + destinoTxt + '. Si todavía no lo has pagado, toca Cancelar.</div>';
    }
  }
  html += '<div class="btn-row sheet-foot"><button class="btn" data-act="closeSheet">Cancelar</button></div>';
  openSheet(html);
}
function dueAct(ref, act) {
  const shD = document.querySelector('#sheetRoot .sheet');
  const v = k => { const e = shD ? shD.querySelector('[data-fk="' + k + '"]') : null; return e ? e.value : ''; };
  const fechaElegida = v('dueDate') || todayISO();
  if (act === 'pay') {
    const p = String(ref).split('|');
    const acc = accById(p[1]);
    if (!acc) return;
    if (acc.type === 'credito') openTransferSheet({ kind: 'ccpay', toId: acc.id });
    else if (acc.type === 'deuda') openTransferSheet({ kind: 'debtpay', toId: acc.id });
    else if (acc.type === 'prestamo') {
      let montoC = undefined;
      if (acc.loanId) { const lD = loanById(acc.loanId); if (lD) { const sD = PFFin.loanSummary(lD, todayISO()); montoC = sD.nextRow ? round2(sD.nextRow.cuota) : round2(sD.cuotaInicial || 0); } }
      openTransferSheet({ kind: 'loanpay', toId: acc.id, amount: montoC, apply: 'cuota' });
    }
    else openTransferSheet({ kind: 'transfer', toId: acc.id });
    return;
  }
  if (act === 'skip') { markDueDone(ref, 'skip', fechaElegida); return; }
  // act === 'reg'
  const p = String(ref).split('|');
  if (p[0] === 'rec') { markDueDone(ref, 'reg', fechaElegida); return; }
  const dest = p[0] === 'loan' ? accForLoan(p[1]) : accById(p[1]);
  if (!dest) { toast('No encontré la cuenta de ese pago'); return; }
  const fromId = v('dueFrom') || defaultPayFromId();
  const rawAmt = v('dueAmount');
  const amt = rawAmt ? PFParsers.parseAmount(rawAmt) : (it_amountForRef(ref) || 0);
  const kind = dest.type === 'credito' ? 'ccpay' : (dest.type === 'deuda' ? 'debtpay' : 'loanpay');
  const rec = createTransferProgrammatic({ kind: kind, fromId: fromId, toId: dest.id, amount: amt, date: fechaElegida, note: 'Pago ' + (dest.name || '') });
  if (!rec) { toast('No se pudo registrar: revisa el monto y la cuenta de origen'); return; }
  S.settings.paidSkip = S.settings.paidSkip || {};
  S.settings.paidSkip[ref] = fechaElegida;
  saveState(); closeSheet();
  UI.month = monthKey(fechaElegida);
  render();
  toast('Pago registrado · ' + money(rec.amount, 2, rec.cur) + ' · ' + fmtDay(fechaElegida));
}
function it_amountForRef(ref) {
  const local = dueItems(400).find(x => x.ref === ref);
  return local ? local.amount : 0;
}

/* marcar un pago próximo como realizado: 'reg' lo registra; 'skip' solo lo quita hasta la próxima fecha */
function markDueDone(ref, mode, fechaISO) {
  try { return markDueDoneDo(ref, mode, fechaISO); }
  catch (e) { try { closeSheet(); } catch (e2) { } toast('No se pudo registrar: ' + (e && e.message ? e.message : e)); }
}
function markDueDoneDo(ref, mode, fechaISO) {
  if (!ref) return;
  const p = String(ref).split('|');
  if (p[0] === 'rec') {
    const r = (S.recurring || []).find(x => x.id === p[1]);
    if (!r) return;
    if (recEnded(r)) { toast('Ese fijo ya terminó'); return; }
    if (mode === 'skip') {
      r.next = addPeriodISO(r.next, r.every, r.unit);
      r.done = (Number(r.done) || 0) + 1;
      saveState(); render(); closeSheet();
      toast('«' + r.name + '» quitado de la lista (sin registrar nada)');
      return;
    }
    const fReg = fechaISO || r.next;
    const hecho = createRecurringExpense(r, fReg);
    if (!hecho) { toast('No hay nada que registrar (saldo 0 o préstamo al día)'); return; }
    r.next = recNextAfter(r);
    r.done = (Number(r.done) || 0) + 1;
    UI.month = monthKey(fReg);
    UI.view = (r.kind === 'transfer') ? 'transferencias' : 'gastos';
    saveState(); render(); closeSheet();
    const tA = r.kind === 'transfer' ? accById(r.toId) : null;
    toast((r.kind === 'ingreso' ? 'Ingreso' : (r.kind === 'transfer' ? ((tA && tA.type === 'prestamo') ? 'Pago de préstamo' : 'Pago de tarjeta') : 'Gasto')) + ' «' + r.name + '» registrado · ' + money(hecho.amount, 2, hecho.currency || baseCur()) + ' · ' + fmtDay(fReg, true));
    return;
  }
  if (p[0] === 'loan') {
    const l = loanById(p[1]);
    if (!l) return;
    if (mode === 'skip') {
      S.settings.paidSkip = S.settings.paidSkip || {};
      S.settings.paidSkip[ref] = todayISO();
      saveState(); render(); closeSheet();
      toast('Quitado de la lista hasta la próxima fecha');
      return;
    }
    const s = PFFin.loanSummary(l, todayISO());
    const total = (s.rows || []).length || 9999;
    l.paidCount = Math.min((s.paidCount || 0) + 1, total); l.paidTs = Date.now();
    saveState(); render(); closeSheet();
    toast('Cuota de «' + (l.name || 'préstamo') + '» marcada como pagada');
    return;
  }
  if (p[0] === 'skip' && p[1]) {
    S.settings.paidSkip = S.settings.paidSkip || {};
    S.settings.paidSkip[ref] = todayISO();
    saveState(); render(); closeSheet();
    const accS = accById(p[1]);
    let msg = 'Quitado de la lista hasta la próxima fecha';
    if (accS && accS.dueDay && p[2]) {
      let dtS = nextDueDate(accS.dueDay, isoAddDays(p[2], 1));
      let vv = 0;
      while (dueIsSkipped('skip|' + accS.id + '|' + dtS) && vv < 24) { dtS = nextDueDate(accS.dueDay, isoAddDays(dtS, 1)); vv++; }
      msg = 'Pagado este vencimiento: el próximo queda para el ' + fmtDay(dtS, true);
    }
    toast(msg);
  }
}
function undoDueDone(ref) {
  if (!ref || !S.settings.paidSkip) return;
  delete S.settings.paidSkip[ref];
  saveState(); render();
  toast('Volvió a la lista de próximos pagos');
}

/* aviso de corte de tarjeta de crédito (2 días antes o el mismo día), una vez por corte */
function showCardCutBanner(a, info) {
  const box = document.getElementById('apBanner');
  if (!box) return;
  const estTxt = Object.keys(info.est).filter(c => Number(info.est[c]) !== 0).map(c => money(info.est[c], 2, c)).join(' · ') || money(0, 2);
  const spentTxt = Object.keys(info.spent).filter(c => Number(info.spent[c]) !== 0).map(c => money(info.spent[c], 2, c)).join(' · ') || 'sin gastos en el período';
  const when = info.daysToCut === 0 ? 'corta hoy' : ('corta en ' + info.daysToCut + ' día' + (info.daysToCut === 1 ? '' : 's'));
  box.innerHTML = '<div class="apb">' +
    '<div class="apb-head"><b>💳 ' + esc(a.name) + ' · ' + when + '</b><button class="x" data-act="apDismiss" aria-label="Cerrar">✕</button></div>' +
    '<div class="apb-amt">' + esc(estTxt) + '</div>' +
    '<div class="rsub">Estimado al corte del ' + esc(fmtDay(info.nextCut, true)) + ' · consumo del período: ' + esc(spentTxt) + (info.dueDate ? ' · vence ' + esc(fmtDay(info.dueDate, true)) : '') + '</div>' +
    '<div class="btn-row" style="margin-top:10px"><button class="btn primary sm" data-act="cardCutPay" data-id="' + a.id + '">Pagar tarjeta</button><button class="btn sm" data-act="apDismiss">Entendido</button></div>' +
    '</div>';
  box.classList.add('show');
  try { positionToast(); } catch (e) { }
  if (typeof phoneNotify === 'function') phoneNotify('💳 ' + a.name + ' · ' + when, estTxt + ' al corte del ' + fmtDay(info.nextCut, true));
}
function cardCutNotifyOnOpen() {
  const today = todayISO();
  S.settings.cardCutNotified = S.settings.cardCutNotified || {};
  const notify = S.settings.cardCutNotified;
  const cards = S.accounts.filter(a => a.type === 'credito' && a.cutDay);
  for (let i = 0; i < cards.length; i++) {
    const a = cards[i];
    const info = cardCutInfo(a, today);
    if (!info) continue;
    if (info.daysToCut < 0 || info.daysToCut > 2) continue;
    const key = a.id + '|' + info.nextCut;
    if (notify[key]) continue;
    notify[key] = true;
    saveState();
    showCardCutBanner(a, info);
    return;
  }
}

/* resumen de próximos pagos para mandar por correo o WhatsApp */
function dueSummaryText(days) {
  const items = dueItems(days || 15);
  if (!items.length) return '';
  return 'Próximos pagos:\n' + items.map(it => '• ' + fmtDay(it.date, true) + ' — ' + it.title + (it.amount ? ': ' + money(it.amount, 0) : '')).join('\n') + '\nPresupuesto Familiar.';
}
function dueMail() {
  const t = dueSummaryText(15);
  if (!t) { toast('No hay pagos próximos'); return; }
  location.href = 'mailto:?subject=' + encodeURIComponent('Próximos pagos · Presupuesto Familiar') + '&body=' + encodeURIComponent(t);
}
function dueWa() {
  const t = dueSummaryText(15);
  if (!t) { toast('No hay pagos próximos'); return; }
  window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank');
}

/* tarjeta de Inicio con los pagos más cercanos */
function upcomingCard() {
  if (S.settings.reminders === false) return '';
  const ahead = Number(S.settings.remindDays) > 0 ? Number(S.settings.remindDays) : 5;
  const items = dueItems(ahead);
  if (!items.length) return '';
  let html = '<div class="section-title"><h2>Próximos pagos</h2><button class="link-btn" data-act="go" data-view="vencimientos">Ver todos</button></div><div class="rows">';
  items.slice(0, 4).forEach(it => {
    const late = it.days < 0;
    const when = dueLabel(it.days);
    html += '<div class="row"><span class="ricon">' + it.icon + '</span>' +
      '<span class="rmain"><span class="rtitle">' + esc(it.title) + '</span><span class="rsub"' + (late ? ' style="color:var(--danger);font-weight:600"' : '') + '>' + esc(when + ' · ' + fmtDay(it.date)) + '</span></span>' +
      '<span class="ramt">' + (it.amount ? money(it.amount, 0) : '') + '</span>' +
      '<button class="icon-btn" data-act="dueAsk" data-ref="' + esc(it.ref || '') + '" aria-label="Marcar como realizado" title="Ya lo pagué">✓</button></div>';
  });
  html += '</div>';
  return html;
}

function viewVencimientos() {
  const on = S.settings.reminders !== false;
  const ahead = Number(S.settings.remindDays) > 0 ? Number(S.settings.remindDays) : 5;
  const items = dueItems(60);
  let html = vhead('Vencimientos', { back: true, right: '' });
  html += '<div class="vbody">';
  html += '<div class="card"><label class="check"><input type="checkbox" data-fk="reminders"' + (on ? ' checked' : '') + '><span><b>Recordarme los vencimientos</b> al abrir la app</span></label>' +
    '<div class="row2" style="margin-top:8px"><div><div class="flabel">Avisarme con cuántos días</div><input class="input" data-fk="remindDays" type="number" inputmode="numeric" min="1" max="60" value="' + esc(String(ahead)) + '"></div><div></div></div>' +
    '<div class="hint">Se revisan las fechas de pago de tus tarjetas (vencimiento del pago), los préstamos, las deudas personales con fecha y los gastos fijos con «recordármelo». La app no puede mandar avisos con la app cerrada; para eso descarga el calendario.</div></div>';
  html += '<div class="btn-row" style="margin-top:8px"><button class="btn sm" data-act="notifyPerm">🔔 Activar notificaciones del teléfono</button>' +
    '<button class="btn sm" data-act="dueMail">✉️ Enviar por correo</button>' +
    '<button class="btn sm" data-act="dueWa">🟢 Enviar por WhatsApp</button></div>';
  html += '<div class="hint">El correo y WhatsApp se abren con el mensaje listo para enviar (la app no manda mensajes sola). Si activas las notificaciones del teléfono, además del aviso dentro de la app te llega una notificación.</div>';

  if (!items.length) {
    html += '<div class="card" style="margin-top:12px"><div class="empty"><div class="e-ico">📅</div>' +
      '<p>No hay pagos próximos en los próximos 60 días.</p>' +
      '<p class="small" style="margin-top:-4px">Para que aparezcan, pon el «vencimiento del pago» en tus tarjetas, la «fecha de pago» en préstamos y la fecha en las deudas personales.</p>' +
      '<button class="btn sm" data-act="go" data-view="cuentas">Ir a Cuentas</button></div></div>';
  } else {
    html += '<div class="rows" style="margin-top:12px">' + items.map(it => {
      const late = it.days < 0;
      return '<div class="row wrap"><span class="ricon">' + it.icon + '</span>' +
        '<span class="rmain"><span class="rtitle">' + esc(it.title) + '</span>' +
        '<span class="rsub"' + (late ? ' style="color:var(--danger);font-weight:600"' : '') + '>' + esc(fmtDay(it.date, true) + ' · ' + dueLabel(it.days) + (it.sub ? ' · ' + it.sub : '')) + '</span></span>' +
        '<span class="ramt">' + (it.amount ? money(it.amount, 0) : '') + '</span>' +
        '<button class="icon-btn" data-act="dueAsk" data-ref="' + esc(it.ref || '') + '" aria-label="Marcar como realizado" title="Ya lo pagué">✓</button></div>';
    }).join('') + '</div>';
    html += '<p class="small" style="margin:8px 2px 0">Toca <b>✓</b> en un pago que ya hiciste: se abre la hoja para <b>registrarlo</b> (con fecha, cuenta de origen y monto ya puestos) y se resta de tu cuenta y baja la deuda. Si no lo has pagado todavía, simplemente no toques ✓.</p>';
    const skips = Object.keys(S.settings.paidSkip || {});
    if (skips.length) {
      html += '<div class="section-title" style="margin-top:16px"><h2>Ya atendidos (ocultos hasta su próxima fecha)</h2><span class="small">' + skips.length + '</span></div><div class="rows">' +
        skips.slice(-10).reverse().map(k => {
          const pp = String(k).split('|');
          const acc = pp[1] ? accById(pp[1]) : null;
          const ln = pp[0] === 'loan' ? (typeof loanById === 'function' ? loanById(pp[1]) : null) : null;
          return '<div class="row"><span class="ricon">✓</span><span class="rmain"><span class="rtitle">' + esc(acc ? acc.name : (ln ? (ln.name || 'Préstamo') : 'Pago')) + '</span><span class="rsub">' + esc('para el ' + fmtDay(pp[2], true) + ' · marcado ' + fmtDay(S.settings.paidSkip[k], true)) + '</span></span>' +
            '<button class="btn sm" data-act="dueUndo" data-ref="' + esc(k) + '">Deshacer</button></div>';
        }).join('') + '</div>';
    }
    html += '<div class="btn-row" style="margin-top:12px"><button class="btn primary block" data-act="icsDue">📅 Añadir al Calendario (.ics)</button></div>';
    html += '<p class="small" style="margin:10px 2px 0">Descarga un archivo con los vencimientos y una alerta 2 días antes y el mismo día; al abrirlo, el Calendario del iPhone te ofrece agregarlos.</p>';
  }
  html += '</div>';
  return html;
}

let _budgetNoticeShown = null;
function showBudgetBanner(st) {
  const box = document.getElementById('apBanner');
  if (!box) return;
  const full = st.ratio >= 1;
  const pctTxt = Math.round(st.ratio * 100) + '%';
  const left = round2(st.spent - st.budget);
  box.innerHTML = '<div class="apb">' +
    '<div class="apb-head"><b>' + (full ? '🔴 Presupuesto excedido' : '⚠️ Presupuesto al ' + pctTxt) + '</b><button class="x" data-act="apDismiss" aria-label="Cerrar">✕</button></div>' +
    '<div class="apb-amt">' + money(st.spent, 0) + ' <span class="small" style="font-weight:600">de ' + money(st.budget, 0) + '</span></div>' +
    '<div class="rtitle" style="white-space:normal">' + st.cat.emoji + ' ' + esc(st.cat.name) + '</div>' +
    '<div class="rsub">' + (full ? 'Excedido por ' + money(left, 0) + ' · ' + pctTxt + ' usado' : 'Te quedan ' + money(st.budget - st.spent, 0) + ' · ' + pctTxt + ' usado') + '</div>' +
    '<div class="btn-row" style="margin-top:10px"><button class="btn sm" data-act="budgetGo">Ver categorías</button><button class="btn sm" data-act="apDismiss">Entendido</button></div>' +
    '</div>';
  box.classList.add('show');
  try { positionToast(); } catch (e) { }
}
function budgetGo() {
  apDismiss();
  go('categorias');
}
function markBudgetNotified(st) {
  const level = st.ratio >= 1 ? 100 : 80;
  S.settings.budgetNotified = S.settings.budgetNotified || {};
  const key = st.cat.id + '|' + st.ym;
  if ((Number(S.settings.budgetNotified[key]) || 0) < level) { S.settings.budgetNotified[key] = level; saveState(); }
}
/* al abrir la app: avisar una sola vez por categoría y mes si llegó al 80% o al 100% */
function budgetNotifyOnOpen() {
  const k = monthKey(todayISO());
  const list = budgetAlerts(k);
  if (!list.length) return;
  S.settings.budgetNotified = S.settings.budgetNotified || {};
  let show = null;
  list.forEach(x => {
    const level = x.ratio >= 1 ? 100 : 80;
    const key = x.cat.id + '|' + k;
    const prev = Number(S.settings.budgetNotified[key]) || 0;
    if (level > prev) { S.settings.budgetNotified[key] = level; if (!show) show = x; }
  });
  if (!show) return;
  saveState();
  showBudgetBanner(show);
}

/* tarjeta de Inicio: categorías al 80% o excedidas */
function budgetAlertsCard() {
  const list = budgetAlerts();
  if (!list.length) return '';
  let html = '<div class="section-title"><h2>Avisos de presupuesto</h2><button class="link-btn" data-act="go" data-view="categorias">Ver</button></div><div class="rows">';
  list.slice(0, 3).forEach(x => {
    const full = x.ratio >= 1;
    html += '<div class="row"><span class="ricon">' + (full ? '🔴' : '⚠️') + '</span>' +
      '<span class="rmain"><span class="rtitle">' + esc(x.cat.emoji + ' ' + x.cat.name) + '</span>' +
      '<span class="rsub"' + (full ? ' style="color:var(--danger);font-weight:600"' : '') + '>' + Math.round(x.ratio * 100) + '% usado · ' + money(x.spent, 0) + ' de ' + money(x.budget, 0) + (full ? ' · excedida' : '') + '</span>' +
      '<span class="bar dark' + (full ? ' over' : '') + '" style="margin-top:6px"><i style="width:' + Math.min(100, x.ratio * 100).toFixed(1) + '%"></i></span></span>' +
      '<span class="ramt">' + Math.round(x.ratio * 100) + '%</span></div>';
  });
  if (list.length > 3) html += '<div class="row"><span class="ricon">…</span><span class="rmain"><span class="rsub">Y ' + (list.length - 3) + ' categoría' + (list.length - 3 === 1 ? '' : 's') + ' más al 80% o más</span></span></div>';
  html += '</div>';
  return html;
}

/* ============================================================
   5. PRESUPUESTO POR CATEGORÍA: avisos al 80% y al 100%
   ============================================================ */
function budgetStatusForCat(catId, ym) {
  const cat = catById(catId);
  if (!cat) return null;
  const b = Number(cat.budget) || 0;
  const k = ym || monthKey(todayISO());
  const spent = round2(S.expenses.filter(e => (e.date || '').slice(0, 7) === k && e.catId === catId).reduce((a, e) => a + amtBase(e), 0));
  return { cat: cat, ym: k, budget: b, spent: spent, ratio: b > 0 ? spent / b : 0, over: b > 0 && spent > b };
}
function budgetAlerts(ym) {
  const k = ym || monthKey(todayISO());
  return S.categories.map(c => budgetStatusForCat(c.id, k))
    .filter(x => x && x.budget > 0 && x.ratio >= 0.8)
    .sort((a, b) => b.ratio - a.ratio);
}
/* antes de guardar: ¿la categoría ya está al 100% o este gasto la pasa del tope? */
function budgetWarningFor(data, excludeId) {
  if (!data || !data.catId) return null;
  const cat = catById(data.catId);
  const b = Number(cat && cat.budget) || 0;
  if (!(b > 0)) return null;
  const ym = String(data.date || todayISO()).slice(0, 7);
  const prev = round2(S.expenses.filter(e => e.id !== excludeId && (e.date || '').slice(0, 7) === ym && e.catId === data.catId).reduce((a, e) => a + amtBase(e), 0));
  const adding = Number(data.amountBase) || Number(data.amount) || 0;
  const next = round2(prev + adding);
  const alreadyFull = prev >= b;
  if (!alreadyFull && next <= b) return null;
  return { cat: cat, ym: ym, budget: b, prev: prev, next: next, alreadyFull: alreadyFull, ratioPrev: prev / b, ratioNext: next / b };
}

function icsEsc(s) { return String(s === null || s === undefined ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
function icsDay(iso) { return String(iso).replace(/-/g, ''); }
function exportDueIcs() {
  const items = dueItems(120);
  if (!items.length) { toast('No hay pagos próximos para el calendario'); return; }
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Presupuesto Familiar//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  items.forEach((it, i) => {
    const amt = it.amount ? ' — ' + money(it.amount, 0) : '';
    L.push('BEGIN:VEVENT');
    L.push('UID:pf-' + it.kind + '-' + i + '@presupuesto-familiar');
    L.push('DTSTAMP:' + stamp);
    L.push('DTSTART;VALUE=DATE:' + icsDay(it.date));
    L.push('DTEND;VALUE=DATE:' + icsDay(isoAddDays(it.date, 1)));
    L.push('SUMMARY:' + icsEsc('💸 ' + it.title + amt));
    if (it.sub) L.push('DESCRIPTION:' + icsEsc(it.sub));
    L.push('BEGIN:VALARM', 'TRIGGER:-P2D', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(it.title), 'END:VALARM');
    L.push('BEGIN:VALARM', 'TRIGGER:PT0S', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(it.title), 'END:VALARM');
    L.push('END:VEVENT');
  });
  L.push('END:VCALENDAR');
  downloadFile('vencimientos-presupuesto.ics', L.join('\r\n'), 'text/calendar;charset=utf-8');
  toast('Calendario descargado: ábrelo para agregar los avisos');
}
