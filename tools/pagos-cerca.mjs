#!/usr/bin/env node
/* ============================================================
   Pagos cerca — Presupuesto Familiar
   ------------------------------------------------------------
   Lee la copia cifrada del repo privado de GitHub (datos.json),
   la descifra con la frase de sincronización y lista los pagos
   que vencen en los próximos N días (por defecto 5).

   Uso:
     node tools/pagos-cerca.mjs [--days 5] [--file datos.json] [--html]

   La frase de sincronización se toma de:
     1) variable de entorno PF_PASS
     2) Llavero de macOS:  security find-generic-password -s pf-sync-pass -w
   El token de GitHub se toma de PF_GH_TOKEN o de `gh auth token`.
   ============================================================ */
import fs from 'node:fs';
import { execFileSync, execSync } from 'node:child_process';

const REPO = 'penelopefebriel13/presupuesto-familiar-datos';
const PATH = 'datos.json';

const args = process.argv.slice(2);
function argVal(name, def) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
}
const DAYS = Number(argVal('--days', '5'));
const LOCAL_FILE = argVal('--file', '');
const AS_HTML = args.includes('--html');

const te = new TextEncoder(), td = new TextDecoder();
function unb64(s) {
  const bin = Buffer.from(String(s || '').replace(/\s+/g, ''), 'base64');
  return new Uint8Array(bin);
}
async function deriveKey(pass, saltB64, iter) {
  const km = await crypto.subtle.importKey('raw', te.encode(String(pass)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: unb64(saltB64), iterations: iter || 150000, hash: 'SHA-256' },
    km, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}
async function decryptBox(box, pass) {
  const k = await deriveKey(pass, box.salt, box.iter);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, k, unb64(box.ct));
  return JSON.parse(td.decode(pt));
}

