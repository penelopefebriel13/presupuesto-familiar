/* Presupuesto Familiar — préstamos y tabla de amortización */
'use strict';

let LOANCTX = { formId: null, rowLoanId: null, rowN: null };

function loanOverridesCount(l) { return l.overrides ? Object.keys(l.overrides).length : 0; }

/* ---------- formulario ---------- */
function openLoanForm(id) {
  const l = id ? loanById(id) : null;
  LOANCTX.formId = l ? l.id : null;
  const d = l || { name: '', principal: '', annualRate: '', months: '', startDate: PFFin.addMonthsISO(todayISO(), 1), method: 'frances', insurance: '', payment: null };
  let html = sheetHead(l ? 'Editar préstamo' : 'Nuevo préstamo', l ? 'Cambiar monto o tasa reinicia los cálculos base; las ediciones por cuota se conservan.' : '');
  html += '<div class="field"><label>Nombre</label><input class="input" data-fk="name" type="text" value="' + esc(d.name) + '" placeholder="Ej.: Hipoteca BHD"></div>';
  html += '<div class="field"><label>Monto prestado (' + esc(curSymbol()) + ')</label><input class="input" data-fk="principal" type="text" inputmode="decimal" value="' + esc(amtStr(d.principal)) + '" placeholder="500,000"></div>';
  html += '<div class="row2"><div><div class="flabel">Tasa anual (%)</div><input class="input" data-fk="rate" type="text" inputmode="decimal" value="' + esc(d.annualRate === '' ? '' : String(d.annualRate)) + '" placeholder="18"></div>' +
    '<div><div class="flabel">Plazo (meses)</div><input class="input" data-fk="months" type="number" inputmode="numeric" min="1" max="600" value="' + esc(d.months) + '" placeholder="60"></div></div>';
  html += '<div class="row2"><div><div class="flabel">Fecha del primer pago</div><input class="input" data-fk="startDate" type="date" value="' + esc(d.startDate) + '"></div>' +
    '<div><div class="flabel">Seguro mensual (opcional)</div><input class="input" data-fk="insurance" type="text" inputmode="decimal" value="' + esc(amtStr(d.insurance)) + '" placeholder="0"></div></div>';
  html += '<div class="field"><label>Cuota mensual que te cobran (opcional)</label><input class="input" data-fk="payment" type="text" inputmode="decimal" value="' + esc(amtStr(d.payment)) + '" placeholder="Déjala vacía y la app la calcula">' +
    '<div class="hint">Si escribes la cuota que aparece en tu contrato o estado de cuenta, la tabla usa <b>esa</b> cuota y ajusta cuántas cuotas faltan. Si la dejas vacía, se calcula con el monto, la tasa y el plazo.</div></div>';
  html += '<div class="field"><span class="flabel">Forma de pago</span><div class="seg" data-group="method">' +
    '<button type="button" class="' + (d.method !== 'aleman' ? 'on' : '') + '" data-act="chip" data-group="method" data-val="frances">Cuota fija</button>' +
    '<button type="button" class="' + (d.method === 'aleman' ? 'on' : '') + '" data-act="chip" data-group="method" data-val="aleman">Capital fijo</button></div>' +
    '<div class="hint">Cuota fija (francés): la cuota es igual todos los meses. Capital fijo (alemán): pagas el mismo capital cada mes y el interés baja.</div></div>';
  html += '<div id="loanPreview" class="help">Escribe monto, tasa y plazo para ver la cuota.</div>';
  html += '<div class="btn-row sheet-foot">' + (l ? '<button class="btn danger" data-act="deleteLoan" data-id="' + l.id + '">Eliminar</button>' : '') +
    '<button class="btn primary" data-act="saveLoan">' + (l ? 'Guardar cambios' : 'Crear préstamo') + '</button></div>';
  openSheet(html);
  updateLoanPreview();
}

