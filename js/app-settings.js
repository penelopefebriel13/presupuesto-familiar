/* Presupuesto Familiar — ajustes, Apple Pay, respaldo, eventos e inicio */
'use strict';

/* ---------- Ajustes ---------- */
function viewAjustes() {
  const total = S.expenses.length;
  let html = vhead('Ajustes', { back: true, right: '' });
  html += '<div class="vbody">';
  html += '<div class="rows">' +
    '<button class="row" data-act="go" data-view="reporte"><span class="ricon">📊</span><span class="rmain"><span class="rtitle">Reporte semanal</span><span class="rsub">Gastos por categoría, listo para correo</span></span><span style="color:var(--muted)">›</span></button>' +
    '<button class="row" data-act="go" data-view="categorias"><span class="ricon">🗂️</span><span class="rmain"><span class="rtitle">Categorías y presupuestos</span><span class="rsub">Básicas + las tuyas · topes mensuales</span></span><span style="color:var(--muted)">›</span></button>' +
    '<button class="row" data-act="go" data-view="cuentas"><span class="ricon">🏦</span><span class="rmain"><span class="rtitle">Cuentas y patrimonio</span><span class="rsub">Tarjetas, cuentas, préstamos, deudas e inversiones</span></span><span style="color:var(--muted)">›</span></button>' +
    '<button class="row" data-act="go" data-view="transferencias"><span class="ricon">⇄</span><span class="rmain"><span class="rtitle">Transferencias y pagos</span><span class="rsub">Entre mis cuentas · pago de tarjetas, préstamos y deudas</span></span><span style="color:var(--muted)">›</span></button>' +
    '<button class="row" data-act="go" data-view="recurrentes"><span class="ricon">🔁</span><span class="rmain"><span class="rtitle">Gastos fijos</span><span class="rsub">Mensuales, semanales o del periodo que elijas</span></span><span style="color:var(--muted)">›</span></button>' +
    '<button class="row" data-act="go" data-view="vencimientos"><span class="ricon">📅</span><span class="rmain"><span class="rtitle">Vencimientos y recordatorios</span><span class="rsub">Avisos de pago de tarjetas, préstamos y fijos</span></span><span style="color:var(--muted)">›</span></button>' +
    '<button class="row" data-act="go" data-view="importar"><span class="ricon">⇪</span><span class="rmain"><span class="rtitle">Importar estado de cuenta</span><span class="rsub">OFX, QFX, CSV o texto pegado</span></span><span style="color:var(--muted)">›</span></button>' +
    '<button class="row" data-act="go" data-view="applepay"><span class="ricon">📲</span><span class="rmain"><span class="rtitle">Apple Pay</span><span class="rsub">Registro automático al pagar con el iPhone</span></span><span style="color:var(--muted)">›</span></button>' +
    '<button class="row" data-act="go" data-view="respaldo"><span class="ricon">💾</span><span class="rmain"><span class="rtitle">Respaldo y datos</span><span class="rsub">' + total + ' gasto' + (total === 1 ? '' : 's') + ' · ' + S.loans.length + ' préstamo' + (S.loans.length === 1 ? '' : 's') + '</span></span><span style="color:var(--muted)">›</span></button>' +
    '<button class="row" data-act="forceUpdate"><span class="ricon">🔄</span><span class="rmain"><span class="rtitle">Actualizar la app</span><span class="rsub">Descargar la última versión publicada (' + esc(BUILD) + ')</span></span><span style="color:var(--muted)">›</span></button>' +
    '<button class="row" data-act="diagOpen"><span class="ricon">🩺</span><span class="rmain"><span class="rtitle">Diagnóstico y reparar saldos</span><span class="rsub">Ver qué versión corre y reaplicar los pagos a las cuentas</span></span><span style="color:var(--muted)">›</span></button>' +
    '</div>';

  html += '<div class="card" style="margin-top:12px"><div class="flabel">Moneda base</div>' +
    '<select class="input" data-fk="currency">' +
    [['DOP', 'Peso dominicano (RD$)'], ['USD', 'Dólar (US$)'], ['EUR', 'Euro (€)']].map(x => '<option value="' + x[0] + '"' + (S.settings.currency === x[0] ? ' selected' : '') + '>' + x[1] + '</option>').join('') +
    '</select><div class="hint">Moneda de presupuestos y totales. Los gastos en otra moneda se convierten con las tasas de abajo.</div>' +
    '<div class="split"></div><div class="flabel">Tasas de cambio (cuántos ' + esc(curSymbol()) + ' vale 1 unidad)</div>' +
    '<div class="row2"><div><div class="flabel">1 US$ =</div><input class="input" data-fk="fxUSD" type="text" inputmode="decimal" value="' + esc(String((S.settings.fx || {}).USD || '')) + '"></div>' +
    '<div><div class="flabel">1 € =</div><input class="input" data-fk="fxEUR" type="text" inputmode="decimal" value="' + esc(String((S.settings.fx || {}).EUR || '')) + '"></div></div>' +
    '<div class="hint">Se usan para los balances de tarjetas en dólares o euros y para convertir al patrimonio los gastos hechos en otra moneda.</div>' +
    '<div class="hint" id="fxInfo" style="margin-top:6px">' + esc(fxInfoLine()) + '</div>' +
    '<label class="check" style="margin-top:6px"><input type="checkbox" data-fk="fxAuto"' + (S.settings.fxAuto === false ? '' : ' checked') + '><span>Actualizar cada día la tasa del Banco Central (BCRD)</span></label>' +
    '<div class="btn-row"><button class="btn sm" data-act="fxRefresh">Traer la tasa del Banco Central ahora</button></div>' +
    '<div class="hint">La tasa es la de referencia del Banco Central de la República Dominicana (promedio compra/venta publicado cada día hábil). Si no hay internet, se queda la última que tengas.</div></div>';

  html += '<div class="card" style="margin-top:12px"><b>Instalar en el iPhone</b>' +
    '<ol class="steps"><li>Abra esta dirección en <b>Safari</b>.</li><li>Toca <b>Compartir</b> (el cuadro con la flecha hacia arriba) y luego <b>Agregar a pantalla de inicio</b>.</li><li>Ábrela desde el ícono: se ve como una app y funciona sin internet.</li></ol>' +
    '<div class="small" style="margin-top:8px">Todo se guarda en este dispositivo, sin cuentas ni servidores. Si usa Safari y además la app instalada, son dos almacenamientos separados: use uno solo o exporte respaldo.</div></div>';
  html += '<p class="small" style="margin:16px 2px 0">Presupuesto Familiar · versión 1.0 · ' + esc(BUILD) + '</p>';
  html += '</div>';
  return html;
}

