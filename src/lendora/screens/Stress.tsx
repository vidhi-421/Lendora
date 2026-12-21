'use client'
import { AskButton } from '../components/AskButton';
import { RotateCcw, Save, Database, Activity } from 'lucide-react';
import { useApp, useDraft } from '../lib/store';
import { Card, Glass, Button, PageHeader, NumberField, Slider, Stat, Status, levelText, Assumptions, Notice, TypeBadge, Empty } from '../components/ui';
import { PairBars, LineChart } from '../components/charts';
import { stress, validate, num, inr, pct } from '../lib/finance';
import { DEMO_STRESS } from '../lib/demo';

type S = typeof DEMO_STRESS;
const EMPTY: S = { income: '', expenses: '', existingEmi: '', proposedEmi: '', incomeDrop: 20, expenseRise: 10, shock: '' };

export function Stress() {
  const { save } = useApp();
  const [s, setS] = useDraft<S>('stress', EMPTY);
  const set = <K extends keyof S>(k: K) => (v: S[K]) => setS({ ...s, [k]: v });
  const errs = {
    income: validate(s.income, { required: true, gt0: true }),
    expenses: validate(s.expenses, { required: true, min: 0 }),
    existingEmi: validate(s.existingEmi, { min: 0 }),
    proposedEmi: validate(s.proposedEmi, { required: true, min: 0 }),
    shock: validate(s.shock, { min: 0 }),
  };
  const started = [s.income, s.expenses, s.proposedEmi].some(x => x !== '');
  const valid = Object.values(errs).every(e => !e);
  const r = valid ? stress({ income: num(s.income), expenses: num(s.expenses), existingEmi: num(s.existingEmi) || 0, proposedEmi: num(s.proposedEmi), incomeDrop: s.incomeDrop, expenseRise: s.expenseRise, shock: num(s.shock) || 0 }) : null;
  const curve = valid ? Array.from({ length: 11 }, (_, i) => stress({ income: num(s.income), expenses: num(s.expenses), existingEmi: num(s.existingEmi) || 0, proposedEmi: num(s.proposedEmi), incomeDrop: i * 5, expenseRise: s.expenseRise, shock: 0 }).stressed) : [];

  return (
    <div>
      <PageHeader eyebrow="Tool 2 of 5" title="Loan Stress Test" desc="See how your monthly balance holds up if income falls, costs rise, or an unexpected bill arrives. Results update as you type."
        actions={<><Button variant="secondary" icon={Database} onClick={() => setS(DEMO_STRESS)}>Load demo data</Button><Button variant="secondary" icon={RotateCcw} onClick={() => setS(EMPTY)}>Reset</Button></>} />
      <div className="grid xl:grid-cols-[400px_1fr] gap-6 items-start">
        <div className="space-y-6">
          <Card title="Your current month">
            <div className="grid sm:grid-cols-2 xl:grid-cols-1 gap-4">
              <NumberField id="s-income" label="Monthly take-home income" prefix="₹" value={s.income} onChange={set('income')} error={started ? errs.income : undefined} />
              <NumberField id="s-exp" label="Monthly expenses" prefix="₹" value={s.expenses} onChange={set('expenses')} error={started ? errs.expenses : undefined} hint="Rent, food, bills, lifestyle" />
              <NumberField id="s-eemi" label="Existing EMIs (optional)" prefix="₹" value={s.existingEmi} onChange={set('existingEmi')} error={errs.existingEmi} />
              <NumberField id="s-pemi" label="Proposed loan EMI" prefix="₹" value={s.proposedEmi} onChange={set('proposedEmi')} error={started ? errs.proposedEmi : undefined} hint="Use the Decoder to find this" />
            </div>
          </Card>
          <Card title="Stress scenario">
            <div className="space-y-6">
              <Slider id="s-drop" label="Income reduction" value={s.incomeDrop} min={0} max={60} step={5} onChange={set('incomeDrop')} format={v => `${v}%`} />
              <Slider id="s-rise" label="Expense increase" value={s.expenseRise} min={0} max={60} step={5} onChange={set('expenseRise')} format={v => `${v}%`} />
              <NumberField id="s-shock" label="One-time unexpected expense (optional)" prefix="₹" value={s.shock} onChange={set('shock')} error={errs.shock} hint="e.g. medical bill or repair" />
            </div>
          </Card>
        </div>

        {r ? (
          <div className="space-y-6 min-w-0">
            <section className="bg-white border border-line rounded-md p-5 grid sm:grid-cols-2 gap-6">
              <div className="rounded border border-line bg-cloud/60 p-4">
                <div className="flex justify-between items-center gap-2"><p className="text-[13px] font-medium">Today (baseline)</p><Status level={r.baseLevel}>{levelText[r.baseLevel]}</Status></div>
                <Stat label="Remaining each month" value={inr(r.base)} tone={r.baseLevel} badge={<TypeBadge t="Calculated" />} sub={`EMIs take ${pct(r.baseDti)} of income`} />
              </div>
              <div className="rounded border border-line bg-cloud/60 p-4">
                <div className="flex justify-between items-center gap-2"><p className="text-[13px] font-medium">Under stress</p><Status level={r.stressedLevel}>{levelText[r.stressedLevel]}</Status></div>
                <Stat label="Remaining each month" value={inr(r.stressed)} tone={r.stressedLevel} badge={<TypeBadge t="Estimated" />} sub={`EMIs take ${pct(r.stressedDti)} of reduced income`} />
              </div>
              <div className="sm:col-span-2 text-[13.5px] text-slate">
                {r.stressed < 0 ? <Notice tone="bad">Under this scenario you’d be short by <b className="text-bad">{inr(-r.stressed)}</b> every month. Consider a lower EMI, longer tenure, or building savings first.</Notice>
                  : <>With income down {s.incomeDrop}% and expenses up {s.expenseRise}%, you’d still keep <b className="text-ink">{inr(r.stressed)}</b> a month, {inr(r.base - r.stressed)} less than today.</>}
                {num(s.shock) > 0 && <p className="mt-2">One-time expense of {inr(num(s.shock))}: {Number.isFinite(r.monthsToAbsorb) ? <>covered by about <b className="text-ink">{Math.ceil(r.monthsToAbsorb)} month{Math.ceil(r.monthsToAbsorb) > 1 ? 's' : ''}</b> of your stressed remaining balance.</> : <b className="text-bad">can’t be absorbed from monthly balance under stress.</b>}</p>}
              </div>
            </section>
            <div className="grid lg:grid-cols-2 gap-6">
              <Card title="Baseline vs stressed">
                <PairBars label="Baseline versus stressed income, expenses, EMIs and remaining balance" a={{ label: 'Baseline', value: 0, color: '#B9DBE1' }} b={{ label: 'Stressed', value: 0, color: '#355982' }}
                  groups={[{ name: 'Income', a: num(s.income), b: r.sIncome }, { name: 'Expenses', a: num(s.expenses), b: r.sExp }, { name: 'EMIs', a: r.emis, b: r.emis }, { name: 'Remaining', a: r.base, b: r.stressed }]} />
              </Card>
              <Card title="Remaining balance as income falls">
                <LineChart label="Remaining monthly balance at income reductions from 0 to 50 percent" xLabel="Step" height={200} series={[{ name: 'Remaining balance', color: '#447F98', values: curve.map(v => Math.max(v, 0)) }]} />
                <p className="text-xs text-slate mt-2">Steps 1–11 = income reduction 0% to 50% (5% each), with expenses up {s.expenseRise}%. Values below ₹0 are shown at zero.</p>
              </Card>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="flex flex-wrap gap-2"><Button icon={Save} onClick={() => save({ tool: 'stress', title: `Stress test: income −${s.incomeDrop}%, expenses +${s.expenseRise}%`, inputs: s, summary: [['Baseline remaining', inr(r.base)], ['Stressed remaining', inr(r.stressed)], ['Stressed EMI share', pct(r.stressedDti)]] })}>Save to reports</Button> <AskButton prompt="Summarise this stress-test scenario." /></div>
            </div>
            <Assumptions items={['Remaining = income − expenses − existing EMIs − proposed EMI.', 'Stressed income = income × (1 − reduction); stressed expenses = expenses × (1 + increase). EMIs stay fixed.', 'Comfortable: ≥ 20% of income remains; Tight: 0–20%; Shortfall: below zero. These are Lendora reference bands, not lender criteria.', 'Results are estimates and do not guarantee loan approval or affordability.']} />
          </div>
        ) : (
          <Card><Empty icon={Activity} title={started ? 'Check your inputs' : 'Enter your monthly numbers'} desc={started ? 'Fix the highlighted fields to see your stress test results.' : 'Add income, expenses and the proposed EMI to see how your budget responds.'} action={!started && <Button onClick={() => setS(DEMO_STRESS)}>Try with demo data</Button>} /></Card>
        )}
      </div>
    </div>
  );
}
