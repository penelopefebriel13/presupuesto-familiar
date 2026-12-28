/* Presupuesto Familiar — núcleo: estado, formato, navegación, Inicio y Gastos */
'use strict';

const LS_KEY = 'pf_v_1';
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ICONS = {
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.08a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56h.08a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.08a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1.03z"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/></svg>'
};

/* ---------- utilidades ---------- */
function uid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID().slice(0, 13);
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
function pad2(n) { return String(n).padStart(2, '0'); }
function todayISO() { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function monthKey(iso) { return String(iso).slice(0, 7); }
function shiftMonth(key, delta) { const p = key.split('-').map(Number); const d = new Date(Date.UTC(p[0], p[1] - 1 + delta, 1)); return d.toISOString().slice(0, 7); }
function monthLabel(key) { const p = key.split('-').map(Number); const m = MONTHS[p[1] - 1]; return m.charAt(0).toUpperCase() + m.slice(1) + ' ' + p[0]; }
function monthShort(key) { const p = key.split('-').map(Number); return MONTHS[p[1] - 1].slice(0, 3) + ' ' + p[0]; }
function daysInMonth(key) { const p = key.split('-').map(Number); return new Date(p[0], p[1], 0).getDate(); }
function fmtDay(iso, withYear) {
  if (!iso) return '';
  const p = iso.split('-').map(Number);
  return p[2] + ' ' + MONTHS[p[1] - 1].slice(0, 3) + (withYear ? ' ' + p[0] : '');
}
function fmtDateLong(iso) {
  if (!iso) return '';
  const p = iso.split('-').map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  return dias[d.getDay()] + ' ' + p[2] + ' de ' + MONTHS[p[1] - 1];
}
function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function num(v) {
  if (v === null || v === undefined) return NaN;
  const s = String(v).trim().replace(/\s/g, '').replace(/,/g, '.');
  if (s === '') return NaN;
  return Number(s);
}
function round2(x) { return PFFin.round2(x); }

let _fmtCache = {};
function money(n, dec) {
  const d = dec === undefined ? 2 : dec;
  const cur = (S && S.settings && S.settings.currency) || 'DOP';
  const key = cur + '|' + d;
  try {
    if (!_fmtCache[key]) _fmtCache[key] = new Intl.NumberFormat('es-DO', { style: 'currency', currency: cur, minimumFractionDigits: d, maximumFractionDigits: d });
    return _fmtCache[key].format(Number(n) || 0);
  } catch (e) {
    return '$' + (Number(n) || 0).toFixed(d);
  }
}
function m0(n) { return money(n, 0); }
let _shortFmt = null;
function mShort(n) { // miles sin símbolo de moneda, para tablas estrechas
  try {
    if (!_shortFmt) _shortFmt = new Intl.NumberFormat('es-DO', { maximumFractionDigits: 0 });
    return _shortFmt.format(Number(n) || 0);
  } catch (e) { return String(Math.round(Number(n) || 0)); }
}
function pct(x, dec) { return (Number(x) * 100).toFixed(dec === undefined ? 0 : dec) + '%'; }
function curSymbol() { const c = S.settings.currency; return ({ DOP: 'RD$', USD: 'US$', EUR: '€' })[c] || '$'; }

/* ---------- estado ---------- */
function defaultState() {
  const cats = [
    ['Supermercado', '🛒'], ['Comida y restaurantes', '🍽️'], ['Transporte y combustible', '⛽'],
    ['Casa y alquiler', '🏠'], ['Servicios (luz, agua, internet)', '💡'], ['Teléfono y planes', '📱'],
    ['Salud', '🏥'], ['Educación', '🎓'], ['Ropa y calzado', '👕'], ['Entretenimiento', '🎬'],
    ['Auto', '🚗'], ['Deudas y préstamos', '💳'], ['Impuestos', '🧾'], ['Mascotas', '🐶'],
    ['Hogar y ferretería', '🔧'], ['Viajes', '✈️'], ['Regalos', '🎁'], ['Otros', '📦']
  ];
  return {
    v: 1,
    settings: { currency: 'DOP', scale: '2026', brackets: null, itbis: 18, afp: 2.87, sfs: 3.04, salaryMode: 'tss' },
    categories: cats.map(c => ({ id: uid(), name: c[0], emoji: c[1], budget: null, itbis: /Supermercado|Comida|Entretenimiento|Hogar/.test(c[0]) })),
    accounts: [
      { id: uid(), name: 'Efectivo', type: 'efectivo', bank: '', last4: '' },
      { id: uid(), name: 'Apple Pay', type: 'wallet', bank: '', last4: '' }
    ],
    expenses: [],
    loans: []
  };
}

function loadState() {
  let st = null;
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) st = JSON.parse(raw);
  } catch (e) { st = null; }
  if (!st || st.v !== 1) return defaultState();
  const d = defaultState();
  st.settings = Object.assign({}, d.settings, st.settings || {});
  st.categories = Array.isArray(st.categories) && st.categories.length ? st.categories : d.categories;
  st.accounts = Array.isArray(st.accounts) ? st.accounts : d.accounts;
  st.expenses = Array.isArray(st.expenses) ? st.expenses : [];
  st.loans = Array.isArray(st.loans) ? st.loans : [];
  return st;
}
function saveState() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(S)); }
  catch (e) { toast('No se pudo guardar en el teléfono: ' + e.message); }
}

