// Universal Loan Intelligence Engine. Deterministic only: no AI produces any figure here.
// All amounts INR, monthly periods. Shared by the Autopilot server controller, UI and tests.
import { emi, stress, residualLevel, dtiLevel, inr } from './finance.ts'
export { emi, stress, inr }

export type LoanType = 'personal' | 'business' | 'home' | 'education' | 'car' | 'two_wheeler' | 'gold' | 'agri' | 'lap'
export type Structure = 'emi' | 'bullet' | 'interest_only' | 'moratorium'
export const STRUCTURE_LABEL: Record<Structure, string> = {
  emi: 'Reducing-balance EMI', bullet: 'Bullet (interest + principal at maturity, simple interest)',
  interest_only: 'Monthly interest, principal at maturity', moratorium: 'Moratorium (interest capitalised), then EMI',
}
/** Search-space caps only; actual limits are lender policy. */
export const LOAN_TYPES: Record<LoanType, { label: string; structures: Structure[]; maxTenure: number }> = {
  personal: { label: 'Personal loan', structures: ['emi'], maxTenure: 84 },
  business: { label: 'Business loan', structures: ['emi', 'interest_only'], maxTenure: 84 },
  home: { label: 'Home loan', structures: ['emi'], maxTenure: 360 },
  education: { label: 'Education loan', structures: ['emi', 'moratorium'], maxTenure: 180 },
  car: { label: 'Car loan', structures: ['emi'], maxTenure: 84 },
  two_wheeler: { label: 'Two-wheeler loan', structures: ['emi'], maxTenure: 60 },
  gold: { label: 'Gold loan', structures: ['bullet', 'interest_only', 'emi'], maxTenure: 36 },
  agri: { label: 'Agricultural loan', structures: ['emi', 'bullet'], maxTenure: 84 },
  lap: { label: 'Loan against property', structures: ['emi'], maxTenure: 180 },
}

export type Loan = { principal: number; rate: number; tenure: number; structure: Structure; moratorium?: number; processingFee?: number; processingFeePct?: number; otherFees?: number; insurance?: number; rateType?: 'fixed' | 'floating' }
/** Normalises float noise and negative zero for money values. */
export const money = (v: number) => (Math.abs(v) < 0.005 ? 0 : Math.round(v * 100) / 100)
/** Upfront charges. A percentage fee scales with the principal; a fixed fee does not. */
export const feeOf = (l: Loan) => (l.processingFeePct != null ? (l.principal * l.processingFeePct) / 100 : l.processingFee ?? 0) + (l.otherFees ?? 0) + (l.insurance ?? 0)
export type Row = { month: number; payment: number; principal: number; interest: number; balance: number }
export type PrepayOpt = { extraMonthly?: number; lump?: { amount: number; after: number } }
const sum = (a: number[]) => a.reduce((s, x) => s + x, 0)

/** Loan-specific repayment schedule. Prepayments keep the EMI and shorten the tenure. */
export function schedule(l: Loan, o: PrepayOpt = {}): Row[] {
  return scheduleAt(l, () => l.rate, o)
}

/**
 * Schedule with a month-dependent annual rate (used for hypothetical floating-rate changes).
 * EMI loans recast the EMI over the remaining tenure when the rate changes; interest-only loans
 * reprice the monthly interest; bullet loans accrue simple interest at each month's rate.
 */
export function scheduleAt(l: Loan, rateAt: (month: number) => number, o: PrepayOpt = {}): Row[] {
  const n = Math.round(l.tenure), P = l.principal, rows: Row[] = []
  if (!Number.isFinite(P) || !(P > 0) || !(n >= 1 && n <= 1200) || !(l.rate >= 0)) throw new Error('Invalid loan inputs')
  if (l.structure === 'bullet' || l.structure === 'interest_only') {
    let accrued = 0
    for (let m = 1; m <= n; m++) {
      const i = (P * rateAt(m)) / 1200
      accrued += i
      if (l.structure === 'bullet') rows.push({ month: m, payment: m === n ? P + accrued : 0, principal: m === n ? P : 0, interest: i, balance: m === n ? 0 : P + accrued })
      else rows.push({ month: m, payment: i + (m === n ? P : 0), principal: m === n ? P : 0, interest: i, balance: m === n ? 0 : P })
    }
    return rows
  }
  let bal = P, start = 0
  if (l.structure === 'moratorium') {
    const k = Math.max(0, Math.round(l.moratorium ?? 0))
    if (!Number.isFinite(k) || k > 600) throw new Error("Invalid moratorium")
    for (let m = 1; m <= k; m++) { const i = (bal * rateAt(m)) / 1200; bal += i; rows.push({ month: m, payment: 0, principal: 0, interest: i, balance: bal }) }
    start = k
  }
  let pay = 0, cur = NaN
  for (let i = 1; i <= n && bal > 0.005; i++) {
    const m = start + i, rate = rateAt(m)
    if (rate !== cur) { pay = emi(bal, rate, n - i + 1); cur = rate }
    const interest = (bal * rate) / 1200
    let principal = Math.min(pay - interest + (o.extraMonthly ?? 0), bal)
    bal -= principal
    if (o.lump && i === o.lump.after && bal > 0) { const x = Math.min(o.lump.amount, bal); bal -= x; principal += x }
    rows.push({ month: m, payment: principal + interest, principal, interest, balance: Math.max(bal, 0) })
  }
  return rows
}

