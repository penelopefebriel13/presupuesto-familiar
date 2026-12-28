/* Presupuesto Familiar — cálculos financieros y fiscales (funciones puras, sin DOM) */
(function (g) {
  'use strict';
  const round2 = x => Math.round((x + Number.EPSILON) * 100) / 100;

  /* ---------- fechas ---------- */
  function addMonthsISO(iso, k) {
    if (!iso) return null;
    const p = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(p[0], p[1] - 1 + k, 1));
    const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
    dt.setUTCDate(Math.min(p[2] || 1, last));
    return dt.toISOString().slice(0, 10);
  }

  /* ---------- préstamos ---------- */
  // Cuota fija (francés): P * i / (1 - (1+i)^-n), i = tasa anual / 12
  function annuity(P, annualPct, n) {
    if (n <= 0) return P;
    const i = (Number(annualPct) || 0) / 100 / 12;
    if (i === 0) return P / n;
    const f = Math.pow(1 + i, n);
    return P * i * f / (f - 1);
  }

  /*
   * loan = {
   *   principal, annualRate (%), months, startDate 'YYYY-MM-DD',
   *   method: 'frances' (cuota fija) | 'aleman' (capital fijo),
   *   insurance: cargo mensual fijo (seguro), 
   *   overrides: { [cuotaNum]: { rate?: number (tasa anual %), rateScope?: 'from'|'once',
   *                              interest?: number (monto de interés de ese mes), extra?: number (abono extra) } }
   * }
   * Reglas al editar una cuota:
   *  - Tasa (por defecto "desde este mes"): la cuota se recalcula sobre el saldo y los
   *    meses que quedan, así el préstamo sigue terminando en el plazo original.
   *  - Interés de ese mes: la cuota no cambia; lo que cambia es cuánto va a capital.
   *  - Abono extra: la cuota se mantiene y el préstamo termina antes (acorta el plazo).
   */
  function schedule(loan) {
    const n = Math.max(1, Math.round(Number(loan.months) || 1));
    const ov = loan.overrides || {};
    const method = loan.method === 'aleman' ? 'aleman' : 'frances';
    const insurance = Math.max(0, Number(loan.insurance) || 0);
    let balance = Math.max(0, Number(loan.principal) || 0);
    let rate = Number(loan.annualRate) || 0;
    // cuota pactada (opcional): si viene, manda ella y el plazo se ajusta solo
    const agreed = Math.max(0, Number(loan.payment) || 0);
    let cuotaPlan = agreed > 0 ? agreed : annuity(balance, rate, n); // cuota fija vigente (método francés)
    const maxRows = agreed > 0 ? Math.max(n, 600) : n;
    const rows = [];
    const warnings = [];
    for (let k = 1; k <= maxRows; k++) {
      if (balance <= 0.004) break;
      const o = ov[k] || {};
      let effRate = rate;
      const hasRate = o.rate !== undefined && o.rate !== null && o.rate !== '';
      if (hasRate) {
        effRate = Number(o.rate);
        if (o.rateScope !== 'once') {
          rate = effRate;
          cuotaPlan = agreed > 0 ? agreed : annuity(balance, rate, n - k + 1); // reajusta al plazo restante (salvo cuota pactada)
        }
      }
      const hasInt = o.interest !== undefined && o.interest !== null && o.interest !== '';
      const interest = hasInt ? Number(o.interest) : round2(balance * effRate / 100 / 12);
      let plannedPrincipal;
      if (method === 'aleman') {
        plannedPrincipal = balance / (n - k + 1);
      } else {
        plannedPrincipal = cuotaPlan - interest;
      }
      plannedPrincipal = round2(plannedPrincipal);
      if (plannedPrincipal < 0) warnings.push({ row: k, type: 'negativa' });
      const extra = Math.max(0, Number(o.extra) || 0);
      let regular = plannedPrincipal;
      if (k === maxRows) regular = balance - Math.min(extra, balance); // última cuota cierra el saldo
      if (regular > balance) regular = balance;
      let extraApplied = Math.min(extra, balance - regular);
      if (extraApplied < 0) extraApplied = 0;
      let closing = balance - regular - extraApplied;
      if (closing < 0.005) closing = 0;
      // saldo real informado por el banco: después de la cuota indicada, el saldo pasa a ser ese
      const bo = loan.balanceOverride || null;
      if (bo && Number(bo.after) === k) closing = Math.max(0, Number(bo.amount) || 0);
      const cuota = round2(regular + interest + insurance);
      rows.push({
        n: k,
        date: loan.startDate ? addMonthsISO(loan.startDate, k - 1) : null,
        rate: effRate,
        cuota: cuota,
        interest: round2(interest),
        principal: round2(regular),
        extra: round2(extraApplied),
        insurance: round2(insurance),
        opening: round2(balance),
        balance: round2(closing),
        flags: { rate: hasRate, interest: hasInt, extra: extra > 0 }
      });
      balance = closing;
      if (balance <= 0) break;
    }
    const totals = rows.reduce((t, r) => {
      t.interest += r.interest; t.principal += r.principal; t.extra += r.extra;
      t.insurance += r.insurance; t.paid += r.cuota + r.extra; return t;
    }, { interest: 0, principal: 0, extra: 0, insurance: 0, paid: 0 });
    return {
      rows: rows,
      totals: {
        interest: round2(totals.interest), principal: round2(totals.principal), extra: round2(totals.extra),
        insurance: round2(totals.insurance), paid: round2(totals.paid)
      },
      warnings: warnings,
      months: rows.length
    };
  }

  // Resumen con lo ya pagado (paidCount explícito o, si no, cuotas con fecha <= hoy)
  function loanSummary(loan, today) {
    const sc = schedule(loan);
    const autoPaid = today ? sc.rows.filter(r => r.date && r.date <= today).length : 0;
    let paidCount = loan.paidCount !== undefined && loan.paidCount !== null && loan.paidCount !== '' ? Math.round(Number(loan.paidCount)) : autoPaid;
    paidCount = Math.max(0, Math.min(paidCount, sc.rows.length));
    const paidRow = paidCount > 0 ? sc.rows[paidCount - 1] : null;
    const first = sc.rows[0] || null;
    return {
      rows: sc.rows, totals: sc.totals, warnings: sc.warnings,
      autoPaid: autoPaid, paidCount: paidCount,
      saldo: round2(paidRow ? paidRow.balance : (first ? first.opening : Number(loan.principal) || 0)),
      nextRow: sc.rows[paidCount] || null,
      cuotaInicial: first ? first.cuota : 0,
      interestPaid: round2(sc.rows.slice(0, paidCount).reduce((a, r) => a + r.interest, 0))
    };
  }

  /* ---------- ISR asalariados RD ---------- */
  const ISR_SCALES = {
    '2026': {
      label: 'Escala 2026 — Res. DGII DDG-AR1-2026-00001',
      brackets: [
        { from: 0, to: 416220, rate: 0, fixed: 0 },
        { from: 416220.01, to: 624329, rate: 15, fixed: 0 },
        { from: 624329.01, to: 867123, rate: 20, fixed: 31216 },
        { from: 867123.01, to: null, rate: 25, fixed: 79776 }
      ]
    },
    '2027': {
      label: 'Escala 2027 — Ley 30-26, art. 10',
      brackets: [
        { from: 0, to: 480000, rate: 0, fixed: 0 },
        { from: 480000.01, to: 685000, rate: 15, fixed: 0 },
        { from: 685000.01, to: 910000, rate: 20, fixed: 30750 },
        { from: 910000.01, to: 4800000, rate: 25, fixed: 75750 },
        { from: 4800000.01, to: null, rate: 27, fixed: 1048250 }
      ]
    }
  };

  function isrAnual(base, brackets) {
    base = Math.max(0, Number(base) || 0);
    const br = brackets && brackets.length ? brackets : ISR_SCALES['2026'].brackets;
    for (const b of br) {
      const to = b.to === null || b.to === undefined || b.to === '' ? Infinity : Number(b.to);
      if (base <= to) {
        return (Number(b.fixed) || 0) + Math.max(0, base - (Number(b.from) || 0)) * (Number(b.rate) || 0) / 100;
      }
    }
    return 0;
  }

  // Retención mensual: base mensual (sin AFP/SFS) * 12 -> escala -> /12
  function isrMensual(bruto, opts) {
    const o = Object.assign({ brackets: ISR_SCALES['2026'].brackets, applyTss: true, afp: 2.87, sfs: 3.04 }, opts || {});
    bruto = Math.max(0, Number(bruto) || 0);
    const afp = o.applyTss ? bruto * (Number(o.afp) || 0) / 100 : 0;
    const sfs = o.applyTss ? bruto * (Number(o.sfs) || 0) / 100 : 0;
    const baseMensual = bruto - afp - sfs;
    const baseAnual = baseMensual * 12;
    let anual = isrAnual(baseAnual, o.brackets);
    let tramo = null;
    const br = o.brackets && o.brackets.length ? o.brackets : ISR_SCALES['2026'].brackets;
    for (const b of br) {
      const to = b.to === null || b.to === undefined || b.to === '' ? Infinity : Number(b.to);
      if (baseAnual <= to) { tramo = b; break; }
    }
    const mensual = anual / 12;
    return {
      bruto: round2(bruto), afp: round2(afp), sfs: round2(sfs),
      baseMensual: round2(baseMensual), baseAnual: round2(baseAnual),
      isrAnual: round2(anual), isrMensual: round2(mensual),
      neto: round2(baseMensual - mensual),
      tasaEfectiva: baseAnual > 0 ? anual / baseAnual * 100 : 0,
      tramo: tramo
    };
  }

  /* ---------- ITBIS ---------- */
  function itbisIncluido(total, ratePct) {
    const t = Number(total) || 0, r = 1 + (Number(ratePct) || 0) / 100;
    return t - t / r;
  }
  function itbisAgregado(base, ratePct) {
    return (Number(base) || 0) * (Number(ratePct) || 0) / 100;
  }

  g.PFFin = {
    round2, addMonthsISO, annuity, schedule, loanSummary,
    ISR_SCALES, isrAnual, isrMensual, itbisIncluido, itbisAgregado
  };
})(typeof window !== 'undefined' ? window : globalThis);
