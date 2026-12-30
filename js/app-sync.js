'use strict';
/* ============================================================
   Sincronización entre dispositivos (teléfono ↔ PC)
   ------------------------------------------------------------
   Los datos siguen viviendo en el dispositivo (localStorage).
   Para compartirlos entre equipos se guarda una copia CIFRADA
   en un repositorio privado de GitHub de la propia usuaria:
     - token de GitHub (llave para entrar al repositorio)
     - frase de sincronización (contraseña que cifra/descifra)
   Sin la frase, lo que hay en el repositorio no se puede leer.
   ============================================================ */

const GH_API = 'https://api.github.com';

/* ---------- utilidades base64 / cifrado ---------- */
const PFSync = (function () {
  const te = new TextEncoder();
  const td = new TextDecoder();

  function b64(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s);
  }
  function unb64(s) {
    const bin = atob(String(s || ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function textB64(txt) { return b64(te.encode(txt)); }
  function b64Text(b) { return td.decode(unb64(String(b || '').replace(/\s+/g, ''))); }
  function newSalt() { return b64(crypto.getRandomValues(new Uint8Array(16))); }
  function available() { return !!(window.crypto && crypto.subtle && crypto.subtle.importKey); }

  async function deriveKey(pass, saltB64, iter) {
    const km = await crypto.subtle.importKey('raw', te.encode(String(pass)), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: unb64(saltB64), iterations: iter || 150000, hash: 'SHA-256' },
      km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function encryptJSON(obj, pass, saltB64) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const k = await deriveKey(pass, saltB64);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, te.encode(JSON.stringify(obj)));
    return { app: 'presupuesto-familiar', v: 1, kdf: 'PBKDF2-SHA256', iter: 150000, salt: saltB64, iv: b64(iv), ct: b64(ct) };
  }
  async function decryptJSON(box, pass) {
    if (!box || !box.ct || !box.salt || !box.iv) throw new Error('formato');
    const k = await deriveKey(pass, box.salt, box.iter);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, k, unb64(box.ct));
    return JSON.parse(td.decode(pt));
  }
  return { available: available, b64: b64, unb64: unb64, textB64: textB64, b64Text: b64Text, newSalt: newSalt, encryptJSON: encryptJSON, decryptJSON: decryptJSON };
})();

/* ---------- configuración ---------- */
function syncCfg() {
  S.settings = S.settings || {};
  const base = { token: '', pass: '', owner: 'penelopefebriel13', repo: 'presupuesto-familiar-datos', path: 'datos.json', auto: true, sha: '', last: '', salt: '' };
  let cur = S.settings.sync;
  if (!cur || typeof cur !== 'object') { cur = Object.assign({}, base); S.settings.sync = cur; }
  // se rellena EN EL MISMO objeto: nunca se reemplaza (si no, las asignaciones
  // asíncronas de syncPush se pierden en la copia vieja)
  Object.keys(base).forEach(function (k) { if (cur[k] === undefined || cur[k] === null) cur[k] = base[k]; });
  return cur;
}
function syncReady() { const c = syncCfg(); return !!(syncTok() && c.pass); }

/* el token tal como se pega puede traer espacios, comillas o saltos de línea: se limpia */
function syncNormToken(v) {
  return String(v || '')
    .replace(/[\s\u200B-\u200D\uFEFF]+/g, '')
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/^bearer+/i, '');
}
function syncTok() { return syncNormToken(syncCfg().token); }
function syncTokenLook(tk) {
  if (!tk) return 'vacío';
  if (/^github_pat_/.test(tk)) return tk.length >= 80 ? 'fine-grained (' + tk.length + ' caracteres)' : '⚠️ fine-grained incompleto (' + tk.length + ' caracteres; los completos tienen 93)';
  if (/^ghp_/.test(tk)) return tk.length === 40 ? 'clásico completo (40)' : '⚠️ clásico incompleto (' + tk.length + ' caracteres; los completos tienen 40)';
  if (/^gh[ousr]_/.test(tk)) return 'token de GitHub de otro tipo (' + tk.slice(0, 4) + '…, ' + tk.length + ' caracteres)';
  return 'no parece un token de GitHub (debe empezar con github_pat_ o ghp_)';
}

