// Run: node --test tests/finance.test.mjs tests/api-access.test.mjs (Node 22.6+/24 strips TS types)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emi, amortise, loanCost, stress, buffer, education, validate } from '../src/lendora/lib/finance.ts'

test('EMI matches standard PMT for ₹10,00,000 at 10.5% over 120 months', () => {
  assert.ok(Math.abs(emi(1_000_000, 10.5, 120) - 13493.5) < 0.05)
})
test('zero-interest loan splits principal evenly', () => {
  assert.equal(emi(120000, 0, 12), 10000)
})
test('amortisation repays principal exactly and ends at zero', () => {
  const a = amortise(600000, 10.5, 60)
  assert.ok(Math.abs(a.rows.reduce((s, r) => s + r.principal, 0) - 600000) < 0.01)
  assert.ok(a.rows.at(-1).balance < 0.01)
})
test('fees are added to total repayment, not interest', () => {
  const c = loanCost({ principal: 600000, rate: 10.5, tenure: 60, processingFee: 6000, otherFees: 1500 })
  assert.equal(c.fees, 7500)
  assert.ok(Math.abs(c.totalRepayment - (c.totalPaid + 7500)) < 1e-6)
})
test('stress test applies income drop and expense rise', () => {
  const r = stress({ income: 100000, expenses: 40000, existingEmi: 0, proposedEmi: 20000, incomeDrop: 20, expenseRise: 10, shock: 0 })
  assert.equal(r.base, 40000)
  assert.equal(r.stressed, 80000 - 44000 - 20000)
})
test('buffer residual and DTI', () => {
  const b = buffer({ income: 100000, essential: 30000, discretionary: 10000, existingEmi: 5000, proposedEmi: 15000, other: 0 })
  assert.equal(b.residual, 40000)
  assert.equal(b.dti, 20)
  assert.equal(b.level, 'ok')
})
test('education: capitalised moratorium grows balance; interest-paid keeps principal', () => {
  const [cap, simple] = education({ principal: 1_500_000, rate: 9, moratorium: 24, tenure: 120, moratoriumPayment: 0, prepayAmount: 0, prepayAfter: 0 })
  assert.ok(Math.abs(cap.startBalance - 1_500_000 * (1 + 0.0075) ** 24) < 0.01)
  assert.equal(simple.startBalance, 1_500_000)
  assert.ok(simple.totalPaid < cap.totalPaid)
})
test('validation rejects blanks and out-of-range values', () => {
  assert.equal(validate('', { required: true }), 'This field is required.')
  assert.ok(validate('-5', { gt0: true }))
  assert.ok(validate('2.5', { integer: true }))
  assert.equal(validate('60', { required: true, integer: true, min: 1, max: 600 }), undefined)
})