function readLoanForm() {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return null;
  const methodEl = sh.querySelector('.seg .on[data-group="method"]');
  return {
    name: sh.querySelector('[data-fk="name"]').value.trim(),
    principal: PFParsers.parseAmount(sh.querySelector('[data-fk="principal"]').value),
    annualRate: sh.querySelector('[data-fk="rate"]').value.trim() === '' ? null : num(sh.querySelector('[data-fk="rate"]').value),
    months: sh.querySelector('[data-fk="months"]').value === '' ? null : Math.round(num(sh.querySelector('[data-fk="months"]').value)),
    startDate: sh.querySelector('[data-fk="startDate"]').value || todayISO(),
    insurance: sh.querySelector('[data-fk="insurance"]').value.trim() === '' ? 0 : PFParsers.parseAmount(sh.querySelector('[data-fk="insurance"]').value),
    payment: (function () { const el = sh.querySelector('[data-fk="payment"]'); if (!el || el.value.trim() === '') return null; const v = PFParsers.parseAmount(el.value); return v && v > 0 ? v : null; })(),
    method: methodEl ? methodEl.getAttribute('data-val') : 'frances'
  };
}

function updateLoanPreview() {
  const box = document.getElementById('loanPreview');
  if (!box) return;
  const d = readLoanForm();
  if (!d || !(d.principal > 0) || !(d.months > 0) || d.annualRate === null || isNaN(d.annualRate)) {
    box.textContent = 'Escribe monto, tasa y plazo para ver la cuota.';
    return;
  }
  const l = Object.assign({ overrides: {} }, d);
  const s = PFFin.schedule(l);
  const last = s.rows[s.rows.length - 1];
  box.innerHTML = '<div class="kv"><dt>' + (d.payment > 0 ? 'Cuota pactada' : 'Cuota mensual') + '</dt><dd class="big">' + money(s.rows[0].cuota) + '</dd>' +
    (d.payment > 0 ? '<dt>Cuota calculada con monto y plazo</dt><dd>' + money(PFFin.annuity(d.principal, d.annualRate || 0, d.months)) + '</dd>' : '') +
    '<dt>Total de intereses</dt><dd>' + money(s.totals.interest) + '</dd>' +
    '<dt>Total pagado</dt><dd>' + money(s.totals.paid) + '</dd>' +
    '<dt>Última cuota</dt><dd>' + (last ? fmtDay(last.date, true) : '—') + ' · ' + s.rows.length + ' cuotas' + (d.payment > 0 && s.rows.length !== d.months ? ' (plazo ajustado)' : '') + '</dd></div>';
}

function saveLoanFromForm() {
  const d = readLoanForm();
  if (!d) return;
  if (!(d.principal > 0)) { toast('Escribe el monto del préstamo'); return; }
  if (!(d.months >= 1)) { toast('Escribe el plazo en meses'); return; }
  if (d.annualRate === null || isNaN(d.annualRate) || d.annualRate < 0) { toast('Escribe la tasa anual (puede ser 0)'); return; }
  if (LOANCTX.formId) {
    const l = loanById(LOANCTX.formId);
    if (l) { Object.assign(l, d); if (S.accounts.some(a => a.loanId === l.id)) linkAccountToLoan(l); }
    saveState(); closeSheet(); render(); toast('Préstamo actualizado');
  } else {
    const loan = Object.assign({ id: uid(), overrides: {}, createdAt: Date.now() }, d, { name: d.name || 'Préstamo' });
    S.loans.push(loan);
    linkAccountToLoan(loan); // el préstamo también queda como cuenta en el patrimonio
    saveState(); closeSheet();
    UI.loanId = loan.id;
    go('prestamo');
    toast('Préstamo creado y agregado a tus cuentas');
  }
}

function deleteLoan(id) {
  const l = loanById(id);
  if (!l) return;
  if (!confirm('¿Eliminar «' + (l.name || 'Préstamo') + '» y su tabla de amortización?')) return;
  markTomb(id); S.loans = S.loans.filter(x => x.id !== id);
  removeLoanAccount(id);
  saveState(); closeSheet();
  UI.loanId = null;
  go('cuentas');
  toast('Préstamo eliminado');
}

/* ---------- detalle ---------- */
function clearLoanSaldoReal(id) {
  const l = loanById(id);
  if (!l) return;
  delete l.saldoReal; delete l.saldoFecha; delete l.balanceOverride;
  saveState();
  render();
  toast('Saldo calculado por la tabla');
}
function applyLoanSaldoReal(id) {
  const l = loanById(id);
  if (!l) return;
  const aEl = document.querySelector('[data-fk="loanSaldoReal"]');
  const dEl = document.querySelector('[data-fk="loanSaldoFecha"]');
  const amt = PFParsers.parseAmount(aEl ? aEl.value : '');
  if (amt === null || isNaN(amt) || amt < 0) { toast('Escribe el saldo que debo hoy'); return; }
  const s = PFFin.loanSummary(l, todayISO());
  l.saldoReal = round2(amt);
  l.saldoFecha = (dEl && dEl.value) || todayISO();
  l.balanceOverride = { after: s.paidCount, amount: l.saldoReal };
  const acc = accForLoan(l.id);
  if (acc) acc.balance = l.saldoReal;      // el patrimonio en Cuentas también lo refleja
  saveState();
  render();
  toast('Saldo actualizado: ' + money(l.saldoReal));
}
function openLoan(id) {
  UI.loanId = id;
  go('prestamo');
}