/** APR from actual cash flows: monthly IRR of (principal − upfront charges) against scheduled payments. */
export function apr(P: number, upfront: number, rows: Row[]) {
  const net = P - upfront
  if (!(net > 0) || !rows.length) return null
  const npv = (r: number) => sum(rows.map(x => x.payment / (1 + r) ** x.month)) - net
  let lo = 0, hi = 0.1
  while (npv(hi) > 0 && hi < 1e12) hi *= 2
  if (npv(hi) > 0) return null
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (npv(mid) > 0) lo = mid; else hi = mid }
  const m = (lo + hi) / 2
  return { nominal: m * 1200, effective: ((1 + m) ** 12 - 1) * 100 }
}

export function yearly(rows: Row[]) {
  const out: { year: number; payment: number; principal: number; interest: number; closingBalance: number }[] = []
  for (const x of rows) {
    const y = Math.ceil(x.month / 12)
    let e = out[out.length - 1]
    if (!e || e.year !== y) { e = { year: y, payment: 0, principal: 0, interest: 0, closingBalance: 0 }; out.push(e) }
    e.payment += x.payment; e.principal += x.principal; e.interest += x.interest; e.closingBalance = x.balance
  }
  return out
}

export function analyzeLoan(l: Loan, o: PrepayOpt = {}) {
  const rows = schedule(l, o)
  const fees = money(feeOf(l))
  const totalPaid = sum(rows.map(x => x.payment))
  const totalInterest = money(totalPaid - l.principal)
  const k = l.structure === 'moratorium' ? Math.round(l.moratorium ?? 0) : 0
  const regularPayment = l.structure === 'bullet' ? 0 : (rows[k] ?? rows[0]).payment - (l.structure === 'interest_only' && rows.length === 1 ? l.principal : 0)
  return {
    loan: l, rows, yearly: yearly(rows), regularPayment, finalPayment: rows[rows.length - 1]?.payment ?? 0,
    totalPrincipal: l.principal, totalInterest, fees, totalRepayment: money(totalPaid + fees), effectiveCost: money(totalInterest + fees),
    apr: apr(l.principal, fees, rows), months: rows.length,
  }
}
export type Analysis = ReturnType<typeof analyzeLoan>
export const balanceAfter = (rows: Row[], month: number) => (month <= 0 ? money(sum(rows.map(r => r.principal))) : rows[Math.min(month, rows.length) - 1]?.balance ?? 0)

export function prepaymentSavings(l: Loan, o: PrepayOpt) {
  const base = analyzeLoan(l), next = analyzeLoan(l, o)
  return { interestSaved: money(base.totalInterest - next.totalInterest), monthsSaved: base.months - next.months, newMonths: next.months, newTotalInterest: next.totalInterest, option: o }
}

// ---------- Profile, Life Priority Lock, affordability ----------
export type LockId = 'rent' | 'household' | 'education_expense' | 'medical' | 'food' | 'family' | 'emergency_savings' | 'existing_obligations' | 'required_amount'
export const LOCK_LABELS: Record<LockId, string> = {
  rent: 'House rent', household: 'Household expenses', education_expense: "Children's education", medical: 'Medical expenses',
  food: 'Food expenses', family: 'Family responsibilities', emergency_savings: 'Minimum emergency savings',
  existing_obligations: 'Existing financial obligations', required_amount: 'Required borrowing amount',
}
export type Lock = { id: LockId; amount?: number }
export const EXPENSE_LOCKS: LockId[] = ['rent', 'household', 'education_expense', 'medical', 'food', 'family']
/** How each lock is enforced by the alternative engine (shown to the user; nothing is displayed as enforced unless it is). */
export const LOCK_ENFORCEMENT: Record<LockId, string> = {
  rent: 'Counted in full in every option; no option reduces it', household: 'Counted in full in every option; no option reduces it',
  education_expense: 'Counted in full in every option; no option reduces it', medical: 'Counted in full in every option; no option reduces it',
  food: 'Counted in full in every option; no option reduces it', family: 'Counted in full in every option; no option reduces it',
  emergency_savings: 'Options that take savings below the protected minimum are rejected', existing_obligations: 'Existing EMIs are counted in full; no option assumes they stop',
  required_amount: 'Options that leave a funding gap are rejected',
}
/** Protected expense amounts. If they exceed total expenses the user likely double-counted; the larger figure is used. */
export function protectedExpenses(expenses: number, locks: Lock[]) {
  const sumLocked = sum(locks.filter(l => EXPENSE_LOCKS.includes(l.id) && l.amount).map(l => l.amount!))
  return { sumLocked, effectiveExpenses: Math.max(expenses, sumLocked), possibleDoubleCount: sumLocked > expenses }
}
export type Profile = { income: number; expenses: number; existingEmi: number; savings: number; minBuffer: number; emergencyMonths: number }

