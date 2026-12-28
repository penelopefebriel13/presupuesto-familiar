/* Presupuesto Familiar — cuentas, tarjetas de crédito, préstamos, inversiones y patrimonio */
'use strict';

const ACC_TYPES = [
  { v: 'efectivo', n: 'Efectivo', i: '💵' },
  { v: 'corriente', n: 'Corriente', i: '🏦' },
  { v: 'ahorro', n: 'Ahorro', i: '🐖' },
  { v: 'credito', n: 'Tarjeta de crédito', i: '💳' },
  { v: 'prestamo', n: 'Préstamo', i: '🏠' },
  { v: 'inversion', n: 'Inversión', i: '📈' }
];
const ACC_GROUPS = [
  { t: ['corriente', 'ahorro', 'debito'], n: 'Cuentas bancarias' },
  { t: ['credito'], n: 'Tarjetas de crédito' },
  { t: ['prestamo'], n: 'Préstamos' },
  { t: ['inversion'], n: 'Inversiones' },
  { t: ['efectivo'], n: 'Efectivo' }
];
const PAY_TYPES = { efectivo: 1, corriente: 1, ahorro: 1, debito: 1, credito: 1, wallet: 1 };

function accTypeLabel(t) { const f = ACC_TYPES.find(x => x.v === t); return f ? f.n : 'Cuenta'; }
function accIcon(a) { const f = ACC_TYPES.find(x => x.v === (a && a.type)); return f ? f.i : '💳'; }
function isPayable(a) { return !!(a && PAY_TYPES[a.type || 'efectivo']); }
function payableAccounts() { return S.accounts.filter(isPayable); }
function statementAccounts() {
  const list = S.accounts.filter(a => ['credito', 'corriente', 'ahorro', 'debito'].indexOf(a.type) >= 0);
  return list.length ? list : payableAccounts();
}
function creditAccounts() { return S.accounts.filter(a => a.type === 'credito'); }
function accIsDebt(a) { return a && (a.type === 'credito' || a.type === 'prestamo'); }
function accBalance(a) {
  if (!a) return 0;
  if (a.type === 'prestamo' && a.loanId) {
    const l = loanById(a.loanId);
    if (l) return round2(PFFin.loanSummary(l, todayISO()).saldo);
  }
  return round2(Number(a.balance) || 0);
}
function parseOrNull(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (s === '') return null;
  const n = PFParsers.parseAmount(s);
  return n === null ? null : n;
}
function intOrNull(v) {
  const s = String(v === null || v === undefined ? '' : v).trim();
  if (s === '') return null;
  const n = Math.round(num(s));
  return isNaN(n) ? null : n;
}

/* tarjeta con la que se pagó según el Atajo (nombre y/o últimos 4) */
function matchCardAccount(text) {
  const raw = String(text || '').toLowerCase().trim();
  const pay = payableAccounts();
  const creds = creditAccounts();
  if (raw) {
    const m = raw.match(/(\d{4})(?!.*\d)/);
    if (m) {
      const hit = pay.find(a => a.last4 && String(a.last4) === m[1]);
      if (hit) return { acc: hit, why: 'last4' };
    }
    const toks = raw.split(/[^a-z0-9áéíóúñ]+/).filter(t => t.length >= 4 && t !== 'apple' && t !== 'card' && t !== 'wallet');
    const hit2 = creds.find(a => {
      const hay = (a.name + ' ' + (a.bank || '') + ' ' + (a.last4 || '')).toLowerCase();
      return toks.some(t => hay.indexOf(t) >= 0);
    });
    if (hit2) return { acc: hit2, why: 'name' };
  }
  const def = S.settings.apCardId ? accById(S.settings.apCardId) : null;
  if (def && isPayable(def)) return { acc: def, why: 'default' };
  if (creds.length === 1) return { acc: creds[0], why: 'unica' };
  const last = S.settings.apLastCardId ? accById(S.settings.apLastCardId) : null;
  if (last && isPayable(last)) return { acc: last, why: 'ultima' };
  const p = payableAccounts();
  return { acc: p[0] || null, why: p.length ? 'primera' : 'ninguna' };
}