let S = loadState();

const UI = {
  view: 'inicio',
  prev: 'inicio',
  month: monthKey(todayISO()),
  q: '',
  cat: 'all',
  allMonths: false,
  loanId: null,
  imp: null,
  tax: null,
  hist: []
};

/* ---------- consultas ---------- */
function expensesOfMonth(key) { return S.expenses.filter(e => e.date.slice(0, 7) === key); }
function catById(id) { return S.categories.find(c => c.id === id) || null; }
function accById(id) { return S.accounts.find(a => a.id === id) || null; }
function catName(id) { const c = catById(id); return c ? c.name : 'Sin categoría'; }
function catEmoji(id) { const c = catById(id); return c ? c.emoji : '📦'; }
function loanById(id) { return S.loans.find(l => l.id === id) || null; }
function sortExpenses(list) {
  return list.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0)));
}

/* ---------- avisos y hojas ---------- */
let _toastT = null;
function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(_toastT);
  _toastT = setTimeout(() => el.classList.remove('show'), 2400);
}
function openSheet(inner) {
  const root = document.getElementById('sheetRoot');
  root.innerHTML = '<div class="sheet-backdrop" data-act="backdrop"><div class="sheet" role="dialog" aria-modal="true">' + inner + '</div></div>';
  document.body.style.overflow = 'hidden';
  const sh = root.querySelector('.sheet');
  if (sh) sh.scrollTop = 0;
}
function closeSheet() {
  document.getElementById('sheetRoot').innerHTML = '';
  document.body.style.overflow = '';
}
function sheetHead(title, sub) {
  return '<div class="grabber"></div><div class="sheet-head"><div><h2>' + esc(title) + '</h2>' + (sub ? '<div class="small">' + esc(sub) + '</div>' : '') + '</div><button class="x" data-act="closeSheet" aria-label="Cerrar">✕</button></div>';
}
function vhead(title, opts) {
  opts = opts || {};
  const back = opts.back ? '<button class="icon-btn" data-act="back" aria-label="Volver">' + ICONS.back + '</button>' : '';
  const right = opts.right !== undefined ? opts.right : '<button class="icon-btn" data-act="go" data-view="ajustes" aria-label="Ajustes">' + ICONS.gear + '</button>';
  const sub = opts.sub ? '<span class="sub">' + esc(opts.sub) + '</span>' : '';
  return '<header class="vhead">' + back + '<h1>' + esc(title) + sub + '</h1>' + right + '</header>';
}
function monthNav() {
  return '<div class="monthnav">' +
    '<button data-act="month" data-d="-1" aria-label="Mes anterior">‹</button>' +
    '<span>' + monthLabel(UI.month) + '</span>' +
    '<button data-act="month" data-d="1" aria-label="Mes siguiente">›</button></div>';
}

