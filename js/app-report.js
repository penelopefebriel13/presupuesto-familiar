/* Presupuesto Familiar — reporte semanal por categoría (pantalla, correo, texto, CSV) */
'use strict';

function isoAddDays(iso, n) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function weekStartOf(iso) { // lunes
  const d = new Date(iso + 'T00:00:00');
  const off = (d.getDay() + 6) % 7;
  return isoAddDays(iso, -off);
}

function reportData(wsOpt) {
  const ws = wsOpt || UI.weekStart || weekStartOf(todayISO());
  const we = isoAddDays(ws, 6);
  const prevWs = isoAddDays(ws, -7);
  const movs = allMoves();
  const list = movs.filter(e => e.date >= ws && e.date <= we);
  const prev = movs.filter(e => e.date >= prevWs && e.date < ws);
  const total = round2(list.reduce((a, e) => a + amtBase(e), 0));
  const prevTotal = round2(prev.reduce((a, e) => a + amtBase(e), 0));

  const byCat = {};
  list.forEach(e => {
    const id = e.catId || '_';
    if (!byCat[id]) byCat[id] = { id: id, name: catName(id), emoji: catEmoji(id), total: 0, n: 0 };
    byCat[id].total += amtBase(e); byCat[id].n++;
  });
  const cats = Object.keys(byCat).map(k => byCat[k]).sort((a, b) => b.total - a.total);
  cats.forEach(c => { c.total = round2(c.total); c.pct = total > 0 ? c.total / total : 0; });

  const byDay = {};
  list.forEach(e => { byDay[e.date] = (byDay[e.date] || 0) + amtBase(e); });
  let maxDay = null;
  Object.keys(byDay).forEach(d => { if (!maxDay || byDay[d] > byDay[maxDay]) maxDay = d; });
  const big = list.slice().sort((a, b) => amtBase(b) - amtBase(a))[0] || null;

  const bk = monthKey(we);
  const spentMonth = round2(expensesOfMonth(bk).reduce((a, e) => a + amtBase(e), 0));
  const budgetMonth = round2(S.categories.reduce((a, c) => a + (Number(c.budget) || 0), 0));

  const weeks = [];
  for (let i = 3; i >= 0; i--) {
    const s = isoAddDays(ws, -7 * i), e2 = isoAddDays(s, 6);
    weeks.push({ ws: s, we: e2, total: round2(allMoves().filter(x => x.date >= s && x.date <= e2).reduce((a, x) => a + amtBase(x), 0)) });
  }

  return {
    ws: ws, we: we, list: sortExpenses(list), total: total, prevTotal: prevTotal,
    delta: round2(total - prevTotal), deltaPct: prevTotal > 0 ? (total - prevTotal) / prevTotal : null,
    n: list.length, avg: round2(total / 7), cats: cats,
    maxDay: maxDay, maxDayTotal: maxDay ? round2(byDay[maxDay]) : 0, big: big,
    bk: bk, spentMonth: spentMonth, budgetMonth: budgetMonth, budgetRatio: budgetMonth > 0 ? spentMonth / budgetMonth : null,
    weeks: weeks
  };
}

/* texto listo para correo / WhatsApp */
function weeklyReportText(wsOpt) {
  const r = reportData(wsOpt);
  const year = r.we.slice(0, 4);
  const L = [];
  L.push('Presupuesto Familiar — reporte semanal');
  L.push('Semana del ' + fmtDateLong(r.ws) + ' al ' + fmtDateLong(r.we) + ' de ' + year);
  L.push('');
  L.push('Gastado en la semana: ' + money(r.total) + ' (' + r.n + ' movimiento' + (r.n === 1 ? '' : 's') + ')');
  if (r.prevTotal > 0) {
    const sign = r.delta > 0 ? '+' : (r.delta < 0 ? '−' : '');
    L.push('Semana anterior: ' + money(r.prevTotal) + ' (' + sign + money(Math.abs(r.delta)) + (r.deltaPct === null ? '' : ', ' + sign + Math.abs(r.deltaPct * 100).toFixed(1) + '%') + ')');
  } else {
    L.push('Semana anterior: sin gastos registrados');
  }
  L.push('Promedio diario: ' + money(r.avg));
  L.push('');
  if (r.cats.length) {
    L.push('Por categoría:');
    r.cats.forEach(c => {
      L.push('• ' + c.emoji + ' ' + c.name + ': ' + money(c.total) + ' (' + pct(c.pct, 0) + ') — ' + c.n + ' movimiento' + (c.n === 1 ? '' : 's'));
    });
  } else {
    L.push('Por categoría: sin gastos registrados esta semana.');
  }
  L.push('');
  if (r.maxDay) L.push('Día con más gasto: ' + fmtDateLong(r.maxDay) + ' — ' + money(r.maxDayTotal));
  if (r.big) L.push('Gasto individual más alto: ' + (r.big.desc || catName(r.big.catId)) + ' — ' + money(r.big.amount, 2, r.big.currency) + ' (' + fmtDay(r.big.date) + ')');
  if (r.budgetMonth > 0) {
    L.push('');
    L.push('Presupuesto de ' + MONTHS[Number(r.bk.slice(5, 7)) - 1] + ': ' + money(r.spentMonth, 0) + ' de ' + money(r.budgetMonth, 0) + ' usados (' + pct(r.budgetRatio, 0) + '). ' +
      (r.budgetMonth - r.spentMonth >= 0 ? 'Quedan ' + money(r.budgetMonth - r.spentMonth, 0) : 'Excedido por ' + money(r.spentMonth - r.budgetMonth, 0)) + '.');
  }
  L.push('');
  L.push('Generado con Presupuesto Familiar el ' + fmtDateLong(todayISO()) + '.');
  return L.join('\n');
}