/* cuántas cuotas están cubiertas por los pagos registrados a este préstamo */
function loanPaymentCount(l, acc) {
  return (S.transfers || []).filter(t => {
    if (!t) return false;
    if (t.loanApply === 'capital') return false;
    if (!(t.kind === 'loanpay' || t.kind === 'prestamo')) return false;
    return t.loanId === l.id || (acc && t.toId === acc.id);
  }).length;
}
/* la cuota se marca sola: si hay pagos registrados al préstamo, se marcan las cuotas correspondientes */
function reconcileLoanPaid() {
  let changed = false;
  (S.loans || []).forEach(l => {
    const acc = accForLoan(l.id);
    const nP = loanPaymentCount(l, acc);
    if (!nP) return;
    const sum = PFFin.loanSummary(l, todayISO());
    if (nP > sum.paidCount) {
      l.paidCount = Math.min(nP, (sum.rows || []).length || nP);
      l.paidTs = Date.now();
      changed = true;
    }
    (S.transfers || []).forEach(t => {
      if (t && (t.loanId === l.id || (acc && t.toId === acc.id)) && (t.kind === 'loanpay' || t.kind === 'prestamo') && t.loanApply !== 'capital' && !t.loanPaid) {
        t.loanPaid = true; t.loanId = l.id; t.loanApply = 'cuota'; changed = true;
      }
    });
  });
  if (changed && !window.__applying && !window.__pfNoTouch) { try { saveState(); } catch (e) { } }
  return changed;
}