/* ---------- Apple Pay ---------- */
function apBaseUrl() {
  if (location.protocol === 'http:' || location.protocol === 'https:') return location.origin + location.pathname;
  return 'https://SU-DIRECCION/';
}
function apTemplate() { return apBaseUrl() + '?ap=Importe&c=Comercio&t=Tarjeta'; }
function apExample() {
  const m = matchCardAccount('');
  return apBaseUrl() + '?ap=1250.00&c=Supermercado%20Bravo&t=' + encodeURIComponent(m.acc ? m.acc.name : 'Visa Popular');
}

function viewApplePay() {
  const cards = payableAccounts();
  const def = S.settings.apCardId ? accById(S.settings.apCardId) : null;
  const last = S.expenses.filter(e => e.method === 'applepay').slice(-1)[0];

  let html = vhead('Apple Pay', { back: true, right: '' });
  html += '<div class="vbody">';
  html += '<div class="card"><h2 style="font-size:17px">Registro automático al pagar con el iPhone</h2>' +
    '<div class="small" style="margin-top:4px">Apple Pay es la forma de pagar con sus tarjetas desde el teléfono. Cuando paga así, el iPhone no avisa a las apps, pero una automatización de <b>Atajos</b> puede abrir esta app con el monto, el comercio y la tarjeta: el gasto queda <b>registrado solo</b>, en la tarjeta correcta y con la categoría sugerida.</div>' +
    '<ol class="steps">' +
    '<li>Abre <b>Atajos</b> → pestaña <b>Automatización</b> → <b>＋</b> → busca <b>Transacción</b> (en algunas versiones aparece como «Apple Pay» o dentro de «Notificación»).</li>' +
    '<li>Elige <b>Mis tarjetas</b> (o «Cualquier tarjeta») y el tipo <b>Compra</b>. Deja <b>Ejecutar inmediatamente</b>; si eliges «Preguntar al ejecutar», tendrás que tocar la notificación antes.</li>' +
    '<li>Agrega la acción <b>Abrir URL</b> y pega esta dirección:</li>' +
    '</ol>' +
    '<div class="urlbox"><code>' + esc(apTemplate()) + '</code></div>' +
    '<ol class="steps" start="4">' +
    '<li>En la URL toca la palabra <b>Importe</b>, bórrala e inserta la variable <b>Importe</b> (o Monto) de la transacción con el teclado «Variable…». Lo mismo con <b>Comercio</b> → variable <b>Comercio</b>, y con <b>Tarjeta</b> → variable <b>Tarjeta</b>.</li>' +
    '<li>Guarda. La próxima compra con Apple Pay abre esta app y el gasto ya está registrado: abajo aparece un aviso con el monto, el comercio, la categoría y la tarjeta, con botones para cambiar la categoría o deshacerlo.</li>' +
    '</ol>' +
    '<div class="help">Si prefiere revisar antes de guardar, agregue <code>&amp;rev=1</code> al final de la dirección: la app abre el formulario con los datos puestos en vez de guardar directo.</div>' +
    '</div>';

  html += '<div class="card" style="margin-top:12px"><b>Tarjeta para los pagos de Apple Pay</b>' +
    '<div class="small" style="margin-top:4px">Si el Atajo manda la tarjeta, la app la reconoce sola: primero por los últimos 4 dígitos y luego por el nombre. La de abajo se usa cuando no hay coincidencia o cuando el Atajo no manda tarjeta:</div>' +
    (cards.length
      ? '<div class="chips" data-group="apcard" style="margin-top:10px">' +
        '<button type="button" class="chip' + (!def ? ' on' : '') + '" data-act="chip" data-group="apcard" data-val="">Automática</button>' +
        cards.map(a => '<button type="button" class="chip' + (def && def.id === a.id ? ' on' : '') + '" data-act="chip" data-group="apcard" data-val="' + a.id + '">' + accIcon(a) + ' ' + esc(a.name) + (a.last4 ? ' ••••' + esc(a.last4) : '') + '</button>').join('') +
        '</div>'
      : '<div class="btn-row" style="margin-top:10px"><button class="btn primary sm block" data-act="openAcc">＋ Agregar mi tarjeta de crédito</button></div>') +
    '<div class="small" style="margin-top:10px">' + (last ? 'Último pago registrado con Apple Pay: ' + esc(last.desc) + ' · ' + money(last.amount) + ' · ' + fmtDay(last.date) + ' → ' + esc((accById(last.accId) || {}).name || 'sin tarjeta') : 'Aún no hay pagos registrados con Apple Pay.') + '</div>' +
    '</div>';

  html += '<div class="card" style="margin-top:12px"><b>Probar con un ejemplo</b>' +
    '<div class="small" style="margin-top:4px">Abre el formulario como si el Atajo hubiera mandado un pago de RD$1,250 en «Supermercado Bravo». No se guarda nada hasta que toques Guardar.</div>' +
    '<div class="btn-row"><button class="btn sm" data-act="copyAP">Copiar dirección</button><button class="btn primary sm" data-act="testApplePay">Probar con un ejemplo</button></div>' +
    '<div class="small" style="margin-top:10px">Dirección de ejemplo: <code>' + esc(apExample()) + '</code></div></div>';

  html += '<div class="card" style="margin-top:12px"><b>Qué hace la app con el enlace</b>' +
    '<ul class="steps"><li>Lee <code>ap</code> (monto), <code>c</code> (comercio) y <code>t</code> (tarjeta).</li>' +
    '<li>Busca la tarjeta por los últimos 4 dígitos y por el nombre; si no encuentra, usa la tarjeta elegida arriba.</li>' +
    '<li>Sugiere la categoría según el comercio (supermercado, farmacia, gasolina, colegio…) y marca el ITBIS si la categoría lo lleva.</li>' +
    '<li>Registra el gasto del día con la etiqueta Apple Pay y lo deja corregir o deshacer desde el aviso.</li>' +
    '<li>Si el mismo pago llega dos veces en menos de 2 minutos, no lo duplica.</li></ul></div>';
  html += '</div>';
  return html;
}