/* ---------- navegación ---------- */
const ROOT_VIEWS = { inicio: 1, gastos: 1, prestamos: 1, impuestos: 1 };
function go(view, opts) {
  opts = opts || {};
  if (UI.view !== view) {
    if (ROOT_VIEWS[view]) UI.hist = [];
    else UI.hist.push(UI.view);
  }
  UI.view = view;
  if (opts.loanId !== undefined) UI.loanId = opts.loanId;
  render();
  window.scrollTo(0, 0);
}
function back() {
  const prev = UI.hist.pop();
  if (prev) {
    UI.view = prev;
    render();
    window.scrollTo(0, 0);
    return;
  }
  go(UI.view === 'prestamo' ? 'prestamos' : 'inicio');
}
const TAB_OF = { inicio: 'inicio', gastos: 'gastos', prestamos: 'prestamos', prestamo: 'prestamos', impuestos: 'impuestos' };

function render() {
  const el = document.getElementById('view');
  let html = '';
  switch (UI.view) {
    case 'inicio': html = viewInicio(); break;
    case 'gastos': html = viewGastos(); break;
    case 'prestamos': html = viewPrestamos(); break;
    case 'prestamo': html = viewPrestamo(); break;
    case 'impuestos': html = viewImpuestos(); break;
    case 'reporte': html = viewReporte(); break;
    case 'ajustes': html = viewAjustes(); break;
    case 'categorias': html = viewCategorias(); break;
    case 'cuentas': html = viewCuentas(); break;
    case 'importar': html = viewImportar(); break;
    case 'applepay': html = viewApplePay(); break;
    case 'respaldo': html = viewRespaldo(); break;
    default: html = viewInicio();
  }
  el.innerHTML = html;
  const active = TAB_OF[UI.view] || '';
  document.querySelectorAll('#tabbar .tab[data-view]').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-view') === active);
  });
}

/* ---------- Inicio ---------- */
function expenseRow(e) {
  const acc = accById(e.accId);
  const cn = catName(e.catId);
  const parts = [];
  if (!e.desc || e.desc.trim().toLowerCase() !== cn.toLowerCase()) parts.push(cn);
  if (acc) parts.push(acc.name);
  if (e.method === 'applepay') parts.push('Apple Pay');
  if (e.method === 'importado') parts.push('Importado');
  return '<button class="row" data-act="openExpense" data-id="' + e.id + '">' +
    '<span class="ricon">' + catEmoji(e.catId) + '</span>' +
    '<span class="rmain"><span class="rtitle">' + esc(e.desc || catName(e.catId)) + '</span>' +
    '<span class="rsub">' + esc(parts.join(' · ')) + '</span></span>' +
    '<span class="ramt">' + money(e.amount) + '</span></button>';
}