function viewPrestamo() {
  try { reconcileLoanPaid(); } catch (e) { }
  const l = loanById(UI.loanId);
  if (!l) return vhead('Préstamo', { back: true }) + '<div class="vbody"><div class="card">No se encontró el préstamo.</div></div>';
  const today = todayISO();
  const s = PFFin.loanSummary(l, today);
  const next = s.nextRow;
  const edits = loanOverridesCount(l);
  const paidRatio = s.rows.length ? s.paidCount / s.rows.length : 0;

  let html = vhead(l.name || 'Préstamo', {
    back: true,
    sub: (Number(l.principal) ? money(Number(l.principal), 0) : '') + ' · ' + (Number(l.annualRate) || 0) + '% anual · ' + (Number(l.payment) > 0 ? s.rows.length + ' cuotas' : l.months + ' meses'),
    right: '<button class="icon-btn" data-act="openLoanForm" data-id="' + l.id + '" aria-label="Editar préstamo">✎</button>'
  });
  html += '<div class="vbody">';

  // resumen
  html += '<section class="card">' +
    '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">' +
    '<div><div class="small">Saldo actual</div><div style="font-size:32px;font-weight:800;letter-spacing:-.03em">' + money(s.saldo) + '</div></div>' +
    '<span class="badge ' + (s.saldo <= 0 ? 'ok' : '') + '">' + (s.saldo <= 0 ? 'Pagado' : 'Cuota ' + s.paidCount + ' de ' + s.rows.length) + '</span></div>' +
    '<div class="bar dark" style="margin-top:10px"><i style="width:' + Math.min(100, paidRatio * 100).toFixed(1) + '%"></i></div>' +
    '<div class="small" style="margin-top:6px">' + s.paidCount + ' cuota' + (s.paidCount === 1 ? '' : 's') + ' pagada' + (s.paidCount === 1 ? '' : 's') + ' · ' + money((Number(l.principal) || 0) - s.saldo, 0) + ' de capital amortizado</div>' +
    '<div class="split"></div>' +
    '<dl class="kv">' +
    '<dt>' + (next ? 'Próxima cuota' : 'Cuota mensual') + '</dt><dd class="big">' + money(next ? next.cuota : s.cuotaInicial) + (next && next.date ? '<br><span class="small" style="font-weight:500">' + fmtDay(next.date, true) + '</span>' : '') + '</dd>' +
    '<dt>Tasa anual</dt><dd>' + (Number(l.annualRate) || 0).toFixed(2) + '% <span class="small" style="font-weight:500">(' + ((Number(l.annualRate) || 0) / 12).toFixed(2) + '% mensual)</span></dd>' +
    '<dt>Forma de pago</dt><dd>' + (l.method === 'aleman' ? 'Capital fijo' : 'Cuota fija') + (Number(l.payment) > 0 ? ' <span class="small" style="font-weight:500">(cuota pactada)</span>' : '') + '</dd>' +
    (Number(l.insurance) > 0 ? '<dt>Seguro mensual</dt><dd>' + money(l.insurance) + '</dd>' : '') +
    '<dt>Total de intereses</dt><dd>' + money(s.totals.interest) + '</dd>' +
    '<dt>Total a pagar</dt><dd>' + money(s.totals.paid + 0) + '</dd>' +
    '<dt>Intereses ya pagados</dt><dd>' + money(s.interestPaid) + '</dd>' +
    '</dl>' +
    (edits ? '<div class="small" style="margin-top:10px">● ' + edits + ' cuota' + (edits === 1 ? '' : 's') + ' con edición manual (tasa, interés o abono extra).</div>' : '') +
    '</section>';

  // cuotas pagadas (stepper)
  html += '<div class="card tight" style="margin-top:12px;display:flex;align-items:center;justify-content:space-between;gap:10px">' +
    '<div><div class="rtitle">Cuotas ya pagadas</div><div class="small">Para calcular el saldo actual</div></div>' +
    '<div style="display:flex;align-items:center;gap:6px">' +
    '<button class="icon-btn" data-act="paidMinus" aria-label="Menos">−</button>' +
    '<b style="min-width:28px;text-align:center;font-size:17px">' + s.paidCount + '</b>' +
    '<button class="icon-btn" data-act="paidPlus" aria-label="Más">＋</button></div></div>';

  // saldo real que debo hoy (según el banco)
  html += '<div class="card" style="margin-top:12px;' + (l.saldoReal !== undefined && l.saldoReal !== null ? 'border-color:var(--accent)' : '') + '">' +
    '<b>Saldo que debo hoy (según el banco)</b>' +
    '<div class="small" style="margin-top:4px">Si el banco te da otro saldo, escríbelo aquí. Se toma como el saldo al día de hoy y la tabla recalcula las cuotas que faltan; las cuotas ya pagadas no cambian.</div>' +
    '<div class="row2" style="margin-top:8px">' +
    '<div class="field" style="margin:0"><label>Saldo pendiente</label><input class="input" inputmode="decimal" data-fk="loanSaldoReal" value="' + esc(String(l.saldoReal !== undefined && l.saldoReal !== null ? l.saldoReal : round2(s.saldo))) + '"></div>' +
    '<div class="field" style="margin:0"><label>Al día</label><input class="input" type="date" data-fk="loanSaldoFecha" value="' + esc(l.saldoFecha || today) + '"></div>' +
    '</div>' +
    '<div class="btn-row"><button class="btn primary sm" data-act="applySaldoReal" data-id="' + l.id + '">Usar este saldo</button>' +
    ((l.saldoReal !== undefined && l.saldoReal !== null) ? '<button class="btn sm" data-act="clearSaldoReal" data-id="' + l.id + '">Volver al calculado</button>' : '') + '</div>' +
    ((l.saldoReal !== undefined && l.saldoReal !== null) ? '<div class="small" style="margin-top:6px">Ahora usa el saldo real que pusiste (' + fmtDay(l.saldoFecha || today, true) + ').</div>' : '') +
    '</div>';

  const linkedAcc = accForLoan(l.id);
  if (linkedAcc) {
    html += '<div style="margin:6px 2px 0;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">' +
      '<button class="link-btn" data-act="openAcc" data-id="' + linkedAcc.id + '">Editar banco y fecha de pago</button>' +
      '<button class="link-btn" data-act="openLoanForm" data-id="' + l.id + '">Editar tasa, plazo o cuota</button></div>';
  }

  if (s.warnings && s.warnings.length) {
    html += '<div class="card" style="margin-top:12px;background:var(--warn-soft);border-color:transparent;color:var(--warn)"><b>⚠ Cuota que no cubre los intereses</b><div class="small" style="color:inherit">Cuota' + (s.warnings.length > 1 ? 's' : '') + ' ' + s.warnings.map(w => w.row).join(', ') + ': el interés del mes supera la cuota, así que el saldo crece. Revisa la tasa o el interés de ' + (s.warnings.length > 1 ? 'esas cuotas' : 'esa cuota') + '.</div></div>';
  }

  // pagos registrados hacia este préstamo (para verlos y poder eliminarlos)
  const accPrest = accForLoan(l.id);
  html += '<div class="btn-row" style="margin-top:12px"><button class="btn primary block" data-act="payLoan" data-id="' + l.id + '">＋ Registrar un pago de este préstamo</button></div>';
  const pagosL = (S.transfers || []).filter(t => (accPrest && t.toId === accPrest.id) || t.loanId === l.id).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0)));
  if (pagosL.length) {
    html += '<div class="section-title"><h2>Pagos registrados</h2><span class="small">' + pagosL.length + '</span></div><div class="rows">';
    pagosL.slice(0, 12).forEach(t => {
      const fA = accById(t.fromId);
      const meta = (typeof TR_META !== 'undefined' && TR_META[t.kind]) || { i: '🏠', n: 'Pago' };
      html += '<button class="row" data-act="openTransferRow" data-id="' + t.id + '"><span class="ricon">' + meta.i + '</span>' +
        '<span class="rmain"><span class="rtitle">' + esc(fmtDay(t.date, true)) + ' · ' + esc(fA ? fA.name : '—') + '</span>' +
        '<span class="rsub">' + esc((t.note || meta.n) + (t.loanPaid ? ' · marcó una cuota pagada' : '')) + '</span></span>' +
        '<span class="ramt">' + money(t.amount, 2, t.cur) + '</span></button>';
    });
    html += '</div><p class="small" style="margin:6px 2px 0">Toca un pago para verlo o eliminarlo (si lo eliminas, el dinero vuelve a la cuenta y la cuota se desmarca).</p>';
  }

  // tabla
  const hasIns = Number(l.insurance) > 0;
  html += '<div class="section-title"><h2>Tabla de amortización</h2><span class="small">Toca una cuota para editarla</span></div>';
  html += '<div class="card" style="padding:8px 10px 6px"><div class="tbl-wrap"><table class="amort"><thead><tr>' +
    '<th>#</th><th>Fecha</th><th>Tasa</th><th>Cuota</th><th>Interés</th><th>Capital</th><th>Saldo</th>' +
    '</tr></thead><tbody>';
  s.rows.forEach(r => {
    const edited = r.flags.rate || r.flags.interest || r.flags.extra;
    const cls = [r.n <= s.paidCount ? 'paid' : '', edited ? 'edited' : ''].join(' ').trim();
    html += '<tr class="' + cls + '" data-act="openLoanRow" data-id="' + l.id + '" data-n="' + r.n + '">' +
      '<td>' + r.n + '</td>' +
      '<td>' + esc(fmtDay(r.date, false)) + '</td>' +
      '<td>' + (Math.round(r.rate * 100) / 100) + '%</td>' +
      '<td>' + mShort(r.cuota) + (r.extra > 0 ? '<small>+' + mShort(r.extra) + '</small>' : '') + '</td>' +
      '<td>' + mShort(r.interest) + '</td>' +
      '<td>' + mShort(r.principal) + '</td>' +
      '<td><b>' + mShort(r.balance) + '</b></td></tr>';
  });
  html += '</tbody><tfoot><tr><td colspan="3">Total</td><td>' + mShort(s.totals.paid - s.totals.extra) + '</td><td>' + mShort(s.totals.interest) + '</td><td>' + mShort(s.totals.principal + s.totals.extra) + '</td><td>—</td></tr></tfoot></table></div>' +
    '<div class="small" style="padding:6px 2px 2px">Montos en ' + esc(curSymbol()) + (hasIns ? ' · la cuota incluye el seguro (' + mShort(l.insurance) + ')' : '') + '. Desliza la tabla si los montos son muy grandes.</div></div>';

  html += '<div class="legend"><span><i style="background:var(--accent)"></i>● cuota editada a mano</span><span>Filas en gris: ya pagadas</span></div>';
  html += '<p class="small" style="margin:12px 2px 0">Cambiar la tasa de una cuota recalcula las siguientes al mismo plazo. Cambiar el interés de un mes mantiene la cuota y ajusta cuánto va a capital. Un abono extra mantiene la cuota y acorta el plazo. Interés mensual = saldo × tasa anual ÷ 12.</p>';
  html += '</div>';
  return html;
}