/* aviso de "gasto registrado" que queda abajo hasta que se cierre */
function showApplePayBanner(exp, warn) {
  const box = document.getElementById('apBanner');
  if (!box) return;
  const acc = accById(exp.accId);
  box.innerHTML = '<div class="apb">' +
    '<div class="apb-head"><b>✅ Gasto registrado con Apple Pay</b><button class="x" data-act="apDismiss" aria-label="Cerrar">✕</button></div>' +
    '<div class="apb-amt">' + money(exp.amount) + '</div>' +
    '<div class="rtitle" style="white-space:normal">' + esc(exp.desc) + '</div>' +
    '<div class="rsub">' + catEmoji(exp.catId) + ' ' + esc(catName(exp.catId)) + ' · ' + (acc ? esc(acc.name) : 'sin tarjeta') + ' · ' + fmtDay(exp.date) + '</div>' +
    (warn ? '<div class="help" style="margin-top:8px;background:var(--warn-soft);color:var(--warn)">⚠ ' + esc(warn) + '</div>' : '') +
    '<div class="btn-row" style="margin-top:10px"><button class="btn sm" data-act="apEdit" data-id="' + exp.id + '">Cambiar categoría</button><button class="btn sm danger" data-act="apUndo" data-id="' + exp.id + '">Deshacer</button></div>' +
    '</div>';
  box.classList.add('show');
  try { positionToast(); } catch (e) { }
}
function apDismiss() {
  const box = document.getElementById('apBanner');
  if (box) { box.classList.remove('show'); box.innerHTML = ''; }
  try { positionToast(); } catch (e) { }
}

