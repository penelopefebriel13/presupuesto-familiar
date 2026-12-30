/* Presupuesto Familiar — cuentas: bancos, tarjetas (multimoneda y a plazos), préstamos, inversiones y patrimonio */
'use strict';

const ACC_TYPES = [
  { v: 'corriente', n: 'Corriente', i: '🏦' },
  { v: 'ahorro', n: 'Ahorro', i: '🐖' },
  { v: 'credito', n: 'Tarjeta de crédito', i: '💳' },
  { v: 'prestamo', n: 'Préstamo', i: '🏠' },
  { v: 'deuda', n: 'Deuda personal', i: '🤝' },
  { v: 'inversion', n: 'Inversión', i: '📈' },
  { v: 'efectivo', n: 'Efectivo', i: '💵' }
];
const ACC_GROUPS = [
  { t: ['corriente', 'ahorro', 'debito'], n: 'Cuentas bancarias' },
  { t: ['credito'], n: 'Tarjetas de crédito' },
  { t: ['prestamo'], n: 'Préstamos' },
  { t: ['deuda'], n: 'Deudas con terceros' },
  { t: ['inversion'], n: 'Inversiones' },
  { t: ['efectivo'], n: 'Efectivo' }
];
const PAY_TYPES = { efectivo: 1, corriente: 1, ahorro: 1, debito: 1, credito: 1 };
const CUR_LABEL = { DOP: 'RD$ · pesos', USD: 'US$ · dólares', EUR: '€ · euros' };
const ALL_CURS = ['DOP', 'USD', 'EUR'];

function baseCur() { return (S.settings && S.settings.currency) || 'DOP'; }
function fxRate(cur) {
  if (!cur || cur === baseCur()) return 1;
  const r = Number((S.settings.fx || {})[cur]);
  return r > 0 ? r : 0;
}
function accTypeLabel(t) { const f = ACC_TYPES.find(x => x.v === t); return f ? f.n : 'Cuenta'; }
function accIcon(a) { const f = ACC_TYPES.find(x => x.v === (a && a.type)); return f ? f.i : '💳'; }
function isPayable(a) { return !!(a && PAY_TYPES[a.type || 'efectivo']); }
function payableAccounts() { return S.accounts.filter(isPayable); }
function statementAccounts() {
  const list = S.accounts.filter(a => ['credito', 'corriente', 'ahorro', 'debito'].indexOf(a.type) >= 0);
  return list.length ? list : payableAccounts();
}
function creditAccounts() { return S.accounts.filter(a => a.type === 'credito'); }
function accIsDebt(a) { return !!(a && (a.type === 'credito' || a.type === 'prestamo' || a.type === 'deuda')); }

/* monedas en las que se puede pagar con la cuenta */
function accCurrencies(a) {
  if (!a) return [baseCur()];
  if (a.type === 'credito') {
    if (Array.isArray(a.currencies) && a.currencies.length) return a.currencies.slice();
    if (a.balances) { const ks = Object.keys(a.balances); if (ks.length) return ks; }
    return [a.currency || baseCur()];
  }
  return [baseCur()];
}
/* cuentas de dinero (efectivo, banco, ahorro): su saldo = saldo inicial + movimientos registrados */
function isCashAcc(a) { return !!(a && ['efectivo', 'corriente', 'ahorro', 'debito'].indexOf(a.type) >= 0); }
function cashMovesSum(accId) {
  let sum = 0;
  const sgn = x => (Number(x) || 0);
  (S.expenses || []).forEach(e => { if (e && e.accId === accId) sum -= sgn(e.amountBase !== undefined ? e.amountBase : e.amount); });
  (S.incomes || []).forEach(i => { if (i && i.accId === accId && i.sumToBalance !== false) sum += sgn(i.amountBase !== undefined ? i.amountBase : i.amount); });
  (S.transfers || []).forEach(t => {
    if (!t) return;
    if (t.kind === 'ajuste') { (t.applied || []).forEach(ap => { if (ap && ap.accId === accId) sum += sgn(ap.delta); }); return; }
    const amtB = sgn(t.amountBase !== undefined ? t.amountBase : t.amount);
    if (t.fromId === accId) sum -= amtB;
    if (t.toId === accId) sum += amtB;
  });
  return round2(sum);
}
function cashOpeningOf(a) {
  if (typeof a.openingBalance === 'number') return a.openingBalance;
  return Number(a.balance) || 0;
}
/* lo que el modelo viejo ya había descontado (solo las patas aplicadas) */
function legacyCashMovesSum(accId) {
  let sum = 0;
  (S.expenses || []).forEach(e => { if (e && e.accId === accId) sum -= (Number(e.amountBase !== undefined ? e.amountBase : e.amount) || 0); });
  (S.incomes || []).forEach(i => { if (i && i.accId === accId && i.sumToBalance !== false) sum += (Number(i.amountBase !== undefined ? i.amountBase : i.amount) || 0); });
  (S.transfers || []).forEach(t => { ((t && t.applied) || []).forEach(ap => { if (ap && ap.accId === accId) sum += (Number(ap.delta) || 0); }); });
  return round2(sum);
}
function migrateCashOpening() {
  if (!S || !S.settings || S.settings.migCash62) return;
  (S.accounts || []).forEach(a => {
    if (!isCashAcc(a)) return;
    if (typeof a.openingBalance === 'number') {
      // si el saldo inicial lo calculó la migración anterior (inicial = balance − todos los movimientos), recalcularlo
      // con la fórmula que reproduce el modelo viejo (solo gastos, ingresos y patas aplicadas)
      const prev = round2((Number(a.balance) || 0) - cashMovesSum(a.id));
      if (Math.abs(prev - a.openingBalance) > 0.005) return;   // ya lo ajustó la persona: no tocarlo
    }
    a.openingBalance = round2((Number(a.balance) || 0) - legacyCashMovesSum(a.id));
    a.balTs = Date.now();
  });
  S.settings.migCash62 = true;
  try { saveState(); } catch (e) { }
}

