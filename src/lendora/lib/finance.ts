// Deterministic financial calculations. All amounts INR, monthly compounding.

export const inr = (n: number, dp = 0) =>
  (n < 0 ? '−' : '') + '₹' + Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: dp, minimumFractionDigits: dp });
export const pct = (n: number, dp = 1) => `${n.toFixed(dp)}%`;
export const num = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(/,/g, '')));

export function emi(P: number, annualRate: number, n: number): number {
  if (!(P > 0) || !(n >= 1)) throw new Error('Invalid loan inputs');
  const r = annualRate / 1200;
  if (r === 0) return P / n;
  const f = (1 + r) ** n;
  return (P * r * f) / (f - 1);
}

export type Row = { month: number; payment: number; principal: number; interest: number; balance: number };

/** Amortise a balance; optional one-time prepayment after payment `after`, recast over remaining tenure. */
export function amortise(P: number, annualRate: number, n: number, prepay?: { amount: number; after: number }) {
  const r = annualRate / 1200;
  let bal = P;
  let pay = emi(P, annualRate, n);
  const rows: Row[] = [];
  for (let m = 1; m <= n && bal > 0.005; m++) {
    const interest = bal * r;
    let principal = Math.min(pay - interest, bal);
    const payment = principal + interest;
    bal -= principal;
    if (prepay && m === prepay.after && prepay.amount > 0 && bal > 0) {
      const extra = Math.min(prepay.amount, bal);
      bal -= extra;
      principal += extra;
      if (bal > 0.005 && n - m > 0) pay = emi(bal, annualRate, n - m);
      rows.push({ month: m, payment: payment + extra, principal, interest, balance: Math.max(bal, 0) });
      continue;
    }
    rows.push({ month: m, payment, principal, interest, balance: Math.max(bal, 0) });
  }
  const totalInterest = rows.reduce((s, x) => s + x.interest, 0);
  const totalPaid = rows.reduce((s, x) => s + x.payment, 0);
  return { emi: emi(P, annualRate, n), rows, totalInterest, totalPaid };
}

export function loanCost(i: { principal: number; rate: number; tenure: number; processingFee: number; otherFees: number }) {
  const a = amortise(i.principal, i.rate, i.tenure);
  const fees = i.processingFee + i.otherFees;
  return { ...a, fees, totalRepayment: a.totalPaid + fees };
}

export type Level = 'ok' | 'warn' | 'bad';
/** Lendora reference bands on residual as share of income (product definition, not lender criteria). */
export const residualLevel = (residual: number, income: number): Level =>
  residual < 0 ? 'bad' : income > 0 && residual / income < 0.2 ? 'warn' : 'ok';
/** Debt-to-income bands (product definition; lenders may differ). */
export const dtiLevel = (dti: number): Level => (dti <= 35 ? 'ok' : dti <= 50 ? 'warn' : 'bad');

export function stress(i: { income: number; expenses: number; existingEmi: number; proposedEmi: number; incomeDrop: number; expenseRise: number; shock: number }) {
  const emis = i.existingEmi + i.proposedEmi;
  const baseIncome = i.income, baseExp = i.expenses;
  const sIncome = i.income * (1 - i.incomeDrop / 100);
  const sExp = i.expenses * (1 + i.expenseRise / 100);
  const base = baseIncome - baseExp - emis;
  const stressed = sIncome - sExp - emis;
  const monthsToAbsorb = i.shock > 0 ? (stressed > 0 ? i.shock / stressed : Infinity) : 0;
  return {
    emis, base, stressed, sIncome, sExp,
    baseDti: baseIncome > 0 ? (emis / baseIncome) * 100 : NaN,
    stressedDti: sIncome > 0 ? (emis / sIncome) * 100 : NaN,
    baseLevel: residualLevel(base, baseIncome), stressedLevel: residualLevel(stressed, sIncome),
    monthsToAbsorb,
  };
}

