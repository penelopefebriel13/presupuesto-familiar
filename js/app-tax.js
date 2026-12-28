/* Presupuesto Familiar — impuestos: ISR de asalariados (RD), ITBIS y su uso en los gastos */
'use strict';

UI.tax = { bruto: '', tss: (S.settings.salaryMode || 'tss') === 'tss', itbisAmt: '', itbisMode: 'incluido' };

function activeBrackets() {
  const sc = S.settings.scale || '2026';
  if (sc === 'custom' && Array.isArray(S.settings.brackets) && S.settings.brackets.length) return S.settings.brackets;
  return (PFFin.ISR_SCALES[sc] || PFFin.ISR_SCALES['2026']).brackets;
}

function isrResult() {
  const bruto = PFParsers.parseAmount(UI.tax.bruto || '');
  if (bruto === null || bruto <= 0) return null;
  return PFFin.isrMensual(bruto, { brackets: activeBrackets(), applyTss: UI.tax.tss, afp: S.settings.afp, sfs: S.settings.sfs });
}

function describeBracket(b) {
  if (!b) return '';
  if (!Number(b.rate)) return 'Exento (hasta ' + money(b.to, 0) + ' al año)';
  return b.rate + '% sobre el excedente de ' + money(b.from) + (Number(b.fixed) ? ' + ' + money(b.fixed, 0) + ' fijo' : '') + (b.to ? ', hasta ' + money(b.to, 0) : '');
}

function isrOutHtml() {
  const r = isrResult();
  if (!r) return '<div class="small">Escribe tu salario bruto mensual para ver la retención de ISR.</div>';
  return '<dl class="kv">' +
    '<dt>Salario bruto mensual</dt><dd>' + money(r.bruto) + '</dd>' +
    (UI.tax.tss ? '<dt>AFP (' + S.settings.afp + '%)</dt><dd>−' + money(r.afp) + '</dd><dt>SFS (' + S.settings.sfs + '%)</dt><dd>−' + money(r.sfs) + '</dd>' : '') +
    '<dt>Base gravable mensual</dt><dd>' + money(r.baseMensual) + '</dd>' +
    '<dt>Base anual (×12)</dt><dd>' + money(r.baseAnual) + '</dd>' +
    '<dt>Retención mensual de ISR</dt><dd class="big">' + money(r.isrMensual) + '</dd>' +
    '<dt>ISR del año</dt><dd>' + money(r.isrAnual) + '</dd>' +
    '<dt>Neto mensual estimado</dt><dd>' + money(r.neto) + '</dd>' +
    '<dt>Tasa efectiva</dt><dd>' + (r.tasaEfectiva || 0).toFixed(2) + '%</dd>' +
    '</dl>' +
    '<div class="help">Tramo aplicado: ' + esc(describeBracket(r.tramo)) + '. ' +
    (UI.tax.tss ? 'No se aplican los topes de AFP y SFS (20 y 10 salarios mínimos).' : 'Base escrita tal como la usa la DGII: sin AFP ni SFS.') + '</div>';
}

function itbisCalc() {
  const amt = PFParsers.parseAmount(UI.tax.itbisAmt || '');
  const rate = Number(S.settings.itbis) || 0;
  if (amt === null || amt <= 0) return null;
  if (UI.tax.itbisMode === 'incluido') {
    const it = PFFin.itbisIncluido(amt, rate);
    return { base: amt - it, itbis: it, total: amt, rate: rate };
  }
  const it = PFFin.itbisAgregado(amt, rate);
  return { base: amt, itbis: it, total: amt + it, rate: rate };
}

function itbisOutHtml() {
  const c = itbisCalc();
  if (!c) return '<div class="small">Escribe un monto para separar o agregar el ITBIS (' + S.settings.itbis + '%).</div>';
  return '<dl class="kv">' +
    '<dt>Monto sin ITBIS</dt><dd>' + money(c.base) + '</dd>' +
    '<dt>ITBIS (' + c.rate + '%)</dt><dd class="big">' + money(c.itbis) + '</dd>' +
    '<dt>Total con ITBIS</dt><dd>' + money(c.total) + '</dd></dl>';
}

