/* Presupuesto Familiar — importar estado de cuenta bancario */
'use strict';

const CAT_RULES = [
  [/supermerc|bravo|nacional|jumbo|la sirena|plaza lama|carrefour|walmart|hiper|colmado|mercado/i, /Supermercado/i],
  [/restaur|pizzer|burger|mcdonald|cafe|cafeter|comedor|helad|panader|pasteler|food|sush|grill/i, /Comida/i],
  [/gasolina|combustible|sunix|isla|shell|texaco|esso|mobil|totalenerg|gas licuado|propano/i, /Transporte|Combustible/i],
  [/energ|edenorte|edesur|cepm|egehido|luz|agua|caasd|inaa|internet|claro|altice|viva|wind|tricom|telefon|antena/i, /Servicios|Teléfono/i],
  [/farmacia|farma|cl[ií]nica|hospital|medic|lab|óptica|optica|dentist/i, /Salud/i],
  [/colegio|escuela|univers|academia|educa|libro|papeler|matr[ií]cula/i, /Educación/i],
  [/hipoteca|préstamo|prestamo|financ|banreservas|popular|bhd|scotiabank|santander|banco/i, /Deudas/i],
  [/peaje|rdvial|uber|taxi|m[oó]vil|metro|guagua|autob[uú]s/i, /Transporte/i],
  [/ropa|zara|almac|calzado|boutique/i, /Ropa/i],
  [/cine|caribbean|movie|netflix|spotify|disney|entret|concierto|teatro|juego/i, /Entretenimiento/i],
  [/mascota|veterin|pet\b/i, /Mascotas/i],
  [/ferreter|home ?depot|ferremax|construc|hierro|hogar/i, /Hogar/i],
  [/taller|lavado|repuesto|neum[aá]tico|neumatico/i, /Auto/i],
  [/hotel|aerol|avion|jetblue|delta|american|expedia|viaje/i, /Viajes/i]
];

function guessCategory(desc) {
  const d = String(desc || '');
  for (const rule of CAT_RULES) {
    if (rule[0].test(d)) {
      const c = S.categories.find(x => rule[1].test(x.name));
      if (c) return c.id;
      break;
    }
  }
  const otros = S.categories.find(c => /otros|sin categor/i.test(c.name));
  return otros ? otros.id : ((S.categories[0] || {}).id || null);
}

function newImpState() {
  return {
    step: 'input', raw: '', fileName: '', kind: '', error: '',
    rows: [], headerIdx: 0, map: {}, order: 'dmy', invert: false,
    accountId: ((statementAccounts()[0] || payableAccounts()[0]) || {}).id || null,
    txns: [], credits: 0, bulkCat: ''
  };
}

function ensureImp() { if (!UI.imp) UI.imp = newImpState(); return UI.imp; }

function decodeBuf(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch (e) {
    try { return new TextDecoder('windows-1252').decode(buf); } catch (e2) { return new TextDecoder('utf-8').decode(buf); }
  }
}

function processRaw(text) {
  const imp = ensureImp();
  imp.raw = String(text || '');
  imp.error = '';
  imp.type = '';
  if (!imp.raw.trim()) { imp.error = 'El archivo o el texto está vacío.'; imp.step = 'input'; return; }

  // 1) OFX / QFX
  if (PFParsers.looksLikeOFX(imp.raw)) {
    const tr = PFParsers.parseOFX(imp.raw);
    if (tr.length) { imp.kind = 'ofx'; buildTxns(tr); imp.step = 'preview'; return; }
  }
  // 2) CSV con encabezados reconocibles
  const rows = PFParsers.splitCSV(imp.raw);
  const guess = PFParsers.guessMapping(rows);
  if (guess.score >= 2) {
    imp.kind = 'csv'; imp.rows = rows; imp.headerIdx = guess.headerIdx; imp.map = guess.map; imp.step = 'map'; return;
  }
  // 3) texto libre tipo "fecha  descripción  monto"
  const lines = PFParsers.parseTextLines(imp.raw, imp.order);
  if (lines.length >= 1) {
    imp.kind = 'text'; buildTxns(lines); imp.step = 'preview'; return;
  }
  // 4) CSV sin encabezados reconocibles: mapeo manual
  const cols = Math.max.apply(null, rows.map(r => r.length));
  if (rows.length >= 2 && cols >= 2) {
    imp.kind = 'csv'; imp.rows = rows; imp.headerIdx = 0; imp.map = {}; imp.step = 'map'; return;
  }
  imp.error = 'No reconocí el formato. Se aceptan OFX/QFX, CSV con columnas de fecha, descripción y monto, o texto con una línea por movimiento (fecha, descripción y monto al final).';
  imp.step = 'input';
}