function ghToken() {
  if (process.env.PF_GH_TOKEN) return process.env.PF_GH_TOKEN.trim();
  try { return execSync('gh auth token', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) { return ''; }
}
async function fetchRemote() {
  const tok = ghToken();
  if (!tok) throw new Error('No hay token de GitHub (gh auth login o PF_GH_TOKEN)');
  const r = await fetch('https://api.github.com/repos/' + REPO + '/contents/' + PATH + '?ref=main', {
    headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github.raw', 'User-Agent': 'presupuesto-familiar' }
  });
  if (!r.ok) throw new Error('GitHub ' + r.status + (r.status === 404 ? ' (no veo el repositorio o el archivo)' : ''));
  return await r.text();
}
function passphrase() {
  if (process.env.PF_PASS) return process.env.PF_PASS;
  try {
    const out = execFileSync('security', ['find-generic-password', '-a', process.env.USER || 'penelope', '-s', 'pf-sync-pass', '-w'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    if (out.replace(/\r?\n$/, '')) return out.replace(/\r?\n$/, '');
  } catch (e) { }
  try {
    const f = (process.env.HOME || '/Users/penelopefebriel-alegra') + '/.hermes/profiles/penelope/.pf-sync-pass';
    const t = fs.readFileSync(f, 'utf8').replace(/\r?\n$/, '');
    if (t) return t;
  } catch (e) { }
  throw new Error('Falta la frase de sincronización: guárdala en el Llavero con  security add-generic-password -a "$USER" -s pf-sync-pass -w  (o en ~/.hermes/profiles/penelope/.pf-sync-pass)');
}

/* ---------- fechas ---------- */
function todayISO() {
  const d = process.env.PF_TODAY ? new Date(process.env.PF_TODAY + 'T12:00:00') : new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
const pad2 = n => String(n).padStart(2, '0');
function daysBetween(a, b) { return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000); }
function nextDueDate(day, fromISO) {
  const d = Math.round(Number(day) || 0);
  if (!d) return null;
  const from = fromISO || todayISO();
  let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7));
  const dd = Math.min(Math.max(1, d), new Date(y, m, 0).getDate());
  let iso = y + '-' + pad2(m) + '-' + pad2(dd);
  if (iso < from) {
    m += 1; if (m > 12) { m = 1; y += 1; }
    iso = y + '-' + pad2(m) + '-' + pad2(Math.min(Math.max(1, d), new Date(y, m, 0).getDate()));
  }
  return iso;
}
function isoAddDaysLocal(iso, n) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function fmtDay(iso) {
  if (!iso) return '';
  const y = iso.slice(0, 4), m = Number(iso.slice(5, 7)), d = Number(iso.slice(8, 10));
  return d + ' ' + MONTHS[m - 1] + ' ' + y;
}
const SYM = { DOP: 'RD$', USD: 'US$', EUR: '€' };
function money(v, cur) {
  const n = Number(v) || 0;
  return (SYM[cur] || cur || 'RD$') + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function annuity(p, annualRate, months) {
  const i = (Number(annualRate) || 0) / 100 / 12;
  if (!months) return 0;
  if (i <= 0) return p / months;
  return p * i / (1 - Math.pow(1 + i, -months));
}

/* ---------- pagos próximos (misma lógica que dueItems de la app) ---------- */
function baseCur(S) { return (S.settings && S.settings.currency) || 'DOP'; }
function fxRate(S, cur) {
  const b = baseCur(S);
  if (cur === b) return 1;
  const v = S.settings && S.settings.fx ? Number(S.settings.fx[cur]) : 0;
  return v > 0 ? v : 0;
}
function accBalances(a) {
  if (a.type === 'credito') {
    const out = {};
    const curs = (a.currencies && a.currencies.length) ? a.currencies : [baseCur(S_GLOBAL)];
    curs.forEach(c => { out[c] = Number((a.balances || {})[c]) || 0; });
    return out;
  }
  const out = {};
  if (a.balances && typeof a.balances === 'object') Object.keys(a.balances).forEach(c => { out[c] = Number(a.balances[c]) || 0; });
  else out[baseCur(S_GLOBAL)] = Number(a.balance) || 0;
  return out;
}
function accBalance(a) {
  const bal = accBalances(a);
  return Object.keys(bal).reduce((t, c) => t + bal[c] * (fxRate(S_GLOBAL, c) || 1), 0);
}
let S_GLOBAL = { settings: {} };

function dueItems(S, ahead) {
  S_GLOBAL = S;
  const today = todayISO();
  const out = [];
  (S.accounts || []).forEach(a => {
    if (a.type === 'credito' && a.dueDay) {
      const bal = accBalances(a);
      const ds = Object.keys(bal).filter(c => bal[c] > 0);
      if (!ds.length) return;                       // sin deuda: no se avisa
      let dtC = nextDueDate(a.dueDay, today);
      const paidSkipC = (S.settings && S.settings.paidSkip) || {};
      let vl = 0;
      while (paidSkipC['skip|' + a.id + '|' + dtC] && vl < 24) { dtC = nextDueDate(a.dueDay, isoAddDaysLocal(dtC, 1)); vl++; }
      out.push({ icon: '💳', title: 'Pago de ' + a.name, sub: 'Tarjeta · ' + ds.map(c => money(bal[c], c)).join(' · '), date: dtC, amount: accBalance(a), ref: 'skip|' + a.id + '|' + dtC });
    }
    if (a.type === 'prestamo' && a.dueDay && !a.loanId) {
      out.push({ icon: '🏠', title: 'Cuota de ' + a.name, sub: 'Préstamo · pago día ' + a.dueDay, date: nextDueDate(a.dueDay, today), amount: Number(a.payment) || Number(a.balance) || 0 });
    }
    if (a.type === 'deuda' && a.dueDate) {
      out.push({ icon: '🤝', title: 'Deuda: ' + a.name, sub: (a.bank ? a.bank + ' · ' : '') + 'debo ' + money(a.balance, baseCur(S)), date: a.dueDate, amount: Number(a.balance) || 0, ref: 'skip|' + a.id + '|' + a.dueDate });
    }
  });
  (S.loans || []).forEach(l => {
    const acc = (S.accounts || []).find(a => a.loanId === l.id);
    const day = (acc && acc.dueDay) || Number(String(l.startDate || '').slice(8, 10)) || null;
    if (!day) return;
    const months = Number(l.months) || 0;
    let paid = (l.paidCount !== undefined && l.paidCount !== null && l.paidCount !== '') ? Math.round(Number(l.paidCount)) : null;
    if (paid === null) {
      // cuotas con fecha <= hoy (como hace la app cuando no hay conteo manual)
      paid = 0;
      for (let k = 0; k < months; k++) {
        const d = addMonths(l.startDate, k);
        if (d && d <= today) paid++;
      }
    }
    if (months && paid >= months) return;
    const cuota = Number(l.payment) > 0 ? Number(l.payment) : annuity(Number(l.principal) || 0, l.annualRate, months);
    const dtL = addMonths(l.startDate, paid) || nextDueDate(day, today);
    out.push({ icon: '🏠', title: 'Cuota de ' + (l.name || 'préstamo'), sub: 'Cuota ' + (paid + 1) + ' de ' + months + ' · tabla de amortización', date: dtL, amount: cuota });
  });
  (S.recurring || []).forEach(r => {
    if (r.remind === false) return;
    if (r.endDate && r.next && r.next > r.endDate) return;
    if (Number(r.times) > 0 && (Number(r.done) || 0) >= Number(r.times)) return;
    if (r.kind === 'transfer') {
      const tA = (S.accounts || []).find(a => a.id === r.toId);
      const esPrest = !!(tA && tA.type === 'prestamo' && tA.loanId);
      let amt = 0;
      if (r.autoAmount) {
        if (esPrest) {
          const l = (S.loans || []).find(x => x.id === tA.loanId);
          amt = l ? (Number(l.payment) > 0 ? Number(l.payment) : annuity(Number(l.principal) || 0, l.annualRate, Number(l.months) || 0)) : 0;
        } else if (tA) amt = accBalance(tA);
      } else amt = Number(r.amount) || 0;
      const soloCur = (r.payCur && r.payCur !== 'all') ? r.payCur : '';
      if (soloCur && r.autoAmount && tA) amt = (accBalances(tA)[soloCur] || 0) * (fxRate(S, soloCur) || 1);
      out.push({ icon: '💳', title: r.name, sub: (esPrest ? 'Pago de préstamo · ' : 'Pago de tarjeta · ') + (tA ? tA.name : '—') + (soloCur ? ' · solo ' + soloCur : ''), date: r.next, amount: amt, ref: 'rec|' + r.id + '|' + r.next });
      return;
    }
    const esIngreso = r.kind === 'ingreso';
    const rc = r.currency || baseCur(S);
    out.push({ icon: esIngreso ? '💰' : '🔁', title: r.name, sub: esIngreso ? 'Ingreso fijo' : 'Gasto fijo', date: r.next, amount: (Number(r.amount) || 0) * (fxRate(S, rc) || 1), ref: 'rec|' + r.id + '|' + r.next });
  });
  const paidSkip = (S.settings && S.settings.paidSkip) || {};
  return out
    .filter(x => x.date && !(x.ref && paidSkip[x.ref]) && (Number(x.amount) || 0) > 0 && daysBetween(today, x.date) >= 0 && daysBetween(today, x.date) <= ahead)
    .map(x => Object.assign(x, { days: daysBetween(today, x.date) }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
function addMonths(iso, k) {
  if (!iso) return null;
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)) - 1 + k, d = Number(iso.slice(8, 10));
  const ny = y + Math.floor(m / 12), nm = ((m % 12) + 12) % 12;
  const dim = new Date(ny, nm + 1, 0).getDate();
  return ny + '-' + pad2(nm + 1) + '-' + pad2(Math.min(d, dim));
}

/* ---------- principal ---------- */
async function main() {
  let raw = '';
  if (LOCAL_FILE) raw = fs.readFileSync(LOCAL_FILE, 'utf8');
  else raw = await fetchRemote();
  let box;
  try { box = JSON.parse(raw); } catch (e) { throw new Error('datos.json no es JSON válido'); }
  const pass = passphrase();
  let S;
  try { S = await decryptBox(box, pass); }
  catch (e) { throw new Error('No se pudo descifrar: la frase de sincronización no coincide con la de la app'); }
  let items = dueItems(S, DAYS);

  // de-duplicar: si hay un pago fijo hacia la tarjeta o préstamo, no repetir el aviso genérico
  const targets = (S.recurring || []).filter(r => r.kind === 'transfer' && r.remind !== false).map(r => ({ toId: r.toId, next: r.next }));
  items = items.filter(it => {
    if (it.sub.indexOf('Tarjeta ·') === 0 || it.sub.indexOf('tabla de amortización') >= 0) {
      const acc = (S.accounts || []).find(a => it.title.indexOf(a.name) >= 0 && (a.type === 'credito' || a.type === 'prestamo'));
      if (acc && targets.some(t => t.toId === acc.id)) return false;
    }
    return true;
  });

  // --once: solo lo que no se ha avisado todavía (marca en --sent <archivo>)
  const SENT_FILE = argVal('--sent', '');
  if (args.includes('--once') && SENT_FILE) {
    let sent = {};
    try { sent = JSON.parse(fs.readFileSync(SENT_FILE, 'utf8')); } catch (e) { sent = {}; }
    const pend = items.filter(it => !sent[it.title + '|' + it.date]);
    items.forEach(it => { sent[it.title + '|' + it.date] = todayISO(); });
    try { fs.writeFileSync(SENT_FILE, JSON.stringify(sent)); } catch (e) { }
    items = pend;
  }
  const today = todayISO();
  if (AS_HTML) {
    if (!items.length) { console.log('<p>No hay pagos en los próximos ' + DAYS + ' días.</p>'); return; }
    console.log('<p>Pagos <b>en los próximos ' + DAYS + ' días</b> (hoy ' + fmtDay(today) + '):</p><ul>' +
      items.map(it => '<li><b>' + fmtDay(it.date) + '</b> (' + (it.days === 0 ? 'hoy' : it.days === 1 ? 'mañana' : 'en ' + it.days + ' días') + ') — ' + it.icon + ' ' + it.title + ' · ' + it.sub + ' · ' + money(it.amount, baseCur(S)) + '</li>').join('') + '</ul>');
    return;
  }
  if (!items.length) { console.log('Sin pagos en los próximos ' + DAYS + ' días (hoy ' + fmtDay(today) + ').'); return; }
  console.log('Próximos pagos (hasta ' + DAYS + ' días, hoy ' + fmtDay(today) + '):');
  items.forEach(it => {
    console.log('- ' + fmtDay(it.date) + ' (' + (it.days === 0 ? 'hoy' : it.days === 1 ? 'mañana' : 'en ' + it.days + ' días') + ') — ' + it.title + ' · ' + it.sub + ' · ' + money(it.amount, baseCur(S)));
  });
}
main().catch(e => { console.error('Error: ' + e.message); process.exit(2); });