/* ---------- editar una cuota ---------- */
function openLoanRowSheet(loanId, n) {
  const l = loanById(loanId);
  if (!l) return;
  n = Number(n);
  const ovAll = l.overrides || {};
  const cur = ovAll[n] || {};
  const without = Object.assign({}, ovAll);
  delete without[n];
  const baseRows = PFFin.schedule(Object.assign({}, l, { overrides: without })).rows;
  const base = baseRows[n - 1] || { rate: l.annualRate, interest: 0, cuota: 0, opening: 0, date: null, balance: 0 };
  const curRows = PFFin.schedule(l).rows;
  const rowCur = curRows[n - 1] || base;

  LOANCTX.rowLoanId = loanId; LOANCTX.rowN = n;
  let html = sheetHead('Cuota ' + n + ' · ' + fmtDay(rowCur.date, true), 'Saldo inicial ' + money(rowCur.opening) + ' · tasa ' + (Math.round(base.rate * 100) / 100) + '% anual');
  html += '<div class="field"><label>Tasa anual de este mes (%)</label><input class="input" data-fk="rate" type="text" inputmode="decimal" placeholder="' + (Math.round(base.rate * 100) / 100) + '" value="' + (cur.rate !== undefined && cur.rate !== null && cur.rate !== '' ? String(cur.rate) : '') + '">' +
    '<div class="seg" data-group="scope" style="margin-top:8px">' +
    '<button type="button" class="' + (cur.rateScope !== 'once' ? 'on' : '') + '" data-act="chip" data-group="scope" data-val="from">Aplicar desde esta cuota</button>' +
    '<button type="button" class="' + (cur.rateScope === 'once' ? 'on' : '') + '" data-act="chip" data-group="scope" data-val="once">Solo esta cuota</button></div>' +
    '<div class="hint">Déjala vacía para usar la tasa del préstamo. «Desde esta cuota» recalcula las siguientes al mismo plazo.</div></div>';

  html += '<div class="field"><label>Interés de este mes (' + esc(curSymbol()) + ')</label><input class="input" data-fk="interest" type="text" inputmode="decimal" placeholder="' + (Math.round(base.interest * 100) / 100) + '" value="' + (cur.interest !== undefined && cur.interest !== null && cur.interest !== '' ? String(cur.interest) : '') + '">' +
    '<div class="hint">Si el banco te cobró otro interés este mes, escríbelo aquí. La cuota no cambia; cambia cuánto baja el capital.</div></div>';

  html += '<div class="field"><label>Abono extra a capital (' + esc(curSymbol()) + ')</label><input class="input" data-fk="extra" type="text" inputmode="decimal" placeholder="0" value="' + (cur.extra ? String(cur.extra) : '') + '">' +
    '<div class="hint">Se suma a la cuota de este mes y va directo a capital: mantiene la cuota y acorta el plazo.</div></div>';

  html += '<div id="rowPreview" class="help"></div>';
  html += '<div class="btn-row sheet-foot">' +
    (ovAll[n] ? '<button class="btn danger" data-act="clearLoanRow">Quitar cambios</button>' : '') +
    '<button class="btn primary" data-act="saveLoanRow">Guardar cuota</button></div>';
  openSheet(html);
  updateRowPreview();
}

