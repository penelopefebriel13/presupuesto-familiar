/* Presupuesto Familiar — núcleo: estado, formato, navegación, Inicio y Gastos */
'use strict';

const LS_KEY = 'pf_v_1';
const BUILD = 'pf-v53';   // versión publicada (debe coincidir con CACHE en sw.js)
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
function money(n, dec, cur) {
  const d = dec === undefined ? 2 : dec;
  const c = cur || (S && S.settings && S.settings.currency) || 'DOP';
  const key = c + '|' + d;
  try {
    if (!_fmtCache[key]) _fmtCache[key] = new Intl.NumberFormat('es-DO', { style: 'currency', currency: c, minimumFractionDigits: d, maximumFractionDigits: d });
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
function curSym(cur) { const c = cur || (S.settings.currency || 'DOP'); return ({ DOP: 'RD$', USD: 'US$', EUR: '€' })[c] || '$'; }
function curSymbol(cur) { return curSym(cur); }
/* monto del gasto convertido a la moneda base (para totales, presupuestos y reportes) */
function amtBase(e) {
  if (!e) return 0;
  if (e.amountBase !== undefined && e.amountBase !== null) return Number(e.amountBase) || 0;
  const cur = e.currency || (S.settings.currency || 'DOP');
  if (cur === (S.settings.currency || 'DOP')) return Number(e.amount) || 0;
  const r = (e.fx && Number(e.fx) > 0) ? Number(e.fx) : (typeof fxRate === 'function' ? fxRate(cur) : 0);
  return round2((Number(e.amount) || 0) * (r || 1));
}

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
    settings: { currency: 'DOP', fx: { USD: 60, EUR: 65 }, scale: '2026', brackets: null, itbis: 18, afp: 2.87, sfs: 3.04, salaryMode: 'tss', reminders: true, remindDays: 5 },
    categories: cats.map(c => ({ id: uid(), name: c[0], emoji: c[1], budget: null, itbis: /Supermercado|Comida|Entretenimiento|Hogar/.test(c[0]) })),
    accounts: [
      { id: uid(), name: 'Efectivo', type: 'efectivo', bank: '', last4: '', balance: null }
    ],
    expenses: [],
    loans: [],
    transfers: [],
    recurring: [],
    incomes: []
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
  // migración: «Apple Pay» nunca fue una cuenta (es una forma de pagar con las tarjetas).
  // Las versiones viejas la creaban como cuenta; sus gastos pasan a la tarjeta real o quedan sin cuenta.
  st.accounts = st.accounts.filter(a => {
    if (!a.type) a.type = 'efectivo';
    if (a.type === 'debito') a.type = 'corriente';
    if (a.type === 'wallet') return false;
    if (/^\s*apple\s*pay\s*$/i.test(a.name || '')) return false;
    if (a.type === 'credito' && !a.balances) {
      const cur = a.currency || st.settings.currency || 'DOP';
      a.balances = {};
      a.balances[cur] = Number(a.balance) || 0;
      a.currencies = [cur];
    }
    if (a.type === 'credito' && !a.limits && a.limit) {
      const cur = (a.currencies && a.currencies[0]) || a.currency || st.settings.currency || 'DOP';
      a.limits = {};
      a.limits[cur] = Number(a.limit) || 0;
    }
    if (a.type !== 'credito' && !a.acctNo && a.last4) a.acctNo = a.last4;
    return true;
  });
  // gastos que apuntaban a una cuenta que ya no existe: los de Apple Pay van a una tarjeta real
  const alive = {};
  st.accounts.forEach(a => { alive[a.id] = a; });
  const cards = st.accounts.filter(a => a.type === 'credito');
  const apTarget = (st.settings.apCardId && alive[st.settings.apCardId] && alive[st.settings.apCardId].type === 'credito') ? st.settings.apCardId
    : (cards.length === 1 ? cards[0].id
      : ((st.settings.apLastCardId && alive[st.settings.apLastCardId] && alive[st.settings.apLastCardId].type === 'credito') ? st.settings.apLastCardId : null));
  st.expenses.forEach(e => {
    if (e.accId && !alive[e.accId]) e.accId = (e.method === 'applepay') ? apTarget : null;
  });
  if (st.settings.apCardId && !alive[st.settings.apCardId]) st.settings.apCardId = null;
  if (st.settings.apLastCardId && !alive[st.settings.apLastCardId]) st.settings.apLastCardId = null;
  st.loans = Array.isArray(st.loans) ? st.loans : [];
  st.transfers = Array.isArray(st.transfers) ? st.transfers : [];
  st.recurring = Array.isArray(st.recurring) ? st.recurring : [];
  st.incomes = Array.isArray(st.incomes) ? st.incomes : [];
  st.tomb = (st.tomb && typeof st.tomb === 'object') ? st.tomb : {};
  applyTombstones(st);
  return st;
}
function markTomb(id) { if (!id) return; S.tomb = (S.tomb && typeof S.tomb === 'object') ? S.tomb : {}; S.tomb[id] = Date.now(); }
function applyTombstones(st) {
  const tb = (st && st.tomb && typeof st.tomb === 'object') ? st.tomb : {};
  ['accounts', 'expenses', 'loans', 'transfers', 'recurring', 'incomes', 'categories'].forEach(f => {
    if (Array.isArray(st[f])) st[f] = st[f].filter(x => !(x && x.id && tb[x.id]));
  });
  return st;
}
function saveState() {
  if (!window.__pfNoTouch) S.updatedAt = Date.now();
  try { localStorage.setItem(LS_KEY, JSON.stringify(S)); }
  catch (e) { toast('No se pudo guardar en el teléfono: ' + e.message); }
  if (!window.__pfNoTouch && typeof scheduleSyncPush === 'function') scheduleSyncPush();
}

let S = loadState();

const UI = {
  view: 'inicio',
  month: monthKey(todayISO()),
  allMonths: false,
  filter: { from: '', to: '', cFrom: '', cTo: '', cats: [], accs: [], method: 'all', q: '', group: 'date' },
  loanId: null,
  imp: null,
  tax: null,
  weekStart: null,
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
  positionToast();
  el.classList.add('show');
  clearTimeout(_toastT);
  _toastT = setTimeout(() => el.classList.remove('show'), 2400);
}
/* el toast va encima del aviso flotante cuando hay aviso, para no tapar sus botones */
function positionToast() {
  const el = document.getElementById('toast');
  const b = document.getElementById('apBanner');
  if (!el) return;
  const bh = (b && b.classList.contains('show')) ? b.getBoundingClientRect().height : 0;
  el.style.bottom = bh ? 'calc(var(--tabbar-h) + env(safe-area-inset-bottom) + ' + Math.round(bh + 24) + 'px)' : '';
}
function openSheet(inner) {
  const ban = document.getElementById('apBanner');
  if (ban && ban.classList.contains('show')) { ban.classList.remove('show'); ban.innerHTML = ''; }
  const root = document.getElementById('sheetRoot');
  const prev = root.querySelector('.sheet');
  const keep = !!prev;                       // reabrir la misma hoja (cambio de chips): sin animación ni salto
  const prevTop = prev ? prev.scrollTop : 0;
  root.innerHTML = '<div class="sheet-backdrop' + (keep ? ' no-anim' : '') + '" data-act="backdrop"><div class="sheet" role="dialog" aria-modal="true">' + inner + '</div></div>';
  document.body.style.overflow = 'hidden';
  const sh = root.querySelector('.sheet');
  if (sh) sh.scrollTop = keep ? prevTop : 0;
}
function closeSheet(anim) {
  const root = document.getElementById('sheetRoot');
  const bd = root.querySelector('.sheet-backdrop');
  try { const ae = document.activeElement; if (ae && ae.blur && ae.closest && ae.closest('#sheetRoot')) ae.blur(); } catch (e) { }
  if (anim && bd && !bd.classList.contains('closing')) {
    bd.classList.add('closing');
    setTimeout(function () {
      if (bd.parentNode) bd.parentNode.removeChild(bd);
      if (!root.querySelector('.sheet')) document.body.style.overflow = '';
    }, 170);
    return;
  }
  root.innerHTML = '';
  document.body.style.overflow = '';
}

/* deslizar la hoja hacia abajo desde el asa o la cabecera para cerrarla (gesto de iOS) */
(function initSheetSwipe() {
  let sy = 0, dy = 0, active = false, sheet = null, t0 = 0;
  document.addEventListener('pointerdown', function (ev) {
    if (ev.isPrimary === false) return;
    const t = ev.target;
    if (!t || !t.closest) return;
    if (t.closest('button, input, select, textarea, a')) return;
    if (!t.closest('#sheetRoot .sheet-head, #sheetRoot .grabber, #sheetRoot .sheet')) return;
    const sh = t.closest('#sheetRoot .sheet');
    if (!sh || sh.scrollTop > 0) return;
    active = true; sheet = sh; sy = ev.clientY; dy = 0; t0 = Date.now();
    sh.classList.add('dragging');
    try { sh.setPointerCapture(ev.pointerId); } catch (e) { }
  }, { passive: true });
  document.addEventListener('pointermove', function (ev) {
    if (!active || !sheet) return;
    dy = Math.max(0, ev.clientY - sy);
    if (dy > 0) sheet.style.transform = 'translateY(' + dy + 'px)';
  }, { passive: true });
  function end() {
    if (!active) return;
    active = false;
    const fast = (Date.now() - t0) < 280 && dy > 40;
    const close = dy > 110 || fast;
    if (sheet) {
      sheet.classList.remove('dragging');
      sheet.style.transform = close ? '' : '';
    }
    sheet = null; dy = 0;
    if (close) closeSheet(true);
  }
  document.addEventListener('pointerup', end, { passive: true });
  document.addEventListener('pointercancel', end, { passive: true });
})();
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
const ROOT_VIEWS = { inicio: 1, gastos: 1, cuentas: 1, categorias: 1 };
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
  go(UI.view === 'prestamo' ? 'cuentas' : 'inicio');
}
const TAB_OF = { inicio: 'inicio', gastos: 'gastos', cuentas: 'cuentas', prestamo: 'cuentas', categorias: 'categorias' };

