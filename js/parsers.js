/* Presupuesto Familiar — lectores de estados de cuenta (OFX/QFX, CSV, texto) — funciones puras */
(function (g) {
  'use strict';
  const P = {};
  const pad = n => String(n).padStart(2, '0');
  const MESES = {
    ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8,
    sep: 9, set: 9, sept: 9, oct: 10, nov: 11, dic: 12, dec: 12
  };

  function isoOf(y, m, d) {
    if (!(m >= 1 && m <= 12) || !(d >= 1 && d <= 31) || !(y >= 1990 && y <= 2100)) return null;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1) return null; // 31 de febrero -> null
    return y + '-' + pad(m) + '-' + pad(d);
  }

  // order: 'dmy' (RD) | 'mdy'
  P.parseDate = function (raw, order) {
    if (raw === null || raw === undefined) return null;
    const s = String(raw).trim();
    if (!s) return null;
    let m;
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) return isoOf(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{4})(\d{2})(\d{2})/))) return isoOf(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/))) {
      let a = +m[1], b = +m[2], y = +m[3];
      if (y < 100) y += y < 70 ? 2000 : 1900;
      let d, mo;
      if (order === 'mdy') { mo = a; d = b; } else { d = a; mo = b; }
      if (mo > 12 && d <= 12) { const t = d; d = mo; mo = t; }
      return isoOf(y, mo, d);
    }
    if ((m = s.match(/^(\d{1,2})[\s\-\/]+([a-zA-Záéíóúñ]{3,})[\s\-\/,.]+(\d{2,4})/))) {
      const mo = MESES[m[2].slice(0, 4).toLowerCase()] || MESES[m[2].slice(0, 3).toLowerCase()] || 0;
      let y = +m[3]; if (y < 100) y += 2000;
      return isoOf(y, mo, +m[1]);
    }
    return null;
  };

  // "1,234.56" | "1.234,56" | "RD$ 1,234.56" | "(50.00)" | "50.00-" | "-50"
  P.parseAmount = function (raw) {
    if (raw === null || raw === undefined) return null;
    let s = String(raw).trim();
    if (!s) return null;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    s = s.replace(/[^\d.,\-]/g, '');
    if (!s) return null;
    if (s.endsWith('-')) { neg = true; s = s.slice(0, -1); }
    if (s.startsWith('-')) { neg = true; s = s.slice(1); }
    const hasDot = s.indexOf('.') >= 0, hasComma = s.indexOf(',') >= 0;
    if (hasDot && hasComma) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
    } else if (hasComma) {
      const parts = s.split(',');
      if (parts.length === 2 && parts[1].length === 2) s = parts[0] + '.' + parts[1];
      else if (parts.length === 2 && parts[1].length === 1) s = parts[0] + '.' + parts[1];
      else s = s.replace(/,/g, '');
    }
    const v = parseFloat(s);
    if (!isFinite(v)) return null;
    return neg ? -v : v;
  };

  /* ---------- OFX / QFX ---------- */
  P.parseOFX = function (text) {
    const s = String(text || '');
    const out = [];
    const blocks = s.match(/<STMTTRN>[\s\S]*?<\/STMTTRN>/gi) || [];
    for (const b of blocks) {
      const get = tag => {
        const m = b.match(new RegExp('<' + tag + '>([^<\\r\\n]*)', 'i'));
        return m ? m[1].trim() : '';
      };
      const amount = P.parseAmount(get('TRNAMT'));
      const date = P.parseDate(get('DTPOSTED'));
      const name = get('NAME'), memo = get('MEMO');
      let desc = name || memo || 'Movimiento';
      if (name && memo && !name.toLowerCase().includes(memo.toLowerCase()) && memo.length > 3) desc = name + ' · ' + memo;
      if (!date || amount === null) continue;
      out.push({ date: date, desc: desc.replace(/\s+/g, ' ').trim(), amount: amount, type: get('TRNTYPE'), fitid: get('FITID') });
    }
    return out;
  };
  P.looksLikeOFX = function (text) { return /<STMTTRN>|OFXHEADER|<\?OFX/i.test(String(text || '')); };

  /* ---------- CSV ---------- */
  P.detectDelim = function (text) {
    const sample = String(text || '').split(/\r?\n/).slice(0, 12).join('\n');
    const cands = [',', ';', '\t', '|'];
    let best = ',', bestN = 0;
    for (const c of cands) {
      const n = sample.split(c).length - 1;
      if (n > bestN) { bestN = n; best = c; }
    }
    return best;
  };

  P.splitCSV = function (text, delim) {
    const s = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const d = delim || P.detectDelim(s);
    const rows = [];
    let row = [], cur = '', q = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (q) {
        if (ch === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === d) { row.push(cur); cur = ''; }
      else if (ch === '\n') { row.push(cur); cur = ''; rows.push(row); row = []; }
      else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(r => r.some(c => String(c).trim() !== ''));
  };

  const HDR = {
    date: ['fecha', 'date', 'fecha transaccion', 'fecha de transaccion', 'fecha posteo', 'trans date', 'fecha mov', 'fecha de la transaccion'],
    desc: ['descripcion', 'description', 'concepto', 'detalle', 'comercio', 'establecimiento', 'beneficiario', 'name', 'memo', 'referencia', 'transaccion', 'desc'],
    amount: ['monto', 'importe', 'amount', 'valor', 'monto transaccion', 'monto en rd', 'monto rd$'],
    debit: ['debito', 'debit', 'cargo', 'cargos', 'retiro', 'retiros', 'consumo', 'consumos', 'monto debito'],
    credit: ['credito', 'credit', 'abono', 'abonos', 'deposito', 'depositos', 'pago', 'pagos', 'monto credito']
  };
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

  // Busca la fila de encabezados y sugiere el mapeo de columnas
  P.guessMapping = function (rows) {
    let best = { idx: 0, score: -1, cols: {} };
    const limit = Math.min(rows.length, 25);
    for (let i = 0; i < limit; i++) {
      const cells = rows[i].map(norm);
      const cols = {};
      const used = {};
      let score = 0;
      for (const key of Object.keys(HDR)) {
        for (let c = 0; c < cells.length; c++) {
          if (cols[key] !== undefined) break;
          if (used[c]) continue;
          if (HDR[key].some(h => cells[c] === h || cells[c].startsWith(h) || cells[c].includes(h))) {
            cols[key] = c; used[c] = true; score++;
          }
        }
      }
      if (score > best.score) best = { idx: i, score: score, cols: cols };
    }
    return { headerIdx: best.idx, map: best.cols, score: best.score };
  };

  // texto pegado / copiado de un PDF: "15/01/2026  COMPRA POS BRAVO  1,250.00"
  P.parseTextLines = function (text, order) {
    const out = [];
    const lines = String(text || '').split(/\n+/);
    for (const raw of lines) {
      const line = raw.replace(/\t/g, ' ').replace(/\s+/g, ' ').trim();
      if (!line) continue;
      const m = line.match(/^(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}-\d{2}-\d{2})\s+(.+?)\s+((?:RD\$|DOP|US\$|U\$|\$)\s*-?[\d.,]+|-?[\d.,]+-?|\([\d.,]+\))$/);
      if (!m) continue;
      const date = P.parseDate(m[1], order);
      const amount = P.parseAmount(m[3]);
      if (!date || amount === null) continue;
      out.push({ date: date, desc: m[2].replace(/[\s·\-]+$/, '').trim(), amount: amount });
    }
    return out;
  };

  // firma para detectar duplicados: fecha + |monto| + descripción normalizada
  P.hashTxn = function (t) {
    const d = String(t.desc || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 44);
    return t.date + '|' + (Math.round(Math.abs(Number(t.amount) || 0) * 100) / 100).toFixed(2) + '|' + d;
  };

  g.PFParsers = P;
})(typeof window !== 'undefined' ? window : globalThis);