function buildTxns(rawList) {
  const imp = ensureImp();
  const existing = new Set(S.expenses.map(e => e.hash).filter(Boolean));
  const seen = new Set();
  const txns = [];
  let credits = 0;
  rawList.forEach(t => {
    if (!t || !t.date || t.amount === null || t.amount === undefined || isNaN(t.amount) || t.amount === 0) return;
    if (t.amount > 0) { credits++; return; }
    const amt = round2(Math.abs(t.amount));
    const hash = PFParsers.hashTxn({ date: t.date, amount: amt, desc: t.desc });
    const dup = existing.has(hash) || seen.has(hash);
    seen.add(hash);
    txns.push({ include: !dup, dup: dup, date: t.date, desc: String(t.desc || 'Movimiento').replace(/\s+/g, ' ').trim(), amount: amt, hash: hash, catId: guessCategory(t.desc) });
  });
  txns.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  imp.txns = txns;
  imp.credits = credits;
  return txns;
}

function txnsFromMap() {
  const imp = ensureImp();
  const sh = document.querySelector('#view');
  const get = k => {
    const el = sh.querySelector('[data-fk="impMap"][data-col="' + k + '"]');
    return el && el.value !== '' ? Number(el.value) : null;
  };
  const map = { date: get('date'), desc: get('desc'), amount: get('amount'), debit: get('debit'), credit: get('credit') };
  imp.map = map;
  const orderEl = sh.querySelector('[data-act="impOrder"].on');
  if (orderEl) imp.order = orderEl.getAttribute('data-val');
  const invEl = sh.querySelector('[data-fk="impInvert"]');
  if (invEl) imp.invert = invEl.checked;
  const out = [];
  for (let i = imp.headerIdx + 1; i < imp.rows.length; i++) {
    const r = imp.rows[i];
    const date = map.date !== null ? PFParsers.parseDate(r[map.date], imp.order) : null;
    if (!date) continue;
    const desc = map.desc !== null ? String(r[map.desc] || '').replace(/\s+/g, ' ').trim() : '';
    let amt = null;
    if (map.debit !== null && String(r[map.debit] === undefined ? '' : r[map.debit]).trim() !== '') {
      const dv = PFParsers.parseAmount(r[map.debit]);
      if (dv) amt = -Math.abs(dv);
    }
    if (amt === null && map.credit !== null && map.amount === null && String(r[map.credit] === undefined ? '' : r[map.credit]).trim() !== '') {
      const cv = PFParsers.parseAmount(r[map.credit]);
      if (cv) amt = Math.abs(cv); // abono: buildTxns lo cuenta como crédito
    }
    if (amt === null && map.amount !== null) {
      const av = PFParsers.parseAmount(r[map.amount]);
      if (av !== null) amt = imp.invert ? -av : av;
    }
    if (amt === null || amt === 0) continue;
    out.push({ date: date, desc: desc, amount: amt });
  }
  buildTxns(out);
  imp.step = 'preview';
  render();
  window.scrollTo(0, 0);
}