function viewInicio() {
  const k = UI.month;
  const today = todayISO();
  const ex = expensesOfMonth(k);
  const spent = round2(ex.reduce((a, e) => a + e.amount, 0));
  const budget = round2(S.categories.reduce((a, c) => a + (Number(c.budget) || 0), 0));
  const dim = daysInMonth(k);
  const isCur = k === monthKey(today);
  const dayN = isCur ? Number(today.slice(8, 10)) : dim;
  const avg = spent / Math.max(1, dayN);
  const proj = avg * dim;
  const ratio = budget > 0 ? spent / budget : 0;
  const rest = budget - spent;

  let verdict = '';
  if (budget > 0) {
    if (ratio <= 0.75) verdict = '🟢 Vas bien';
    else if (ratio <= 1) verdict = '🟡 Justo: queda poco margen';
    else verdict = '🔴 Presupuesto excedido';
  }

  // por categoría
  const byCat = {};
  ex.forEach(e => { const id = e.catId || '_'; byCat[id] = (byCat[id] || 0) + e.amount; });
  const cats = S.categories.map(c => ({ c: c, spent: byCat[c.id] || 0 })).filter(x => x.spent > 0 || (Number(x.c.budget) || 0) > 0);
  const otherSpent = Object.keys(byCat).filter(id => !catById(id)).reduce((a, id) => a + byCat[id], 0);
  const maxSpent = Math.max(1, ...cats.map(x => x.spent));
  cats.sort((a, b) => b.spent - a.spent);
  const topCats = cats.slice(0, 6);

  // préstamos con cuota este mes
  const loanRows = [];
  S.loans.forEach(l => {
    const s = PFFin.loanSummary(l, today);
    s.rows.forEach(r => {
      if (r.date && r.date.slice(0, 7) === k && r.n > s.paidCount) {
        loanRows.push({ l: l, r: r, paidCount: s.paidCount });
      }
    });
  });
  loanRows.sort((a, b) => (a.r.date < b.r.date ? -1 : 1));

  let html = vhead('Presupuesto', {
    sub: S.settings.currency === 'DOP' ? 'RD$ · pesos dominicanos' : S.settings.currency,
    right: '<button class="icon-btn" data-act="go" data-view="reporte" aria-label="Reporte semanal">' + ICONS.chart + '</button>' +
      '<button class="icon-btn" data-act="go" data-view="ajustes" aria-label="Ajustes">' + ICONS.gear + '</button>'
  });
  html += '<div class="vbody">';

  // hero
  html += '<section class="card hero">' +
    '<div class="label">Gastado en ' + esc(MONTHS[Number(k.slice(5, 7)) - 1]) + '</div>' +
    '<div class="big">' + money(spent) + '</div>' +
    (budget > 0 ? '<div class="bar' + (ratio > 1 ? ' over' : '') + '"><i style="width:' + Math.min(100, ratio * 100).toFixed(1) + '%"></i></div>' +
      '<div class="meta"><span>Presupuesto <b>' + m0(budget) + '</b></span><span>' + (rest >= 0 ? 'Quedan' : 'Excedido por') + ' <b>' + m0(Math.abs(rest)) + '</b></span></div>' +
      (verdict ? '<div class="verdict">' + verdict + '</div>' : '') +
      '<div class="small" style="margin-top:10px;opacity:.85">' + esc(pct(ratio, 0)) + ' del presupuesto usado</div>'
      : '<div class="small" style="opacity:.9">Aún no has asignado presupuesto por categoría.</div>' +
      '<div class="btn-row"><button class="btn ghost" style="background:rgba(255,255,255,.16);border-color:transparent;color:#fff" data-act="go" data-view="categorias">Asignar presupuesto</button></div>') +
    '</section>';

  // KPIs
  html += '<div class="grid2">' +
    '<div class="kpi"><div class="k">Promedio diario</div><div class="v">' + m0(avg) + '</div><div class="s">' + dayN + ' día' + (dayN === 1 ? '' : 's') + ' del mes</div></div>' +
    '<div class="kpi"><div class="k">Proyección del mes</div><div class="v' + (budget > 0 && proj > budget ? ' neg' : '') + '">' + m0(proj) + '</div><div class="s">al ritmo actual</div></div>' +
    '<div class="kpi"><div class="k">Movimientos</div><div class="v">' + ex.length + '</div><div class="s">' + (ex.length ? 'mayor: ' + m0(Math.max.apply(null, ex.map(e => e.amount))) : 'sin gastos') + '</div></div>' +
    '<div class="kpi"><div class="k">' + (budget > 0 ? 'Restante por día' : 'Presupuesto') + '</div><div class="v' + (budget > 0 && rest < 0 ? ' neg' : '') + '">' + (budget > 0 ? m0(Math.max(0, rest) / Math.max(1, dim - dayN + 1)) : m0(budget)) + '</div><div class="s">' + (budget > 0 ? (rest >= 0 ? 'queda el mes' : 'sin margen') : 'sin asignar') + '</div></div>' +
    '</div>';

  // acciones
  html += '<div class="btn-row">' +
    '<button class="btn primary" data-act="newExpense">＋ Registrar gasto</button>' +
    '<button class="btn soft" data-act="newApplePay"> Apple Pay</button>' +
    '</div>';
  html += '<div class="btn-row" style="margin-top:10px"><button class="btn block" data-act="go" data-view="importar">⇪ Importar estado de cuenta</button></div>';

  // reporte semanal
  const wS = weekStartOf(today), wE = isoAddDays(wS, 6);
  const wTotal = round2(S.expenses.filter(e => e.date >= wS && e.date <= wE).reduce((a, e) => a + e.amount, 0));
  html += '<button class="card tight" style="width:100%;display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:10px;text-align:left" data-act="go" data-view="reporte">' +
    '<span><span class="rtitle">📊 Reporte de la semana</span><br><span class="rsub">' + fmtDay(wS) + ' – ' + fmtDay(wE) + ' · por categoría, listo para correo</span></span>' +
    '<span class="ramt">' + money(wTotal, 0) + '</span></button>';

  // por categoría
  html += '<div class="section-title"><h2>Por categoría</h2><button class="link-btn" data-act="go" data-view="categorias">Editar</button></div>';
  if (!topCats.length && !otherSpent) {
    html += '<div class="card"><div class="small">Aún no hay gastos en ' + monthLabel(k).toLowerCase() + '. Toca «Registrar gasto» para empezar.</div></div>';
  } else {
    html += '<div class="card">';
    topCats.forEach(x => {
      const b = Number(x.c.budget) || 0;
      const r = b > 0 ? x.spent / b : null;
      const over = b > 0 && x.spent > b;
      html += '<div class="catbar">' +
        '<div class="cb-top"><b>' + x.c.emoji + ' ' + esc(x.c.name) + '</b><span>' + money(x.spent, 0) + (b > 0 ? ' / ' + m0(b) : '') + '</span></div>' +
        '<div class="bar dark' + (over ? ' over' : '') + '"><i style="width:' + (b > 0 ? Math.min(100, r * 100) : Math.min(100, x.spent / maxSpent * 100)).toFixed(1) + '%;' + (b > 0 ? '' : 'opacity:.35') + '"></i></div>' +
        (b > 0 ? '<div class="small" style="margin-top:4px">' + (over ? 'Excedida por ' + money(x.spent - b, 0) : 'Quedan ' + money(b - x.spent, 0)) + '</div>' : '<div class="small" style="margin-top:4px">Sin presupuesto</div>') +
        '</div>';
    });
    if (otherSpent) html += '<div class="catbar"><div class="cb-top"><b>📦 Sin categoría</b><span>' + money(otherSpent, 0) + '</span></div></div>';
    html += '</div>';
    if (cats.length > 6) html += '<div class="small" style="margin:8px 2px 0">Y ' + (cats.length - 6) + ' categoría' + (cats.length - 6 === 1 ? '' : 's') + ' más con movimientos o presupuesto.</div>';
  }

  // préstamos del mes
  if (loanRows.length) {
    html += '<div class="section-title"><h2>Cuotas de préstamos · ' + esc(MONTHS[Number(k.slice(5, 7)) - 1]) + '</h2><button class="link-btn" data-act="tab" data-view="prestamos">Ver</button></div><div class="rows">';
    loanRows.slice(0, 4).forEach(x => {
      const sub = 'Cuota ' + x.r.n + ' de ' + x.l.months + ' · ' + fmtDay(x.r.date) + (x.r.extra > 0 ? ' · abono ' + m0(x.r.extra) : '');
      html += '<button class="row" data-act="openLoan" data-id="' + x.l.id + '">' +
        '<span class="ricon">🏦</span><span class="rmain"><span class="rtitle">' + esc(x.l.name || 'Préstamo') + '</span><span class="rsub">' + esc(sub) + '</span></span>' +
        '<span class="ramt">' + money(x.r.cuota) + '</span></button>';
    });
    html += '</div>';
  }

  // últimos movimientos
  const recent = sortExpenses(ex).slice(0, 5);
  if (recent.length) {
    html += '<div class="section-title"><h2>Últimos movimientos</h2><button class="link-btn" data-act="tab" data-view="gastos">Ver todos</button></div><div class="rows">' + recent.map(expenseRow).join('') + '</div>';
  }

  html += '<p class="small" style="margin:18px 2px 0">Los datos viven solo en este teléfono. Exporta un respaldo en Ajustes → Respaldo.</p>';
  html += '</div>';
  return html;
}