/* saldos por moneda: {DOP: 12000, USD: 350} (las cuentas que no son TC usan la moneda base) */
function accBalances(a) {
  if (!a) return {};
  if (isCashAcc(a)) return { [baseCur()]: accBalance(a) };
  if (a.type === 'credito') {
    const o = {};
    if (a.balances) Object.keys(a.balances).forEach(c => { if (a.balances[c] !== null && a.balances[c] !== undefined && a.balances[c] !== '') o[c] = Number(a.balances[c]) || 0; });
    if (Object.keys(o).length) return o;
    return { [a.currency || baseCur()]: Number(a.balance) || 0 };
  }
  return { [baseCur()]: Number(a.balance) || 0 };
}
function accBalance(a) {
  if (!a) return 0;
  if (a.type === 'prestamo' && a.loanId) { const l = loanById(a.loanId); if (l) return round2(PFFin.loanSummary(l, todayISO()).saldo); }
  if (isCashAcc(a) && typeof a.openingBalance === 'number') return round2(a.openingBalance + cashMovesSum(a.id));
  const bal = accBalances(a);
  return round2(Object.keys(bal).reduce((s, cur) => s + bal[cur] * (cur === baseCur() ? 1 : (fxRate(cur) || 1)), 0));
}
function accBalanceParts(a) {
  if (a.type === 'prestamo') return [{ cur: baseCur(), amt: accBalance(a) }];
  const bal = accBalances(a);
  const ks = Object.keys(bal);
  return (ks.length ? ks : [baseCur()]).map(cur => ({ cur: cur, amt: bal[cur] || 0 }));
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

/* cuota de una compra a plazos (interés anual de la tarjeta, 0 = sin interés) */
function installmentPayment(amount, instRate, n) {
  return round2(PFFin.annuity(Number(amount) || 0, Number(instRate) || 0, Math.max(1, Math.round(n))));
}
/* cuotas a plazos activas de una tarjeta en un mes (YYYY-MM) */
function installmentsActiveIn(accId, ym) {
  let total = 0, n = 0;
  S.expenses.forEach(e => {
    if (e.accId !== accId || !(Number(e.cuotas) > 1)) return;
    const start = monthKey(e.date);
    const diff = (Number(ym.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + (Number(ym.slice(5, 7)) - Number(start.slice(5, 7)));
    if (diff >= 0 && diff < Number(e.cuotas)) {
      const fx = (e.currency && e.currency !== baseCur()) ? (Number(e.fx) || fxRate(e.currency) || 1) : 1;
      total += (Number(e.cuotaMensual) || 0) * fx;
      n++;
    }
  });
  return { total: round2(total), n: n };
}

/* ---------- vista: pestaña Cuentas ---------- */
function accSub(a) {
  const p = [];
  if (a.type === 'credito') {
    if (a.bank) p.push(a.bank);
    if (a.last4) p.push('•••• ' + a.last4);
    if (a.limit || a.limits) {
      let lim;
      if (a.limits && Object.keys(a.limits).length) {
        lim = Object.keys(a.limits).filter(c => a.limits[c] > 0).map(c => money(a.limits[c], 0, c)).join(' · ');
      } else lim = money(a.limit, 0);
      if (lim) p.push('límite ' + lim);
    }
    if (a.cutDay) p.push('corte\u00a0' + a.cutDay);
    if (a.dueDay) p.push('vence\u00a0pago\u00a0' + a.dueDay);
    if (a.installments) p.push('a\u00a0plazos');
  } else if (a.type === 'prestamo') {
    if (a.bank) p.push(a.bank);
    if (a.acctNo) p.push('N°\u00a0' + a.acctNo);
    if (a.dueDay) p.push('pago\u00a0' + a.dueDay);
  } else if (a.type === 'deuda') {
    if (a.bank) p.push(a.bank);
    if (a.dueDate) p.push('vence\u00a0' + fmtDay(a.dueDate, true));
    if (a.payment) p.push('cuota\u00a0' + m0(a.payment));
    if (a.note) p.push(a.note);
  } else if (a.type === 'inversion') {
    if (a.bank) p.push(a.bank);
    if (a.instrument) p.push(a.instrument);
    if (a.rate) p.push(a.rate + '% anual');
    if (a.maturity) p.push('vence ' + fmtDay(a.maturity, true));
  } else if (a.type === 'corriente' || a.type === 'ahorro' || a.type === 'debito') {
    if (a.bank) p.push(a.bank);
    if (a.acctNo) p.push('cta\u00a0' + a.acctNo);
    else if (a.last4) p.push('•••• ' + a.last4);
  }
  return p.join(' · ');
}

function accRowHtml(a) {
  const parts = accBalanceParts(a);
  const sub = accSub(a);
  let extra = '';
  if (a.type === 'inversion' && Number(a.invested) > 0) {
    const gain = round2(accBalance(a) - Number(a.invested));
    extra = ' · ' + (gain >= 0 ? 'ganancia +' : 'pérdida ') + money(gain, 0);
  } else if (a.type === 'credito') {
    const act = installmentsActiveIn(a.id, UI.month);
    if (act.n) extra = ' · cuotas ' + money(act.total, 0) + '/mes (' + act.n + ')';
  } else if (a.type === 'prestamo' && a.months) {
    extra = ' · ' + a.months + ' meses';
  }
  const debt = accIsDebt(a);
  let right;
  if (parts.length > 1) {
    right = '<span class="ramt" style="font-size:12.5px;text-align:right;line-height:1.3">' +
      parts.map(x => '<span style="display:block' + (debt && x.amt > 0 ? ';color:var(--danger)' : '') + '">' + (debt && x.amt > 0 ? '−' : '') + money(x.amt, 2, x.cur) + '</span>').join('') + '</span>';
  } else {
    const p = parts[0] || { cur: baseCur(), amt: 0 };
    right = '<span class="ramt"' + (debt && p.amt > 0 ? ' style="color:var(--danger)"' : '') + '>' + (debt && p.amt > 0 ? '−' : '') + money(p.amt, 2, p.cur) + '</span>';
  }
  const act = a.type === 'prestamo' && a.loanId ? ' data-act="openLoanGo" data-id="' + a.loanId + '"' : ' data-act="openAcc" data-id="' + a.id + '"';
  const puedeVer = ['credito', 'corriente', 'ahorro', 'debito', 'efectivo'].indexOf(a.type) >= 0;
  const abierto = !!(UI.accExpOpen && UI.accExpOpen[a.id]);
  let h = '<div class="acc-item">';
  h += '<button class="row wrap"' + act + '><span class="ricon">' + accIcon(a) + '</span>' +
    '<span class="rmain"><span class="rtitle">' + esc(a.name) + '</span><span class="rsub">' + esc((sub || (a.type === 'efectivo' ? '' : accTypeLabel(a.type))) + extra) + '</span></span>' +
    right + '</button>';
  if (puedeVer) {
    h += '<button class="link-btn acc-exp-toggle" data-act="toggleAccExp" data-id="' + a.id + '" aria-expanded="' + (abierto ? 'true' : 'false') + '">' +
      (abierto ? '▴ Ocultar gastos' : '▾ Ver gastos de esta ' + (a.type === 'credito' ? 'tarjeta' : 'cuenta')) + '</button>';
    if (abierto) h += accExpensesHtml(a);
  }
  h += '</div>';
  return h;
}

/* ---------- gastos de una cuenta/tarjeta, desplegables desde Cuentas ---------- */
function accExpensesHtml(a) {
  const k = UI.month || monthKey(todayISO());
  const todos = allMoves().filter(m => m && m.accId === a.id);
  const delMes = todos.filter(m => String(m.date || '').slice(0, 7) === k).sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : (y.createdAt || 0) - (x.createdAt || 0)));
  const tot = {};
  delMes.forEach(m => { const c = m.currency || baseCur(); tot[c] = round2((tot[c] || 0) + (Number(m.amount) || 0)); });
  const mesNom = MONTHS[Number(k.slice(5, 7)) - 1] + ' ' + k.slice(0, 4);
  let h = '<div class="acc-exp">';
  h += '<div class="acc-exp-head"><button class="icon-btn" data-act="accExpMonth" data-id="' + a.id + '" data-d="-1" aria-label="Mes anterior">‹</button>' +
    '<span class="small" style="font-weight:700">' + esc(mesNom) + ' · ' + delMes.length + ' movimiento' + (delMes.length === 1 ? '' : 's') + '</span>' +
    '<button class="icon-btn" data-act="accExpMonth" data-id="' + a.id + '" data-d="1" aria-label="Mes siguiente">›</button>' +
    '<b style="margin-left:auto">' + esc(Object.keys(tot).filter(c => tot[c]).map(c => money(tot[c], 2, c)).join(' · ') || money(0, 2)) + '</b></div>';
  if (!delMes.length) {
    h += '<div class="small" style="margin-top:6px">Sin movimientos registrados con esta ' + (a.type === 'credito' ? 'tarjeta' : 'cuenta') + ' en ' + esc(mesNom) + '.' + (todos.length ? ' (Tiene ' + todos.length + ' en total.)' : '') + '</div>';
  } else {
    h += '<div class="rows" style="margin-top:6px">' + delMes.slice(0, 40).map(m => {
      if (m.__tr) {
        const to = accById(m._tr ? m._tr.toId : null);
        return '<button class="row" data-act="openTransferRow" data-id="' + m.id + '"><span class="ricon">' + catEmoji('__tr') + '</span>' +
          '<span class="rmain"><span class="rtitle">' + esc(m.desc) + '</span><span class="rsub">' + esc(fmtDay(m.date) + ' · ' + (to ? to.name : '') + (m.note ? ' · ' + m.note : '')) + '</span></span>' +
          '<span class="ramt">' + money(m.amount, 2, m.currency || baseCur()) + '</span></button>';
      }
      return '<button class="row" data-act="openExpense" data-id="' + m.id + '"><span class="ricon">' + catEmoji(m.catId) + '</span>' +
        '<span class="rmain"><span class="rtitle">' + esc(m.desc || 'Gasto') + '</span><span class="rsub">' + esc(fmtDay(m.date) + ' · ' + catName(m.catId)) + '</span></span>' +
        '<span class="ramt">' + money(m.amount, 2, m.currency || baseCur()) + '</span></button>';
    }).join('') + '</div>';
    if (delMes.length > 40) h += '<div class="small" style="margin-top:4px">… y ' + (delMes.length - 40) + ' más en ' + esc(mesNom) + '</div>';
  }
  h += '<div class="btn-row" style="margin-top:8px"><button class="btn sm block" data-act="accExpAll" data-id="' + a.id + '">Ver todos los movimientos de esta ' + (a.type === 'credito' ? 'tarjeta' : 'cuenta') + ' en Gastos</button></div>';
  h += '</div>';
  return h;
}

function viewCuentas() {
  let disp = 0, invVal = 0, invIn = 0, tcDebt = 0, loanDebt = 0, deudaDebt = 0;
  S.accounts.forEach(a => {
    const b = accBalance(a);
    if (a.type === 'inversion') { invVal += b; invIn += Number(a.invested) || 0; }
    else if (a.type === 'credito') tcDebt += b;
    else if (a.type === 'prestamo') loanDebt += b;
    else if (a.type === 'deuda') deudaDebt += b;
    else disp += b;
  });
  const debt = tcDebt + loanDebt + deudaDebt;
  const net = round2(disp + invVal - debt);

  let html = vhead('Cuentas', { right: '<button class="icon-btn" data-act="openAcc" aria-label="Nueva cuenta">＋</button>' });
  html += '<div class="vbody">';

  if (!S.accounts.length) {
    html += '<div class="card"><div class="empty"><div class="e-ico">🏦</div>' +
      '<p>Agrega tus cuentas: tarjetas de crédito (en una o varias monedas, o a plazos), cuentas de ahorro y corriente, préstamos, inversiones y efectivo.</p>' +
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
      (deudaDebt > 0 ? '<dt>🤝 Deudas personales</dt><dd>−' + money(deudaDebt) + '</dd>' : '') +
      '</dl>' +
      '<div class="help">Patrimonio neto = disponible + inversiones − deudas. Las tarjetas en otras monedas se convierten con la tasa de Ajustes.</div>' +
      '</div>';

    // ordenar las cuentas dentro de cada grupo
    const modo = (S.settings && S.settings.accSort) || 'default';
    const cmpAcc = (a, b) => {
      if (modo === 'bank') {
        const ba = String(a.bank || '').toLowerCase(), bb = String(b.bank || '').toLowerCase();
        if (ba !== bb) return (ba || 'zzz').localeCompare(bb || 'zzz');
        return String(a.name || '').localeCompare(String(b.name || ''));
      }
      if (modo === 'amount') return accBalance(b) - accBalance(a);
      if (modo === 'name') return String(a.name || '').localeCompare(String(b.name || ''));
      return 0;
    };
    const sortChips = [['default', 'Como están'], ['bank', 'Banco'], ['amount', 'Monto'], ['name', 'Nombre']];
    html += '<div class="field" style="margin-top:12px"><span class="flabel">Ordenar cuentas</span><div class="chips" data-group="accsort">' +
      sortChips.map(x => '<button type="button" class="chip' + (modo === x[0] ? ' on' : '') + '" data-act="accSort" data-val="' + x[0] + '">' + x[1] + '</button>').join('') +
      '</div></div>';
    ACC_GROUPS.forEach(g => {
      let items = S.accounts.filter(a => g.t.indexOf(a.type) >= 0 || (a.type === undefined && g.t.indexOf('efectivo') >= 0));
      if (!items.length) return;
      if (modo !== 'default') items = items.slice().sort(cmpAcc);
      html += '<div class="section-title"><h2>' + esc(g.n) + '</h2></div><div class="rows">' + items.map(accRowHtml).join('') + '</div>';
    });

    html += '<p class="small" style="margin:16px 2px 0">Las cuentas de efectivo, corriente, ahorro y tarjetas se usan al registrar gastos; préstamos e inversiones son parte del patrimonio. Toca un préstamo para ver su tabla de amortización.</p>';
  }
  html += '</div>';
  return html;
}

/* ---------- corte de tarjeta: último corte, próximo corte, consumo del período ---------- */
function cardCutInfo(acc, today) {
  const d = Math.round(Number(acc && acc.cutDay) || 0);
  if (!d || !acc) return null;
  const t = today || todayISO();
  const nextCut = nextDueDate(d, t);                       // próximo corte (hoy o después)
  const nc = new Date(nextCut + 'T12:00:00');
  const pm = new Date(nc.getFullYear(), nc.getMonth() - 1, 1);   // mes del corte anterior
  const dd = Math.min(d, new Date(pm.getFullYear(), pm.getMonth() + 1, 0).getDate());
  const lastCut = pm.getFullYear() + '-' + pad2(pm.getMonth() + 1) + '-' + pad2(dd);
  const spent = {};
  (S.expenses || []).forEach(e => {
    if (e.accId !== acc.id) return;
    if (!(String(e.date || '') > lastCut)) return;
    const c = e.currency || baseCur();
    spent[c] = round2((spent[c] || 0) + (Number(e.amount) || 0));
  });
  const bal = accBalances(acc);
  const est = {};
  Object.keys(bal).forEach(c => { est[c] = round2((Number(bal[c]) || 0) + (spent[c] || 0)); });
  Object.keys(spent).forEach(c => { if (est[c] === undefined) est[c] = round2(spent[c]); });
  const dueDate = acc.dueDay ? nextDueDate(acc.dueDay, nextCut) : null;
  return { lastCut: lastCut, nextCut: nextCut, dueDate: dueDate, spent: spent, bal: bal, est: est, daysToCut: daysBetween(t, nextCut) };
}
function curJoin(map, dec) {
  return Object.keys(map || {}).filter(c => Number(map[c]) !== 0).map(c => money(map[c], dec === undefined ? 2 : dec, c)).join(' · ');
}
function cardCutBlock(acc) {
  const info = cardCutInfo(acc);
  if (!info) return '';
  const days = info.daysToCut;
  const curs = Object.keys(info.est || {});
  const detalle = curs.map(c => {
    const lim = acc.limits ? Number(acc.limits[c] || 0) : 0;
    const est = Number(info.est[c] || 0), bal = Number(info.bal ? info.bal[c] : 0) || 0, sp = Number(info.spent ? info.spent[c] : 0) || 0;
    return '<div class="small" style="margin-top:3px">' + esc(CUR_LABEL[c] || c) + ': saldo ' + money(bal, 2, c) + ' + consumo ' + money(sp, 2, c) + ' = <b>' + money(est, 2, c) + '</b>' +
      (lim > 0 ? ' · <b>disponible ' + money(Math.max(0, lim - est), 2, c) + '</b> de ' + money(lim, 0, c) : '') + '</div>';
  }).join('');
  return '<div class="card" style="margin-top:10px; padding:10px 12px">' +
    '<b>Al corte</b>' +
    '<div class="small" style="margin-top:4px">Último corte: ' + esc(fmtDay(info.lastCut, true)) +
    ' · Próximo: <b>' + esc(fmtDay(info.nextCut, true)) + '</b> (' + (days === 0 ? 'hoy' : days === 1 ? 'mañana' : 'en ' + days + ' días') + ')' +
    (info.dueDate ? ' · vence pago: ' + esc(fmtDay(info.dueDate, true)) : '') + '</div>' +
    '<div class="small" style="margin-top:4px">Consumo desde el último corte: <b>' + esc(curJoin(info.spent) || 'sin gastos registrados') + '</b></div>' +
    '<div class="small">Estimado al corte (saldo + consumo): <b>' + esc(curJoin(info.est) || money(0, 2)) + '</b></div>' +
    (curs.length > 1 ? '<div class="small" style="margin-top:6px"><b>Cada moneda por separado</b> (cada una con su límite)</div>' + detalle : '') +
    (acc.dueDay ? '<div class="small" style="margin-top:4px">Vencimiento del pago: <b>' + esc(fmtDay(info.dueDate || nextDueDate(acc.dueDay, todayISO()), true)) + '</b> · te aviso ' + (Number(S.settings.remindDays) > 0 ? Number(S.settings.remindDays) : 5) + ' días antes</div>' : '') +
    '</div>';
}
function cardOwedLine(acc, info, cur) {
  if (!acc || !info) return '';
  const b = Number((info.bal || {})[cur]) || 0;
  const e = Number((info.est || {})[cur]) || 0;
  const otros = Object.keys(info.bal || {}).filter(c => c !== cur && Number(info.bal[c])).map(c => money(info.bal[c], 2, c)).join(' · ');
  const pd = cardPayDue(acc);
  return 'Debes hoy en ' + acc.name + ': ' + money(b, 2, cur) + ' (al próximo corte ' + fmtDay(info.nextCut, true) + ', estimado ' + money(e, 2, cur) + ')' + (otros ? ' · además ' + otros : '') +
    (pd ? '. Vence pago el ' + fmtDay(pd.due, true) + ' (' + (pd.days === 0 ? 'hoy' : pd.days === 1 ? 'mañana' : 'en ' + pd.days + ' días') + ').' : '.');
}

/* vencimiento del pago de la tarjeta (el próximo día de pago) */
function cardPayDue(acc, today) {
  if (!acc || acc.type !== 'credito' || !acc.dueDay) return null;
  const t = today || todayISO();
  const due = nextDueDate(acc.dueDay, t);
  const bal = accBalances(acc);
  const hasDebt = Object.keys(bal).some(c => (Number(bal[c]) || 0) > 0);
  return { due: due, days: daysBetween(t, due), bal: bal, hasDebt: hasDebt };
}
function cardDueText(acc) {
  const pd = cardPayDue(acc);
  if (!pd) return '';
  return 'Vence pago: ' + fmtDay(pd.due, true) + ' (' + (pd.days === 0 ? 'hoy' : pd.days === 1 ? 'mañana' : 'en ' + pd.days + ' días') + ')' + (pd.hasDebt ? ' · debes ' + curJoin(pd.bal, 2) : '');
}
function cardPayMsg(a, info) {
  const pd = info || cardPayDue(a);
  if (!pd) return '';
  return '💳 ' + a.name + ': ' + (curJoin(pd.bal, 2) || 'sin saldo') + ' — vence el ' + fmtDay(pd.due, true) + ' (' + (pd.days === 0 ? 'hoy' : pd.days === 1 ? 'mañana' : 'en ' + pd.days + ' días') + ').\nPresupuesto Familiar.';
}
function cardPayMail(id) {
  const a = accById(id);
  const pd = a ? cardPayDue(a) : null;
  if (!pd) { toast('Esa tarjeta no tiene día de pago'); return; }
  location.href = 'mailto:?subject=' + encodeURIComponent('Pago de ' + a.name + ' · vence ' + fmtDay(pd.due, true)) + '&body=' + encodeURIComponent(cardPayMsg(a, pd));
}
function cardPayWa(id) {
  const a = accById(id);
  const pd = a ? cardPayDue(a) : null;
  if (!pd) { toast('Esa tarjeta no tiene día de pago'); return; }
  window.open('https://wa.me/?text=' + encodeURIComponent(cardPayMsg(a, pd)), '_blank');
}
function phoneNotify(title, body) {
  try {
    if (window.Notification && Notification.permission === 'granted') {
      new Notification(title, { body: body, icon: './icons/icon-180.png', badge: './icons/icon-180.png', tag: 'pf-' + title });
    }
  } catch (e) { }
}
function askNotifyPerm() {
  if (!window.Notification) { toast('Este navegador no permite notificaciones'); return; }
  if (Notification.permission === 'granted') { toast('Las notificaciones del teléfono ya están activas'); return; }
  if (Notification.permission === 'denied') { toast('Las notificaciones están bloqueadas: actívalas en los ajustes del navegador o de la app'); return; }
  Notification.requestPermission().then(p => { toast(p === 'granted' ? 'Notificaciones del teléfono activadas' : 'No se activaron las notificaciones'); });
}

/* aviso de pago de tarjeta: X días antes del vencimiento (o el mismo día), una vez por vencimiento */
function showCardDueBanner(a, pd) {
  const box = document.getElementById('apBanner');
  if (!box) return;
  const when = pd.days === 0 ? 'vence hoy' : (pd.days === 1 ? 'vence mañana' : 'vence en ' + pd.days + ' días');
  box.innerHTML = '<div class="apb">' +
    '<div class="apb-head"><b>💳 ' + esc(a.name) + ' · ' + when + '</b><button class="x" data-act="apDismiss" aria-label="Cerrar">✕</button></div>' +
    '<div class="apb-amt">' + esc(curJoin(pd.bal, 2) || money(0, 2)) + '</div>' +
    '<div class="rsub">Pago el ' + esc(fmtDay(pd.due, true)) + '. Regístralo con esa fecha y te queda la deuda al día.</div>' +
    '<div class="btn-row" style="margin-top:10px"><button class="btn primary sm" data-act="cardDuePay" data-id="' + a.id + '">Pagar tarjeta</button>' +
    '<button class="btn sm" data-act="cardPayMail" data-id="' + a.id + '">Correo</button>' +
    '<button class="btn sm" data-act="cardPayWa" data-id="' + a.id + '">WhatsApp</button>' +
    '<button class="btn sm" data-act="apDismiss">Entendido</button></div>' +
    '</div>';
  box.classList.add('show');
  try { positionToast(); } catch (e) { }
  phoneNotify('💳 ' + a.name + ' · ' + when, (curJoin(pd.bal, 2) || '') + ' — vence el ' + fmtDay(pd.due, true));
}
function cardPayNotifyOnOpen() {
  const today = todayISO();
  const ahead = Number(S.settings.remindDays) > 0 ? Number(S.settings.remindDays) : 5;
  S.settings.cardDueNotified = S.settings.cardDueNotified || {};
  const notif = S.settings.cardDueNotified;
  const cards = S.accounts.filter(a => a.type === 'credito' && a.dueDay);
  for (let i = 0; i < cards.length; i++) {
    const a = cards[i];
    const pd = cardPayDue(a, today);
    if (!pd || !pd.hasDebt) continue;
    if (pd.days < 0 || pd.days > ahead) continue;
    const key = a.id + '|' + pd.due;
    if (notif[key]) continue;
    notif[key] = true;
    saveState();
    showCardDueBanner(a, pd);
    return;
  }
}

/* ---------- hoja de cuenta ---------- */
function openAccSheet(id, prefill) {
  const a = id ? accById(id) : null;
  const base = a ? Object.assign({}, a) : { name: '', type: 'credito', bank: '', last4: '', limit: null, cutDay: null, dueDay: null, balance: null, invested: null, rate: null, months: null, payment: null, instrument: '', maturity: '', loanId: null, installments: false, instRate: null, dueDate: '', note: '' };
  const d = Object.assign({ linkLoan: true }, base, prefill || {});
  const type = d.type || 'credito';
  const linked = a && a.loanId ? loanById(a.loanId) : null;
  const numVal = v => (v === null || v === undefined || v === '') ? '' : amtStr(v);
  const money2 = (label, fk, ph, val) => '<div><div class="flabel">' + label + '</div><input class="input" data-fk="' + fk + '" type="text" inputmode="decimal" placeholder="' + ph + '" value="' + esc(numVal(val)) + '"></div>';
  const text2 = (label, fk, ph, val) => '<div><div class="flabel">' + label + '</div><input class="input" data-fk="' + fk + '" type="text" placeholder="' + ph + '" value="' + esc(val === null || val === undefined ? '' : val) + '"></div>';

  let html = sheetHead(a ? 'Editar cuenta' : 'Nueva cuenta', a ? accTypeLabel(type) : 'Elige el tipo');
  html += '<div class="field"><label>Nombre</label><input class="input" data-fk="name" type="text" value="' + esc(d.name || '') + '" placeholder="' +
    (type === 'credito' ? 'Ej.: Visa Popular' : type === 'inversion' ? 'Ej.: Certificado BHD' : type === 'prestamo' ? 'Ej.: Préstamo personal' : type === 'deuda' ? 'Ej.: Le debo a mi hermano' : type === 'corriente' ? 'Ej.: Cuenta de nómina' : type === 'ahorro' ? 'Ej.: Ahorro vivienda' : 'Ej.: Efectivo de la casa') + '"></div>';
  html += '<div class="field"><span class="flabel">Tipo</span><div class="chips" data-group="atype">' +
    ACC_TYPES.map(t => '<button type="button" class="chip' + (t.v === type ? ' on' : '') + '" data-act="chip" data-group="atype" data-val="' + t.v + '" style="padding:6px 11px;font-size:13px">' + t.i + ' ' + t.n + '</button>').join('') + '</div></div>';

  if (type === 'credito') {
    // monedas de la tarjeta (multimoneda)
    let curList = Array.isArray(d.currencies) && d.currencies.length ? d.currencies.slice() : (a && a.balances ? Object.keys(a.balances) : [baseCur()]);
    if (!curList.length) curList = [baseCur()];
    const balMap = Object.assign({}, (a && a.balances) || {}, d.balances || {});
    if (!Object.keys(balMap).length && a && a.balance !== null && a.balance !== undefined) balMap[baseCur()] = a.balance;
    html += '<div class="field"><span class="flabel">Monedas de la tarjeta</span><div class="chips" data-group="acur">' +
      ALL_CURS.map(c => '<button type="button" class="chip' + (curList.indexOf(c) >= 0 ? ' on' : '') + '" data-act="acurtog" data-group="acur" data-val="' + c + '">' + esc(CUR_LABEL[c]) + '</button>').join('') +
      '</div><div class="hint">Marca todas las monedas de la tarjeta (por ejemplo RD$ y US$). Al registrar un gasto con ella la app pregunta la moneda; cada moneda lleva su propio balance.</div></div>';
    html += '<div class="row2" style="margin-top:14px">' + text2('Banco emisor', 'bank', 'Popular, BHD…', d.bank) + text2('Últimos 4 dígitos', 'last4', '1234', d.last4) + '</div>';
    const limMap = Object.assign({}, (a && a.limits) || {}, d.limits || {});
    if (!Object.keys(limMap).length && a && a.limit) limMap[curList[0] || baseCur()] = a.limit;
    curList.forEach(c => {
      html += '<div class="row2" style="margin-top:2px">' +
        '<div><div class="flabel">Balance a pagar (' + esc(CUR_LABEL[c] || c) + ')</div><input class="input" data-fk="bal_' + c + '" type="text" inputmode="decimal" placeholder="0" value="' + esc(numVal(balMap[c])) + '"></div>' +
        '<div><div class="flabel">Límite de crédito (' + esc(CUR_LABEL[c] || c) + ')</div><input class="input" data-fk="lim_' + c + '" type="text" inputmode="decimal" placeholder="Opcional" value="' + esc(numVal(limMap[c])) + '"></div>' +
        '</div>';
    });
    html += '<div class="row2">' + text2('Fecha de corte (día)', 'cutDay', '1–31', d.cutDay) + text2('Vencimiento del pago (día)', 'dueDay', '1–31', d.dueDay) + '</div>';
    html += '<div class="hint">Balance a la fecha: ' + esc(fmtDay(todayISO(), true)) + '. Cada moneda de la tarjeta lleva su propio balance a pagar y su propio límite de crédito.</div>';
    if (a && d.cutDay) html += cardCutBlock(a);
    html += '<label class="check"><input type="checkbox" data-fk="installments"' + (d.installments ? ' checked' : '') + '><span>Se puede usar a plazos (cuotas)</span></label>';
    html += '<div class="field" style="margin-top:8px">' + money2('Interés a plazos (% anual, si aplica)', 'instRate', '0 = sin interés', d.instRate) + '</div>';
  } else if (type === 'corriente' || type === 'ahorro' || type === 'debito') {
    const valIni = a && typeof a.openingBalance === 'number' ? a.openingBalance : d.balance;
    html += '<div class="row2" style="margin-top:14px">' + text2('Banco', 'bank', 'Popular, Banreservas…', d.bank) + money2('Saldo inicial (' + esc(baseCur()) + ')', 'balance', '0', valIni) + '</div>';
    html += '<div class="field">' + text2('Número de cuenta (completo)', 'acctNo', 'Ej.: 8123456789', d.acctNo) + '</div>';
    if (a) html += '<div class="help">Saldo actual: <b>' + money(accBalance(a)) + '</b> = saldo inicial ' + money(cashOpeningOf(a)) + ' ' + (cashMovesSum(a.id) < 0 ? '− ' + money(Math.abs(cashMovesSum(a.id))) : '+ ' + money(cashMovesSum(a.id))) + ' de movimientos registrados (gastos, ingresos, pagos y cuadres).</div>';
  } else if (type === 'efectivo') {
    const valIniE = a && typeof a.openingBalance === 'number' ? a.openingBalance : d.balance;
    html += '<div class="row2" style="margin-top:14px">' + money2('Saldo inicial', 'balance', '0', valIniE) + '<div></div></div>';
    if (a) html += '<div class="help">Saldo actual: <b>' + money(accBalance(a)) + '</b> (inicial + movimientos).</div>';
  } else if (type === 'prestamo') {
    html += '<div class="field">' + text2('Número de préstamo o cuenta (completo)', 'acctNo', 'Ej.: 001-2345678-9', d.acctNo) + '</div>';
    if (linked) {
      html += '<div class="row2" style="margin-top:2px">' + text2('Banco o acreedor', 'bank', 'BHD, Popular…', d.bank) + text2('Fecha de pago (día)', 'dueDay', '1–31', d.dueDay) + '</div>';
      html += '<div class="help">Balance a la fecha: <b>' + money(accBalance(a)) + '</b> (lo calcula la tabla de amortización). Tasa ' + (Number(linked.annualRate) || 0) + '% anual · ' + linked.months + ' meses · cuota ' + money(PFFin.loanSummary(linked, todayISO()).cuotaInicial) + (Number(linked.payment) > 0 ? ' (pactada)' : '') + '.</div>' +
        '<div class="btn-row"><button class="btn sm block" data-act="openLoanGo" data-id="' + linked.id + '">Ver tabla de amortización</button></div>' +
        '<div style="text-align:center;margin-top:6px"><button class="link-btn" data-act="openLoanForm" data-id="' + linked.id + '">Editar monto, tasa, plazo o cuota del préstamo</button></div>';
    } else {
      html += '<div class="row2" style="margin-top:2px">' + text2('Banco o acreedor', 'bank', 'BHD, Popular…', d.bank) + text2('Fecha de pago (día)', 'dueDay', '1–31', d.dueDay) + '</div>';
      html += '<div class="row2">' + money2('Balance a la fecha (saldo pendiente)', 'balance', '0', d.balance) + money2('Tasa anual (%)', 'rate', '18', d.rate) + '</div>';
      html += '<div class="row2">' + money2('Cuota mensual', 'payment', 'Opcional', d.payment) + text2('Plazo restante (meses)', 'months', '60', d.months) + '</div>';
      html += '<label class="check"><input type="checkbox" data-fk="linkLoan"' + (d.linkLoan ? ' checked' : '') + '><span>Crear también la tabla de amortización</span></label>' +
        '<div class="hint">Con saldo, tasa y plazo la app arma la tabla desde el próximo mes; el balance de la cuenta se actualiza con cada cuota.</div>';
    }
  } else if (type === 'deuda') {
    html += '<div class="row2" style="margin-top:14px">' + money2('Monto que debo (' + esc(baseCur()) + ')', 'balance', '0', d.balance) + text2('A quién le debo', 'bank', 'Ej.: Juan Pérez', d.bank) + '</div>';
    html += '<div class="row2">' + money2('Cuota acordada (opcional)', 'payment', 'Opcional', d.payment) + '<div><div class="flabel">Fecha de vencimiento (opcional)</div><input class="input" data-fk="dueDate" type="date" value="' + esc(d.dueDate || '') + '"></div></div>';
    html += '<div class="field"><label>Nota (opcional)</label><input class="input" data-fk="note" type="text" placeholder="Ej.: sin intereses, pagar en 3 partes" value="' + esc(d.note || '') + '"></div>';
    html += '<div class="hint">Esta deuda entra al patrimonio como deuda. Cuando la pagues desde «Transferir o pagar → Pago de deuda», su saldo baja.</div>';
  } else if (type === 'inversion') {
    html += '<div class="row2" style="margin-top:14px">' + text2('Banco o institución', 'bank', 'BHD, Popular, puesto de bolsa…', d.bank) + text2('Instrumento', 'instrument', 'Certificado, fondo, acciones…', d.instrument) + '</div>';
    html += '<div class="row2">' + money2('Monto invertido o aportado', 'invested', '0', d.invested) + money2('Valor actual', 'balance', '0', d.balance) + '</div>';
    html += '<div class="row2">' + money2('Tasa anual (%)', 'rate', 'Opcional', d.rate) + '<div><div class="flabel">Vencimiento (opcional)</div><input class="input" data-fk="maturity" type="date" value="' + esc(d.maturity || '') + '"></div></div>';
    html += '<div class="hint">La ganancia se calcula como valor actual − monto invertido.</div>';
  }

  html += '<div class="btn-row sheet-foot">' + (a ? '<button class="btn danger" data-act="deleteAcc" data-id="' + a.id + '">Eliminar</button>' : '<button class="btn" data-act="closeSheet">Cancelar</button>') +
    '<button class="btn primary" data-act="saveAcc" data-id="' + (a ? a.id : '') + '">' + (a ? 'Guardar' : 'Agregar') + '</button></div>';
  if (a && ['credito', 'corriente', 'ahorro', 'debito', 'efectivo'].indexOf(type) >= 0) {
    html += '<div class="btn-row" style="margin-top:10px"><button class="btn sm block" data-act="openReconcile" data-id="' + a.id + '">⚖️ Cuadrar el saldo (asiento de cuadre)</button></div>';
  }
  openSheet(html);
}

/* ---------- asiento de cuadre: igualar el saldo de la app al saldo real ---------- */
function reconcileVals(a) {
  if (!a) return [];
  if (a.type === 'credito') {
    const bal = accBalances(a) || {};
    return accCurrencies(a).map(c => ({ cur: c, val: round2(Number(bal[c]) || 0) }));
  }
  return [{ cur: baseCur(), val: round2(Number(a.balance) || 0) }];
}
function openReconcileSheet(id) {
  const a = accById(id);
  if (!a) return;
  const isCard = a.type === 'credito';
  const vals = reconcileVals(a);
  let html = sheetHead('Cuadre de ' + a.name, 'Igualas el saldo de la app al saldo real y la diferencia queda como asiento de cuadre');
  html += '<div class="card tight"><div class="small">Saldo según la app</div>' +
    '<div style="font-size:26px;font-weight:800;letter-spacing:-.02em">' + esc(vals.map(v => money(v.val, 2, v.cur)).join(' · ')) + '</div>' +
    '<div class="small" style="margin-top:2px">' + (isCard ? 'Balance a pagar' : 'Balance a la fecha') + (isCard ? ' (en cada moneda)' : '') + '</div></div>';
  vals.forEach(v => {
    html += '<div class="field"><label>Saldo real en ' + esc(CUR_LABEL[v.cur] || v.cur) + ' — ' + (isCard ? 'lo que debes según el banco' : 'lo que hay en el banco') + '</label>' +
      '<div class="amount-wrap"><span class="cur">' + esc(curSym(v.cur)) + '</span>' +
      '<input data-fk="real_' + v.cur + '" type="text" inputmode="decimal" autocomplete="off" placeholder="0" value="' + esc(amtStr(v.val)) + '"></div></div>';
  });
  html += '<div class="row2"><div><div class="flabel">Fecha</div><input class="input" data-fk="rcDate" type="date" value="' + esc(todayISO()) + '"></div>' +
    '<div><div class="flabel">Nota (opcional)</div><input class="input" data-fk="rcNote" type="text" placeholder="Ej.: comisión, redondeo, cargo no registrado" value=""></div></div>';
  html += '<div class="hint">Solo cambia lo que difiera: la app calcula la diferencia y la registra como asiento «Cuadre» en Transferencias y pagos (no entra en presupuesto, gastos por categoría ni reportes de gasto). Si eliminas el cuadre, el saldo vuelve a como estaba.</div>';
  html += '<div class="btn-row sheet-foot"><button class="btn" data-act="openAcc" data-id="' + a.id + '">Volver</button>' +
    '<button class="btn primary" data-act="saveReconcile" data-id="' + a.id + '">Registrar cuadre</button></div>';
  openSheet(html);
}
function saveReconcileFromSheet(id) {
  const a = accById(id);
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!a || !sh) return;
  const v = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.value : ''; };
  const date = v('rcDate') || todayISO();
  const note = v('rcNote').trim();
  const difs = [];
  reconcileVals(a).forEach(x => {
    const raw = v('real_' + x.cur);
    if (raw === '' || raw === null) return;
    const val = PFParsers.parseAmount(raw);
    if (val === null || isNaN(val)) return;
    const d = round2(val - x.val);
    if (Math.abs(d) >= 0.005) difs.push({ cur: x.cur, delta: d });
  });
  if (!difs.length) { toast('El saldo coincide: no hay diferencia que cuadrar'); return; }
  S.transfers = Array.isArray(S.transfers) ? S.transfers : [];
  difs.forEach(x => {
    const applied = [];
    const ap = accBalanceDelta(a, x.cur, x.delta);
    if (ap) applied.push(ap);
    const abs = round2(Math.abs(x.delta));
    S.transfers.push({
      id: uid(), date: date, kind: 'ajuste', fromId: a.id, toId: null, amount: abs, cur: x.cur,
      amountBase: round2(abs * (x.cur === baseCur() ? 1 : (fxRate(x.cur) || 1))),
      note: note, applied: applied, createdAt: Date.now(), delta: round2(x.delta)
    });
  });
  saveState();
  closeSheet();
  UI.month = monthKey(date);
  render();
  toast('Cuadre registrado: ' + difs.map(x => (x.delta > 0 ? '+' : '−') + money(Math.abs(x.delta), 2, x.cur)).join(' · '));
}