export function affordability(p: Profile, payment: number) {
  const outflow = p.expenses + p.existingEmi + payment
  const residual = p.income - outflow
  const dti = p.income > 0 ? ((p.existingEmi + payment) / p.income) * 100 : NaN
  const emergencyRequired = p.emergencyMonths * outflow
  return {
    payment, outflow, residual, dti, dtiLevel: dtiLevel(dti), level: residualLevel(residual, p.income), meetsBuffer: residual >= p.minBuffer,
    coverageMonths: outflow > 0 ? p.savings / outflow : null, emergencyRequired, emergencyGap: Math.max(0, emergencyRequired - p.savings),
  }
}

// ---------- Loan Time Machine (forward) ----------
export type ScenarioId = 'salary_cut' | 'job_loss' | 'revenue_drop' | 'medical' | 'expense_rise' | 'rate_rise' | 'savings_depletion' | 'delayed_employment'
export type Scenario = { id: ScenarioId; label: string; incomeDropPct: number; startMonth: number; durationMonths: number; unemploymentMonths: number; shock: number; shockMonth: number; expenseRisePct: number; rateRisePp: number; delayedIncomeMonths: number }
export const SCENARIO_LABELS: Record<ScenarioId, string> = {
  salary_cut: 'Salary reduced 20% for 6 months', job_loss: 'Temporary unemployment for 3 months', revenue_drop: 'Business revenue down 30% for 6 months',
  medical: 'Unexpected medical expense (2× monthly income)', expense_rise: 'Household expenses rise 15%', rate_rise: 'Floating rate rises 2 percentage points',
  savings_depletion: 'No income for 6 months (savings depletion test)', delayed_employment: 'Employment delayed 6 months after education',
}
export function presetScenario(id: ScenarioId, p: Pick<Profile, 'income'>): Scenario {
  const s: Scenario = { id, label: SCENARIO_LABELS[id], incomeDropPct: 0, startMonth: 3, durationMonths: 0, unemploymentMonths: 0, shock: 0, shockMonth: 3, expenseRisePct: 0, rateRisePp: 0, delayedIncomeMonths: 0 }
  if (id === 'salary_cut') Object.assign(s, { incomeDropPct: 20, durationMonths: 6 })
  if (id === 'job_loss') Object.assign(s, { unemploymentMonths: 3 })
  if (id === 'revenue_drop') Object.assign(s, { incomeDropPct: 30, durationMonths: 6, startMonth: 2 })
  if (id === 'medical') Object.assign(s, { shock: Math.round(p.income * 2) })
  if (id === 'expense_rise') Object.assign(s, { expenseRisePct: 15, startMonth: 1 })
  if (id === 'rate_rise') Object.assign(s, { rateRisePp: 2, startMonth: 6 })
  if (id === 'savings_depletion') Object.assign(s, { unemploymentMonths: 6, startMonth: 2 })
  if (id === 'delayed_employment') Object.assign(s, { delayedIncomeMonths: 6, startMonth: 1 })
  return s
}

/** Hypothetical month-by-month simulation. Not a prediction. */
export function timeMachine(p: Profile, l: Loan, sc: Scenario, horizon?: number) {
  const reprice = sc.rateRisePp > 0 && l.rateType !== 'fixed'
  const rows = reprice ? scheduleAt(l, m => (m >= sc.startMonth ? l.rate + sc.rateRisePp : l.rate)) : schedule(l)
  const pays = rows.map(x => x.payment)
  const totalInterest = money(sum(pays) - l.principal)
  const rateChange = sc.rateRisePp > 0
    ? reprice ? { applied: true, note: `Hypothetical rate change of +${sc.rateRisePp} points from month ${sc.startMonth}; not a contractual change.` } : { applied: false, note: 'Your rate is fixed, so this hypothetical rate rise is not applied. Check your agreement for any reset clause.' }
    : null
  const H = Math.min(horizon ?? Math.max(24, Math.min(pays.length, 120)), 480)
  const end = sc.startMonth + Math.max(sc.durationMonths, sc.unemploymentMonths, 1) - 1
  let savings = p.savings, depletionMonth: number | null = null, recoveryMonth: number | null = null, minSavings = savings
  const months: { month: number; income: number; outflow: number; net: number; savings: number }[] = []
  for (let m = 1; m <= H; m++) {
    let inc = p.income
    if (sc.incomeDropPct && m >= sc.startMonth && m < sc.startMonth + sc.durationMonths) inc *= 1 - sc.incomeDropPct / 100
    if (sc.unemploymentMonths && m >= sc.startMonth && m < sc.startMonth + sc.unemploymentMonths) inc = 0
    if (m <= sc.delayedIncomeMonths) inc = 0
    const exp = p.expenses * (sc.expenseRisePct && m >= sc.startMonth ? 1 + sc.expenseRisePct / 100 : 1) + (m === sc.shockMonth ? sc.shock : 0)
    const outflow = exp + p.existingEmi + (pays[m - 1] ?? 0)
    const net = inc - outflow
    savings += net
    if (savings < 0 && depletionMonth === null) depletionMonth = m
    if (depletionMonth !== null && recoveryMonth === null && m > depletionMonth && savings >= 0) recoveryMonth = m
    minSavings = Math.min(minSavings, savings)
    months.push({ month: m, income: inc, outflow, net, savings })
  }
  const nets = months.map(x => x.net)
  return {
    hypothetical: true as const, scenario: sc, months, scenarioEndMonth: end, rateChange, finalPayment: pays[pays.length - 1] ?? 0,
    worstNet: Math.min(...nets), shortfallMonths: nets.filter(x => x < 0).length, totalShortfall: money(-sum(nets.filter(x => x < 0))),
    depletionMonth, recoveryMonth, minSavings, extraSavingsNeeded: money(Math.max(0, -minSavings)), totalInterest,
  }
}
export type TimeMachine = ReturnType<typeof timeMachine>