function itbisEnGastos(k) {
  const rate = Number(S.settings.itbis) || 0;
  const ex = expensesOfMonth(k).filter(e => e.itbis && e.amount > 0);
  const total = ex.reduce((a, e) => a + e.amount, 0);
  const itbis = ex.reduce((a, e) => a + PFFin.itbisIncluido(e.amount, rate), 0);
  const byCat = {};
  ex.forEach(e => {
    const id = e.catId || '_';
    if (!byCat[id]) byCat[id] = { total: 0, itbis: 0 };
    byCat[id].total += e.amount;
    byCat[id].itbis += PFFin.itbisIncluido(e.amount, rate);
  });
  return { n: ex.length, total: round2(total), itbis: round2(itbis), byCat: byCat };
}

function viewImpuestos() {
  const k = UI.month;
  const g = itbisEnGastos(k);
  const sc = S.settings.scale || '2026';
  const br = activeBrackets();

  let html = vhead('Impuestos', { sub: 'República Dominicana' });
  html += '<div class="vbody">';

  /* --- ISR asalariados --- */
  html += '<section class="card">' +
    '<h2 style="font-size:17px">ISR de asalariados</h2>' +
    '<div class="small" style="margin-top:2px">Retención mensual que aparece en tu volante de pago.</div>' +
    '<div class="field"><label>Salario bruto mensual (' + esc(curSymbol()) + ')</label>' +
    '<input class="input" data-fk="bruto" type="text" inputmode="decimal" placeholder="80,000" value="' + esc(UI.tax.bruto) + '"></div>' +
    '<div class="seg" data-group="tss">' +
    '<button type="button" class="' + (UI.tax.tss ? 'on' : '') + '" data-act="taxTss" data-val="tss">Restar AFP y SFS</button>' +
    '<button type="button" class="' + (!UI.tax.tss ? 'on' : '') + '" data-act="taxTss" data-val="base">Ya viene sin AFP/SFS</button></div>' +
    '<div class="field"><label>Escala del ISR</label><select class="input" data-fk="scale">' +
    '<option value="2026"' + (sc === '2026' ? ' selected' : '') + '>' + esc(PFFin.ISR_SCALES['2026'].label) + '</option>' +
    '<option value="2027"' + (sc === '2027' ? ' selected' : '') + '>' + esc(PFFin.ISR_SCALES['2027'].label) + '</option>' +
    '<option value="custom"' + (sc === 'custom' ? ' selected' : '') + '>Personalizada (editar tramos)</option>' +
    '</select></div>' +
    (sc === 'custom' ? '<div class="help" style="margin-top:8px"><b>Tramos editables</b> (ingreso anual)' +
      br.map((b, i) => '<div class="row3" style="margin-top:6px">' +
        '<input class="input" data-fk="brk" data-i="' + i + '" data-p="to" inputmode="decimal" placeholder="Hasta" value="' + esc(b.to === null || b.to === undefined ? '' : b.to) + '" aria-label="Hasta">' +
        '<input class="input" data-fk="brk" data-i="' + i + '" data-p="rate" inputmode="decimal" placeholder="Tasa %" value="' + esc(b.rate) + '" aria-label="Tasa">' +
        '<input class="input" data-fk="brk" data-i="' + i + '" data-p="fixed" inputmode="decimal" placeholder="Fijo" value="' + esc(b.fixed || 0) + '" aria-label="Cuota fija"></div>').join('') +
      '<div class="small" style="margin-top:6px">El último tramo deja «Hasta» vacío. Cambia a la escala 2026 o 2027 para volver a los valores oficiales.</div></div>' : '') +
    '<div id="isrOut" class="help">' + isrOutHtml() + '</div>' +
    '<details style="margin-top:8px"><summary class="small" style="color:var(--accent-strong);font-weight:600">Ver los tramos de esta escala</summary>' +
    '<table class="amort" style="min-width:0;margin-top:6px"><thead><tr><th>Desde</th><th>Hasta</th><th>Tasa</th><th>Fijo</th></tr></thead><tbody>' +
    br.map(b => '<tr style="cursor:default"><td>' + money(b.from, 0) + '</td><td>' + (b.to === null || b.to === undefined || b.to === '' ? 'en adelante' : money(b.to, 0)) + '</td><td>' + b.rate + '%</td><td>' + money(b.fixed || 0, 0) + '</td></tr>').join('') +
    '</tbody></table></details>' +
    '<details style="margin-top:6px"><summary class="small" style="color:var(--accent-strong);font-weight:600">Ajustar AFP y SFS</summary>' +
    '<div class="row2" style="margin-top:8px"><div><div class="flabel">AFP (%)</div><input class="input" data-fk="afp" type="text" inputmode="decimal" value="' + esc(S.settings.afp) + '"></div>' +
    '<div><div class="flabel">SFS (%)</div><input class="input" data-fk="sfs" type="text" inputmode="decimal" value="' + esc(S.settings.sfs) + '"></div></div></details>' +
    '</section>';

  /* --- ITBIS --- */
  html += '<section class="card" style="margin-top:12px">' +
    '<h2 style="font-size:17px">ITBIS</h2>' +
    '<div class="small" style="margin-top:2px">Separa el ITBIS de una factura o agrégalo a un precio.</div>' +
    '<div class="field"><label>Monto (' + esc(curSymbol()) + ')</label><input class="input" data-fk="itbisAmt" type="text" inputmode="decimal" placeholder="1,180" value="' + esc(UI.tax.itbisAmt) + '"></div>' +
    '<div class="seg" data-group="itbismode">' +
    '<button type="button" class="' + (UI.tax.itbisMode === 'incluido' ? 'on' : '') + '" data-act="taxItbisMode" data-val="incluido">El monto ya incluye ITBIS</button>' +
    '<button type="button" class="' + (UI.tax.itbisMode === 'agregar' ? 'on' : '') + '" data-act="taxItbisMode" data-val="agregar">Agregar ITBIS</button></div>' +
    '<div id="itbisOut" class="help">' + itbisOutHtml() + '</div>' +
    '<details style="margin-top:6px"><summary class="small" style="color:var(--accent-strong);font-weight:600">Tasa de ITBIS</summary>' +
    '<div style="margin-top:8px;max-width:160px"><input class="input" data-fk="itbisRate" type="text" inputmode="decimal" value="' + esc(S.settings.itbis) + '" aria-label="Tasa de ITBIS"></div>' +
    '<div class="small" style="margin-top:6px">18% es la tasa general. Los productos de la canasta básica y los servicios de salud y educación están exentos.</div></details>' +
    '</section>';

  /* --- ITBIS en los gastos --- */
  const cats = Object.keys(g.byCat).sort((a, b) => g.byCat[b].itbis - g.byCat[a].itbis).slice(0, 5);
  html += '<section class="card" style="margin-top:12px">' +
    '<div class="section-title" style="margin:0 0 6px"><h2 style="margin:0">ITBIS en tus gastos · ' + esc(monthShort(k)) + '</h2></div>' +
    (g.n === 0
      ? '<div class="small">Ningún gasto de ' + monthLabel(k).toLowerCase() + ' está marcado como «incluye ITBIS». Al registrar un gasto, activa esa casilla y aquí verás cuánto de lo que gastaste es impuesto.</div>'
      : '<dl class="kv"><dt>Gastos con ITBIS</dt><dd>' + g.n + '</dd><dt>Total gastado</dt><dd>' + money(g.total) + '</dd>' +
        '<dt>ITBIS incluido (estimado)</dt><dd class="big">' + money(g.itbis) + '</dd>' +
        '<dt>Gasto sin impuesto</dt><dd>' + money(g.total - g.itbis) + '</dd></dl>' +
        cats.map(id => {
          const b = g.byCat[id];
          const r = g.itbis > 0 ? b.itbis / g.itbis : 0;
          return '<div class="catbar"><div class="cb-top"><b>' + catEmoji(id) + ' ' + esc(catName(id)) + '</b><span>ITBIS ' + money(b.itbis, 0) + ' de ' + money(b.total, 0) + '</span></div>' +
            '<div class="bar dark"><i style="width:' + Math.max(2, r * 100).toFixed(1) + '%"></i></div></div>';
        }).join('')) +
    '<div class="btn-row"><button class="btn ghost sm block" data-act="go" data-view="gastos">Ver gastos de ' + esc(monthShort(k).toLowerCase()) + '</button></div>' +
    '</section>';

  html += '<p class="small" style="margin:16px 2px 0">Fuentes: DGII, Resolución DDG-AR1-2026-00001 (escala ISR 2026) y Ley 30-26, art. 10, con Aviso DGII 10-26 (escala desde 2027). La DGII puede ajustar la escala por inflación cada enero: si cambia, edita los tramos aquí. Cálculo informativo, no sustituye a tu contador.</p>';
  html += '</div>';
  return html;
}

function updateTaxOutputs() {
  const a = document.getElementById('isrOut');
  if (a) a.innerHTML = isrOutHtml();
  const b = document.getElementById('itbisOut');
  if (b) b.innerHTML = itbisOutHtml();
}