function accSheetRead() {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return {};
  const val = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.value : ''; };
  const chk = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.checked : false; };
  const out = {
    name: val('name').trim(), bank: val('bank').trim(), last4: val('last4').trim(), acctNo: val('acctNo').trim(),
    limit: val('limit'), balance: val('balance'), invested: val('invested'), rate: val('rate'),
    cutDay: val('cutDay'), dueDay: val('dueDay'), months: val('months'), payment: val('payment'),
    instrument: val('instrument').trim(), maturity: val('maturity'), linkLoan: chk('linkLoan'),
    dueDate: val('dueDate'), note: val('note').trim(),
    installments: chk('installments'), instRate: val('instRate')
  };
  const curChips = sh.querySelectorAll('.chip[data-group="acur"]');
  if (curChips.length) {
    out.currencies = Array.prototype.filter.call(curChips, b => b.classList.contains('on')).map(b => b.getAttribute('data-val'));
    out.balances = {};
    out.limits = {};
    out.currencies.forEach(c => { out.balances[c] = val('bal_' + c); out.limits[c] = val('lim_' + c); });
  }
  return out;
}

function changeAccType(type) {
  const sh = document.querySelector('#sheetRoot .sheet');
  const btn = sh ? sh.querySelector('[data-act="saveAcc"]') : null;
  const id = btn ? btn.getAttribute('data-id') : '';
  const v = accSheetRead();
  if (!sh || !sh.querySelector('[data-fk="linkLoan"]')) delete v.linkLoan;
  if (!sh || !sh.querySelector('.chip[data-group="acur"]')) { delete v.currencies; delete v.balances; }
  if (!sh || !sh.querySelector('[data-fk="installments"]')) { delete v.installments; delete v.instRate; }
  v.type = type;
  openAccSheet(id || null, v);
}