/* ---------- Respaldo ---------- */
function downloadFile(name, content, type) {
  try {
    const blob = new Blob([content], { type: type || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch (e) { toast('No se pudo descargar: ' + e.message); }
}

function exportJson() {
  const copy = JSON.parse(JSON.stringify(S));
  if (copy.settings && copy.settings.sync) copy.settings.sync = { token: '', pass: '' }; // el respaldo no lleva credenciales
  downloadFile('respaldo-presupuesto-' + todayISO() + '.json', JSON.stringify(copy, null, 2), 'application/json');
  toast('Respaldo descargado');
}

function csvCell(v) {
  const s = String(v === null || v === undefined ? '' : v);
  return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function exportCsv() {
  const rows = [['Fecha', 'Descripcion', 'Categoria', 'Cuenta', 'Monto', 'Incluye ITBIS', 'Metodo', 'Nota']];
  sortExpenses(S.expenses).forEach(e => {
    rows.push([e.date, e.desc || '', catName(e.catId), (accById(e.accId) || {}).name || '', e.amount.toFixed(2), e.itbis ? 'Si' : 'No', e.method || 'manual', e.note || '']);
  });
  downloadFile('gastos-' + todayISO() + '.csv', '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv;charset=utf-8');
  toast('CSV descargado');
}

function importJsonText(text) {
  let st;
  try { st = JSON.parse(text); } catch (e) { toast('El archivo no es un respaldo válido'); return; }
  if (!st || st.v !== 1 || !Array.isArray(st.expenses) || !Array.isArray(st.categories)) { toast('El archivo no es un respaldo de esta app'); return; }
  if (!confirm('Se reemplazarán los datos actuales (' + S.expenses.length + ' gastos, ' + S.loans.length + ' préstamos) por los del respaldo (' + st.expenses.length + ' gastos, ' + (st.loans || []).length + ' préstamos). ¿Continuar?')) return;
  S = Object.assign(defaultState(), st);
  S.settings = Object.assign(defaultState().settings, st.settings || {});
  S.loans = (S.loans || []).map(l => Object.assign({ overrides: {} }, l));
  saveState();
  _fmtCache = {};
  render();
  toast('Respaldo restaurado');
}

function wipeAll() {
  if (!confirm('Esto borra TODOS los gastos, préstamos, categorías y cuentas de este dispositivo. ¿Seguro?')) return;
  if (!confirm('Última confirmación: ¿borrar todo? No se puede deshacer sin un respaldo.')) return;
  try { localStorage.removeItem(LS_KEY); } catch (e) { }
  S = defaultState();
  saveState();
  _fmtCache = {};
  UI.month = monthKey(todayISO());
  UI.view = 'inicio';
  render();
  toast('Datos borrados');
}

function viewRespaldo() {
  let html = vhead('Respaldo y datos', { back: true, right: '' });
  html += '<div class="vbody">';
  html += '<div class="card"><b>Exportar</b>' +
    '<div class="small" style="margin-top:4px">Guarda una copia en Archivos o iCloud. El respaldo incluye gastos, presupuestos, cuentas, préstamos y ediciones de cuotas.</div>' +
    '<div class="btn-row"><button class="btn primary sm" data-act="exportJson">Respaldo completo (JSON)</button><button class="btn sm" data-act="exportCsv">Gastos (CSV)</button></div></div>';
  html += '<div class="card" style="margin-top:12px"><b>Restaurar</b>' +
    '<div class="small" style="margin-top:4px">Elige un archivo de respaldo .json exportado desde esta app.</div>' +
    '<div class="field"><input class="input" type="file" data-fk="backupFile" accept=".json,application/json"></div></div>';
  html += '<div class="card" style="margin-top:12px;border-color:var(--danger-soft)"><b style="color:var(--danger)">Borrar todo</b>' +
    '<div class="small" style="margin-top:4px">Elimina los datos de este dispositivo. Exporta un respaldo antes.</div>' +
    '<div class="btn-row"><button class="btn danger sm" data-act="wipeAll">Borrar todos los datos</button></div></div>';
  html += '<div class="card" style="margin-top:12px"><b>Sincronizar teléfono y PC</b>' +
    '<div class="small" style="margin-top:4px">Los datos viven solo en este dispositivo. Para verlos también en la PC, guarda una copia cifrada en tu repositorio privado de GitHub y entra con tu token y tu frase de sincronización.</div>' +
    '<div class="btn-row"><button class="btn primary sm" data-act="go" data-view="sincronizar">Sincronizar entre dispositivos</button></div></div>';
  html += '<div class="card" style="margin-top:12px"><b>Dónde están los datos</b>' +
    '<div class="small" style="margin-top:4px">En este dispositivo, dentro del navegador (almacenamiento local). No se envían a internet ni a ningún servidor. Borrar los datos de Safari o eliminar la app del teléfono los borra: por eso conviene exportar un respaldo cada cierto tiempo.</div>' +
    '<div class="small" style="margin-top:8px">' + S.expenses.length + ' gastos · ' + S.categories.length + ' categorías · ' + S.accounts.length + ' cuentas · ' + S.loans.length + ' préstamos</div></div>';
  html += '</div>';
  return html;
}

/* ---------- tasa de cambio oficial (Banco Central, BCRD) ---------- */
const BCRD_RATE_API = 'https://api.frankfurter.dev/v2/providers/bcrd/rate/';
async function bcrdRate(cur) {
  const r = await fetch(BCRD_RATE_API + String(cur).toLowerCase() + '/' + String(baseCur()).toLowerCase(), { cache: 'no-store' });
  if (!r.ok) return null;
  const j = await r.json();
  return (j && Number(j.rate) > 0) ? { rate: Math.round(Number(j.rate) * 10000) / 10000, date: j.date || '' } : null;
}
function fxInfoLine() {
  const inf = S.settings.fxInfo || {};
  const parts = ['USD', 'EUR'].map(c => {
    const i = inf[c], r = (S.settings.fx || {})[c];
    if (!r) return null;
    return '1 ' + curSym(c) + ' = ' + money(r, 4, baseCur()) + (i && i.date ? ' · Banco Central ' + fmtDay(i.date, true) : '');
  }).filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Sin tasa todavía: escríbela o tráela del Banco Central.';
}
async function refreshFxRates(force) {
  if (baseCur() !== 'DOP') { if (force) toast('La tasa del Banco Central es contra el peso dominicano: pon la moneda base en DOP'); return; }
  if (force) toast('Buscando la tasa del Banco Central…');
  let ok = 0;
  for (const c of ['USD', 'EUR']) {
    try {
      const res = await bcrdRate(c);
      if (res) {
        S.settings.fx = S.settings.fx || {};
        S.settings.fx[c] = res.rate;
        S.settings.fxInfo = S.settings.fxInfo || {};
        S.settings.fxInfo[c] = { date: res.date, at: new Date().toISOString() };
        ok++;
      }
    } catch (e) { }
  }
  if (ok) {
    S.settings.fxCheckedDate = todayISO();
    _fmtCache = {};
    saveState();
    render();
    if (force) toast('Tasa actualizada: ' + fxInfoLine());
  } else if (force) toast('No se pudo consultar el Banco Central; revisa la conexión');
}
function autoFxOnOpen() {
  if (S.settings.fxAuto === false) return;
  if (baseCur() !== 'DOP') return;
  if (S.settings.fxCheckedDate === todayISO()) return;
  setTimeout(function () { refreshFxRates(false); }, 1500);
}

/* ---------- portapapeles ---------- */
function copyText(txt) {
  const fallback = function () {
    try {
      const ta = document.createElement('textarea');
      ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      toast(ok ? 'Copiado' : 'No se pudo copiar; mantén pulsado el texto');
    } catch (e) { toast('No se pudo copiar'); }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(() => toast('Copiado'), fallback);
  } else fallback();
}

/* ---------- eventos ---------- */
document.addEventListener('click', function (ev) {
  const el = ev.target.closest ? ev.target.closest('[data-act]') : null;
  if (!el) return;
  const act = el.getAttribute('data-act');
  switch (act) {
    case 'tab': case 'go': go(el.getAttribute('data-view')); break;
    case 'diagOpen': openDiagSheet(); break;
    case 'repairLedgerForce': repairLedgerForce(); break;
    case 'forceUpdate': hardUpdate(); break;
    case 'fxRefresh': refreshFxRates(true); break;
    case 'openTransfer': openTransferSheet(); break;
    case 'goTransfer': closeSheet(); UI.view = 'transferencias'; render(); break;
    case 'payLoan': {
      const lid = el.getAttribute('data-id');
      const l = loanById(lid);
      const accL = l ? accForLoan(l.id) : null;
      if (!l || !accL) { toast('Ese préstamo no tiene cuenta vinculada'); break; }
      const sL2 = PFFin.loanSummary(l, todayISO());
      const cuota = sL2.nextRow ? sL2.nextRow.cuota : sL2.cuotaInicial;
      openTransferSheet({ kind: 'loanpay', toId: accL.id, amount: round2(cuota || 0) });
      break;
    }
    case 'openReconcile': openReconcileSheet(el.getAttribute('data-id')); break;
    case 'saveReconcile': saveReconcileFromSheet(el.getAttribute('data-id')); break;
    case 'saveTransfer': saveTransferFromSheet(); break;
    case 'payCardFull': payCardFull(el.getAttribute('data-id')); break;
    case 'cardCutPay': { const id = el.getAttribute('data-id'); apDismiss(); openTransferSheet({ kind: 'ccpay', toId: id }); break; }
    case 'cardDuePay': { const id = el.getAttribute('data-id'); const a = accById(id); const pd = a ? cardPayDue(a) : null; apDismiss(); openTransferSheet({ kind: 'ccpay', toId: id, date: pd ? pd.due : undefined }); break; }
    case 'cardPayMail': cardPayMail(el.getAttribute('data-id')); break;
    case 'cardPayWa': cardPayWa(el.getAttribute('data-id')); break;
    case 'notifyPerm': askNotifyPerm(); break;
    case 'dueMail': dueMail(); break;
    case 'dueWa': dueWa(); break;
    case 'dueAsk': openDueAsk(el.getAttribute('data-ref')); break;
    case 'dueAct': dueAct(el.getAttribute('data-ref'), el.getAttribute('data-do')); break;
    case 'dueUndo': undoDueDone(el.getAttribute('data-ref')); break;
    case 'openTransferRow': openTransferDetail(el.getAttribute('data-id')); break;
    case 'deleteTransfer': deleteTransfer(el.getAttribute('data-id')); break;
    case 'setTransferFrom': {
      const tid = el.getAttribute('data-id');
      const shT = document.querySelector('#sheetRoot .sheet');
      const selT = shT ? shT.querySelector('[data-fk="trFrom"]') : null;
      const nfT = selT ? selT.value : '';
      if (nfT && changeTransferFrom(tid, nfT)) { toast('Origen cambiado: los saldos se ajustaron'); openTransferDetail(tid); render(); }
      break;
    }
    case 'openRec': openRecurringSheet(el.getAttribute('data-id'), el.getAttribute('data-kind') ? { kind: el.getAttribute('data-kind') } : null); break;
    case 'openIncome': openIncomeSheet(el.getAttribute('data-id')); break;
    case 'saveIncome': saveIncomeFromSheet(el.getAttribute('data-id')); break;
    case 'deleteIncome': deleteIncome(el.getAttribute('data-id')); break;
    case 'saveRec': saveRecurringFromSheet(el.getAttribute('data-id')); break;
    case 'deleteRec': deleteRecurring(el.getAttribute('data-id')); break;
    case 'runRec': runRecurringItem(el.getAttribute('data-id')); break;
    case 'icsDue': exportDueIcs(); break;
    case 'back': back(); break;
    case 'closeSheet': closeSheet(); break;
    case 'backdrop': if (ev.target === el) closeSheet(); break;
    case 'month': UI.filter.from = ''; UI.filter.to = ''; UI.month = shiftMonth(UI.month, Number(el.getAttribute('data-d'))); render(); break;
    case 'newExpense': openExpenseSheet(null); break;
    case 'newRecord': openRecordPicker(); break;
    case 'newApplePay': openApplePaySheet(); break;
    case 'openExpense': openExpenseSheet(el.getAttribute('data-id')); break;
    case 'saveExpense': saveExpenseFromSheet(el.getAttribute('data-id')); break;
    case 'forceSaveExpense': confirmBudgetSave(); break;
    case 'cancelPending': cancelPendingExpense(); break;
    case 'budgetGo': budgetGo(); break;
    case 'saveExpenseAnother': saveExpenseFromSheet('', true); break;
    case 'deleteExpense': deleteExpense(el.getAttribute('data-id')); break;
    case 'toggleAllMonths': UI.allMonths = !UI.allMonths; render(); break;
    case 'goMonth': UI.allMonths = false; UI.filter.from = ''; UI.filter.to = ''; UI.month = el.getAttribute('data-k') || UI.month; render(); break;
    case 'quickCat': UI.filter.cats = el.getAttribute('data-val') ? [el.getAttribute('data-val')] : []; render(); break;
    case 'quickAcc': UI.filter.accs = el.getAttribute('data-val') ? [el.getAttribute('data-val')] : []; render(); break;
    case 'openFilters': openFilterSheet(); break;
    case 'applyFilters': applyFiltersFromSheet(); break;
    case 'clearFilters': UI.filter = emptyFilter(); closeSheet(); render(); toast('Filtros limpios'); break;
    case 'mchip': el.classList.toggle('on'); break;
    case 'fpreset': filterPreset(el.getAttribute('data-kind'), el.getAttribute('data-val')); break;
    case 'exportFilteredCsv': exportFilteredCsv(); break;
    case 'apDismiss': apDismiss(); break;
    case 'apEdit': { const id = el.getAttribute('data-id'); apDismiss(); openExpenseSheet(id); break; }
    case 'apUndo': { const id = el.getAttribute('data-id'); markTomb(id); S.expenses = S.expenses.filter(x => x.id !== id); saveState(); apDismiss(); render(); toast('Pago deshecho'); break; }
    case 'openLoanGo': closeSheet(); openLoan(el.getAttribute('data-id')); break;
    case 'acurtog': toggleAccCur(el.getAttribute('data-val')); break;
    case 'accSort': { S.settings.accSort = el.getAttribute('data-val') || 'default'; saveState(); render(); break; }
    case 'toggleAccExp': {
      UI.accExpOpen = UI.accExpOpen || {};
      const id = el.getAttribute('data-id');
      UI.accExpOpen[id] = !UI.accExpOpen[id];
      if (UI.accExpOpen[id]) {
        // si este mes no tiene gastos de esa cuenta, abrir en el mes más reciente que sí tenga
        const k0 = UI.month || monthKey(todayISO());
        const mias = (S.expenses || []).filter(e => e.accId === id);
        if (mias.length && !mias.some(e => String(e.date || '').slice(0, 7) === k0)) {
          const meses = mias.map(e => String(e.date || '').slice(0, 7)).filter(Boolean).sort();
          UI.month = meses[meses.length - 1] || k0;
        }
      }
      render();
      break;
    }
    case 'accExpMonth': { UI.month = shiftMonth(UI.month || monthKey(todayISO()), Number(el.getAttribute('data-d')) || 0); render(); break; }
    case 'accExpAll': {
      const id = el.getAttribute('data-id');
      UI.filter = emptyFilter(); UI.filter.accs = [id];
      UI.allMonths = false;
      UI.month = UI.month || monthKey(todayISO());
      const miasA = (S.expenses || []).filter(e => e.accId === id);
      if (miasA.length && !miasA.some(e => String(e.date || '').slice(0, 7) === UI.month)) {
        const mesesA = miasA.map(e => String(e.date || '').slice(0, 7)).filter(Boolean).sort();
        UI.month = mesesA[mesesA.length - 1] || UI.month;
      }
      UI.accExpOpen = {};
      go('gastos');
      break;
    }
    case 'chip': {
      const group = el.getAttribute('data-group');
      const val = el.getAttribute('data-val');
      const box = el.parentElement;
      if (box) Array.prototype.forEach.call(box.children, function (b) { b.classList.toggle('on', b === el); });
      if (group === 'rkind' && typeof recKindChanged === 'function') recKindChanged(val);
      if (group === 'acc') {
        if (typeof changeExpenseAccount === 'function') changeExpenseAccount(val);
      }
      if (group === 'rcur') {
        const smb = document.querySelector('#sheetRoot .amount-wrap .cur');
        if (smb) smb.textContent = curSym(val);
        if (typeof updRecEq === 'function') updRecEq();
      }
      if (group === 'ecur') {
        const curEl = document.querySelector('#sheetRoot .amount-wrap .cur');
        if (curEl) curEl.textContent = curSym(val);
        if (document.getElementById('cuotaHint')) updCuotaHint();
      }
      if (group === 'cat') {
        const cb = document.querySelector('#sheetRoot [data-fk="itbis"]');
        if (cb) cb.checked = el.getAttribute('data-itbis') === '1';
      }
      if (group === 'method') updateLoanPreview();
      if (group === 'scope') updateRowPreview();
      if (group === 'atype') changeAccType(val);
      if (group === 'tkind') changeTransferKind(val);
      if (group === 'tcur') { const c = document.querySelector('#sheetRoot .amount-wrap .cur'); if (c) c.textContent = curSym(val); if (typeof updTransferHint === 'function') updTransferHint(); }
      if (group === 'apcard') { S.settings.apCardId = val || null; saveState(); render(); }
      break;
    }
    case 'pickEmoji': {
      const inp = document.querySelector('#sheetRoot [data-fk="emoji"]');
      if (inp) inp.value = el.getAttribute('data-val');
      break;
    }
    case 'openCat': openCatSheet(el.getAttribute('data-id')); break;
    case 'saveCat': saveCatFromSheet(el.getAttribute('data-id')); break;
    case 'deleteCat': deleteCat(el.getAttribute('data-id')); break;
    case 'openAcc': openAccSheet(el.getAttribute('data-id')); break;
    case 'saveAcc': saveAccFromSheet(el.getAttribute('data-id')); break;
    case 'deleteAcc': deleteAcc(el.getAttribute('data-id')); break;
    case 'openLoanForm': openLoanForm(el.getAttribute('data-id')); break;
    case 'saveLoan': saveLoanFromForm(); break;
    case 'deleteLoan': deleteLoan(el.getAttribute('data-id')); break;
    case 'openLoan': openLoan(el.getAttribute('data-id')); break;
    case 'openLoanRow': openLoanRowSheet(el.getAttribute('data-id'), el.getAttribute('data-n')); break;
    case 'saveLoanRow': saveLoanRow(); break;
    case 'clearLoanRow': clearLoanRow(); break;
    case 'paidPlus': changePaid(1); break;
    case 'paidMinus': changePaid(-1); break;
    case 'taxTss': break;
    case 'taxItbisMode': break;
    case 'impPasteGo': {
      const ta = document.querySelector('#view [data-fk="impPaste"]');
      const acc = document.querySelector('#view [data-fk="impAcc"]');
      const st = ensureImp();
      if (acc) st.accountId = acc.value;
      processRaw(ta ? ta.value : '');
      render();
      break;
    }
    case 'impOrder': ensureImp().order = el.getAttribute('data-val'); render(); break;
    case 'impMode': impModePick(el.getAttribute('data-val')); break;
    case 'applySaldoReal': applyLoanSaldoReal(el.getAttribute('data-id')); break;
    case 'clearSaldoReal': clearLoanSaldoReal(el.getAttribute('data-id')); break;
    case 'impBackToMap': { const im = ensureImp(); im.step = 'map'; im.error = ''; render(); window.scrollTo(0, 0); break; }
    case 'impReset': impReset(); break;
    case 'impSeeTxns': txnsFromMap(); break;
    case 'impCommit': impCommit(); break;
    case 'copyAP': copyText(apTemplate()); break;
    case 'testApplePay': openApplePaySheet({ amount: 1250, desc: 'Supermercado Bravo' }); break;
    case 'newCatInline': addCategoryInline(); break;
    case 'week': UI.weekStart = isoAddDays(UI.weekStart || weekStartOf(todayISO()), 7 * Number(el.getAttribute('data-d'))); render(); break;
    case 'weekToday': UI.weekStart = weekStartOf(todayISO()); render(); break;
    case 'copyReport': copyText(weeklyReportText()); break;
    case 'shareReport': shareWeek(); break;
    case 'csvReport': exportWeekCsv(); break;
    case 'exportJson': exportJson(); break;
    case 'exportCsv': exportCsv(); break;
    case 'wipeAll': wipeAll(); break;
  }
});

document.addEventListener('input', function (ev) {
  const t = ev.target;
  const fk = t.getAttribute && t.getAttribute('data-fk');
  if (!fk) return;
  if (fk === 'search') {
    UI.filter.q = t.value;
    const g = document.getElementById('glist');
    if (g) g.innerHTML = gastosListHtml();
    return;
  }
  if (fk === 'impRowCat') {
    const imp = UI.imp;
    const i = Number(t.getAttribute('data-i'));
    if (imp && imp.txns[i]) imp.txns[i].catId = t.value;
    return;
  }
  if (document.getElementById('cuotaHint') && (fk === 'amount' || fk === 'cuotas')) updCuotaHint();
  if (document.getElementById('recEq') && (fk === 'amount' || fk === 'every')) updRecEq();
  if (document.getElementById('loanPreview')) updateLoanPreview();
  if (document.getElementById('rowPreview')) updateRowPreview();
});

document.addEventListener('change', function (ev) {
  const t = ev.target;
  const fk = t.getAttribute && t.getAttribute('data-fk');
  const act = t.getAttribute && t.getAttribute('data-act');
  if (act === 'impToggle') {
    const imp = UI.imp;
    const i = Number(t.getAttribute('data-i'));
    if (imp && imp.txns[i]) { imp.txns[i].include = t.checked; render(); }
    return;
  }
  if (!fk) return;
  if (fk === 'tfrom' || fk === 'tto') { transferAccountChanged(); return; }
  if (fk === 'recTo') { recTargetChanged(); return; }
  if (fk === 'reminders') { S.settings.reminders = t.checked; saveState(); render(); return; }
  if (fk === 'remindDays') {
    const d = Math.round(num(t.value));
    if (!isNaN(d) && d >= 1 && d <= 60) { S.settings.remindDays = d; saveState(); render(); }
    return;
  }
  if (fk === 'accId') {
    const box = document.querySelector('#sheetRoot .chips[data-group="acc"]');
    if (box) Array.prototype.forEach.call(box.children, function (b) { b.classList.toggle('on', b.getAttribute('data-val') === t.value); });
    changeExpenseAccount(t.value);
    return;
  }
  if (fk === 'currency') { S.settings.currency = t.value; _fmtCache = {}; saveState(); render(); return; }
  if (fk === 'fxAuto') { S.settings.fxAuto = !!t.checked; saveState(); return; }
  if (fk === 'fxUSD' || fk === 'fxEUR') {
    const cur = fk === 'fxUSD' ? 'USD' : 'EUR';
    const v = num(t.value);
    S.settings.fx = S.settings.fx || {};
    S.settings.fx[cur] = isNaN(v) ? 0 : v;
    saveState();
    return;
  }
  if (fk === 'impAcc') { ensureImp().accountId = t.value; return; }
  if (fk === 'impFile') {
    const f = t.files && t.files[0];
    if (!f) return;
    const st = ensureImp();
    st.fileName = f.name;
    const acc = document.querySelector('#view [data-fk="impAcc"]');
    if (acc) st.accountId = acc.value;
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
      st.error = 'Este archivo es un PDF y la app no lo puede leer directamente. Ábrelo en Archivos, mantén pulsado el texto, elige «Seleccionar todo» y «Copiar», y pégalo abajo en «O pega el texto». También puedes descargar el estado de cuenta en CSV u OFX desde la banca en línea.';
      render();
      return;
    }
    const rd = new FileReader();
    rd.onload = function () { processRaw(decodeBuf(rd.result)); render(); };
    rd.onerror = function () { toast('No se pudo leer el archivo'); };
    rd.readAsArrayBuffer(f);
    return;
  }
  if (fk === 'impBulkCat') {
    const imp = UI.imp;
    if (imp && t.value) {
      let n = 0;
      imp.txns.forEach(x => { if (x.include) { x.catId = t.value; n++; } });
      document.querySelectorAll('#view select[data-fk="impRowCat"]').forEach(s => {
        const i = Number(s.getAttribute('data-i'));
        if (imp.txns[i] && imp.txns[i].include) s.value = t.value;
      });
      toast('Categoría aplicada a ' + n + ' gasto' + (n === 1 ? '' : 's'));
    }
    return;
  }
  if (fk === 'impRowCat') {
    const imp = UI.imp;
    const i = Number(t.getAttribute('data-i'));
    if (imp && imp.txns[i]) imp.txns[i].catId = t.value || null;
    return;
  }
  if (fk === 'backupFile') {
    const f = t.files && t.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = function () { importJsonText(String(rd.result)); };
    rd.onerror = function () { toast('No se pudo leer el archivo'); };
    rd.readAsText(f);
    return;
  }
  if (document.getElementById('loanPreview')) updateLoanPreview();
  if (document.getElementById('rowPreview')) updateRowPreview();
});

/* ---------- enlaces de Apple Pay (?ap=monto&c=comercio&t=tarjeta) y ?v=vista ---------- */
function handleDeepLink() {
  let ap = null, c = null, card = null, v = null, rev = null;
  try {
    const q = new URLSearchParams(location.search);
    ap = q.get('ap'); c = q.get('c'); v = q.get('v'); rev = q.get('rev');
    card = q.get('t') || q.get('tarjeta') || q.get('card');
    if (!ap && location.hash && location.hash.indexOf('ap=') >= 0) {
      const hp = new URLSearchParams(location.hash.replace(/^#/, ''));
      ap = hp.get('ap'); c = hp.get('c'); v = v || hp.get('v'); rev = rev || hp.get('rev');
      card = card || hp.get('t') || hp.get('tarjeta') || hp.get('card');
    }
  } catch (e) { }
  if (v && ['reporte', 'inicio', 'gastos', 'cuentas', 'categorias', 'importar', 'applepay', 'ajustes', 'respaldo', 'transferencias', 'recurrentes', 'vencimientos'].indexOf(v) >= 0) {
    setTimeout(function () { go(v); }, 150);
  }
  if (ap) {
    const amt = PFParsers.parseAmount(ap);
    if (amt !== null && amt > 0) {
      if (rev === '1') {
        setTimeout(function () { openApplePaySheet({ amount: amt, desc: c || '', card: card || '', focusAmount: false }); }, 350);
      } else {
        setTimeout(function () { autoRegisterApplePay({ amount: amt, merchant: c || '', card: card || '' }); }, 250);
      }
    }
  }
  if (ap || c || v || card || rev) { try { history.replaceState(null, '', location.pathname); } catch (e) { } }
}

/* ---------- inicio ---------- */
/* borra la caché y recarga para bajar la última versión publicada */
function hardUpdate() {
  toast('Buscando la última versión…');
  const done = function () { location.reload(); };
  try {
    if (window.caches && caches.keys) {
      caches.keys()
        .then(function (keys) { return Promise.all(keys.map(function (k) { return caches.delete(k); })); })
        .then(function () {
          if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
            return navigator.serviceWorker.getRegistrations().then(function (rs) {
              return Promise.all(rs.map(function (r) { return r.update(); }));
            });
          }
        })
        .then(done).catch(done);
      setTimeout(done, 2500);
    } else done();
  } catch (e) { done(); }
}

function diagText() {
  const L = [];
  L.push('Versión: ' + BUILD);
  try { L.push('Service worker: ' + (navigator.serviceWorker && navigator.serviceWorker.controller ? 'activo' : 'no')); } catch (e) { }
  L.push('Transferencias: ' + (S.transfers || []).length + ' · gastos: ' + (S.expenses || []).length + ' · ingresos: ' + (S.incomes || []).length + ' · fijos: ' + (S.recurring || []).length);
  L.push('Cuentas:');
  (S.accounts || []).forEach(a => { L.push(' · ' + a.name + ' [' + a.type + '] saldo ' + accBalance(a) + (a.balTs ? ' (balTs ' + a.balTs + ')' : '')); });
  L.push('Préstamos:');
  (S.loans || []).forEach(l => { const sm = PFFin.loanSummary(l, todayISO()); L.push(' · ' + (l.name || '') + ' cuota ' + sm.paidCount + '/' + (sm.rows || []).length + ' saldo ' + sm.saldo + (l.paidTs ? ' (paidTs ' + l.paidTs + ')' : '') + (l.paidCount !== undefined ? ' paidCount=' + l.paidCount : ' sin paidCount')); });
  L.push('Últimos pagos/transferencias:');
  (S.transfers || []).slice(-6).reverse().forEach(t => {
    const f = accById(t.fromId), to = accById(t.toId);
    L.push(' · ' + t.date + ' ' + t.kind + ' ' + (f ? f.name : t.fromId) + ' → ' + (to ? to.name : t.toId) + ' ' + t.cur + ' ' + t.amount + ' patas: ' + (t.applied || []).map(ap => { const a = accById(ap.accId); return (a ? a.name.slice(0, 14) : '?' + ap.accId) + ' ' + ap.delta; }).join(', '));
  });
  L.push('Banderas: repLedger56=' + S.settings.repLedger56 + ' migPrest50=' + S.settings.migPrest50 + ' lastPayFrom=' + S.settings.lastPayFrom);
  return L.join('\n');
}
function openDiagSheet() {
  let html = sheetHead('Diagnóstico de saldos', 'Copia el texto si necesitas ayuda');
  html += '<pre id="diagTxt" style="white-space:pre-wrap;font-size:11px;line-height:1.45;max-height:46vh;overflow:auto;background:var(--card);border:1px solid var(--border);border-radius:12px;padding:10px">' + esc(diagText()) + '</pre>';
  html += '<div class="btn-row" style="margin-top:10px"><button class="btn primary block" data-act="repairLedgerForce">Reaplicar TODOS los pagos a los saldos</button></div>';
  html += '<p class="small" style="margin:6px 2px 0">Reaplica cada pago a tarjeta, préstamo o deuda: lo quita de donde se había restado y lo resta de su cuenta de origen (y baja la deuda). Si un pago tiene mal la cuenta de origen, cámbiala en el detalle del pago.</p>';
  html += '<div class="btn-row sheet-foot"><button class="btn" data-act="closeSheet">Cerrar</button></div>';
  openSheet(html);
}
function repairLedgerForce() {
  let n = 0;
  (S.transfers || []).forEach(t => {
    if (!t || t.kind === 'ajuste' || !t.toId || !t.fromId) return;
    if (!(t.kind === 'ccpay' || t.kind === 'loanpay' || t.kind === 'debtpay' || t.kind === 'prestamo' || t.kind === 'transfer')) return;
    if (rebuildTransferApplied(t)) n++;
  });
  try { if (typeof reconcileLoanPaid === 'function') reconcileLoanPaid(); } catch (e) { }
  saveState(); render();
  openDiagSheet();
  toast(n + ' pago' + (n === 1 ? '' : 's') + ' reaplicado' + (n === 1 ? '' : 's') + ' a los saldos');
}

function init() {
  try { if (typeof migratePrestamosLegacy === 'function') migratePrestamosLegacy(); } catch (e) { }
  try { if (typeof reconcileLoanPaid === 'function') reconcileLoanPaid(); } catch (e) { }
  try { if (typeof migrateCashOpening === 'function') migrateCashOpening(); } catch (e) { }
  try { if (typeof repairTransfersLedger === 'function') repairTransfersLedger(); } catch (e) { }
  try { if (typeof runRecurring === 'function') runRecurring(); } catch (e) { }
  try { if (typeof autoFxOnOpen === 'function') autoFxOnOpen(); } catch (e) { }
  render();
  handleDeepLink();
  // aviso de presupuesto (80% / 100%) una sola vez por categoría y mes al abrir la app
  setTimeout(function () { try { if (typeof budgetNotifyOnOpen === 'function') budgetNotifyOnOpen(); } catch (e) { } }, 700);
  // aviso de corte de tarjeta (2 días antes o el mismo día)
  setTimeout(function () { try { if (typeof cardCutNotifyOnOpen === 'function') cardCutNotifyOnOpen(); } catch (e) { } }, 1600);
  // aviso de vencimiento del pago de la tarjeta (X días antes según Ajustes)
  setTimeout(function () { try { if (typeof cardPayNotifyOnOpen === 'function') cardPayNotifyOnOpen(); } catch (e) { } }, 2100);
  // sincronización: si hay datos más recientes en la nube, ofrecerlos
  setTimeout(function () { try { if (typeof syncOnOpen === 'function') syncOnOpen(); } catch (e) { } }, 1200);
  // con el teclado abierto, subir el campo enfocado para que no lo tape (hojas en iPhone)
  window.addEventListener('focusin', function (ev) {
    const t = ev.target;
    if (!t || !t.closest || !t.closest('#sheetRoot .sheet')) return;
    setTimeout(function () {
      try { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { }
    }, 320);
  });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    const had = !!navigator.serviceWorker.controller;
    let reloaded = false;
    // si un service worker nuevo toma el control, recargar una sola vez para ver la versión nueva
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!had || reloaded) return;
      reloaded = true;
      location.reload();
    });
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      const check = function () { try { reg.update(); } catch (e) { } };
      // la app instalada no recarga al reabrirse: preguntar por cambios al volver al frente
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') check(); });
      window.addEventListener('focus', check);
    }).catch(function () { });
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

/* hook de verificación (no visible en la interfaz) */
window.__pf = {
  state: function () { return S; },
  ui: UI,
  go: go, render: render,
  openExpenseSheet: openExpenseSheet, openLoanForm: openLoanForm, openLoanRowSheet: openLoanRowSheet,
  openCatSheet: openCatSheet, openAccSheet: openAccSheet,
  PFFin: PFFin, PFParsers: PFParsers,
  reportData: reportData, weeklyReportText: weeklyReportText, weeklyMailto: weeklyMailto, weekStartOf: weekStartOf,
  money: money,
  updCuotaHint: updCuotaHint, changeExpenseAccount: changeExpenseAccount, accBalance: accBalance, baseCur: baseCur, fxRate: fxRate,
  dueItems: dueItems, runRecurring: runRecurring, accBalanceDelta: accBalanceDelta, openTransferSheet: openTransferSheet, openRecurringSheet: openRecurringSheet
};