/* ---------- Gastos ---------- */
function filteredExpenses() {
  let list = UI.allMonths ? S.expenses.slice() : expensesOfMonth(UI.month);
  const q = UI.q.trim().toLowerCase();
  if (q) list = list.filter(e => (String(e.desc || '') + ' ' + catName(e.catId) + ' ' + ((accById(e.accId) || {}).name || '')).toLowerCase().indexOf(q) >= 0);
  if (UI.cat === '_none') list = list.filter(e => !catById(e.catId));
  else if (UI.cat !== 'all') list = list.filter(e => e.catId === UI.cat);
  return sortExpenses(list);
}

function gastosListHtml() {
  const list = filteredExpenses();
  if (!list.length) {
    return '<div class="card"><div class="empty"><div class="e-ico">🧾</div><p>' + (UI.q || UI.cat !== 'all' ? 'No hay gastos con ese filtro.' : 'No hay gastos registrados en ' + monthLabel(UI.month).toLowerCase() + '.') + '</p>' +
      '<button class="btn primary sm" data-act="newExpense">＋ Registrar el primero</button></div></div>';
  }
  let html = '<div class="rows">';
  let lastDate = null, dayTotal = 0, buf = [];
  const withYear = UI.allMonths || String(UI.month).slice(0, 4) !== todayISO().slice(0, 4);
  const flush = () => {
    if (lastDate === null) return;
    html += '<div class="dayhead"><span>' + esc(fmtDay(lastDate, withYear)) + '</span><span>' + money(dayTotal) + '</span></div>' + buf.join('');
  };
  list.forEach(e => {
    if (e.date !== lastDate) {
      flush();
      lastDate = e.date; dayTotal = 0; buf = [];
    }
    buf.push(expenseRow(e));
    dayTotal += e.amount;
  });
  flush();
  html += '</div>';
  const total = round2(list.reduce((a, e) => a + e.amount, 0));
  html += '<div class="card tight" style="margin-top:12px;display:flex;justify-content:space-between;align-items:center"><span class="small">' + list.length + ' movimiento' + (list.length === 1 ? '' : 's') + '</span><b>' + money(total) + '</b></div>';
  return html;
}