// ---------- Offers ----------
export type Offer = { name: string; principal: number; rate: number; tenure: number; processingFee: number; otherFees: number; rateKind: 'advertised' | 'personalized'; source: 'user-provided' | 'document'; sourceUrl?: string; asOf?: string }
export function compareOffers(offers: Offer[], required = Math.max(0, ...offers.map(o => o.principal))) {
  const rows = offers.map(o => {
    const a = analyzeLoan({ principal: o.principal, rate: o.rate, tenure: o.tenure, structure: 'emi', processingFee: o.processingFee, otherFees: o.otherFees })
    return {
      offer: o, emi: a.regularPayment, totalInterest: a.totalInterest, fees: a.fees, totalRepayment: a.totalRepayment, apr: a.apr,
      verification: o.sourceUrl ? 'Source cited by you, not verified by Lendora' : 'Unverified (user-provided)',
    }
  })
  const min = Math.min(...rows.filter(r => r.offer.principal === required).map(r => r.totalRepayment))
  return rows.map(r => ({ ...r, fundingGap: Math.max(0, required - r.offer.principal), lowestTotalCost: rows.length > 1 && r.offer.principal === required && r.totalRepayment === min }))
}

// ---------- Reverse Time Machine / Alternative Solution Engine ----------
export type Alternative = {
  id: string; title: string; kind: 'baseline' | 'tenure' | 'amount' | 'down_payment' | 'prepayment' | 'rate' | 'structure' | 'delay' | 'emergency'
  loan: Loan; downPayment: number; extraMonthly: number; delayMonths: number; payment: number; totalInterest: number; fees: number; totalRepayment: number
  residual: number; survivesScenario: boolean; shortfall: number; depletionMonth: number | null; emergencyNeeded: number; fundingGap: number; fullyFunded: boolean
  maturityPayment: number; maturityShortfall: number; lockChecks: string[]
  extraCostVsBaseline: number; tradeoffs: string[]; violations: string[]; feasible: boolean; requiresLenderApproval: boolean; source: string; lowestTotalCost?: boolean
}

