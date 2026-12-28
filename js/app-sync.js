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
  if (typeof render === 'function') render();
}

/* une dos estados por id: se queda con lo del más reciente y agrega lo que solo está en el otro */
function mergeStates(local, remote) {
  const localNewer = (local.updatedAt || 0) >= (remote.updatedAt || 0);
  const base = localNewer ? local : remote;
  const other = localNewer ? remote : local;
  const out = JSON.parse(JSON.stringify(base));
  ['expenses', 'accounts', 'categories', 'loans', 'transfers', 'recurring'].forEach(function (k) {
    const a = Array.isArray(out[k]) ? out[k] : [];
    const ids = {};
    a.forEach(function (x) { if (x && x.id) ids[x.id] = 1; });
    (Array.isArray(other[k]) ? other[k] : []).forEach(function (x) { if (x && x.id && !ids[x.id]) { a.push(x); ids[x.id] = 1; } });
    out[k] = a;
  });
  out.updatedAt = Date.now();
  return out;
}
function applyMerged(remote) {
  const merged = mergeStates(S, remote);
  applyRemoteState(merged);
  try { scheduleSyncPush(); } catch (e) { }   // la unión se sube sola para que el otro equipo la vea
}

/* ---------- subir ---------- */
async function syncPush(auto) {
  const cfg = syncCfg();
  if (!syncTok() || !cfg.pass) { if (!auto) toast('Escribe el token y la frase de sincronización'); return false; }
  if (!PFSync.available()) { toast('Abre la app desde https:// para poder cifrar'); return false; }
  try {
    if (!cfg.salt) { cfg.salt = PFSync.newSalt(); syncSaveMeta(); }
    const box = await PFSync.encryptJSON(syncPayload(), cfg.pass, cfg.salt);
    // guardia: si la nube tiene MÁS datos y es más reciente, no se pisa desde un equipo pobre
    let sha = '';
    {
      const rm = await syncFetchRemote();
      if (rm) {
        let rs = null;
        try { rs = await PFSync.decryptJSON(rm.box, cfg.pass); } catch (e) { rs = null; }
        if (rs) {
          const rT = rs.updatedAt || 0, lT = S.updatedAt || 0;
          const rn = (rs.expenses || []).length, ln = S.expenses.length;
          if (rT > lT && rn > ln) {
            cfg.sha = rm.sha;
            syncSaveMeta();
            if (auto) { _pendingRemote = rs; showSyncBanner(rs); }
            else toast('La nube tiene datos más recientes (' + rn + ' gastos). Usa «Bajar ahora».');
            return false;
          }
          sha = rm.sha;
        } else {
          if (!auto) toast('En la nube hay datos guardados con otra frase de sincronización');
          return false;
        }
      }
    }
    try {
      cfg.sha = await syncPutRemote(box, sha);
    } catch (e) {
      if (/409/.test(String(e.message))) { // alguien más escribió: reintentar con el sha nuevo
        const rm = await syncFetchRemote();
        cfg.sha = await syncPutRemote(box, rm ? rm.sha : null);
      } else throw e;
    }
    cfg.last = new Date().toISOString();
    syncSaveMeta();
    if (!auto) toast('Datos subidos a la nube ☁️');
    return true;
  } catch (e) {
    if (!auto) toast('No se pudo subir: ' + e.message);
    return false;
  }
}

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

async function syncPull(manual) {
  const cfg = syncCfg();
  if (!syncTok() || !cfg.pass) { if (manual) toast('Escribe el token y la frase de sincronización'); return false; }
  if (!PFSync.available()) { toast('Abre la app desde https:// para poder descifrar'); return false; }
  try {
    const rm = await syncFetchRemote();
    if (!rm) { if (manual) toast('Todavía no hay datos en la nube: usa «Subir ahora»'); return false; }
    cfg.sha = rm.sha;
    let rs;
    try { rs = await PFSync.decryptJSON(rm.box, cfg.pass); }
    catch (e) { syncSaveMeta(); toast('La frase de sincronización no coincide con los datos de la nube'); return false; }
    const remoteT = rs.updatedAt || 0;
    const localT = S.updatedAt || 0;
    if (remoteT <= localT) {
      // este equipo tiene cambios que la nube no tiene: se suben
      if (S.expenses.length > 0 && remoteT < localT && syncReady()) {
        if (manual) { await syncPush(false); return true; }
        scheduleSyncPush();
        return false;
      }
      syncSaveMeta();
      if (manual) toast('Ya tienes los datos más recientes en este equipo');
      return false;
    }
    if (!manual && S.expenses.length > 0) { _pendingRemote = rs; cfg.sha = rm.sha; showSyncBanner(rs); return true; }
    if (S.expenses.length > 0) {
      const antes = S.expenses.length;
      applyMerged(rs);
      syncSaveMeta();
      toast('Datos unidos con la nube ☁️ (' + antes + ' → ' + S.expenses.length + ' gastos)');
      return true;
    }
    applyRemoteState(rs);
    syncSaveMeta();
    if (manual) toast('Datos cargados de la nube ☁️');
    return true;
  } catch (e) {
    if (manual) toast('No se pudo bajar: ' + e.message);
    return false;
  }
}