function readRowForm() {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return null;
  const rateRaw = sh.querySelector('[data-fk="rate"]').value.trim();
  const intRaw = sh.querySelector('[data-fk="interest"]').value.trim();
  const extraRaw = sh.querySelector('[data-fk="extra"]').value.trim();
  const scopeEl = sh.querySelector('.seg .on[data-group="scope"]');
  return {
    rate: rateRaw === '' ? null : num(rateRaw),
    rateScope: scopeEl ? scopeEl.getAttribute('data-val') : 'from',
    interest: intRaw === '' ? null : PFParsers.parseAmount(intRaw),
    extra: extraRaw === '' ? 0 : PFParsers.parseAmount(extraRaw)
  };
}

function candidateLoan(loanId) {
  const l = loanById(loanId);
  const f = readRowForm();
  const n = LOANCTX.rowN;
  const ov = Object.assign({}, l.overrides || {});
  const o = {};
  if (f.rate !== null && !isNaN(f.rate)) { o.rate = f.rate; o.rateScope = f.rateScope; }
  if (f.interest !== null && !isNaN(f.interest)) o.interest = f.interest;
  if (f.extra > 0) o.extra = f.extra;
  if (Object.keys(o).length) ov[n] = o; else delete ov[n];
  return { loan: Object.assign({}, l, { overrides: ov }), override: o, changed: Object.keys(o).length > 0 };
}

