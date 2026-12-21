// Deterministic acceptance tests for Lendora AI Autopilot. No network or paid API calls.
// Run: node --test tests/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyzeLoan, alternatives, compareDocuments, clarificationRequest, presetScenario, timeMachine, parseAmount } from '../src/lendora/lib/engine.ts'
import { runTurn, initialState, parseMessage, sanitizeState, exec, buildCtx } from '../src/lendora/lib/agent.ts'

const close = (a: number, b: number, tol = 0.05) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`)

test('₹5,00,000 at 12% for 60 months (fixed, no charges)', () => {
  const a = analyzeLoan({ principal: 500000, rate: 12, tenure: 60, structure: 'emi' })
  close(a.regularPayment, 11122.22, 0.01)
  close(a.totalInterest, 167333.43, 0.5)
  close(a.totalRepayment, 667333.43, 0.5)
  close(a.apr!.nominal, 12, 0.001)
})

test('loan-specific structures: bullet and interest-only differ from EMI', () => {
  const b = analyzeLoan({ principal: 100000, rate: 12, tenure: 12, structure: 'bullet' })
  close(b.totalInterest, 12000, 0.01); assert.equal(b.regularPayment, 0)
  const io = analyzeLoan({ principal: 100000, rate: 12, tenure: 12, structure: 'interest_only' })
  close(io.regularPayment, 1000, 0.01); close(io.totalInterest, 12000, 0.01)
  const m = analyzeLoan({ principal: 100000, rate: 12, tenure: 12, structure: 'moratorium', moratorium: 6 })
  assert.ok(m.totalInterest > analyzeLoan({ principal: 100000, rate: 12, tenure: 12, structure: 'emi' }).totalInterest)
})

test('APR includes processing fee', () => {
  const a = analyzeLoan({ principal: 500000, rate: 12, tenure: 60, structure: 'emi', processingFee: 10000 })
  assert.ok(a.apr!.nominal > 12.8 && a.apr!.nominal < 13)
})

test('amount parsing (Indian formats)', () => {
  assert.equal(parseAmount('5 lakh'), 500000); assert.equal(parseAmount('5,00,000'), 500000); assert.equal(parseAmount('50 hazar'), 50000); assert.equal(parseAmount('1.2 crore'), 12000000)
})

test('voice requirement collection: Hinglish request → follow-up → confirm → calculate & populate', () => {
  let r = runTurn(initialState(), { text: 'Mujhe 5 lakh ka business loan chahiye. Meri monthly income 50,000 hai. Mere liye kam interest aur manageable EMI wala loan dhundho.' })
  assert.equal(r.state.lang, 'hinglish'); assert.equal(r.state.loanType, 'business')
  assert.equal(r.state.f.amount?.value, 500000); assert.equal(r.state.f.income?.value, 50000)
  assert.equal(r.awaiting, 'info'); assert.deepEqual(r.missing, ['rate', 'tenure', 'expenses'])
  r = runTurn(r.state, { text: 'Bank ne 12% bola hai, 5 saal ke liye, ghar ka kharcha 20,000 hai. Bachchon ki padhai aur ghar ka kharcha kam nahi hona chahiye.' })
  assert.equal(r.state.f.rate?.value, 12); assert.equal(r.state.f.tenure?.value, 60); assert.equal(r.state.f.expenses?.value, 20000)
  assert.ok(r.state.locks.some(l => l.id === 'education_expense')); assert.ok(r.state.locks.some(l => l.id === 'household'))
  assert.equal(r.awaiting, 'confirm'); assert.equal(r.result, undefined) // no calculation before confirmation
  r = runTurn(r.state, { text: 'haan' })
  assert.equal(r.state.stage, 'done'); assert.ok(r.result)
  close(r.result!.outcome.emi, 11122.22, 0.01)
  assert.ok(r.steps.some(s => s.tool === 'run_loan_time_machine' && s.status === 'done'))
  assert.match(r.reply, /EMI/)
})

test('Hindi detection and number words', () => {
  const p = parseMessage('मुझे पांच लाख का होम लोन चाहिए, मेरी आय 80000 है')
  assert.equal(p.lang, 'hi'); assert.equal(p.values.amount, 500000); assert.equal(p.values.income, 80000); assert.equal(p.loanType, 'home')
})

test('stress test & forward time machine', () => {
  const p = { income: 50000, expenses: 20000, existingEmi: 0, savings: 30000, minBuffer: 5000, emergencyMonths: 0 }
  const tm = timeMachine(p, { principal: 500000, rate: 12, tenure: 60, structure: 'emi' }, presetScenario('job_loss', p))
  assert.equal(tm.hypothetical, true); assert.equal(tm.depletionMonth, 5); assert.ok(tm.extraSavingsNeeded > 0)
  const rr = timeMachine(p, { principal: 500000, rate: 12, tenure: 60, structure: 'emi' }, presetScenario('rate_rise', p))
  assert.ok(rr.totalInterest > 167333)
})

test('reverse simulation, Life Priority Lock, no-feasible reporting', () => {
  const p = { income: 30000, expenses: 20000, existingEmi: 0, savings: 0, minBuffer: 3000, emergencyMonths: 0 }
  const L = { principal: 500000, rate: 12, tenure: 60, structure: 'emi' as const }
  const sc = presetScenario('salary_cut', p)
  const open = alternatives({ profile: p, loan: L, loanType: 'personal', locks: [], scenario: sc })
  assert.equal(open.baselineFeasible, false)
  const amt = open.alternatives.find(a => a.kind === 'amount')!
  assert.ok(amt.feasible && amt.residual >= p.minBuffer && amt.fundingGap > 0)
  // Locking the required amount: smaller-loan alternatives must become infeasible; expenses never change.
  const locked = alternatives({ profile: p, loan: L, loanType: 'personal', locks: [{ id: 'required_amount' }, { id: 'household' }], scenario: sc })
  assert.ok(!locked.alternatives.find(a => a.kind === 'amount')!.feasible)
  for (const a of locked.alternatives) assert.ok(a.residual <= p.income - p.expenses) // expenses untouched
  // Lowest EMI is not automatically the lowest total cost.
  const flagged = open.alternatives.filter(a => a.lowestTotalCost)
  const lowestEmi = [...open.alternatives].filter(a => a.feasible).sort((a, b) => a.payment - b.payment)[0]
  if (flagged.length && lowestEmi.kind === 'tenure') assert.notEqual(flagged[0].id, lowestEmi.id)
  const none = alternatives({ profile: { ...p, income: 20500 }, loan: L, loanType: 'personal', locks: [{ id: 'required_amount' }], scenario: sc })
  assert.equal(none.anyFeasible, false)
})

test('document discrepancy analysis with evidence', () => {
  const r = compareDocuments([
    { kind: 'offer', name: 'offer.txt', text: 'Loan amount: Rs 5,00,000\nRate of interest: 11.5% p.a.\nProcessing fee: 1%\nTenure: 60 months' },
    { kind: 'agreement', name: 'agreement.txt', text: 'Sanctioned amount ₹5,00,000\nInterest rate 12.5% per annum\nProcessing fee Rs 7,500\nInsurance premium Rs 6,000\nTenure 60 months' },
  ])
  const rate = r.discrepancies.find(d => d.key === 'rate')!
  assert.ok(rate && rate.impact! > 0 && /12.5/.test(rate.found.evidence) && rate.found.line === 2)
  const fee = r.discrepancies.find(d => d.key === 'processingFee')!
  assert.equal(fee.impact, 2500)
  const letter = clarificationRequest(r.discrepancies)
  assert.match(letter, /clarification/); assert.doesNotMatch(letter, /illegal/i)
})

test('report generation, tags and limitations', () => {
  let s = runTurn(initialState(), { text: 'I need a 5 lakh personal loan at 12% for 60 months, income 60000, expenses 25000' }).state
  const r = runTurn(s, { action: 'confirm' })
  const rep = r.result!.report
  assert.ok(rep.sections.some(x => x.title.startsWith('Loan Time Machine')))
  assert.ok(rep.sections.flatMap(x => x.rows).some(row => row[2] === 'Assumed')) // savings not given → labelled
  assert.ok(rep.limitations.some(l => /not guaranteed/i.test(l)))
})

test('server validation: tampered state and invalid numbers are rejected', () => {
  const s = sanitizeState({ f: { amount: { value: -5, confirmed: true }, rate: { value: 999 }, income: { value: 50000, confirmed: true } }, locks: [{ id: 'hack' }], stage: 'done', lang: 'xx' })
  assert.equal(s.f.amount, undefined); assert.equal(s.f.rate, undefined); assert.equal(s.locks.length, 0); assert.equal(s.lang, 'en')
  const steps: { status: string }[] = []
  exec('not_a_tool' as never, buildCtx(s), steps as never)
  assert.equal(steps[0].status, 'error')
})