/* guarda metadatos de sincronización sin marcar los datos como "cambiados" */
function syncSaveMeta() {
  window.__pfNoTouch = true;
  try { saveState(); } finally { window.__pfNoTouch = false; }
}

/* copia de los datos SIN las credenciales (es lo que se cifra y se sube) */
function syncPayload() {
  const copy = JSON.parse(JSON.stringify(S));
  copy.settings = copy.settings || {};
  copy.settings.sync = { token: '', pass: '' };
  return copy;
}

function ghErr(r) {
  return r.text().then(function (t) {
    let m = '';
    try { m = JSON.parse(t).message || ''; } catch (e) { m = t.slice(0, 120); }
    if (r.status === 401) return 'token inválido o vencido (401)';
    if (r.status === 403) return 'el token no tiene permiso para este repositorio (403)';
    if (r.status === 404) return 'no se encontró el repositorio o el archivo (404)';
    if (r.status === 409) return 'hubo un cambio en otro equipo (409)';
    return 'GitHub ' + r.status + (m ? ': ' + m : '');
  });
}

async function syncFetchRemote() {
  const cfg = syncCfg();
  const url = GH_API + '/repos/' + cfg.owner + '/' + cfg.repo + '/contents/' + cfg.path + '?ref=main&t=' + Date.now();
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + syncTok(), Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(await ghErr(r));
  const j = await r.json();
  const text = PFSync.b64Text(String(j.content || '').replace(/\s+/g, ''));
  return { sha: j.sha, box: JSON.parse(text) };
}