function updateRowPreview() {
  const box = document.getElementById('rowPreview');
  if (!box || !LOANCTX.rowLoanId) return;
  const l = loanById(LOANCTX.rowLoanId);
  if (!l) return;
  const cand = candidateLoan(l.id);
  const s = PFFin.schedule(cand.loan);
  const r = s.rows[LOANCTX.rowN - 1];
  if (!r) { box.textContent = ''; return; }
  const orig = PFFin.schedule(l);
  const dif = s.totals.interest - orig.totals.interest;
  box.innerHTML = '<div class="kv">' +
    '<dt>Cuota de esta fila</dt><dd>' + money(r.cuota) + '</dd>' +
    '<dt>Interés de esta fila</dt><dd>' + money(r.interest) + '</dd>' +
    '<dt>Capital que baja</dt><dd>' + money(r.principal + r.extra) + '</dd>' +
    '<dt>Saldo después</dt><dd>' + money(r.balance) + '</dd>' +
    '<dt>Total de intereses</dt><dd>' + money(s.totals.interest) + (Math.abs(dif) > 0.5 ? ' <span class="small" style="font-weight:500">(' + (dif > 0 ? '+' : '−') + money(Math.abs(dif), 0) + ')</span>' : '') + '</dd>' +
    '<dt>Termina en</dt><dd>' + s.rows.length + ' cuota' + (s.rows.length === 1 ? '' : 's') + (s.rows.length !== orig.rows.length ? ' <span class="small" style="font-weight:500">(antes ' + orig.rows.length + ')</span>' : '') + '</dd>' +
    '</div>';
}

function saveLoanRow() {
  const l = loanById(LOANCTX.rowLoanId);
  if (!l) return;
  const f = readRowForm();
  const n = LOANCTX.rowN;
  if (f.rate !== null && isNaN(f.rate)) { toast('La tasa no es un número válido'); return; }
  if (f.interest !== null && isNaN(f.interest)) { toast('El interés no es un número válido'); return; }
  if (f.extra !== null && isNaN(f.extra)) { toast('El abono extra no es un número válido'); return; }
  const ov = Object.assign({}, l.overrides || {});
  const o = {};
  if (f.rate !== null) { o.rate = f.rate; o.rateScope = f.rateScope; }
  if (f.interest !== null) o.interest = f.interest;
  if (f.extra > 0) o.extra = f.extra;
  // si la tasa "desde esta cuota" cambia, las ediciones de tasa posteriores dejan de aplicar
  if (o.rateScope === 'from') {
    Object.keys(ov).forEach(k => {
      if (Number(k) > n && ov[k] && (ov[k].rate !== undefined && ov[k].rate !== null)) { delete ov[k].rate; delete ov[k].rateScope; }
      if (Number(k) > n && ov[k] && !Object.keys(ov[k]).length) delete ov[k];
    });
  }
  if (Object.keys(o).length) ov[n] = o; else delete ov[n];
  l.overrides = ov;
  saveState();
  closeSheet();
  render();
  toast('Cuota ' + n + ' actualizada');
}

function clearLoanRow() {
  const l = loanById(LOANCTX.rowLoanId);
  if (!l) return;
  const ov = Object.assign({}, l.overrides || {});
  delete ov[LOANCTX.rowN];
  l.overrides = ov;
  saveState();
  closeSheet();
  render();
  toast('Cambios de la cuota ' + LOANCTX.rowN + ' eliminados');
}

function changePaid(delta) {
  const l = loanById(UI.loanId);
  if (!l) return;
  const s = PFFin.loanSummary(l, todayISO());
  const nv = Math.max(0, Math.min(s.rows.length, s.paidCount + delta));
  l.paidCount = nv;
  l.paidTs = Date.now();
  if (l.balanceOverride) l.balanceOverride.after = nv;   // el saldo real sigue siendo el de hoy
  saveState();
  render();
}