/* ---------- vista ---------- */
function accSub(a) {
  const p = [];
  if (a.type === 'credito') {
    if (a.bank) p.push(a.bank);
    if (a.last4) p.push('•••• ' + a.last4);
    if (a.limit) p.push('límite ' + m0(a.limit));
    if (a.cutDay) p.push('corte ' + a.cutDay);
    if (a.dueDay) p.push('paga ' + a.dueDay);
  } else if (a.type === 'prestamo') {
    if (a.bank) p.push(a.bank);
    if (a.loanId) p.push('con tabla de amortización');
    if (a.dueDay) p.push('paga ' + a.dueDay);
  } else if (a.type === 'inversion') {
    if (a.bank) p.push(a.bank);
    if (a.instrument) p.push(a.instrument);
    if (a.rate) p.push(a.rate + '% anual');
    if (a.maturity) p.push('vence ' + fmtDay(a.maturity, true));
  } else if (a.type === 'corriente' || a.type === 'ahorro' || a.type === 'debito') {
    if (a.bank) p.push(a.bank);
    if (a.last4) p.push('•••• ' + a.last4);
  }
  return p.join(' · ');
}

function viewCuentas() {
  const k = UI.month;
  let disp = 0, invVal = 0, invIn = 0, tcDebt = 0, loanDebt = 0;
  S.accounts.forEach(a => {
    const b = accBalance(a);
    if (a.type === 'inversion') { invVal += b; invIn += Number(a.invested) || 0; }
    else if (a.type === 'credito') tcDebt += b;
    else if (a.type === 'prestamo') loanDebt += b;
    else disp += b;
  });
  const debt = tcDebt + loanDebt;
  const net = round2(disp + invVal - debt);

  let html = vhead('Cuentas y patrimonio', { back: true, right: '<button class="icon-btn" data-act="openAcc" aria-label="Nueva cuenta">＋</button>' });
  html += '<div class="vbody">';

  if (!S.accounts.length) {
    html += '<div class="card"><div class="empty"><div class="e-ico">🏦</div>' +
      '<p>Agrega tus tarjetas de crédito, cuentas de ahorro y corriente, préstamos e inversiones. Con eso la app calcula tu patrimonio y sabe con qué pagaste cada gasto.</p>' +
      '<button class="btn primary sm" data-act="openAcc">＋ Agregar mi primera cuenta</button></div></div>';
  } else {
    html += '<div class="card">' +
      '<div class="small">Patrimonio neto</div>' +
      '<div style="font-size:32px;font-weight:800;letter-spacing:-.03em' + (net < 0 ? ';color:var(--danger)' : '') + '">' + money(net) + '</div>' +
      (invVal > 0 ? '<div class="small" style="margin-top:2px">Incluye ' + money(invVal, 0) + ' en inversiones' + (invIn > 0 ? ' (aportaste ' + money(invIn, 0) + ')' : '') + '</div>' : '') +
      '<div class="split"></div>' +
      '<dl class="kv">' +
      '<dt>💵 Disponible (efectivo y cuentas)</dt><dd>' + money(disp) + '</dd>' +
      '<dt>📈 Inversiones</dt><dd>' + money(invVal) + '</dd>' +
      '<dt>💳 Tarjetas de crédito</dt><dd>' + (tcDebt > 0 ? '−' + money(tcDebt) : money(0)) + '</dd>' +
      '<dt>🏠 Préstamos</dt><dd>' + (loanDebt > 0 ? '−' + money(loanDebt) : money(0)) + '</dd>' +
      '</dl>' +
      '<div class="help">Patrimonio neto = disponible + inversiones − deudas.</div>' +
      '</div>';

    ACC_GROUPS.forEach(g => {
      const items = S.accounts.filter(a => g.t.indexOf(a.type) >= 0 || (a.type === undefined && g.t.indexOf('efectivo') >= 0));
      if (!items.length) return;
      html += '<div class="section-title"><h2>' + esc(g.n) + '</h2></div><div class="rows">';
      items.forEach(a => {
        const b = accBalance(a);
        const sub = accSub(a);
        let extra = '';
        if (a.type === 'inversion' && Number(a.invested) > 0) {
          const gain = round2(b - Number(a.invested));
          extra = ' · ' + (gain >= 0 ? 'ganancia +' : 'pérdida ') + money(gain, 0);
        }
        if (a.type === 'prestamo' && a.months) extra = ' · ' + a.months + ' meses' + extra;
        if (a.type === 'credito' && b === 0) extra = ' · sin deuda';
        html += '<button class="row" data-act="openAcc" data-id="' + a.id + '"><span class="ricon">' + accIcon(a) + '</span>' +
          '<span class="rmain"><span class="rtitle">' + esc(a.name) + '</span><span class="rsub">' + esc((sub || (a.type === 'efectivo' ? '' : accTypeLabel(a.type))) + extra) + '</span></span>' +
          '<span class="ramt' + (accIsDebt(a) && b > 0 ? '' : '') + '"' + (accIsDebt(a) && b > 0 ? ' style="color:var(--danger)"' : '') + '>' + (accIsDebt(a) && b > 0 ? '−' : '') + money(Math.abs(b)) + '</span></button>';
      });
      html += '</div>';
    });

    html += '<p class="small" style="margin:16px 2px 0">Las cuentas de efectivo, corriente, ahorro y tarjetas son las que aparecen al registrar un gasto. Los préstamos y las inversiones no se usan para pagar gastos: sirven para tu patrimonio y su tabla de amortización.</p>';
  }
  html += '</div>';
  return html;
}