function weeklyMailto() {
  const r = reportData();
  const subject = 'Reporte semanal de gastos · ' + fmtDay(r.ws) + ' – ' + fmtDay(r.we, true);
  return 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(weeklyReportText());
}

function exportWeekCsv() {
  const r = reportData();
  const rows = [['Fecha', 'Descripcion', 'Categoria', 'Cuenta', 'Monto', 'Moneda', 'Monto en moneda base']];
  r.list.forEach(e => rows.push([e.date, e.desc || '', catName(e.catId), (accById(e.accId) || {}).name || '', e.amount.toFixed(2), e.currency || baseCur(), amtBase(e).toFixed(2)]));
  downloadFile('gastos-semana-' + r.ws + '.csv', '\ufeff' + rows.map(x => x.map(csvCell).join(',')).join('\n'), 'text/csv;charset=utf-8');
  toast('CSV de la semana descargado');
}

function shareWeek() {
  const r = reportData();
  if (navigator.share) {
    navigator.share({ title: 'Reporte semanal de gastos', text: weeklyReportText() }).catch(() => { });
  } else {
    copyText(weeklyReportText());
  }
}

function viewReporte() {
  const ws = UI.weekStart || weekStartOf(todayISO());
  UI.weekStart = ws;
  const r = reportData(ws);
  const isCur = ws === weekStartOf(todayISO());
  const maxCat = Math.max(1, ...r.cats.map(c => c.total));
  const maxWeek = Math.max(1, ...r.weeks.map(w => w.total));

  let html = vhead('Reporte semanal', { back: true, right: '' });
  html += '<div class="vbody">';

  // selector de semana
  html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">' +
    '<div class="monthnav"><button data-act="week" data-d="-1" aria-label="Semana anterior">‹</button>' +
    '<span style="min-width:132px">' + fmtDay(r.ws) + ' – ' + fmtDay(r.we) + '</span>' +
    '<button data-act="week" data-d="1" aria-label="Semana siguiente">›</button></div>' +
    (isCur ? '<span class="badge ok">Semana actual</span>' : '<button class="link-btn" data-act="weekToday">Ir a la semana actual</button>') +
    '</div>';

  // resumen
  const dSign = r.delta > 0 ? '+' : (r.delta < 0 ? '−' : '');
  html += '<section class="card hero" style="margin-top:12px">' +
    '<div class="label">Gastado en la semana</div>' +
    '<div class="big">' + money(r.total) + '</div>' +
    '<div class="meta"><span>' + r.n + ' movimiento' + (r.n === 1 ? '' : 's') + '</span>' +
    '<span>' + (r.prevTotal > 0 ? 'vs. semana anterior <b>' + dSign + money(Math.abs(r.delta), 0) + (r.deltaPct === null ? '' : ' (' + dSign + Math.abs(r.deltaPct * 100).toFixed(0) + '%)') + '</b>' : 'sin semana anterior') + '</span></div>' +
    '</section>';

  // KPIs
  html += '<div class="grid2">' +
    '<div class="kpi"><div class="k">Promedio diario</div><div class="v">' + m0(r.avg) + '</div><div class="s">entre 7 días</div></div>' +
    '<div class="kpi"><div class="k">Categoría principal</div><div class="v" style="font-size:16px">' + (r.cats[0] ? r.cats[0].emoji + ' ' + esc(r.cats[0].name) : '—') + '</div><div class="s">' + (r.cats[0] ? m0(r.cats[0].total) + ' · ' + pct(r.cats[0].pct, 0) : 'sin gastos') + '</div></div>' +
    '<div class="kpi"><div class="k">Día más alto</div><div class="v" style="font-size:16px">' + (r.maxDay ? esc(fmtDay(r.maxDay)) : '—') + '</div><div class="s">' + (r.maxDay ? m0(r.maxDayTotal) : 'sin gastos') + '</div></div>' +
    '<div class="kpi"><div class="k">Presupuesto de ' + esc(MONTHS[Number(r.bk.slice(5, 7)) - 1]) + '</div><div class="v' + (r.budgetRatio > 1 ? ' neg' : '') + '">' + (r.budgetMonth > 0 ? pct(r.budgetRatio, 0) : '—') + '</div><div class="s">' + (r.budgetMonth > 0 ? m0(r.spentMonth) + ' de ' + m0(r.budgetMonth) : 'sin presupuesto') + '</div></div>' +
    '</div>';

  // acciones (arriba: lo que más se usa es enviar por correo)
  html += '<div class="btn-row" style="margin-top:14px">' +
    '<a class="btn primary" href="' + weeklyMailto() + '">✉︎ Enviar por correo</a></div>' +
    '<div class="btn-row" style="margin-top:10px">' +
    '<button class="btn sm" data-act="copyReport">Copiar reporte</button>' +
    '<button class="btn sm" data-act="shareReport">Compartir</button>' +
    '<button class="btn sm" data-act="csvReport">CSV</button></div>';
  html += '<details class="help" style="margin-top:12px"><summary><b>¿Enviar solo cada lunes?</b></summary>' +
    '<div class="small" style="margin-top:6px">Crea una automatización en Atajos: pestaña Automatización → ＋ → <b>Día y hora</b> → lunes 8:00 → «Ejecutar inmediatamente» → acción <b>Abrir URL</b> con esta dirección: <code>' +
    esc(apBaseUrl()) + '?v=reporte</code>. Cada lunes se abre el reporte y tocas «Enviar por correo»: el correo sale con asunto y texto ya escritos.</div></details>';

  // por categoría
  html += '<div class="section-title"><h2>Por categoría</h2><button class="link-btn" data-act="go" data-view="categorias">Categorías</button></div>';
  if (!r.cats.length) {
    html += '<div class="card"><div class="empty"><div class="e-ico">📊</div><p>No hay gastos registrados en esta semana.</p>' +
      '<button class="btn primary sm" data-act="newExpense">＋ Registrar gasto</button></div></div>';
  } else {
    html += '<div class="card">';
    r.cats.forEach(c => {
      html += '<div class="catbar"><div class="cb-top"><b>' + c.emoji + ' ' + esc(c.name) + '</b><span>' + money(c.total, 0) + ' · ' + pct(c.pct, 0) + '</span></div>' +
        '<div class="bar dark"><i style="width:' + Math.max(3, c.total / maxCat * 100).toFixed(1) + '%"></i></div>' +
        '<div class="small" style="margin-top:4px">' + c.n + ' movimiento' + (c.n === 1 ? '' : 's') + '</div></div>';
    });
    html += '</div>';
  }

  // últimas 4 semanas
  html += '<div class="section-title"><h2>Últimas 4 semanas</h2></div><div class="card"><div style="display:flex;align-items:flex-end;gap:10px;height:96px">' +
    r.weeks.map(w => '<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;justify-content:flex-end">' +
      '<span class="small" style="font-size:10.5px">' + (w.total > 0 ? m0(w.total) : '—') + '</span>' +
      '<div style="width:100%;max-width:44px;border-radius:8px 8px 3px 3px;background:' + (w.ws === ws ? 'var(--accent)' : 'var(--line)') + ';height:' + Math.max(3, w.total / maxWeek * 70).toFixed(0) + 'px"></div>' +
      '<span class="small" style="font-size:10.5px">' + fmtDay(w.ws) + '</span></div>').join('') +
    '</div></div>';

  // movimientos
  if (r.list.length) {
    html += '<div class="section-title"><h2>Movimientos de la semana</h2></div><div class="rows">';
    let last = null, dayT = 0, buf = [];
    const flush = () => { if (last !== null) html += '<div class="dayhead"><span>' + esc(fmtDay(last)) + '</span><span>' + money(dayT) + '</span></div>' + buf.join(''); };
    r.list.forEach(e => {
      if (e.date !== last) { flush(); last = e.date; dayT = 0; buf = []; }
      buf.push(expenseRow(e)); dayT += amtBase(e);
    });
    flush();
    html += '</div>';
  }

  html += '<p class="small" style="margin:16px 2px 0">La semana va de lunes a domingo. Las categorías son tuyas: crea las que necesites en Categorías o con «＋ Nueva» al registrar un gasto.</p>';
  html += '</div>';
  return html;
}