export function alternatives(i: { profile: Profile; loan: Loan; loanType: LoanType; locks: Lock[]; scenario: Scenario; offers?: Offer[] }) {
  const { loan: L, locks, scenario: sc } = i
  const pe = protectedExpenses(i.profile.expenses, locks)
  const p: Profile = { ...i.profile, expenses: pe.effectiveExpenses } // protected expenses are never reduced
  const has = (id: LockId) => locks.some(l => l.id === id)
  const required = L.principal
  const emergencyMonths = has('emergency_savings') ? Math.max(p.emergencyMonths, 3) : p.emergencyMonths
  const minSavingsLock = locks.find(l => l.id === 'emergency_savings')?.amount ?? 0
  const surplus = p.income - p.expenses - p.existingEmi - p.minBuffer
  let baseCost = 0

  const ev = (id: string, title: string, kind: Alternative['kind'], loan: Loan, x: { down?: number; extra?: number; delay?: number; savingsAdd?: number; approval?: boolean; source?: string; trade?: string[] } = {}): Alternative => {
    const down = x.down ?? 0, extra = x.extra ?? 0
    const a = analyzeLoan(loan, extra ? { extraMonthly: extra } : {})
    const prof = { ...p, emergencyMonths, savings: p.savings + (x.savingsAdd ?? 0) - down }
    const pay = a.regularPayment + extra
    const aff = affordability(prof, pay)
    const tm = timeMachine(prof, loan, sc, 24)
    const v: string[] = [], t = [...(x.trade ?? [])]
    if (prof.savings < 0) v.push('Requires more cash than your current savings')
    if (!aff.meetsBuffer) v.push(`Monthly balance ${inr(aff.residual)} is below your minimum buffer of ${inr(p.minBuffer)}`)
    const minKeep = Math.max(minSavingsLock, has('emergency_savings') ? aff.emergencyRequired : 0)
    if (minKeep > 0 && prof.savings < minKeep) v.push(`Savings would fall below the protected emergency minimum of ${inr(minKeep)}`)
    const gap = Math.max(0, required - loan.principal - down)
    if (gap > 0 && has('required_amount')) v.push(`Leaves a funding gap of ${inr(gap)}, but the full amount is locked`)
    if (gap > 0 && !has('required_amount')) t.push(`You would need to fund ${inr(gap)} another way`)
    if (tm.depletionMonth) t.push(`Under "${sc.label}", savings run out in month ${tm.depletionMonth} (hypothetical)`)
    // Bullet / interest-only: the principal (and for bullet, accrued interest) falls due at maturity.
    let maturityPayment = 0, maturityShortfall = 0
    if (loan.structure === 'bullet' || loan.structure === 'interest_only') {
      maturityPayment = loan.structure === 'bullet' ? a.finalPayment : loan.principal
      const monthlySurplus = prof.income - prof.expenses - prof.existingEmi - (loan.structure === 'interest_only' ? a.regularPayment : 0)
      const projected = Math.max(0, prof.savings) + Math.max(0, monthlySurplus - p.minBuffer) * (loan.tenure - 1)
      maturityShortfall = money(Math.max(0, maturityPayment - projected))
      t.push(`Maturity payment of ${inr(maturityPayment)} due in month ${loan.tenure}`)
      if (maturityShortfall > 0) v.push(`Projected savings by maturity fall ${inr(maturityShortfall)} short of the ${inr(maturityPayment)} lump sum due in month ${loan.tenure}`)
    }
    const lockChecks = locks.filter(l => EXPENSE_LOCKS.includes(l.id)).map(l => `${LOCK_LABELS[l.id]} kept${l.amount ? ` at ${inr(l.amount)}` : ''}`)
    if (pe.sumLocked) lockChecks.push(`Monthly expenses counted at ${inr(p.expenses)} including protected items`)
    const total = a.totalRepayment
    if (kind === 'baseline') baseCost = total
    return {
      id, title, kind, loan, downPayment: down, extraMonthly: extra, delayMonths: x.delay ?? 0, payment: pay, totalInterest: a.totalInterest, fees: a.fees,
      totalRepayment: total, residual: aff.residual, survivesScenario: tm.depletionMonth === null, shortfall: tm.totalShortfall, depletionMonth: tm.depletionMonth,
      emergencyNeeded: tm.extraSavingsNeeded, fundingGap: gap, fullyFunded: gap === 0, maturityPayment, maturityShortfall, lockChecks, extraCostVsBaseline: total - baseCost, tradeoffs: t, violations: v, feasible: v.length === 0,
      requiresLenderApproval: !!x.approval, source: x.source ?? 'Calculated',
    }
  }

  const base = ev('baseline', `As requested: ${inr(L.principal)} for ${L.tenure} months at ${L.rate}%`, 'baseline', L)
  const out: Alternative[] = [base]
  const r = L.rate / 1200
  // Tenure options (same amount and rate): shortest feasible = least interest; plus the longest as the low-EMI reference.
  if (L.structure === 'emi') {
    const opts = [12, 24, 36, 48, 60, 72, 84, 120, 180, 240, 300, 360].filter(n => n !== L.tenure && n <= LOAN_TYPES[i.loanType].maxTenure)
    const evald = opts.map(n => ev(`tenure-${n}`, `Change tenure to ${n} months`, 'tenure', { ...L, tenure: n }, { approval: true, trade: [n > L.tenure ? 'Lower EMI but more total interest' : 'Higher EMI but less total interest'] }))
    const feas = evald.filter(a => a.feasible)
    if (feas.length) out.push(feas[0])
    const longest = evald[evald.length - 1]
    if (longest && longest !== feas[0]) out.push(longest)
  }
  // Largest amount that meets the buffer at the current tenure (reverse-solved from max EMI).
  if (L.structure === 'emi' && surplus > 0) {
    const maxP = Math.floor((r === 0 ? surplus * L.tenure : (surplus * (1 - (1 + r) ** -L.tenure)) / r) / 1000) * 1000
    if (maxP > 0 && maxP < L.principal) {
      out.push(ev('amount', `Borrow less: ${inr(maxP)}`, 'amount', { ...L, principal: maxP }))
      const gap = L.principal - maxP
      out.push(ev('down', `Borrow ${inr(maxP)} and pay ${inr(gap)} from savings`, 'down_payment', { ...L, principal: maxP }, { down: gap }))
      const need = gap + (has('emergency_savings') ? Math.max(minSavingsLock, affordability({ ...p, emergencyMonths }, surplus).emergencyRequired) : 0) - p.savings
      const months = need > 0 ? Math.ceil(need / surplus) : 0
      if (months > 0 && months <= 36) out.push(ev('delay', `Save for ${months} months, then borrow ${inr(maxP)}`, 'delay', { ...L, principal: maxP }, { down: gap, delay: months, savingsAdd: months * surplus, trade: [`Borrowing delayed by ${months} months`] }))
    }
  }
  // Emergency reserve requirement when the scenario depletes savings.
  if (base.depletionMonth && surplus > 0) {
    const months = Math.ceil(base.emergencyNeeded / surplus)
    if (months <= 36) out.push(ev('emergency', `Build a ${inr(base.emergencyNeeded)} reserve first (${months} months)`, 'emergency', L, { delay: months, savingsAdd: months * surplus, trade: [`Borrowing delayed by ${months} months`] }))
  }
  // Extra principal payments from the remaining buffer above the minimum.
  if (base.feasible && L.structure === 'emi') {
    const extra = Math.floor((base.residual - p.minBuffer) / 500) * 500
    if (extra >= 500) out.push(ev('prepay', `Pay ${inr(extra)} extra principal monthly`, 'prepayment', L, { extra, trade: ['Uses your spare monthly buffer'] }))
  }
  // Lower rates only from offers the user supplied — Lendora never invents rates.
  for (const o of i.offers ?? []) if (o.rate < L.rate) out.push(ev(`rate-${o.name}`, `${o.name}: ${o.rate}% (${o.rateKind})`, 'rate', { ...L, rate: o.rate, processingFee: o.processingFee, processingFeePct: undefined, otherFees: o.otherFees }, { approval: true, source: o.sourceUrl ? `Offer: ${o.sourceUrl}` : 'Offer you provided (unverified)' }))
  // Alternative repayment structures available for this loan type.
  for (const s of LOAN_TYPES[i.loanType].structures) if (s !== L.structure && s !== 'moratorium') out.push(ev(`structure-${s}`, STRUCTURE_LABEL[s], 'structure', { ...L, structure: s }, { approval: true }))

  for (const a of out) a.extraCostVsBaseline = a.totalRepayment + a.downPayment - (base.totalRepayment)
  const feasible = out.filter(a => a.feasible)
  // Only fully funded, feasible options are compared on cost; partially funded options are never equivalent.
  const full = feasible.filter(a => a.fullyFunded)
  const minCost = Math.min(...full.map(a => a.totalRepayment + a.downPayment))
  for (const a of full) if (a.totalRepayment + a.downPayment === minCost) a.lowestTotalCost = true
  const rank = (a: Alternative) => (a.feasible ? (a.fullyFunded ? 0 : 1) : 2)
  out.sort((a, b) => rank(a) - rank(b) || (a.kind === 'baseline' ? -1 : b.kind === 'baseline' ? 1 : a.totalRepayment + a.downPayment - (b.totalRepayment + b.downPayment)))
  return { alternatives: out, anyFeasible: feasible.length > 0, anyFullyFunded: full.length > 0, baselineFeasible: base.feasible, possibleDoubleCount: pe.possibleDoubleCount, effectiveExpenses: pe.effectiveExpenses }
}