async function syncPutRemote(box, sha) {
  const cfg = syncCfg();
  const body = { message: 'Datos de Presupuesto Familiar (' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ')', content: PFSync.textB64(JSON.stringify(box)), branch: 'main' };
  if (sha) body.sha = sha;
  const r = await fetch(GH_API + '/repos/' + cfg.owner + '/' + cfg.repo + '/contents/' + cfg.path, {
    method: 'PUT',
    headers: { Authorization: 'Bearer ' + syncTok(), Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error(await ghErr(r));
  const j = await r.json();
  return (j.content && j.content.sha) || null;
}

/* ---------- aplicar datos remotos ---------- */
let _applying = false;
function applyRemoteState(rs) {
  const keepSync = syncCfg();                 // el MISMO objeto (token y frase de este equipo)
  const keepUpdated = rs.updatedAt || Date.now();
  const incoming = Object.assign({}, rs);
  incoming.settings = Object.assign({}, rs.settings || {});
  delete incoming.settings.sync;              // la configuración de sincronización no viaja en los datos
  _applying = true;
  window.__pfNoTouch = true;
  try {
    S = Object.assign(defaultState(), incoming);
    S.settings = Object.assign(defaultState().settings, incoming.settings || {});
    S.settings.sync = keepSync;
    S.loans = (S.loans || []).map(l => Object.assign({ overrides: {} }, l));
    S.updatedAt = keepUpdated;
    _fmtCache = {};
    saveState();
  } finally {
    window.__pfNoTouch = false;
    _applying = false;
  }
  try { if (typeof reconcileLoanPaid === 'function') reconcileLoanPaid(); } catch (e) { }
  if (typeof render === 'function') render();
}

/* une dos estados: gana el más reciente y se agrega lo que solo está en el otro.
   Las categorías y cuentas con el mismo nombre (las de fábrica) NO se duplican:
   se reasignan los gastos del otro equipo a la del equipo base. */
function mergeStates(local, remote) {
  const localNewer = (local.updatedAt || 0) >= (remote.updatedAt || 0);
  const base = localNewer ? local : remote;
  const other = localNewer ? remote : local;
  const out = JSON.parse(JSON.stringify(base));
  const catKey = c => String((c && c.name) || '').trim().toLowerCase();
  const accKey = a => String((a && a.name) || '').trim().toLowerCase() + '|' + String((a && a.type) || '');
  function mergeList(field, keyOf) {
    const list = Array.isArray(out[field]) ? out[field] : [];
    const ids = {}; list.forEach(function (x) { if (x && x.id) ids[x.id] = 1; });
    const remap = {};
    (Array.isArray(other[field]) ? other[field] : []).forEach(function (x) {
      if (!x || !x.id || ids[x.id]) return;
      if (keyOf) {
        const k = keyOf(x);
        const same = list.find(function (y) { return y && y.id && keyOf(y) === k; });
        if (same) { remap[x.id] = same.id; return; }
      }
      list.push(JSON.parse(JSON.stringify(x)));
      ids[x.id] = 1;
    });
    out[field] = list;
    return remap;
  }
  const catRemap = mergeList('categories', catKey);
  const accRemap = mergeList('accounts', accKey);
  const catIds = {}; (out.categories || []).forEach(function (c) { if (c && c.id) catIds[c.id] = 1; });
  const accIds = {}; (out.accounts || []).forEach(function (a) { if (a && a.id) accIds[a.id] = 1; });

  function mergeItems(field, fix) {
    const list = Array.isArray(out[field]) ? out[field] : [];
    const ids = {}; list.forEach(function (x) { if (x && x.id) ids[x.id] = 1; });
    const hashes = {}; list.forEach(function (x) { if (x && x.hash) hashes[x.hash] = 1; });
    (Array.isArray(other[field]) ? other[field] : []).forEach(function (x) {
      if (!x || !x.id || ids[x.id]) return;
      if (x.hash && hashes[x.hash]) return;            // mismo movimiento importado en los dos equipos
      const y = JSON.parse(JSON.stringify(x));
      if (fix) fix(y);
      list.push(y); ids[y.id] = 1;
    });
    out[field] = list;
  }
  function fixRefs(y) {
    if (y.catId && catRemap[y.catId]) y.catId = catRemap[y.catId];
    if (y.catId && !catIds[y.catId]) y.catId = null;
    if (y.accId && accRemap[y.accId]) y.accId = accRemap[y.accId];
    if (y.fromAccId && accRemap[y.fromAccId]) y.fromAccId = accRemap[y.fromAccId];
    if (y.toAccId && accRemap[y.toAccId]) y.toAccId = accRemap[y.toAccId];
    if (y.accId && !accIds[y.accId] && !y.fromAccId) y.accId = null;
  }
  mergeItems('expenses', fixRefs);
  mergeItems('incomes', fixRefs);
  mergeItems('transfers', fixRefs);
  mergeItems('recurring', fixRefs);
  mergeItems('loans', function (l) { if (l.accId && accRemap[l.accId]) l.accId = accRemap[l.accId]; });
  // el saldo de una cuenta lo gana el equipo que lo tocó más recientemente (balTs),
  // y las cuotas pagadas del préstamo el que las cambió más recientemente (paidTs)
  (function mergeByTs(field, tsField, copyKeys) {
    const pairsB = {}; (Array.isArray(other[field]) ? other[field] : []).forEach(function (x) { if (x && x.id) pairsB[x.id] = x; });
    (Array.isArray(out[field]) ? out[field] : []).forEach(function (b) {
      const o2 = pairsB[b.id];
      if (!o2) return;
      if ((Number(o2[tsField]) || 0) > (Number(b[tsField]) || 0)) {
        copyKeys.forEach(function (k) { if (o2[k] !== undefined) b[k] = JSON.parse(JSON.stringify(o2[k])); });
        b[tsField] = o2[tsField];
      }
    });
  })('accounts', 'balTs', ['balance', 'balances', 'openingBalance']);
  (function mergeLoanTs() {
    const pairsL = {}; (Array.isArray(other.loans) ? other.loans : []).forEach(function (x) { if (x && x.id) pairsL[x.id] = x; });
    (Array.isArray(out.loans) ? out.loans : []).forEach(function (b) {
      const o2 = pairsL[b.id];
      if (!o2) return;
      if ((Number(o2.paidTs) || 0) > (Number(b.paidTs) || 0)) { b.paidCount = o2.paidCount; b.paidTs = o2.paidTs; }
    });
  })();
  // lápidas: lo que se eliminó en cualquier equipo no vuelve a aparecer
  const tomb = {};
  [local.tomb || {}, remote.tomb || {}].forEach(function (tm) { Object.keys(tm || {}).forEach(function (k) { tomb[k] = Math.max(tomb[k] || 0, Number(tm[k]) || 0); }); });
  const cut = Date.now() - 180 * 24 * 3600 * 1000;
  Object.keys(tomb).forEach(function (k) { if (tomb[k] < cut) delete tomb[k]; });
  out.tomb = tomb;
  ['accounts', 'expenses', 'loans', 'transfers', 'recurring', 'incomes', 'categories'].forEach(function (f) {
    if (Array.isArray(out[f])) out[f] = out[f].filter(function (x) { return !(x && x.id && tomb[x.id]); });
  });
  out.updatedAt = Date.now();
  return out;
}
function applyMerged(remote) {
  const merged = mergeStates(S, remote);
  applyRemoteState(merged);
  try { scheduleSyncPush(); } catch (e) { }   // la unión se sube sola para que el otro equipo la vea
}

/* ---------- sincronizar: siempre une la nube con lo de este equipo ---------- */
function payloadSig(st) {
  const o = {
    expenses: st.expenses || [], accounts: st.accounts || [], categories: st.categories || [],
    loans: st.loans || [], transfers: st.transfers || [], recurring: st.recurring || [],
    incomes: st.incomes || [], tomb: st.tomb || {},
    settings: Object.assign({}, st.settings || {}, { sync: null })
  };
  const s = JSON.stringify(o);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return s.length + ':' + h.toString(16);
}
function stateTotal(st) {
  return (st.expenses || []).length + (st.accounts || []).length + (st.categories || []).length + (st.loans || []).length + (st.incomes || []).length;
}

async function syncSync(manual) {
  const cfg = syncCfg();
  if (!syncTok() || !cfg.pass) { if (manual) toast('Escribe el token y la frase de sincronización'); return false; }
  if (!PFSync.available()) { toast('Abre la app desde https:// para poder cifrar'); return false; }
  try {
    const rm = await syncFetchRemote();
    let remote = null, mismatch = false;
    if (rm) {
      try { remote = await PFSync.decryptJSON(rm.box, cfg.pass); } catch (e) { mismatch = true; }
    }
    if (mismatch) {
      if (!manual) return false;
      if (!confirm('La nube ya tiene datos cifrados con otra frase de sincronización. ¿Sobrescribirlos con los de este equipo?')) { toast('No se tocó nada en la nube'); return false; }
    }
    const shaIn = rm ? rm.sha : null;
    const before = S.expenses.length;
    const merged = remote ? mergeStates(S, remote) : Object.assign(JSON.parse(JSON.stringify(S)), { updatedAt: Date.now() });
    const mergedSig = payloadSig(merged);
    const gained = mergedSig !== payloadSig(S);        // la nube aportó algo que este equipo no tenía
    if (gained && !manual && sheetBusy()) return false; // hay una hoja abierta: se aplica en el próximo ciclo
    if (gained) applyRemoteState(merged);               // guarda y redibuja
    const needPush = !remote || mergedSig !== payloadSig(remote);
    if (needPush) {
      if (!cfg.salt) { cfg.salt = PFSync.newSalt(); syncSaveMeta(); }
      const box = await PFSync.encryptJSON(syncPayload(), cfg.pass, cfg.salt);
      try {
        cfg.sha = await syncPutRemote(box, shaIn);
      } catch (e) {
        if (/409/.test(String(e.message))) { const r2 = await syncFetchRemote(); cfg.sha = await syncPutRemote(box, r2 ? r2.sha : null); }
        else throw e;
      }
      cfg.last = new Date().toISOString();
      syncSaveMeta();
    } else {
      cfg.sha = shaIn || cfg.sha;
      syncSaveMeta();
    }
    if (manual) {
      if (gained) toast('Datos unidos con la nube ☁️ (' + before + ' → ' + S.expenses.length + ' gastos)');
      else if (needPush) toast('Tus datos ya están en la nube ☁️');
      else toast('Ya tienes los datos más recientes en este equipo');
    } else if (gained) {
      toast('Datos actualizados desde la nube ☁️ (+' + (S.expenses.length - before) + ' gastos)');
    }
    return true;
  } catch (e) {
    if (manual) toast('No se pudo sincronizar: ' + e.message);
    return false;
  }
}
async function syncPush(auto) { return syncSync(!auto); }

/* ---------- bajar ---------- */
let _pendingRemote = null;
function showSyncBanner(rs) {
  const box = document.getElementById('apBanner');
  if (!box) return;
  const n = (rs.expenses || []).length;
  box.innerHTML = '<div class="apb">' +
    '<div class="apb-head"><b>☁️ Hay datos más recientes en la nube</b><button class="x" data-act="apDismiss" aria-label="Cerrar">✕</button></div>' +
    '<div class="rsub" style="margin-top:4px">' + n + ' gastos · actualizados ' + whenStr(rs.updatedAt) + '</div>' +
    '<div class="btn-row" style="margin-top:10px"><button class="btn primary sm" data-act="syncBannerLoad">Cargar aquí</button><button class="btn sm" data-act="apDismiss">Ahora no</button></div>' +
    '</div>';
  box.classList.add('show');
  try { positionToast(); } catch (e) { }
}
function whenStr(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0'), mm = MONTHS[d.getMonth()], hh = String(d.getHours()).padStart(2, '0'), mi = String(d.getMinutes()).padStart(2, '0');
  return dd + ' ' + mm + ' ' + d.getFullYear() + ' ' + hh + ':' + mi;
}

async function syncPull(manual) { return syncSync(!!manual); }

/* al abrir la app: bajar si hay algo más nuevo */
function syncOnOpen() {
  if (!syncReady() || syncCfg().auto === false) return;
  setTimeout(function () { syncPull(false); }, 600);
  startSyncPoll();
}

/* subida automática (rebote corto: 400 ms) */
let _pushTimer = null;
function scheduleSyncPush() {
  if (_applying || window.__pfNoTouch) return;
  if (!syncReady() || syncCfg().auto === false) return;
  clearTimeout(_pushTimer);
  _pushTimer = setTimeout(function () { syncPush(true); }, 400);
}

/* ---------- revisión continua: cada 2,5 s se pregunta a GitHub si cambió (304 = gratis) ---------- */
let _pollTimer = null, _polling = false;
function sheetBusy() {
  try {
    if (document.querySelector('#sheetRoot .sheet')) return true;
    const ae = document.activeElement;
    if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return true;
  } catch (e) { }
  return false;
}
function syncLiveText() {
  const el = document.getElementById('syncLive');
  if (!el) return;
  const cfg = syncCfg();
  const t = cfg.lastCheck ? new Date(cfg.lastCheck) : null;
  el.textContent = 'Revisando la nube cada 1-2 segundos mientras la app está abierta' + (t ? ' · última revisión ' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0') + ':' + String(t.getSeconds()).padStart(2, '0') : '');
}
async function syncPollTick() {
  if (!syncReady() || syncCfg().auto === false) return;
  if (typeof document !== 'undefined' && document.hidden) return;
  if (_polling || _applying) return;
  _polling = true;
  try {
    const cfg = syncCfg();
    const headers = { Authorization: 'Bearer ' + syncTok(), Accept: 'application/vnd.github+json' };
    if (cfg.sha) headers['If-None-Match'] = '"' + cfg.sha + '"';
    const r = await fetch(GH_API + '/repos/' + cfg.owner + '/' + cfg.repo + '/contents/' + cfg.path + '?ref=main', { headers: headers, cache: 'no-store' });
    cfg.lastCheck = Date.now();
    if (r.status === 304 || r.status === 404 || !r.ok) { syncLiveText(); return; }
    const j = await r.json();
    if (j && j.sha && j.sha !== cfg.sha) {
      if (sheetBusy()) { syncLiveText(); return; }     // hay una hoja abierta: se intenta en el próximo ciclo
      await syncSync(false);
    } else if (j && j.sha) {
      cfg.sha = j.sha;
      syncSaveMeta();
    }
    syncLiveText();
  } catch (e) { }
  finally { _polling = false; }
}
function startSyncPoll() {
  if (_pollTimer) clearInterval(_pollTimer);
  _pollTimer = setInterval(syncPollTick, 1500);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(syncPollTick, 250); });
    window.addEventListener('online', function () { setTimeout(syncPollTick, 400); });
  }
  setTimeout(syncPollTick, 400);
}

/* ---------- conectar ---------- */
async function syncConnect() {
  const cfg = syncCfg();
  if (!syncTok() || !cfg.pass) { toast('Escribe el token y la frase de sincronización'); return; }
  toast('Conectando con GitHub…');
  try {
    const r = await fetch(GH_API + '/repos/' + cfg.owner + '/' + cfg.repo, { headers: { Authorization: 'Bearer ' + syncTok(), Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!r.ok) { toast('No se pudo conectar: ' + await ghErr(r)); return; }
    const ok = await syncSync(false);
    if (ok) { render(); syncLiveText(); startSyncPoll(); toast('Conectado ☁️ · ' + S.expenses.length + ' gasto' + (S.expenses.length === 1 ? '' : 's') + ' en este equipo'); }
  } catch (e) {
    toast('No se pudo conectar: ' + e.message);
  }
}

/* ---------- diagnóstico de la conexión ---------- */
let _diag = '';
let _showTok = false;
async function syncDiagnose() {
  const cfg = syncCfg();
  _diag = 'Revisando…'; render();
  const out = [];
  if (!syncTok()) { _diag = 'Falta el token de GitHub.'; render(); return; }
  out.push('Tu token: ' + syncTokenLook(syncTok()));
  const H = { Authorization: 'Bearer ' + syncTok(), Accept: 'application/vnd.github+json' };
  try {
    const r = await fetch(GH_API + '/repos/' + cfg.owner + '/' + cfg.repo, { headers: H, cache: 'no-store' });
    if (r.ok) {
      const j = await r.json();
      out.push('✔ Token válido y con acceso al repositorio ' + j.full_name + ' (' + (j.private ? 'privado' : 'público') + ').');
    } else if (r.status === 401) {
      out.push('✘ El token no es válido o venció (401). Genera uno nuevo y pégalo completo, sin espacios.');
    } else if (r.status === 404) {
      out.push('✘ El token no ve el repositorio ' + cfg.owner + '/' + cfg.repo + ' (404).');
      try {
        const r2 = await fetch(GH_API + '/user/repos?per_page=100&sort=updated', { headers: H, cache: 'no-store' });
        if (r2.ok) {
          const list = await r2.json();
          const names = (Array.isArray(list) ? list : []).map(x => x.full_name);
          out.push(names.length ? 'Repositorios que este token puede ver: ' + names.slice(0, 12).join(', ') : 'Este token no puede ver ningún repositorio.');
        }
      } catch (e) { }
      out.push('En el token revisa: Repository access → Only select repositories → ' + cfg.repo + '; y Permissions → Contents → Read and write.');
    } else {
      out.push('✘ GitHub respondió ' + r.status + '.');
    }
    if (r.ok) {
      const r3 = await fetch(GH_API + '/repos/' + cfg.owner + '/' + cfg.repo + '/contents/' + cfg.path + '?ref=main', { headers: H, cache: 'no-store' });
      if (r3.ok) {
        const j3 = await r3.json();
        out.push('✔ En la nube ya hay una copia guardada (' + j3.size + ' bytes, ' + String(j3.sha || '').slice(0, 7) + ').');
        out.push(cfg.pass ? 'La frase está escrita: toca «Reconectar y sincronizar».' : 'Falta escribir la frase de sincronización.');
      } else if (r3.status === 404) {
        out.push('✔ Todavía no hay datos en la nube: al conectar se suben los de este equipo.');
      } else out.push('No se pudo leer ' + cfg.path + ' (' + r3.status + ').');
    }
  } catch (e) {
    out.push('✘ No se pudo llegar a GitHub: ' + e.message + '. Revisa que el equipo tenga internet y vuelve a probar.');
  }
  _diag = out.join('\n');
  render();
}

function syncDisconnect() {
  const cfg = syncCfg();
  if (!confirm('¿Desconectar este equipo de la nube? Los datos se quedan en el equipo y en el repositorio privado.')) return;
  cfg.token = ''; cfg.pass = ''; cfg.sha = ''; cfg.last = '';
  syncSaveMeta();
  render();
  toast('Sincronización desconectada');
}

/* ---------- vista ---------- */
function viewSincronizar() {
  const cfg = syncCfg();
  const ready = syncReady();
  let html = vhead('Sincronizar teléfono y PC', { back: true, right: '' });
  html += '<div class="vbody">';

  html += '<div class="card"><b>Cómo funciona</b>' +
    '<div class="small" style="margin-top:6px">Esta app guarda todo <b>solo en el dispositivo</b> (por eso en la PC no ves lo que cargaste en el teléfono). Para compartir los datos entre tus equipos se guarda una copia <b>cifrada</b> en un repositorio privado de GitHub tuyo, y cada equipo entra con dos llaves:</div>' +
    '<ul class="steps"><li><b>Token de GitHub</b>: demuestra que eres tú y da permiso solo a ese repositorio.</li>' +
    '<li><b>Frase de sincronización</b>: la contraseña con la que se cifran los datos. Sin ella, lo que hay en GitHub es ilegible.</li></ul>' +
    '<div class="small">Escribe las mismas dos llaves en el teléfono y en la PC (en la PC: abre esta misma página en Safari o Chrome → Ajustes → Sincronizar).</div>' +
    '<div class="small" style="margin-top:6px"><b>Al sincronizar se unen</b> los datos de la nube con los de este equipo (se agrega lo que falte; nada se reemplaza). Los borrados no viajan: si borras algo en un equipo, bórralo también en el otro.</div></div>';

  if (ready) {
    html += '<div class="card" style="margin-top:12px;border-color:var(--accent)"><b>Estado</b>' +
      '<div class="small" style="margin-top:6px">Conectado a <b>' + esc(cfg.owner + '/' + cfg.repo) + '</b>' + (cfg.last ? ' · última subida: ' + whenStr(cfg.last) : '') + '</div>' +
      '<div class="btn-row"><button class="btn primary sm" data-act="syncNow">Sincronizar ahora</button></div>' +
      '<div class="small" id="syncLive" style="margin-top:4px"></div>' +
      '<label class="check" style="margin-top:8px"><input type="checkbox" data-fk="syncAuto"' + (cfg.auto === false ? '' : ' checked') + '><span>Sincronizar automáticamente (cada 1-2 s con la app abierta)</span></label>' +
      '<div class="btn-row"><button class="btn danger sm" data-act="syncDisconnect">Desconectar este equipo</button></div></div>';
  }

  html += '<div class="card" style="margin-top:12px"><b>' + (ready ? 'Cambiar llaves' : 'Conectar') + '</b>' +
    '<div class="field"><label>Token de GitHub</label><input id="syncTokInput" class="input" type="' + (_showTok ? 'text' : 'password') + '" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-fk="syncToken" placeholder="github_pat_…" value="' + esc(cfg.token) + '">' +
    '<div class="hint">Fine-grained token con acceso solo al repositorio <b>' + esc(cfg.repo) + '</b> y permiso <b>Contents: Read and write</b>.</div>' +
    (cfg.token ? '<div class="hint" style="margin-top:4px">Guardado: <b>' + esc(syncTok().slice(0, 11)) + '…' + esc(syncTok().slice(-4)) + '</b> · ' + syncTokenLook(syncTok()) + '<br><label class="check" style="margin-top:6px"><input type="checkbox" data-fk="syncShowTok"' + (_showTok ? ' checked' : '') + '><span>Mostrar el token para revisarlo</span></label></div>' : '') +
    '</div>' +
    '<div class="field"><label>Frase de sincronización</label><input class="input" type="password" autocomplete="off" data-fk="syncPass" placeholder="una frase larga que recuerdes" value="' + esc(cfg.pass) + '"><div class="hint">Úsala igual en todos tus equipos. Si la olvidas, los datos de la nube no se pueden descifrar (puedes seguir usando «Subir ahora» con datos nuevos).</div></div>' +
    '<div class="btn-row"><button class="btn primary block" data-act="syncConnect">' + (ready ? 'Reconectar y sincronizar' : 'Conectar y sincronizar') + '</button></div>' +
    '<div class="btn-row"><button class="btn sm block" data-act="syncTest">Probar conexión (sin subir ni bajar nada)</button></div>' +
    (_diag ? '<div class="small" style="margin-top:8px;white-space:pre-line;line-height:1.5">' + esc(_diag) + '</div>' : '') +
    '</div>';

  html += '<div class="card" style="margin-top:12px"><b>Cómo crear el token (una sola vez)</b>' +
    '<ul class="steps">' +
    '<li>En el teléfono o la PC abre <b>github.com</b> e inicia sesión.</li>' +
    '<li>Foto o menú → <b>Settings</b> → <b>Developer settings</b> → <b>Personal access tokens</b> → <b>Fine-grained tokens</b> → <b>Generate new token</b>.</li>' +
    '<li>Nombre: «Presupuesto Familiar». Expiración: la que prefieras (por ejemplo 1 año).</li>' +
    '<li><b>Repository access</b> → <b>Only select repositories</b> → elige <b>' + esc(cfg.repo) + '</b>.</li>' +
    '<li><b>Permissions</b> → <b>Repository permissions</b> → <b>Contents</b> → <b>Read and write</b>.</li>' +
    '<li><b>Generate token</b> y copia el valor (empieza con <code>github_pat_</code>). Pégalo arriba.</li></ul>' +
    '<div class="small">El token se guarda solo en este dispositivo y no se incluye en los respaldos ni en la copia cifrada.</div></div>';

  html += '</div>';
  return html;
}

/* ---------- eventos ---------- */
document.addEventListener('change', function (ev) {
  const t = ev.target;
  const fk = t.getAttribute && t.getAttribute('data-fk');
  if (!fk) return;
  if (fk === 'syncToken') { syncCfg().token = syncNormToken(t.value); syncCfg().sha = ''; syncSaveMeta(); render(); return; }
  if (fk === 'syncPass') { syncCfg().pass = String(t.value || ''); syncCfg().sha = ''; syncSaveMeta(); return; }
  if (fk === 'syncShowTok') {
    _showTok = !!t.checked;
    const inp = document.getElementById('syncTokInput');
    if (inp) inp.type = _showTok ? 'text' : 'password';
    return;
  }
  if (fk === 'syncAuto') { syncCfg().auto = !!t.checked; syncSaveMeta(); return; }
});

document.addEventListener('click', function (ev) {
  const el = ev.target.closest ? ev.target.closest('[data-act]') : null;
  if (!el) return;
  const act = el.getAttribute('data-act');
  if (act === 'syncNow') { syncSync(true); return; }
  if (act === 'syncPush') { syncSync(true); return; }
  if (act === 'syncPull') { syncSync(true); return; }
  if (act === 'syncConnect') { syncConnect(); return; }
  if (act === 'syncTest') { syncDiagnose(); return; }
  if (act === 'syncDisconnect') { syncDisconnect(); return; }
  if (act === 'syncBannerLoad') {
    if (_pendingRemote) {
      const antes = S.expenses.length;
      if (antes > 0) { applyMerged(_pendingRemote); toast('Datos unidos con la nube ☁️ (' + antes + ' → ' + S.expenses.length + ' gastos)'); }
      else { applyRemoteState(_pendingRemote); toast('Datos cargados de la nube ☁️'); }
      _pendingRemote = null; syncSaveMeta();
    }
    try { apDismiss(); } catch (e) { }
    return;
  }
});

window.syncPush = syncPush;
window.syncPull = syncPull;
window.syncOnOpen = syncOnOpen;
window.scheduleSyncPush = scheduleSyncPush;