function viewGastos() {
  const ex = expensesOfMonth(UI.month);
  let html = vhead('Gastos', { right: '<button class="icon-btn" data-act="go" data-view="importar" aria-label="Importar estado de cuenta">⇪</button>' });
  html += '<div class="vbody">';
  html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">' +
    monthNav() +
    '<button class="chip' + (UI.allMonths ? ' on' : '') + '" data-act="toggleAllMonths">' + (UI.allMonths ? '✓ ' : '') + 'Todos los meses</button>' +
    '</div>';
  html += '<div class="field" style="margin-top:12px"><input class="input" type="search" placeholder="Buscar comercio, categoría o cuenta" value="' + esc(UI.q) + '" data-fk="search" autocomplete="off"></div>';
  // chips de categoría
  const used = {};
  S.expenses.forEach(e => { used[e.catId] = (used[e.catId] || 0) + 1; });
  html += '<div class="chips scroll" style="margin-bottom:4px">' +
    '<button class="chip' + (UI.cat === 'all' ? ' on' : '') + '" data-act="filterCat" data-val="all">Todas</button>';
  S.categories.filter(c => used[c.id]).forEach(c => {
    html += '<button class="chip' + (UI.cat === c.id ? ' on' : '') + '" data-act="filterCat" data-val="' + c.id + '">' + c.emoji + ' ' + esc(c.name) + '</button>';
  });
  html += '</div>';
  html += '<div id="glist" style="margin-top:12px">' + gastosListHtml() + '</div>';
  html += '</div>';
  return html;
}