/* ---------- hoja de cuenta ---------- */
function openAccSheet(id, prefill) {
  const a = id ? accById(id) : null;
  const base = a ? Object.assign({}, a) : { name: '', type: 'credito', bank: '', last4: '', limit: null, cutDay: null, dueDay: null, balance: null, invested: null, rate: null, months: null, instrument: '', maturity: '', loanId: null };
  const d = Object.assign({ linkLoan: true }, base, prefill || {});
  const type = d.type || 'credito';
  const linked = a && a.loanId ? loanById(a.loanId) : null;
  const numVal = v => (v === null || v === undefined || v === '') ? '' : amtStr(v);
  const money2 = (label, fk, ph, val) => '<div><div class="flabel">' + label + '</div><input class="input" data-fk="' + fk + '" type="text" inputmode="decimal" placeholder="' + ph + '" value="' + esc(numVal(val)) + '"></div>';
  const text2 = (label, fk, ph, val) => '<div><div class="flabel">' + label + '</div><input class="input" data-fk="' + fk + '" type="text" placeholder="' + ph + '" value="' + esc(val === null || val === undefined ? '' : val) + '"></div>';

  let html = sheetHead(a ? 'Editar cuenta' : 'Nueva cuenta', a ? accTypeLabel(type) : 'Elige el tipo');
  html += '<div class="field"><label>Nombre</label><input class="input" data-fk="name" type="text" value="' + esc(d.name || '') + '" placeholder="' +
    (type === 'credito' ? 'Ej.: Visa Popular' : type === 'inversion' ? 'Ej.: Certificado BHD' : type === 'prestamo' ? 'Ej.: Préstamo personal' : type === 'corriente' ? 'Ej.: Cuenta de nómina' : type === 'ahorro' ? 'Ej.: Ahorro vivienda' : 'Ej.: Efectivo de la casa') + '"></div>';
  html += '<div class="field"><span class="flabel">Tipo</span><div class="chips" data-group="atype">' +
    ACC_TYPES.map(t => '<button type="button" class="chip' + (t.v === type ? ' on' : '') + '" data-act="chip" data-group="atype" data-val="' + t.v + '" style="padding:6px 11px;font-size:13px">' + t.i + ' ' + t.n + '</button>').join('') + '</div></div>';

  if (type === 'credito') {
    html += '<div class="row2" style="margin-top:14px">' + text2('Banco emisor', 'bank', 'Popular, BHD…', d.bank) + text2('Últimos 4 dígitos', 'last4', '1234', d.last4) + '</div>';
    html += '<div class="row2">' + money2('Límite de crédito', 'limit', 'Opcional', d.limit) + money2('Deuda actual', 'balance', '0', d.balance) + '</div>';
    html += '<div class="row2">' + text2('Día de corte', 'cutDay', '1–31', d.cutDay) + text2('Día de pago', 'dueDay', '1–31', d.dueDay) + '</div>';
    html += '<div class="hint">Los últimos 4 dígitos sirven para que el Atajo de Apple Pay sepa en qué tarjeta registrar el pago.</div>';
  } else if (type === 'corriente' || type === 'ahorro' || type === 'debito') {
    html += '<div class="row2" style="margin-top:14px">' + text2('Banco', 'bank', 'Popular, Banreservas…', d.bank) + text2('Últimos 4 de la cuenta', 'last4', '1234', d.last4) + '</div>';
    html += '<div class="row2">' + money2('Saldo actual', 'balance', '0', d.balance) + '<div></div></div>';
  } else if (type === 'efectivo') {
    html += '<div class="row2" style="margin-top:14px">' + money2('¿Cuánto tienes en efectivo?', 'balance', '0', d.balance) + '<div></div></div>';
  } else if (type === 'prestamo') {
    html += '<div class="row2" style="margin-top:14px">' + text2('Banco o acreedor', 'bank', 'BHD, Popular…', d.bank) + text2('Día de pago', 'dueDay', '1–31', d.dueDay) + '</div>';
    if (linked) {
      html += '<div class="help">El saldo de este préstamo viene de su tabla de amortización: <b>' + money(accBalance(a)) + '</b>. Tasa ' + (Number(linked.annualRate) || 0) + '% anual · ' + linked.months + ' meses.</div>' +
        '<div class="btn-row"><button class="btn sm block" data-act="openLoanGo" data-id="' + linked.id + '">Ver tabla de amortización</button></div>';
    } else {
      html += '<div class="row2">' + money2('Saldo pendiente', 'balance', '0', d.balance) + money2('Tasa anual (%)', 'rate', '18', d.rate) + '</div>';
      html += '<div class="row2">' + money2('Cuota mensual', 'payment', 'Opcional', d.payment) + text2('Plazo restante (meses)', 'months', '60', d.months) + '</div>';
      html += '<label class="check"><input type="checkbox" data-fk="linkLoan"' + (d.linkLoan ? ' checked' : '') + '><span>Crear también la tabla de amortización en Préstamos</span></label>' +
        '<div class="hint">Con saldo, tasa y plazo la app arma la tabla desde hoy y el saldo de esta cuenta se actualiza con cada cuota.</div>';
    }
  } else if (type === 'inversion') {
    html += '<div class="row2" style="margin-top:14px">' + text2('Banco o institución', 'bank', 'BHD, Popular, puesto de bolsa…', d.bank) + text2('Instrumento', 'instrument', 'Certificado, fondo, acciones…', d.instrument) + '</div>';
    html += '<div class="row2">' + money2('Monto invertido o aportado', 'invested', '0', d.invested) + money2('Valor actual', 'balance', '0', d.balance) + '</div>';
    html += '<div class="row2">' + money2('Tasa anual (%)', 'rate', 'Opcional', d.rate) + '<div><div class="flabel">Vencimiento (opcional)</div><input class="input" data-fk="maturity" type="date" value="' + esc(d.maturity || '') + '"></div></div>';
    html += '<div class="hint">La ganancia se calcula como valor actual − monto invertido.</div>';
  }

  html += '<div class="btn-row sheet-foot">' + (a ? '<button class="btn danger" data-act="deleteAcc" data-id="' + a.id + '">Eliminar</button>' : '') +
    '<button class="btn primary" data-act="saveAcc" data-id="' + (a ? a.id : '') + '">' + (a ? 'Guardar' : 'Agregar') + '</button></div>';
  openSheet(html);
}