export function buffer(i: { income: number; essential: number; discretionary: number; existingEmi: number; proposedEmi: number; other: number }) {
  const outflow = i.essential + i.discretionary + i.existingEmi + i.proposedEmi + i.other;
  const residual = i.income - outflow;
  const has = i.income > 0;
  return {
    outflow, residual,
    dti: has ? ((i.existingEmi + i.proposedEmi) / i.income) * 100 : NaN,
    essentialRatio: has ? (i.essential / i.income) * 100 : NaN,
    residualRatio: has ? (residual / i.income) * 100 : NaN,
    level: residualLevel(residual, i.income),
  };
}

export type EduIn = { principal: number; rate: number; moratorium: number; tenure: number; moratoriumPayment: number; prepayAmount: number; prepayAfter: number };
export type Strategy = { key: string; name: string; desc: string; moratoriumInterest: number; moratoriumPaid: number; startBalance: number; emi: number; totalInterest: number; totalPaid: number; balances: number[] };

export function education(i: EduIn): Strategy[] {
  const r = i.rate / 1200;
  // Moratorium with capitalisation (optional monthly part-payment reduces accrual).
  let bal = i.principal; const morBal: number[] = [];
  for (let m = 0; m < i.moratorium; m++) { bal = Math.max(bal * (1 + r) - i.moratoriumPayment, 0); morBal.push(bal); }
  const capStart = bal;
  const capPaid = Math.min(i.moratoriumPayment * i.moratorium, i.principal * (1 + r) ** i.moratorium);
  const mk = (key: string, name: string, desc: string, start: number, pre: number[], morPaid: number, morInt: number, prepay?: { amount: number; after: number }): Strategy => {
    const a = amortise(start, i.rate, i.tenure, prepay);
    const totalPaid = morPaid + a.totalPaid;
    return { key, name, desc, moratoriumInterest: morInt, moratoriumPaid: morPaid, startBalance: start, emi: a.emi, totalPaid, totalInterest: totalPaid - i.principal, balances: [...pre, ...a.rows.map(x => x.balance)] };
  };
  const capInt = capStart - i.principal + capPaid;
  const simpleInt = i.principal * r * i.moratorium;
  const out = [
    mk('capitalised', 'Capitalised moratorium', 'No payments in study period (or optional part-payments); unpaid interest added to principal monthly.', capStart, morBal, capPaid, capInt),
    mk('simple', 'Interest paid during moratorium', 'Pay simple monthly interest during the study period so principal does not grow.', i.principal, Array(i.moratorium).fill(i.principal), simpleInt, simpleInt),
    mk('regular', 'Standard EMI from disbursement', 'Repayment starts immediately with no moratorium.', i.principal, [], 0, 0),
  ];
  if (i.prepayAmount > 0 && i.prepayAfter >= 1 && i.prepayAfter < i.tenure)
    out.push(mk('prepay', 'Capitalised + one-time prepayment', `Capitalised moratorium, then a one-time prepayment after EMI ${i.prepayAfter}; EMI recalculated over the remaining tenure.`, capStart, morBal, capPaid, capInt, { amount: i.prepayAmount, after: i.prepayAfter }));
  return out;
}

export type Check = { required?: boolean; min?: number; max?: number; integer?: boolean; gt0?: boolean };
export function validate(s: string, c: Check): string | undefined {
  if (s.trim() === '') return c.required ? 'This field is required.' : undefined;
  const v = num(s);
  if (Number.isNaN(v)) return 'Enter a number.';
  if (c.gt0 && !(v > 0)) return 'Must be greater than 0.';
  if (c.min !== undefined && v < c.min) return `Must be at least ${c.min.toLocaleString('en-IN')}.`;
  if (c.max !== undefined && v > c.max) return `Must be at most ${c.max.toLocaleString('en-IN')}.`;
  if (c.integer && !Number.isInteger(v)) return 'Use a whole number.';
}

export function toCsv(rows: (string | number)[][]) {
  return rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
}
export function downloadCsv(name: string, rows: (string | number)[][]) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