/* ---------- vista ---------- */
function viewImportar() {
  const imp = UI.imp;
  let html = vhead('Importar estado de cuenta', { back: true, right: '' });
  html += '<div class="vbody">';

  if (!imp || imp.step === 'input') {
    const st = imp || newImpState();
    html += '<div class="card">' +
      '<h2 style="font-size:17px">Sube tu estado de cuenta</h2>' +
      '<div class="small" style="margin-top:4px">Descarga el archivo desde la banca en línea (CSV, OFX o QFX) y elígelo aquí. Los movimientos que ya importaste no se duplican.</div>' +
      '<div class="field"><label>¿De qué tarjeta o cuenta es?</label><select class="input" data-fk="impAcc">' +
      statementAccounts().map(a => '<option value="' + a.id + '"' + (a.id === st.accountId ? ' selected' : '') + '>' + esc(a.name) + (a.last4 ? ' •••• ' + esc(a.last4) : '') + '</option>').join('') +
      '</select><div class="hint">Si no está la tarjeta, agrégala primero en Ajustes → Cuentas y tarjetas.</div></div>' +
      '<div class="field"><label>Archivo</label><input class="input" type="file" data-fk="impFile" accept=".csv,.txt,.ofx,.qfx,.pdf,text/csv,text/plain,application/x-ofx,application/pdf"><div class="hint">CSV, TXT, OFX o QFX. Si eliges un <b>PDF</b>, la app te indica cómo pasar su texto al recuadro de abajo.</div></div>' +
      '<div class="field"><label>O pega el texto</label><textarea class="input" data-fk="impPaste" rows="5" placeholder="15/01/2026  SUPERMERCADO BRAVO  1,250.00&#10;16/01/2026  COLMADO LA ESQUINA  450.00"></textarea>' +
      '<div class="hint">Sirve para copiar y pegar de un PDF o de la banca en línea: una línea por movimiento, con la fecha al inicio y el monto al final.</div></div>' +
      '<div class="btn-row"><button class="btn primary block" data-act="impPasteGo">Leer texto pegado</button></div>' +
      (st.error ? '<div class="card" style="margin-top:12px;background:var(--danger-soft);border-color:transparent;color:var(--danger)"><b>' + (/^Este archivo es un PDF/.test(st.error) ? 'Los PDF no se leen directamente' : 'No se pudo leer') + '</b><div class="small" style="color:inherit">' + esc(st.error) + '</div></div>' : '') +
      '</div>' +
      '<div class="card" style="margin-top:12px"><b>Qué formatos sirven</b>' +
      '<ul class="steps"><li><b>OFX / QFX</b>: el que exportan la mayoría de los bancos (Popular, Banreservas, BHD, Scotiabank). Se lee solo.</li>' +
      '<li><b>CSV o Excel guardado como CSV</b>: detecta las columnas de fecha, descripción y monto (o débito/crédito).</li>' +
      '<li><b>PDF</b>: no se lee solo (la app funciona sin internet y sin librerías externas). Ábrelo en Archivos, mantén pulsado el texto, «Seleccionar todo» → «Copiar», y pégalo abajo en «O pega el texto».</li>' +
      '<li><b>Texto copiado</b>: pega las líneas si tu banca solo da PDF.</li></ul>' +
      '<div class="small" style="margin-top:8px">Se importan los cargos (compras y consumos). Los pagos y abonos se ignoran porque no son gastos.</div></div>';
  } else if (imp.step === 'map') {
    const cols = Math.max.apply(null, imp.rows.map(r => r.length));
    const hdr = imp.rows[imp.headerIdx] || [];
    const label = i => { const h = String(hdr[i] === undefined ? '' : hdr[i]).trim(); return h ? h.slice(0, 28) : 'Columna ' + (i + 1); };
    const opts = (sel) => '<option value="">—</option>' + Array.from({ length: cols }, (_, i) => '<option value="' + i + '"' + (sel === i ? ' selected' : '') + '>' + esc(label(i)) + '</option>').join('');
    const col = k => (imp.map[k] === undefined || imp.map[k] === null) ? '' : imp.map[k];
    html += '<div class="card"><h2 style="font-size:17px">Así leí el archivo</h2>' +
      '<div class="small" style="margin-top:4px">' + imp.rows.length + ' filas · ' + cols + ' columnas. Revisa las primeras y ajusta si hace falta.</div>' +
      '<div class="tbl-wrap" style="margin-top:10px"><table class="amort" style="min-width:0;font-size:11.5px"><tbody>' +
      imp.rows.slice(Math.max(0, imp.headerIdx), Math.max(0, imp.headerIdx) + 5).map((r, i) => '<tr style="cursor:default">' + Array.from({ length: cols }, (_, c) => '<td style="text-align:left">' + esc(String(r[c] === undefined ? '' : r[c]).slice(0, 22)) + '</td>').join('') + '</tr>').join('') +
      '</tbody></table></div>' +
      '<div class="field"><label>Columna de fecha</label><select class="input" data-fk="impMap" data-col="date">' + opts(col('date')) + '</select></div>' +
      '<div class="field"><label>Columna de descripción</label><select class="input" data-fk="impMap" data-col="desc">' + opts(col('desc')) + '</select></div>' +
      '<div class="field"><label>Columna de monto (con signo)</label><select class="input" data-fk="impMap" data-col="amount">' + opts(col('amount')) + '</select></div>' +
      '<div class="row2"><div><label class="flabel" style="display:block;margin-bottom:6px">Débito / cargo</label><select class="input" data-fk="impMap" data-col="debit">' + opts(col('debit')) + '</select></div>' +
      '<div><label class="flabel" style="display:block;margin-bottom:6px">Crédito / abono</label><select class="input" data-fk="impMap" data-col="credit">' + opts(col('credit')) + '</select></div></div>' +
      '<div class="hint">Si tu archivo trae una sola columna de monto con signo, usa «monto». Si trae columnas separadas de cargo y abono, usa esas dos.</div>' +
      '<div class="field"><span class="flabel">Orden de la fecha</span><div class="seg">' +
      '<button type="button" class="' + (imp.order !== 'mdy' ? 'on' : '') + '" data-act="impOrder" data-val="dmy">Día/Mes/Año</button>' +
      '<button type="button" class="' + (imp.order === 'mdy' ? 'on' : '') + '" data-act="impOrder" data-val="mdy">Mes/Día/Año</button></div></div>' +
      '<label class="check"><input type="checkbox" data-fk="impInvert"' + (imp.invert ? ' checked' : '') + '><span>En la columna de monto los cargos vienen en positivo (invertir signo)</span></label>' +
      '<div class="btn-row"><button class="btn" data-act="impReset">Cancelar</button><button class="btn primary" data-act="impSeeTxns">Ver movimientos</button></div></div>';
  } else if (imp.step === 'preview') {
    const sel = imp.txns.filter(t => t.include);
    const sum = round2(sel.reduce((a, t) => a + t.amount, 0));
    const dups = imp.txns.filter(t => t.dup).length;
    html += '<div class="card"><div style="display:flex;justify-content:space-between;align-items:baseline"><div><div class="small">Movimientos encontrados</div><b style="font-size:22px">' + sel.length + ' de ' + imp.txns.length + '</b></div>' +
      '<div style="text-align:right"><div class="small">Total seleccionado</div><b style="font-size:22px">' + money(sum) + '</b></div></div>' +
      '<div class="small" style="margin-top:8px">' + (dups ? dups + ' ya estaban registrados o vienen repetidos (desmarcados). ' : '') +
      (imp.credits ? imp.credits + ' abonos o pagos ignorados. ' : '') + 'Revisa, asigna categorías y toca «Importar».</div>' +
      '<div class="field"><label>Cuenta / tarjeta</label><select class="input" data-fk="impAcc">' +
      statementAccounts().map(a => '<option value="' + a.id + '"' + (a.id === imp.accountId ? ' selected' : '') + '>' + esc(a.name) + '</option>').join('') + '</select></div>' +
      '<div class="field"><label>Categoría para los seleccionados</label><select class="input" data-fk="impBulkCat"><option value="">— elegir —</option>' +
      S.categories.map(c => '<option value="' + c.id + '">' + c.emoji + ' ' + esc(c.name) + '</option>').join('') + '</select></div>' +
      '</div>';

    html += '<div class="rows" style="margin-top:12px">';
    imp.txns.forEach((t, i) => {
      html += '<div class="row" style="align-items:flex-start;gap:10px">' +
        '<input type="checkbox" data-act="impToggle" data-i="' + i + '"' + (t.include ? ' checked' : '') + ' style="width:20px;height:20px;margin-top:2px;accent-color:var(--accent)">' +
        '<div class="rmain"><div class="rtitle" style="white-space:normal">' + esc(t.desc) + '</div>' +
        '<div class="rsub">' + fmtDay(t.date, true) + (t.dup ? ' · <span class="badge warn">ya registrado</span>' : '') + '</div>' +
        '<select class="input" data-fk="impRowCat" data-i="' + i + '" style="margin-top:6px;padding:6px 8px;font-size:13px;border-radius:9px">' +
        S.categories.map(c => '<option value="' + c.id + '"' + (c.id === t.catId ? ' selected' : '') + '>' + c.emoji + ' ' + esc(c.name) + '</option>').join('') +
        '</select></div>' +
        '<div class="ramt">' + money(t.amount) + '</div></div>';
    });
    html += '</div>';
    if (!imp.txns.length) html += '<div class="card"><div class="empty"><div class="e-ico">🔍</div><p>No encontré cargos (gastos) en este archivo. Puede que solo tenga abonos o que el mapeo de columnas esté mal.</p></div></div>';
    html += '<div class="btn-row"><button class="btn" data-act="impReset">Empezar de nuevo</button>' +
      '<button class="btn primary" data-act="impCommit"' + (sel.length ? '' : ' disabled') + '>Importar ' + sel.length + ' gasto' + (sel.length === 1 ? '' : 's') + '</button></div>';
  }
  html += '</div>';
  return html;
}

function impReset() { UI.imp = null; render(); }

function impCommit() {
  const imp = UI.imp;
  if (!imp) return;
  const accSel = document.querySelector('#view [data-fk="impAcc"]');
  if (accSel) imp.accountId = accSel.value;
  const picked = imp.txns.filter(t => t.include);
  if (!picked.length) { toast('No hay movimientos seleccionados'); return; }
  const accId = imp.accountId || ((statementAccounts()[0] || payableAccounts()[0]) || {}).id || null;
  picked.forEach(t => {
    S.expenses.push({ id: uid(), date: t.date, desc: t.desc, amount: t.amount, catId: t.catId, accId: accId, method: 'importado', itbis: false, note: imp.fileName ? 'Importado de ' + imp.fileName : 'Importado', hash: t.hash, createdAt: Date.now() });
  });
  // ir al mes con más movimientos importados
  const counts = {};
  picked.forEach(t => { const k = monthKey(t.date); counts[k] = (counts[k] || 0) + 1; });
  const best = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  if (best) UI.month = best;
  saveState();
  UI.imp = null;
  UI.view = 'gastos';
  render();
  toast(picked.length + ' gasto' + (picked.length === 1 ? '' : 's') + ' importado' + (picked.length === 1 ? '' : 's'));
}