// ---------- Loan Promise vs Reality (document analysis) ----------
export type DocKind = 'offer' | 'kfs' | 'agreement' | 'statement'
export const DOC_LABEL: Record<DocKind, string> = { offer: 'Initial loan offer', kfs: 'Key Facts Statement', agreement: 'Loan agreement', statement: 'Monthly statement' }
export type TermKey = 'amount' | 'rate' | 'processingFee' | 'insurance' | 'tenure' | 'emi' | 'prepayment' | 'penalty' | 'otherCharges'
export const TERM_LABEL: Record<TermKey, string> = { amount: 'Loan amount', rate: 'Interest rate', processingFee: 'Processing fee', insurance: 'Insurance charges', tenure: 'Tenure', emi: 'EMI', prepayment: 'Prepayment / foreclosure', penalty: 'Penalties', otherCharges: 'Additional charges' }
export type Term = { key: TermKey; value: number | null; unit: '₹' | '%' | 'months' | 'text'; evidence: string; line: number; confidence: 'high' | 'low' }

const DIGITS = /[\u0966-\u096F\u09E6-\u09EF\u0AE6-\u0AEF\u0BE6-\u0BEF\u0C66-\u0C6F]/g
export const asciiDigits = (s: string) => s.replace(DIGITS, c => String((c.codePointAt(0)! - 0x0966) % 16 % 10))
/** Parses "5,00,000", "5 lakh", "Rs. 2.5 crore", "50k", "50 hazar". */
export function parseAmount(s: string): number | null {
  const m = asciiDigits(s).match(/(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|lacs?|लाख|crores?|cr\b|करोड़|k\b|thousand|hazar|hajar|हज़ार|हजार)?/i)
  if (!m) return null
  const v = Number(m[1].replace(/,/g, '')), u = (m[2] ?? '').toLowerCase()
  if (!Number.isFinite(v)) return null
  return /lakh|lac|लाख/.test(u) ? v * 1e5 : /cr|करोड़/.test(u) ? v * 1e7 : /k|thousand|hazar|hajar|हज़ार|हजार/.test(u) ? v * 1e3 : v
}
const TERM_RE: [TermKey, RegExp][] = [
  ['amount', /(loan amount|sanction(?:ed)? amount|amount financed|disburs(?:ed|al) amount|principal amount|ऋण राशि)/i],
  ['rate', /(rate of interest|interest rate|\broi\b|ब्याज दर)/i],
  ['processingFee', /(processing (?:fee|charge)s?)/i],
  ['insurance', /(insurance)/i],
  ['tenure', /(tenure|loan term|repayment period|no\.? of instal?lments)/i],
  ['emi', /(\bemi\b|instal?lment amount|monthly instal?lment)/i],
  ['prepayment', /(pre-?payment|fore-?closure|part[- ]payment)/i],
  ['penalty', /(penal|late payment|bounce|default interest)/i],
  ['otherCharges', /(documentation|stamp duty|legal charges|other charges|admin(?:istrative)? charges)/i],
]
export function extractTerms(text: string): Term[] {
  const out: Term[] = []
  const lines = text.split(/\r?\n/)
  lines.forEach((raw, idx) => {
    const line = asciiDigits(raw).trim()
    if (!line) return
    for (const [key, re] of TERM_RE) {
      const m = line.match(re)
      if (!m || out.some(t => t.key === key)) continue
      if (key === 'rate' && /\bapr\b|annual percentage/i.test(line)) continue
      const after = line.slice((m.index ?? 0) + m[0].length)
      const nums = after.match(/\d[\d,]*(?:\.\d+)?/g) ?? []
      let value: number | null = null, unit: Term['unit'] = '₹'
      if (key === 'rate') { const p = after.match(/(\d+(?:\.\d+)?)\s*%/); value = p ? Number(p[1]) : null; unit = '%' }
      else if (key === 'tenure') { const p = after.match(/(\d+)\s*(months?|years?|yrs?)/i); value = p ? Number(p[1]) * (/y/i.test(p[2]) ? 12 : 1) : nums[0] ? Number(nums[0]) : null; unit = 'months' }
      else if (key === 'prepayment' || key === 'penalty') { const p = after.match(/(\d+(?:\.\d+)?)\s*%/); value = p ? Number(p[1]) : null; unit = p ? '%' : 'text' }
      else { const p = after.match(/(\d+(?:\.\d+)?)\s*%/); if (p && key === 'processingFee') { value = Number(p[1]); unit = '%' } else value = parseAmount(after) }
      if (value !== null && (!Number.isFinite(value) || value > 1e10 || (key === 'tenure' && (!Number.isInteger(value) || value < 1 || value > 600)) || (key === 'rate' && value > 100) || (key === 'amount' && value < 1))) value = null
      out.push({ key, value, unit, evidence: raw.trim().slice(0, 200), line: idx + 1, confidence: nums.length === 1 && value !== null ? 'high' : 'low' })
    }
  })
  return out
}