/* al abrir la app: bajar si hay algo más nuevo */
function syncOnOpen() {
  if (!syncReady() || syncCfg().auto === false) return;
  setTimeout(function () { syncPull(false); }, 1500);
}

/* subida automática (rebote de 3 s) */
let _pushTimer = null;
function scheduleSyncPush() {
  if (_applying || window.__pfNoTouch) return;
  if (!syncReady() || syncCfg().auto === false) return;
  clearTimeout(_pushTimer);
  _pushTimer = setTimeout(function () { syncPush(true); }, 3000);
}

/* ---------- conectar ---------- */
async function syncConnect() {
  const cfg = syncCfg();
  if (!syncTok() || !cfg.pass) { toast('Escribe el token y la frase de sincronización'); return; }
  toast('Conectando con GitHub…');
  try {
    const rm = await syncFetchRemote();
    if (!rm) {
      const ok = await syncPush(false);
      if (ok) { render(); toast('Conectado: tus datos ya están en la nube ☁️'); }
      return;
    }
    let rs = null;
    try { rs = await PFSync.decryptJSON(rm.box, cfg.pass); } catch (e) { rs = null; }
    if (!rs) {
      if (!confirm('Ese repositorio ya tiene datos guardados con otra frase de sincronización. ¿Sobrescribirlos con los datos de este equipo?')) { toast('No se tocó nada en la nube'); return; }
      const ok = await syncPush(false);
      if (ok) { render(); toast('Conectado: tus datos reemplazaron los de la nube ☁️'); }
      return;
    }
    cfg.sha = rm.sha;
    const remoteT = rs.updatedAt || 0, localT = S.updatedAt || 0;
    if (remoteT > localT) {
      // la nube manda: equipo vacío → se carga tal cual; con datos → se unen (no se borra nada)
      if (S.expenses.length > 0) {
        const antes = S.expenses.length;
        applyMerged(rs);
        cfg.sha = rm.sha; syncSaveMeta(); render();
        toast('Conectado: datos unidos ☁️ (' + antes + ' → ' + S.expenses.length + ' gastos)');
      } else {
        applyRemoteState(rs);
        cfg.sha = rm.sha; syncSaveMeta(); render();
        toast('Conectado: datos cargados de la nube ☁️ (' + S.expenses.length + ' gastos)');
      }
      return;
    }
    if (remoteT < localT) {
      // este equipo tiene lo más nuevo: se sube (reemplaza lo de la nube)
      syncSaveMeta();
      const ok = await syncPush(false);
      if (ok) { render(); toast('Conectado: tus datos ya están en la nube ☁️'); }
      return;
    }
    syncSaveMeta(); render();
    toast('Conectado y al día ☁️');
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
    '<div class="small">Escribe las mismas dos llaves en el teléfono y en la PC (en la PC: abre esta misma página en Safari o Chrome → Ajustes → Sincronizar).</div></div>';

  if (ready) {
    html += '<div class="card" style="margin-top:12px;border-color:var(--accent)"><b>Estado</b>' +
      '<div class="small" style="margin-top:6px">Conectado a <b>' + esc(cfg.owner + '/' + cfg.repo) + '</b>' + (cfg.last ? ' · última subida: ' + whenStr(cfg.last) : '') + '</div>' +
      '<div class="btn-row"><button class="btn primary sm" data-act="syncPush">Subir ahora</button><button class="btn sm" data-act="syncPull">Bajar ahora</button></div>' +
      '<label class="check" style="margin-top:8px"><input type="checkbox" data-fk="syncAuto"' + (cfg.auto === false ? '' : ' checked') + '><span>Subir y bajar automáticamente</span></label>' +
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
  if (act === 'syncPush') { syncPush(false); return; }
  if (act === 'syncPull') { syncPull(true); return; }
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