function accSheetRead() {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return {};
  const val = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.value : ''; };
  const chk = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.checked : false; };
  return {
    name: val('name').trim(), bank: val('bank').trim(), last4: val('last4').trim(),
    limit: val('limit'), balance: val('balance'), invested: val('invested'), rate: val('rate'),
    cutDay: val('cutDay'), dueDay: val('dueDay'), months: val('months'), payment: val('payment'),
    instrument: val('instrument').trim(), maturity: val('maturity'), linkLoan: chk('linkLoan')
  };
}

function changeAccType(type) {
  const sh = document.querySelector('#sheetRoot .sheet');
  const btn = sh ? sh.querySelector('[data-act="saveAcc"]') : null;
  const id = btn ? btn.getAttribute('data-id') : '';
  const v = accSheetRead();
  if (!sh || !sh.querySelector('[data-fk="linkLoan"]')) delete v.linkLoan; // conservar el valor por defecto al cambiar de tipo
  v.type = type;
  openAccSheet(id || null, v);
}

function saveAccFromSheet(id) {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return;
  const f = accSheetRead();
  if (!f.name) { toast('Escribe un nombre'); return; }
  const typeEl = sh.querySelector('.chip.on[data-group="atype"]');
  const type = typeEl ? typeEl.getAttribute('data-val') : 'credito';
  const data = {
    type: type,
    name: f.name.slice(0, 60),
    bank: f.bank, last4: f.last4,
    limit: parseOrNull(f.limit), cutDay: intOrNull(f.cutDay), dueDay: intOrNull(f.dueDay),
    balance: parseOrNull(f.balance), invested: parseOrNull(f.invested), rate: parseOrNull(f.rate),
    months: intOrNull(f.months), payment: parseOrNull(f.payment),
    instrument: f.instrument, maturity: f.maturity || ''
  };
  let acc;
  if (id) {
    acc = accById(id);
    if (acc) Object.assign(acc, data);
  } else {
    acc = Object.assign({ id: uid() }, data);
    S.accounts.push(acc);
  }
  let msg = 'Cuenta guardada';
  if (acc && type === 'prestamo' && !acc.loanId && f.linkLoan && data.balance > 0 && data.rate !== null) {
    const loan = {
      id: uid(), name: data.name, principal: data.balance, annualRate: data.rate,
      months: data.months && data.months > 0 ? data.months : 12, startDate: addMonthsISO(todayISO(), 1),
      method: 'frances', insurance: 0, overrides: {}, createdAt: Date.now()
    };
    S.loans.push(loan);
    acc.loanId = loan.id;
    msg = 'Cuenta guardada. Se creó la tabla de amortización en Préstamos.';
  }
  saveState();
  closeSheet();
  render();
  toast(msg);
}

