import { analyzeLoan, type Loan, type Profile, type Row } from './engine.ts'
import { buildCtx, sanitizeState } from './agent.ts'

export function record(x: unknown): Record<string, unknown> {
  return x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {}
}
export function numberOf(x: unknown) {
  const n = typeof x === 'string' && x.trim() ? Number(x.replaceAll(',', '')) : x
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined
}
export function savedLoan(input: unknown) {
  const data = record(input)
  const agent = sanitizeState(record(data.autopilot).state)
  if (agent.f.amount && agent.f.rate && agent.f.tenure) {
    const ctx = buildCtx(agent)
    return { ...ctx, agent }
  }
  const form = record(data.confirmed ?? data.form ?? input)
  const principal = numberOf(form.principal),
    rate = numberOf(form.rate),
    tenure = numberOf(form.tenure)
  if (
    !principal ||
    principal > 1e9 ||
    rate === undefined ||
    rate > 100 ||
    !tenure ||
    !Number.isInteger(tenure) ||
    tenure > 600
  )
    return
  const loan: Loan = {
    principal,
    rate,
    tenure,
    structure: 'emi',
    processingFee: numberOf(form.processingFee),
    otherFees: numberOf(form.otherFees),
  }
  return { loan, agent, loanType: undefined, profile: undefined }
}
export function allocation(p: Profile, payment: number, monthlySaving: number) {
  const debt = p.existingEmi + payment
  const free = p.income - p.expenses - debt - monthlySaving
  return {
    free,
    debt,
    parts: [p.expenses, debt, monthlySaving, Math.max(0, free)],
    total: p.income + Math.max(0, -free),
  }
}
// Allocate cash actually paid. Capitalised or deferred interest is settled first.
export function payments(rows: Row[], yearly: boolean) {
  const groups: { period: number; principal: number; interest: number; balance: number }[] = []
  let accrued = 0
  for (const row of rows) {
    accrued += row.interest
    const interest = Math.min(accrued, row.payment)
    accrued -= interest
    const period = yearly ? Math.ceil(row.month / 12) : row.month
    const last = groups.at(-1)
    if (!last || last.period !== period)
      groups.push({ period, principal: row.payment - interest, interest, balance: row.balance })
    else {
      last.principal += row.payment - interest
      last.interest += interest
      last.balance = row.balance
    }
  }
  return groups
}
export function options(loan: Loan) {
  const terms = [
    Math.max(1, loan.tenure - Math.min(12, Math.ceil(loan.tenure / 3))),
    loan.tenure,
    Math.min(600, loan.tenure + 12),
  ]
  return [...new Set(terms)].sort((a, b) => a - b).map((tenure) => analyzeLoan({ ...loan, tenure }))
}