function toggleAccCur(cur) {
  const sh = document.querySelector('#sheetRoot .sheet');
  const btn = sh ? sh.querySelector('[data-act="saveAcc"]') : null;
  const id = btn ? btn.getAttribute('data-id') : '';
  const v = accSheetRead();
  let list = (v.currencies || [baseCur()]).slice();
  const i = list.indexOf(cur);
  if (i >= 0) list.splice(i, 1); else list.push(cur);
  if (!list.length) list = [baseCur()];
  list = ALL_CURS.filter(c => list.indexOf(c) >= 0);
  v.currencies = list;
  openAccSheet(id || null, v);
}

function saveAccFromSheet(id) {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return;
  const f = accSheetRead();
  if (!f.name) { toast('Escribe un nombre'); return; }
  const typeEl = sh.querySelector('.chip.on[data-group="atype"]');
  const type = typeEl ? typeEl.getAttribute('data-val') : 'credito';
  let acc;
  if (type === 'credito') {
    const currencies = (f.currencies && f.currencies.length ? f.currencies : [baseCur()]);
    const balances = {};
    const limits = {};
    let limBase = 0, hasLimit = false;
    currencies.forEach(c => {
      const v = parseOrNull(f.balances ? f.balances[c] : null);
      balances[c] = v === null ? 0 : v;
      const lv = parseOrNull(f.limits ? f.limits[c] : null);
      if (lv !== null && lv > 0) { limits[c] = lv; hasLimit = true; limBase += lv * (c === baseCur() ? 1 : (fxRate(c) || 1)); }
    });
    const data = {
      type: type, name: f.name.slice(0, 60), bank: f.bank, last4: f.last4,
      currencies: currencies, balances: balances, currency: currencies[0],
      limits: hasLimit ? limits : null, limit: hasLimit ? round2(limBase) : null,
      cutDay: intOrNull(f.cutDay), dueDay: intOrNull(f.dueDay),
      installments: !!f.installments, instRate: parseOrNull(f.instRate)
    };
    data.balance = round2(currencies.reduce((s, c) => s + balances[c] * (c === baseCur() ? 1 : (fxRate(c) || 1)), 0));
    if (id) {
      acc = accById(id);
      if (acc) { delete acc.invested; delete acc.rate; delete acc.months; delete acc.maturity; delete acc.instrument; delete acc.payment; delete acc.invested; Object.assign(acc, data); }
    } else { acc = Object.assign({ id: uid() }, data); S.accounts.push(acc); }
  } else {
    const data = {
      type: type, name: f.name.slice(0, 60), bank: f.bank, last4: f.acctNo ? f.acctNo.replace(/[^0-9A-Za-z]/g, '').slice(-4) : f.last4,
      acctNo: f.acctNo,
      limit: parseOrNull(f.limit), cutDay: intOrNull(f.cutDay), dueDay: intOrNull(f.dueDay),
      balance: parseOrNull(f.balance), invested: parseOrNull(f.invested), rate: parseOrNull(f.rate),
      months: intOrNull(f.months), payment: parseOrNull(f.payment),
      instrument: f.instrument, maturity: f.maturity || '', dueDate: f.dueDate || '', note: f.note || ''
    };
    if (['efectivo', 'corriente', 'ahorro', 'debito'].indexOf(type) >= 0) {
      const typedIni = parseOrNull(f.balance);
      data.openingBalance = round2(typedIni === null ? 0 : typedIni);
      data.balance = data.openingBalance;
      data.balTs = Date.now();
    }
    if (id) {
      acc = accById(id);
      if (acc) { delete acc.currencies; delete acc.balances; delete acc.installments; delete acc.instRate; delete acc.last4; Object.assign(acc, data); }
    } else { acc = Object.assign({ id: uid() }, data); S.accounts.push(acc); }
  }
  let msg = 'Cuenta guardada';
  if (acc && type === 'prestamo' && !acc.loanId && f.linkLoan && Number(acc.balance) > 0 && acc.rate !== null) {
    const months = acc.months && acc.months > 0 ? acc.months : 12;
    const loan = {
      id: uid(), name: acc.name, principal: Number(acc.balance), annualRate: Number(acc.rate),
      months: months, startDate: PFFin.addMonthsISO(todayISO(), 1),
      payment: Number(acc.payment) > 0 ? Number(acc.payment) : null,
      method: 'frances', insurance: 0, overrides: {}, createdAt: Date.now()
    };
    S.loans.push(loan);
    acc.loanId = loan.id;
    msg = 'Cuenta guardada. Se creó su tabla de amortización.';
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
  const extra = a.loanId ? ' La tabla de amortización se conserva en Cuentas.' : '';
  if (!confirm('¿Eliminar «' + a.name + '»?' + extra)) return;
  markTomb(id); S.accounts = S.accounts.filter(x => x.id !== id);
  if (S.settings.apCardId === id) S.settings.apCardId = null;
  if (S.settings.apLastCardId === id) S.settings.apLastCardId = null;
  saveState();
  closeSheet();
  render();
  toast('Cuenta eliminada');
}

/* vínculo con la tabla de amortización */
function linkAccountToLoan(loan) {
  let acc = S.accounts.find(a => a.loanId === loan.id);
  if (acc) {
    acc.name = loan.name || acc.name;
    acc.rate = loan.annualRate;
    acc.months = loan.months;
    acc.payment = loan.payment || null;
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
function accForLoan(loanId) {
  return S.accounts.find(a => a.loanId === loanId) || null;
}