function deleteAcc(id) {
  const a = accById(id);
  if (!a) return;
  const n = S.expenses.filter(e => e.accId === id).length;
  if (n > 0) { toast('No se puede eliminar: tiene ' + n + ' gasto' + (n === 1 ? '' : 's') + ' asociado' + (n === 1 ? '' : 's')); return; }
  const extra = a.loanId ? ' La tabla de amortización en Préstamos se conserva.' : '';
  if (!confirm('¿Eliminar «' + a.name + '»?' + extra)) return;
  S.accounts = S.accounts.filter(x => x.id !== id);
  if (S.settings.apCardId === id) S.settings.apCardId = null;
  if (S.settings.apLastCardId === id) S.settings.apLastCardId = null;
  saveState();
  closeSheet();
  render();
  toast('Cuenta eliminada');
}

/* vínculo con Préstamos: crear o actualizar la cuenta del préstamo */
function linkAccountToLoan(loan) {
  let acc = S.accounts.find(a => a.loanId === loan.id);
  if (acc) {
    acc.name = loan.name || acc.name;
    acc.rate = loan.annualRate;
    acc.months = loan.months;
    return acc;
  }
  acc = {
    id: uid(), name: loan.name || 'Préstamo', type: 'prestamo', bank: '', last4: '',
    balance: Number(loan.principal) || 0, rate: loan.annualRate, months: loan.months,
    dueDay: Number(String(loan.startDate || '').slice(8, 10)) || null, loanId: loan.id
  };
  S.accounts.push(acc);
  return acc;
}
function removeLoanAccount(loanId) {
  S.accounts = S.accounts.filter(a => a.loanId !== loanId);
}
