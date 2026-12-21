'use client'
import { AskButton } from '../components/AskButton';
import { RotateCcw, Save, Database, GraduationCap } from 'lucide-react';
import { useApp, useDraft } from '../lib/store';
import { Card, Glass, Button, PageHeader, NumberField, Stat, Notice, Empty, Table, Assumptions, TypeBadge } from '../components/ui';
import { LineChart, StackBars } from '../components/charts';
import { education, validate, num, inr } from '../lib/finance';
import { DEMO_EDU } from '../lib/demo';

type E = typeof DEMO_EDU;
const EMPTY: E = { principal: '', rate: '', moratorium: '', tenure: '', moratoriumPayment: '', prepayAmount: '', prepayAfter: '' };
const COLORS = ['#355982', '#447F98', '#B9DBE1', '#2F8F6B'];

export function Education() {
  const { save } = useApp();
  const [f, setF] = useDraft<E>('education', EMPTY);
  const set = (k: keyof E) => (v: string) => setF({ ...f, [k]: v });
  const errs = {
    principal: validate(f.principal, { required: true, gt0: true }), rate: validate(f.rate, { required: true, min: 0, max: 30 }),
    moratorium: validate(f.moratorium, { required: true, integer: true, min: 0, max: 84 }), tenure: validate(f.tenure, { required: true, integer: true, min: 1, max: 360 }),
    moratoriumPayment: validate(f.moratoriumPayment, { min: 0 }), prepayAmount: validate(f.prepayAmount, { min: 0 }),
    prepayAfter: f.prepayAmount && num(f.prepayAmount) > 0 ? validate(f.prepayAfter, { required: true, integer: true, min: 1, max: Math.max(num(f.tenure) - 1, 1) }) : validate(f.prepayAfter, { integer: true, min: 1 }),
  };
  const started = [f.principal, f.rate, f.moratorium, f.tenure].some(x => x !== '');
  const valid = Object.values(errs).every(e => !e);
  const list = valid ? education({ principal: num(f.principal), rate: num(f.rate), moratorium: num(f.moratorium), tenure: num(f.tenure), moratoriumPayment: num(f.moratoriumPayment) || 0, prepayAmount: num(f.prepayAmount) || 0, prepayAfter: num(f.prepayAfter) || 0 }) : null;
  const base = list?.[0];

  return (
    <div>
      <PageHeader eyebrow="Tool 5 of 5" title="InterestSaver Education Planner" desc="Compare how education-loan repayment strategies change what you pay, especially during the study (moratorium) period."
        actions={<><Button variant="secondary" icon={Database} onClick={() => setF(DEMO_EDU)}>Load demo data</Button><Button variant="secondary" icon={RotateCcw} onClick={() => setF(EMPTY)}>Reset</Button></>} />
      <div className="grid xl:grid-cols-[400px_1fr] gap-6 items-start">
        <div className="space-y-6">
          <Card title="Loan details">
            <div className="grid sm:grid-cols-2 xl:grid-cols-1 gap-4">
              <NumberField id="e-p" label="Loan principal" prefix="₹" value={f.principal} onChange={set('principal')} error={started ? errs.principal : undefined} />
              <NumberField id="e-r" label="Annual interest rate" suffix="% p.a." value={f.rate} onChange={set('rate')} error={started ? errs.rate : undefined} />
              <NumberField id="e-m" label="Moratorium duration" suffix="months" value={f.moratorium} onChange={set('moratorium')} error={started ? errs.moratorium : undefined} hint="Course length + grace period; 0 if none" />
              <NumberField id="e-t" label="Repayment tenure" suffix="months" value={f.tenure} onChange={set('tenure')} error={started ? errs.tenure : undefined} hint="EMIs start the month after the moratorium" />
            </div>
          </Card>
          <Card title="Optional payments">
            <div className="grid sm:grid-cols-2 xl:grid-cols-1 gap-4">
              <NumberField id="e-mp" label="Monthly payment during moratorium" prefix="₹" value={f.moratoriumPayment} onChange={set('moratoriumPayment')} error={errs.moratoriumPayment} hint="Applied to the capitalised strategy" />
              <NumberField id="e-pa" label="One-time prepayment" prefix="₹" value={f.prepayAmount} onChange={set('prepayAmount')} error={errs.prepayAmount} />
              <NumberField id="e-pt" label="Prepay after EMI number" value={f.prepayAfter} onChange={set('prepayAfter')} error={errs.prepayAfter} hint="e.g. 12 = after the first year of EMIs" />
            </div>
          </Card>
        </div>
        {list && base ? (
          <div className="space-y-6 min-w-0">
            <section className="bg-white border border-line rounded-md p-5">
              <p className="text-[13px] font-medium flex items-center gap-2">Baseline: {base.name} <TypeBadge t="Calculated" /></p>
              <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-5">
                <Stat label="Interest during moratorium" value={inr(base.moratoriumInterest)} />
                <Stat label="Balance when EMIs begin" value={inr(base.startBalance)} />
                <Stat label="Estimated EMI" value={inr(base.emi)} />
                <Stat label="Total repayment" value={inr(base.totalPaid)} sub={`Interest ${inr(base.totalInterest)}`} />
              </div>
            </section>
            <Card title="Strategy comparison">
              <Table caption="Education loan strategies" head={['Strategy', 'Paid in moratorium', 'Start balance', 'EMI', 'Total interest', 'Total repayment', 'vs baseline']}
                rows={list.map((s, i) => {
                  const diff = base.totalPaid - s.totalPaid;
                  return [<span key="n" className="font-medium flex gap-2 items-start min-w-[180px]"><span className="w-2.5 h-2.5 rounded-sm mt-1.5 shrink-0" style={{ background: COLORS[i] }} /><span>{s.name}<span className="block text-xs text-slate font-normal">{s.desc}</span></span></span>,
                    inr(s.moratoriumPaid), inr(s.startBalance), inr(s.emi), inr(s.totalInterest), <b key="t">{inr(s.totalPaid)}</b>,
                    i === 0 ? <span key="b" className="text-slate">Baseline</span> : <span key="d" className={diff > 0 ? 'text-ok font-medium' : 'text-bad'}>{diff > 0 ? `Saves ${inr(diff)}` : `+${inr(-diff)}`}</span>];
                })} />
              {!list.find(s => s.key === 'prepay') && <p className="text-xs text-slate mt-3">Add a prepayment amount and timing to include the prepayment strategy.</p>}
            </Card>
            <div className="grid lg:grid-cols-2 gap-6">
              <Card title="Outstanding balance over time">
                <LineChart label="Outstanding balance by month for each strategy" height={210} series={list.map((s, i) => ({ name: s.name, color: COLORS[i], values: s.balances, dashed: i === 2 }))} />
              </Card>
              <Card title="Total cost by strategy">
                <StackBars label="Principal and interest for each strategy" rows={list.map(s => ({ name: s.name, segs: [{ label: 'Principal', value: num(f.principal), color: '#355982' }, { label: 'Interest', value: s.totalInterest, color: '#447F98' }] }))} />
              </Card>
            </div>
            <Notice>Savings are compared with the <b className="text-ink">Capitalised moratorium</b> baseline. Lender policies on moratorium interest, capitalisation frequency, fees and repayment start dates vary; check your sanction letter.</Notice>
            <div className="flex flex-wrap gap-2"><Button icon={Save} onClick={() => save({ tool: 'education', title: `Education loan ${inr(num(f.principal))} at ${f.rate}%`, inputs: f, summary: list.map(s => [s.name, inr(s.totalPaid)] as [string, string]) })}>Save to reports</Button> <AskButton prompt="Explain my education-loan repayment options." /></div>
            <Assumptions items={['Capitalised: unpaid interest is added to the balance monthly: P × (1 + r)^s, less any moratorium payments.', 'Interest paid during moratorium: simple monthly interest P × r is paid for s months; principal stays unchanged.', 'Standard EMI: repayment starts at disbursement with no moratorium, shown for reference.', 'Prepayment: applied after the chosen EMI on the capitalised schedule; EMI is recalculated over the remaining tenure. No prepayment fee assumed.', 'Fixed rate, monthly compounding. Tax benefits (e.g. Section 80E) are not modelled.']} />
          </div>
        ) : (
          <Card><Empty icon={GraduationCap} title={started ? 'Check your inputs' : 'Enter your loan details'} desc={started ? 'Fix the highlighted fields to compare strategies.' : 'Add principal, rate, moratorium and tenure to compare repayment strategies.'} action={!started && <Button onClick={() => setF(DEMO_EDU)}>Try with demo data</Button>} /></Card>
        )}
      </div>
    </div>
  );
}