export type DocInput = { kind: DocKind; name: string; text: string }
export type Discrepancy = { status: 'confirmed' | 'needs_clarification'; reason?: string; calculation?: string; key: TermKey; reference: { doc: string; value: number | null; evidence: string; line: number }; found: { doc: string; value: number | null; evidence: string; line: number }; impact: number | null; impactNote: string }
export function compareDocuments(docs: DocInput[], confirmed?: Record<string, Partial<Record<TermKey, number>>>) {
  const parsed = docs.map(d => {
    const terms = extractTerms(d.text)
    const c = confirmed?.[d.name] ?? {}
    for (const t of terms) if (c[t.key] !== undefined) { t.value = c[t.key]!; t.confidence = 'high' }
    return { ...d, label: `${DOC_LABEL[d.kind]} (${d.name})`, terms }
  })
  const order: DocKind[] = ['offer', 'kfs', 'agreement', 'statement']
  const ref = [...parsed].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))[0]
  const get = (d: (typeof parsed)[number], k: TermKey) => d.terms.find(t => t.key === k)
  const feeAbs = (d: (typeof parsed)[number]) => { const f = get(d, 'processingFee'); const a = get(d, 'amount')?.value; return f?.value == null ? null : f.unit === '%' ? (a ? (a * f.value) / 100 : null) : f.value }
  const discrepancies: Discrepancy[] = []
  if (ref) for (const d of parsed) {
    if (d === ref) continue
    const P = get(d, 'amount')?.value ?? get(ref, 'amount')?.value, n = get(d, 'tenure')?.value ?? get(ref, 'tenure')?.value, rr = get(ref, 'rate')?.value
    const interest = (rate: number, months: number) => (P && months ? analyzeLoan({ principal: P, rate, tenure: months, structure: 'emi' }).totalInterest : null)
    for (const k of ['amount', 'rate', 'processingFee', 'insurance', 'tenure', 'emi', 'prepayment', 'penalty', 'otherCharges'] as TermKey[]) {
      const a = get(ref, k), b = get(d, k)
      if (!a || !b) continue
      const av = k === 'processingFee' ? feeAbs(ref) : a.value, bv = k === 'processingFee' ? feeAbs(d) : b.value
      if (av == null || bv == null) continue
      const tol = k === 'rate' ? 0.005 : k === 'tenure' ? 0 : 1
      if (Math.abs(av - bv) <= tol) continue
      let impact: number | null = null, note = 'Financial impact could not be calculated from the available terms.'
      if (k === 'rate' && n) { const x = interest(bv, n), y = interest(av, n); if (x != null && y != null) { impact = x - y; note = `Difference in lifetime interest over ${n} months (calculated).` } }
      else if (k === 'tenure' && rr != null) { const x = interest(rr, bv), y = interest(rr, av); if (x != null && y != null) { impact = x - y; note = 'Difference in lifetime interest from the tenure change (calculated).' } }
      else if (k === 'emi' && n) { impact = (bv - av) * n; note = `EMI difference × ${n} months (calculated).` }
      else if (k === 'processingFee' || k === 'insurance' || k === 'otherCharges') { impact = bv - av; note = 'Direct difference in charges (calculated).' }
      discrepancies.push({ status: 'confirmed', key: k, reference: { doc: ref.label, value: av, evidence: a.evidence, line: a.line }, found: { doc: d.label, value: bv, evidence: b.evidence, line: b.line }, impact, impactNote: note })
    }
  }
  // Statement EMI vs EMI expected from the agreement's confirmed terms.
  const terms = [...parsed].filter(d => d.kind !== 'statement').sort((a, b) => ['agreement', 'kfs', 'offer'].indexOf(a.kind) - ['agreement', 'kfs', 'offer'].indexOf(b.kind))
    .find(d => get(d, 'amount')?.value && get(d, 'rate')?.value != null && get(d, 'tenure')?.value)
  if (terms) for (const st of parsed.filter(d => d.kind === 'statement')) {
    const e = get(st, 'emi'); if (e?.value == null) continue
    const P = get(terms, 'amount')!.value!, R = get(terms, 'rate')!.value!, N = get(terms, 'tenure')!.value!
    const expected = money(analyzeLoan({ principal: P, rate: R, tenure: N, structure: 'emi' }).regularPayment)
    const diff = e.value - expected, tol = Math.max(1, expected * 0.005)
    if (Math.abs(diff) <= tol) continue
    const ag = get(terms, 'emi')
    discrepancies.push({
      key: 'emi', status: 'confirmed', impact: money(diff * N), impactNote: `Statement EMI minus expected EMI, × ${N} months (calculated).`,
      calculation: `Expected EMI = P·r·(1+r)^n / ((1+r)^n − 1) with P = ${inr(P)}, r = ${R}%/12, n = ${N} → ${inr(expected, 2)}; statement shows ${inr(e.value, 2)} (difference ${inr(diff, 2)}, tolerance ${inr(tol, 2)}).`,
      reference: { doc: terms.label, value: expected, evidence: ag?.evidence ?? `${TERM_LABEL.amount} / ${TERM_LABEL.rate} / ${TERM_LABEL.tenure} from this document`, line: ag?.line ?? get(terms, 'rate')!.line },
      found: { doc: st.label, value: e.value, evidence: e.evidence, line: e.line },
    })
  }
  // Classify: confirmed only when every value involved was read with high confidence (or confirmed by the user)
  // and nothing in the documents could explain the difference.
  const EXPLAIN = /broken[- ]period|pre-?emi|first (?:emi|instal)|rate (?:revised|reset|change)|repo|floating|insurance|penal|bounce|late (?:fee|payment)|charges? (?:added|levied)|part[- ]?payment/i
  for (const d of discrepancies) {
    const docs = parsed.filter(x => x.label === d.reference.doc || x.label === d.found.doc)
    const low = docs.some(x => x.terms.some(t => (t.key === d.key || (d.key === 'emi' && ['amount', 'rate', 'tenure'].includes(t.key))) && t.confidence === 'low'))
    const why = docs.map(x => x.text.match(EXPLAIN)?.[0]).find(Boolean)
    d.status = low || why ? 'needs_clarification' : 'confirmed'
    if (low) { d.impact = null; d.calculation = undefined; d.impactNote = 'Confirm uncertain values before estimating impact.' }
    if (low) d.reason = 'One of the values was read with low confidence; confirm it before relying on this.'
    else if (why) d.reason = `The documents mention “${why}”, which may explain the difference (payment dates, rate changes or charges).`
  }
  const needsConfirmation = parsed.flatMap(d => d.terms.filter(t => t.confidence === 'low').map(t => ({ doc: d.name, key: t.key, evidence: t.evidence })))
  return { documents: parsed.map(d => ({ kind: d.kind, name: d.name, label: d.label, terms: d.terms })), discrepancies, needsConfirmation }
}
export function clarificationRequest(ds: Discrepancy[]) {
  const fmt = (k: TermKey, v: number | null): string => (v == null ? 'not stated' : k === 'rate' || k === 'prepayment' || k === 'penalty' ? `${v}%` : k === 'tenure' ? `${v} months` : inr(v))
  return [
    'Subject: Request for clarification of loan terms', '', 'Dear Sir/Madam,', '',
    'While reviewing my loan documents, I noticed the following differences and request a written clarification:', '',
    ...ds.map((d, i) => `${i + 1}. ${TERM_LABEL[d.key]}: ${d.reference.doc} states ${fmt(d.key, d.reference.value)} ("${d.reference.evidence}"), while ${d.found.doc} states ${fmt(d.key, d.found.value)} ("${d.found.evidence}").`),
    '', 'Please confirm which terms apply to my loan and share the basis for any change.', '', 'Regards,', '[Your name]', '[Loan account number — add only when sending]',
  ].join('\n')
}

// ---------- Report ----------
export type Tag = 'User-provided' | 'Calculated' | 'Estimated' | 'Externally verified' | 'Unverified' | 'Assumed' | 'Hypothetical'
export type ReportSection = { title: string; rows: [string, string, Tag][]; notes?: string[] }
export type Report = { title: string; generatedAt: string; sections: ReportSection[]; limitations: string[] }
export function reportToText(r: Report) {
  return [r.title, `Generated ${r.generatedAt}`, '', ...r.sections.flatMap(s => [s.title.toUpperCase(), ...s.rows.map(([k, v, t]) => `  ${k}: ${v}  [${t}]`), ...(s.notes ?? []).map(n => `  - ${n}`), '']), 'LIMITATIONS', ...r.limitations.map(l => `  - ${l}`)].join('\n')
}