function render() {
  const el = document.getElementById('view');
  let html = '';
  switch (UI.view) {
    case 'inicio': html = viewInicio(); break;
    case 'gastos': html = viewGastos(); break;
    case 'prestamo': html = viewPrestamo(); break;
    case 'reporte': html = viewReporte(); break;
    case 'ajustes': html = viewAjustes(); break;
    case 'categorias': html = viewCategorias(); break;
    case 'cuentas': html = viewCuentas(); break;
    case 'importar': html = viewImportar(); break;
    case 'applepay': html = viewApplePay(); break;
    case 'respaldo': html = viewRespaldo(); break;
    case 'sincronizar': html = viewSincronizar(); break;
    case 'transferencias': html = viewTransferencias(); break;
    case 'recurrentes': html = viewRecurrentes(); break;
    case 'vencimientos': html = viewVencimientos(); break;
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
  if (e.method === 'recurrente') parts.push('🔁 Fijo');
  if (Number(e.cuotas) > 1) parts.push('a ' + e.cuotas + ' cuotas');
  return '<button class="row" data-act="openExpense" data-id="' + e.id + '">' +
    '<span class="ricon">' + catEmoji(e.catId) + '</span>' +
    '<span class="rmain"><span class="rtitle">' + esc(e.desc || catName(e.catId)) + '</span>' +
    '<span class="rsub">' + esc(parts.join(' · ')) + '</span></span>' +
    '<span class="ramt">' + money(e.amount, 2, e.currency) + '</span></button>';
}

function viewInicio() {
  const k = UI.month;
  const today = todayISO();
  const ex = expensesOfMonth(k);
  const spent = round2(ex.reduce((a, e) => a + amtBase(e), 0));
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
  ex.forEach(e => { const id = e.catId || '_'; byCat[id] = (byCat[id] || 0) + amtBase(e); });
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

  // ingresos del mes (si hay)
  const incs = (S.incomes || []).filter(i => String(i.date || '').slice(0, 7) === k);
  const incTotal = round2(incs.reduce((a, i) => a + (Number(i.amountBase) || Number(i.amount) || 0), 0));
  if (incTotal > 0 || (S.incomes || []).length) {
    const bal = round2(incTotal - spent);
    html += '<div class="card" style="margin-top:12px"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px">' +
      '<div><div class="small">Ingresos de ' + esc(MONTHS[Number(k.slice(5, 7)) - 1]) + '</div><b style="font-size:22px;color:var(--accent)">' + money(incTotal, 0) + '</b></div>' +
      '<div style="text-align:right"><div class="small">Balance del mes</div><b style="font-size:22px;color:' + (bal >= 0 ? 'var(--accent)' : 'var(--danger)') + '">' + money(bal, 0) + '</b></div></div>' +
      '<div class="btn-row" style="margin-top:10px"><button class="btn sm" data-act="go" data-view="recurrentes">Fijos e ingresos</button><button class="btn sm" data-act="openIncome">＋ Ingreso</button></div></div>';
  }

  // KPIs
  html += '<div class="grid2">' +
    '<div class="kpi"><div class="k">Promedio diario</div><div class="v">' + m0(avg) + '</div><div class="s">' + dayN + ' día' + (dayN === 1 ? '' : 's') + ' del mes</div></div>' +
    '<div class="kpi"><div class="k">Proyección del mes</div><div class="v' + (budget > 0 && proj > budget ? ' neg' : '') + '">' + m0(proj) + '</div><div class="s">al ritmo actual</div></div>' +
    '<div class="kpi"><div class="k">Movimientos</div><div class="v">' + ex.length + '</div><div class="s">' + (ex.length ? 'mayor: ' + m0(Math.max.apply(null, ex.map(e => amtBase(e)))) : 'sin gastos') + '</div></div>' +
    '<div class="kpi"><div class="k">' + (budget > 0 ? 'Restante por día' : 'Presupuesto') + '</div><div class="v' + (budget > 0 && rest < 0 ? ' neg' : '') + '">' + (budget > 0 ? m0(Math.max(0, rest) / Math.max(1, dim - dayN + 1)) : m0(budget)) + '</div><div class="s">' + (budget > 0 ? (rest >= 0 ? 'queda el mes' : 'sin margen') : 'sin asignar') + '</div></div>' +
    '</div>';

  // acciones
  html += '<div class="btn-row">' +
    '<button class="btn primary block" data-act="newRecord">＋ Registrar gasto, ingreso o transferencia</button>' +
    '</div>';
  html += '<div class="btn-row" style="margin-top:10px"><button class="btn block" data-act="go" data-view="importar">⇪ Importar estado de cuenta</button></div>';
  html += '<div class="btn-row" style="margin-top:10px">' +
    '<button class="btn" data-act="go" data-view="transferencias">⇄ Transferir o pagar</button>' +
    '<button class="btn" data-act="go" data-view="recurrentes">🔁 Fijos e ingresos</button>' +
    '</div>';

  // reporte semanal
  const wS = weekStartOf(today), wE = isoAddDays(wS, 6);
  const wTotal = round2(S.expenses.filter(e => e.date >= wS && e.date <= wE).reduce((a, e) => a + amtBase(e), 0));
  html += '<button class="card tight" style="width:100%;display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:10px;text-align:left" data-act="go" data-view="reporte">' +
    '<span style="flex:1;min-width:0"><span class="rtitle">📊 Reporte de la semana</span><br><span class="rsub">' + fmtDay(wS) + ' – ' + fmtDay(wE) + ' · por categoría, listo para correo</span></span>' +
    '<span class="ramt">' + money(wTotal, 0) + '</span></button>';

  // próximos pagos (recordatorios de vencimientos)
  if (typeof upcomingCard === 'function') html += upcomingCard();

  // avisos de presupuesto por categoría (80% y excedidas)
  if (typeof budgetAlertsCard === 'function') html += budgetAlertsCard();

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
    html += '<div class="section-title"><h2>Cuotas de préstamos · ' + esc(MONTHS[Number(k.slice(5, 7)) - 1]) + '</h2><button class="link-btn" data-act="go" data-view="cuentas">Ver</button></div><div class="rows">';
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

/* ---------- Gastos: explorador con filtros ---------- */
const GROUP_LABEL = { date: 'Día del gasto', cat: 'Categoría', acc: 'Tarjeta o cuenta', created: 'Fecha de registro', method: 'Forma de pago' };
const METHOD_LABEL = { manual: '📝 Manual', applepay: ' Apple Pay', importado: '⇪ Importado', recurrente: '🔁 Fijo' };

function tsToISO(ts) {
  const d = new Date(Number(ts) || 0);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function emptyFilter() { return { from: '', to: '', cFrom: '', cTo: '', cats: [], accs: [], method: 'all', q: '', group: 'date' }; }
function filterCount() {
  const f = UI.filter; let n = 0;
  if (f.from || f.to) n++;
  if (f.cFrom || f.cTo) n++;
  if (f.cats.length) n++;
  if (f.accs.length) n++;
  if (f.method !== 'all') n++;
  return n;
}
function applyFilters(list) {
  const f = UI.filter; let out = list.slice();
  if (f.from || f.to) {
    if (f.from) out = out.filter(e => e.date >= f.from);
    if (f.to) out = out.filter(e => e.date <= f.to);
  } else if (!UI.allMonths) {
    out = out.filter(e => e.date.slice(0, 7) === UI.month);
  }
  if (f.cFrom) out = out.filter(e => tsToISO(e.createdAt) >= f.cFrom);
  if (f.cTo) out = out.filter(e => tsToISO(e.createdAt) <= f.cTo);
  if (f.cats.length) out = out.filter(e => f.cats.indexOf(e.catId) >= 0 || (f.cats.indexOf('_none') >= 0 && !catById(e.catId)));
  if (f.accs.length) out = out.filter(e => f.accs.indexOf(e.accId) >= 0);
  if (f.method !== 'all') out = out.filter(e => (e.method || 'manual') === f.method);
  const q = String(f.q || '').trim().toLowerCase();
  if (q) out = out.filter(e => ((e.desc || '') + ' ' + catName(e.catId) + ' ' + ((accById(e.accId) || {}).name || '') + ' ' + (e.note || '')).toLowerCase().indexOf(q) >= 0);
  return sortExpenses(out);
}
function filteredExpenses() { return applyFilters(S.expenses); }

function filterSummaryHtml(list) {
  if (!list.length) return '';
  const total = round2(list.reduce((a, e) => a + amtBase(e), 0));
  const byCat = {}, byAcc = {};
  list.forEach(e => {
    byCat[e.catId || '_none'] = (byCat[e.catId || '_none'] || 0) + amtBase(e);
    byAcc[e.accId || '_none'] = (byAcc[e.accId || '_none'] || 0) + amtBase(e);
  });
  const cats = Object.keys(byCat).map(id => ({ id: id, t: byCat[id] })).sort((a, b) => b.t - a.t);
  const accs = Object.keys(byAcc).map(id => ({ id: id, t: byAcc[id] })).sort((a, b) => b.t - a.t);
  const maxC = Math.max(1, cats[0] ? cats[0].t : 1);
  let bars = '';
  cats.slice(0, 6).forEach(x => {
    const cid = x.id === '_none' ? null : x.id;
    bars += '<div class="catbar"><div class="cb-top"><b>' + catEmoji(cid) + ' ' + esc(catName(cid)) + '</b><span>' + money(x.t, 0) + ' · ' + pct(total > 0 ? x.t / total : 0, 0) + '</span></div>' +
      '<div class="bar dark"><i style="width:' + Math.max(3, x.t / maxC * 100).toFixed(1) + '%"></i></div></div>';
  });
  let accLines = '';
  accs.slice(0, 6).forEach(x => {
    const a = accById(x.id);
    accLines += '<div class="cb-top"><b>' + (a ? accIcon(a) + ' ' + esc(a.name) : '📦 Sin cuenta') + '</b><span>' + money(x.t, 0) + ' · ' + pct(total > 0 ? x.t / total : 0, 0) + '</span></div>';
  });
  return '<div class="card">' +
    '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px"><div><div class="small">' + list.length + ' movimiento' + (list.length === 1 ? '' : 's') + '</div>' +
    '<b style="font-size:24px;letter-spacing:-.02em">' + money(total) + '</b></div>' +
    '<span class="badge">' + esc(GROUP_LABEL[UI.filter.group || 'date']) + '</span></div>' +
    '<details style="margin-top:8px"><summary class="link-btn">Ver desglose por categoría y tarjeta</summary>' +
    '<div style="margin-top:8px"><div class="flabel">Por categoría</div>' + bars +
    '<div class="flabel" style="margin-top:12px">Por tarjeta o cuenta</div>' + accLines + '</div></details>' +
    '</div>';
}

function groupKeyOf(e, g) {
  if (g === 'cat') return e.catId || '_none';
  if (g === 'acc') return e.accId || '_none';
  if (g === 'created') return tsToISO(e.createdAt);
  if (g === 'method') return e.method || 'manual';
  return e.date;
}
function groupHeadHtml(key, g, total, withYear) {
  if (g === 'cat') return '<span>' + catEmoji(key === '_none' ? null : key) + ' ' + esc(catName(key === '_none' ? null : key)) + '</span><span>' + money(total) + '</span>';
  if (g === 'acc') { const a = accById(key); return '<span>' + (a ? accIcon(a) + ' ' + esc(a.name) : '📦 Sin cuenta') + '</span><span>' + money(total) + '</span>'; }
  if (g === 'method') return '<span>' + (METHOD_LABEL[key] || key) + '</span><span>' + money(total) + '</span>';
  if (g === 'created') return '<span>Registrado el ' + esc(fmtDay(key, true)) + '</span><span>' + money(total) + '</span>';
  return '<span>' + esc(fmtDay(key, withYear)) + '</span><span>' + money(total) + '</span>';
}

function gastosListHtml() {
  const list = filteredExpenses();
  const g = UI.filter.group || 'date';
  if (!list.length) {
    const anyF = filterCount() > 0 || (UI.filter.q && UI.filter.q.trim());
    // coherencia: si no hay nada en este mes pero sí en otros, ofrecerlos ahí mismo
    const otros = {};
    (S.expenses || []).forEach(e => {
      const k = String(e.date || '').slice(0, 7);
      if (k && k !== UI.month) otros[k] = (otros[k] || 0) + 1;
    });
    const otherKeys = Object.keys(otros).sort().reverse();
    const chipsOtros = otherKeys.length
      ? '<div style="margin-top:12px"><div class="small">Gastos registrados en otros meses:</div><div class="chips" style="margin-top:6px">' +
        otherKeys.slice(0, 8).map(k => '<button type="button" class="chip" data-act="goMonth" data-k="' + k + '">' + esc(monthLabel(k)) + ' · ' + otros[k] + '</button>').join('') +
        '</div><div class="btn-row" style="margin-top:8px"><button class="btn sm" data-act="toggleAllMonths">Ver todos los meses</button></div></div>'
      : '';
    return filterSummaryHtml(list) + '<div class="card"><div class="empty"><div class="e-ico">🧾</div><p>' + (anyF ? 'No hay gastos con esos filtros.' : 'No hay gastos registrados en ' + monthLabel(UI.month).toLowerCase() + '.') + '</p>' +
      (anyF ? '<button class="btn sm" data-act="clearFilters">Quitar filtros</button>' : '<button class="btn primary sm" data-act="newExpense">＋ Registrar el primero</button>') +
      (anyF ? '' : chipsOtros) + '</div></div>';
  }
  const groups = {}; const order = [];
  list.forEach(e => {
    const k = groupKeyOf(e, g);
    if (!groups[k]) { groups[k] = { key: k, total: 0, items: [] }; order.push(k); }
    groups[k].total += amtBase(e);
    groups[k].items.push(e);
  });
  if (g !== 'date' && g !== 'created') order.sort((a, b) => groups[b].total - groups[a].total);
  const withYear = UI.allMonths || list.some(e => e.date.slice(0, 4) !== todayISO().slice(0, 4));
  let html = filterSummaryHtml(list) + '<div class="rows" style="margin-top:12px">';
  order.forEach(k => {
    const gr = groups[k];
    html += '<div class="dayhead">' + groupHeadHtml(k, g, round2(gr.total), withYear) + '</div>' + gr.items.map(expenseRow).join('');
  });
  html += '</div>';
  return html;
}

function activeFilterText() {
  const f = UI.filter; const parts = [];
  if (f.from || f.to) parts.push((f.from ? fmtDay(f.from, true) : '…') + ' → ' + (f.to ? fmtDay(f.to, true) : 'hoy'));
  if (f.cFrom || f.cTo) parts.push('registrado ' + (f.cFrom ? fmtDay(f.cFrom, true) : '…') + ' → ' + (f.cTo ? fmtDay(f.cTo, true) : 'hoy'));
  if (f.cats.length) parts.push(f.cats.map(id => id === '_none' ? 'Sin categoría' : catName(id)).join(', '));
  if (f.accs.length) parts.push(f.accs.map(id => (accById(id) || {}).name || 'Sin cuenta').join(', '));
  if (f.method !== 'all') parts.push(String(METHOD_LABEL[f.method] || f.method).replace(/[^A-Za-zÁÉÍÓÚáéíóú ]/g, '').trim());
  return parts.join(' · ');
}

function viewGastos() {
  const f = UI.filter;
  const nF = filterCount();
  const used = {}, usedAcc = {};
  S.expenses.forEach(e => {
    used[e.catId || '_none'] = (used[e.catId || '_none'] || 0) + 1;
    usedAcc[e.accId || '_none'] = (usedAcc[e.accId || '_none'] || 0) + 1;
  });
  const selCat = f.cats.length === 1 ? f.cats[0] : '';
  const selAcc = f.accs.length === 1 ? f.accs[0] : '';

  let html = vhead('Gastos', { right: '<button class="icon-btn" data-act="go" data-view="importar" aria-label="Importar estado de cuenta">⇪</button>' });
  html += '<div class="vbody">';
  html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">' + monthNav() +
    '<button class="chip' + (UI.allMonths ? ' on' : '') + '" data-act="toggleAllMonths">' + (UI.allMonths ? '✓ ' : '') + 'Todos los meses</button>' +
    '</div>';
  html += '<div class="field" style="margin-top:12px"><input class="input" type="search" placeholder="Buscar comercio, nota, categoría o tarjeta" value="' + esc(f.q) + '" data-fk="search" autocomplete="off"></div>';

  // categorías (selección rápida)
  html += '<div class="chips scroll" style="margin-bottom:6px">' +
    '<button class="chip' + (!f.cats.length ? ' on' : '') + '" data-act="quickCat" data-val="">Todas las categorías</button>';
  S.categories.filter(c => used[c.id]).forEach(c => {
    html += '<button class="chip' + (selCat === c.id ? ' on' : '') + '" data-act="quickCat" data-val="' + c.id + '">' + c.emoji + ' ' + esc(c.name) + '</button>';
  });
  if (used['_none'] !== undefined || S.expenses.some(e => !catById(e.catId))) {
    html += '<button class="chip' + (selCat === '_none' ? ' on' : '') + '" data-act="quickCat" data-val="_none">📦 Sin categoría</button>';
  }
  html += '</div>';

  // filtros + agrupar + exportar (una sola fila deslizable)
  html += '<div class="chips scroll" style="margin-bottom:4px">' +
    '<button class="chip' + (nF ? ' on' : '') + '" data-act="openFilters">⚙︎ Filtros' + (nF ? ' (' + nF + ')' : '') + '</button>' +
    '<button class="chip" data-act="openFilters">Agrupar: ' + esc(GROUP_LABEL[f.group || 'date']) + '</button>' +
    '<button class="chip" data-act="exportFilteredCsv">Descargar CSV</button>' +
    ((nF || f.q) ? '<button class="chip" data-act="clearFilters">✕ Limpiar</button>' : '') +
    '</div>';
  const af = activeFilterText();
  if (af) html += '<div class="small" style="margin:2px 2px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(af) + '</div>';

  html += '<div id="glist" style="margin-top:10px">' + gastosListHtml() + '</div>';

  // pagos y transferencias del mes: se ven aquí para que todo esté conectado (no cuentan en el presupuesto)
  let trsMes = (S.transfers || []).filter(t => String(t.date || '').slice(0, 7) === UI.month);
  if (UI.filter && UI.filter.accs && UI.filter.accs.length) trsMes = trsMes.filter(t => UI.filter.accs.indexOf(t.fromId) >= 0 || UI.filter.accs.indexOf(t.toId) >= 0);
  if (trsMes.length && !UI.allMonths && !(UI.filter.from || UI.filter.to || (UI.filter.q && UI.filter.q.trim()))) {
    trsMes.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    html += '<div class="section-title" style="margin-top:20px"><h2>Pagos y transferencias de ' + esc(monthLabel(UI.month).toLowerCase()) + '</h2><span class="small">' + trsMes.length + '</span></div>';
    html += '<div class="rows">' + trsMes.slice(0, 8).map(t => {
      const meta = (typeof TR_META !== 'undefined' && TR_META[t.kind]) || { i: '⇄', n: 'Transferencia' };
      const fA = accById(t.fromId), tA = accById(t.toId);
      return '<button class="row" data-act="openTransferRow" data-id="' + t.id + '"><span class="ricon">' + meta.i + '</span>' +
        '<span class="rmain"><span class="rtitle">' + esc(meta.n + (tA ? ' · ' + tA.name : '')) + '</span>' +
        '<span class="rsub">' + esc(fmtDay(t.date, true) + (fA ? ' · ' + fA.name : '') + (t.note ? ' · ' + t.note : '')) + '</span></span>' +
        '<span class="ramt">' + money(t.amount, 2, t.cur) + '</span></button>';
    }).join('') + '</div>';
    html += '<div class="btn-row" style="margin-top:8px"><button class="btn sm" data-act="goTransfer">Ver todos los pagos y transferencias</button></div>' +
      '<p class="small" style="margin:6px 2px 0">Los pagos de tarjetas, préstamos y deudas mueven el saldo de tus cuentas; no cuentan como gasto del presupuesto. Tócalos para verlos o eliminarlos.</p>';
  }

  html += '</div>';
  return html;
}

/* ---------- hoja de filtros ---------- */
function openFilterSheet() {
  const f = UI.filter;
  const used = {}, usedAcc = {};
  S.expenses.forEach(e => {
    used[e.catId || '_none'] = (used[e.catId || '_none'] || 0) + 1;
    usedAcc[e.accId || '_none'] = (usedAcc[e.accId || '_none'] || 0) + 1;
  });
  let html = sheetHead('Filtros', 'Se aplican a la lista de gastos');
  html += '<div class="field"><span class="flabel">Fecha del gasto (cuándo lo hiciste)</span>' +
    '<div class="row2"><input class="input" data-fk="fFrom" type="date" value="' + esc(f.from) + '" aria-label="Desde"><input class="input" data-fk="fTo" type="date" value="' + esc(f.to) + '" aria-label="Hasta"></div>' +
    '<div class="chips" style="margin-top:8px">' +
    [['thisMonth', 'Este mes'], ['lastMonth', 'Mes pasado'], ['d30', 'Últimos 30 días'], ['thisYear', 'Este año'], ['', 'Sin límite']].map(p =>
      '<button type="button" class="chip" data-act="fpreset" data-kind="gasto" data-val="' + p[0] + '">' + p[1] + '</button>').join('') +
    '</div><div class="hint">Si lo dejas vacío se usa el mes elegido arriba (o todos los meses si lo activaste).</div></div>';

  html += '<div class="field"><span class="flabel">Fecha de registro (cuándo lo anotaste en la app)</span>' +
    '<div class="row2"><input class="input" data-fk="fCFrom" type="date" value="' + esc(f.cFrom) + '" aria-label="Registrado desde"><input class="input" data-fk="fCTo" type="date" value="' + esc(f.cTo) + '" aria-label="Registrado hasta"></div>' +
    '<div class="chips" style="margin-top:8px">' +
    [['today', 'Hoy'], ['yesterday', 'Ayer'], ['d7', 'Últimos 7 días'], ['d30', 'Últimos 30 días'], ['', 'Sin límite']].map(p =>
      '<button type="button" class="chip" data-act="fpreset" data-kind="reg" data-val="' + p[0] + '">' + p[1] + '</button>').join('') +
    '</div></div>';

  html += '<div class="field"><span class="flabel">Categorías (marca varias)</span><div class="chips" data-group="fcats">' +
    S.categories.filter(c => used[c.id]).map(c =>
      '<button type="button" class="chip' + (f.cats.indexOf(c.id) >= 0 ? ' on' : '') + '" data-act="mchip" data-group="fcats" data-val="' + c.id + '">' + c.emoji + ' ' + esc(c.name) + '</button>').join('') +
    (used['_none'] !== undefined || S.expenses.some(e => !catById(e.catId)) ? '<button type="button" class="chip' + (f.cats.indexOf('_none') >= 0 ? ' on' : '') + '" data-act="mchip" data-group="fcats" data-val="_none">📦 Sin categoría</button>' : '') +
    '</div></div>';

  html += '<div class="field"><span class="flabel">Tarjetas y cuentas usadas (marca varias)</span><div class="chips" data-group="faccs">' +
    Object.keys(usedAcc).map(id => {
      const a = id === '_none' ? null : accById(id);
      return '<button type="button" class="chip' + (f.accs.indexOf(id) >= 0 ? ' on' : '') + '" data-act="mchip" data-group="faccs" data-val="' + id + '">' + (a ? accIcon(a) + ' ' + esc(a.name) : '📦 Sin cuenta') + '</button>';
    }).join('') +
    '</div></div>';

  html += '<div class="field"><span class="flabel">Forma de pago</span><div class="chips" data-group="fmethod">' +
    [['all', 'Todas'], ['manual', 'Manual'], ['applepay', 'Apple Pay'], ['importado', 'Importado'], ['recurrente', 'Fijo']].map(m =>
      '<button type="button" class="chip' + ((f.method || 'all') === m[0] ? ' on' : '') + '" data-act="chip" data-group="fmethod" data-val="' + m[0] + '">' + m[1] + '</button>').join('') +
    '</div></div>';

  html += '<div class="field"><span class="flabel">Agrupar la lista por</span><div class="chips" data-group="fgroup">' +
    [['date', 'Día del gasto'], ['cat', 'Categoría'], ['acc', 'Tarjeta o cuenta'], ['created', 'Fecha de registro'], ['method', 'Forma de pago']].map(g =>
      '<button type="button" class="chip' + ((f.group || 'date') === g[0] ? ' on' : '') + '" data-act="chip" data-group="fgroup" data-val="' + g[0] + '">' + g[1] + '</button>').join('') +
    '</div></div>';

  html += '<div class="btn-row sheet-foot"><button class="btn" data-act="clearFilters">Limpiar</button><button class="btn primary" data-act="applyFilters">Aplicar filtros</button></div>';
  openSheet(html);
}

function filterPreset(kind, val) {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return;
  const set = (k, v) => { const el = sh.querySelector('[data-fk="' + k + '"]'); if (el) el.value = v; };
  const t = todayISO(), mk = monthKey(t);
  if (kind === 'gasto') {
    if (val === 'thisMonth') { set('fFrom', mk + '-01'); set('fTo', mk + '-' + pad2(daysInMonth(mk))); }
    else if (val === 'lastMonth') { const pm = shiftMonth(mk, -1); set('fFrom', pm + '-01'); set('fTo', pm + '-' + pad2(daysInMonth(pm))); }
    else if (val === 'd30') { set('fFrom', isoAddDays(t, -29)); set('fTo', t); }
    else if (val === 'thisYear') { const y = t.slice(0, 4); set('fFrom', y + '-01-01'); set('fTo', y + '-12-31'); }
    else { set('fFrom', ''); set('fTo', ''); }
  } else {
    if (val === 'today') { set('fCFrom', t); set('fCTo', t); }
    else if (val === 'yesterday') { const y = isoAddDays(t, -1); set('fCFrom', y); set('fCTo', y); }
    else if (val === 'd7') { set('fCFrom', isoAddDays(t, -6)); set('fCTo', t); }
    else if (val === 'd30') { set('fCFrom', isoAddDays(t, -29)); set('fCTo', t); }
    else { set('fCFrom', ''); set('fCTo', ''); }
  }
  const btn = sh.querySelector('[data-act="fpreset"][data-kind="' + kind + '"][data-val="' + val + '"]');
  if (btn && btn.parentElement) {
    Array.prototype.forEach.call(btn.parentElement.children, b => b.classList.toggle('on', b === btn));
  }
}

function applyFiltersFromSheet() {
  const sh = document.querySelector('#sheetRoot .sheet');
  if (!sh) return;
  const val = k => { const el = sh.querySelector('[data-fk="' + k + '"]'); return el ? el.value : ''; };
  const onVals = g => Array.prototype.map.call(sh.querySelectorAll('.chip.on[data-group="' + g + '"]'), b => b.getAttribute('data-val'));
  const fm = onVals('fmethod'), fg = onVals('fgroup');
  UI.filter = Object.assign(emptyFilter(), {
    from: val('fFrom'), to: val('fTo'), cFrom: val('fCFrom'), cTo: val('fCTo'),
    cats: onVals('fcats'), accs: onVals('faccs'),
    method: fm[0] || 'all', group: fg[0] || 'date', q: UI.filter.q || ''
  });
  closeSheet();
  render();
  const n = filterCount();
  toast(n ? 'Filtros aplicados' : 'Filtros limpios');
}

function exportFilteredCsv() {
  const list = filteredExpenses();
  if (!list.length) { toast('No hay gastos con esos filtros'); return; }
  const rows = [['Fecha del gasto', 'Registrado', 'Descripcion', 'Categoria', 'Cuenta o tarjeta', 'Monto', 'Moneda', 'Monto en moneda base', 'Incluye ITBIS', 'Forma de pago', 'Cuotas', 'Nota']];
  list.forEach(e => rows.push([e.date, tsToISO(e.createdAt), e.desc || '', catName(e.catId), (accById(e.accId) || {}).name || '', e.amount.toFixed(2), e.currency || baseCur(), amtBase(e).toFixed(2), e.itbis ? 'Si' : 'No', e.method || 'manual', Number(e.cuotas) > 1 ? e.cuotas : '', e.note || '']));
  downloadFile('gastos-filtrados-' + todayISO() + '.csv', '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv;charset=utf-8');
  toast(list.length + ' gasto' + (list.length === 1 ? '' : 's') + ' en el CSV');
}
