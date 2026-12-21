'use client'
import { AskButton } from '../components/AskButton';
import { RotateCcw, Save, Database, ShieldCheck, Info } from 'lucide-react';
import { useApp, useDraft } from '../lib/store';
import { Card, Glass, Button, PageHeader, NumberField, Stat, Status, levelText, Assumptions, Notice, TypeBadge, Empty, Table } from '../components/ui';
import { StackBars } from '../components/charts';
import { buffer, validate, num, inr, pct, dtiLevel } from '../lib/finance';
import { DEMO_PROFILE } from '../lib/demo';

type B = typeof DEMO_PROFILE;
const EMPTY: B = { income: '', essential: '', discretionary: '', existingEmi: '', proposedEmi: '', other: '' };

export function Buffer() {
  const { save } = useApp();
  const [f, setF] = useDraft<B>('buffer', EMPTY);
  const set = (k: keyof B) => (v: string) => setF({ ...f, [k]: v });
  const errs = {
    income: validate(f.income, { required: true, gt0: true }), essential: validate(f.essential, { required: true, min: 0 }),
    discretionary: validate(f.discretionary, { min: 0 }), existingEmi: validate(f.existingEmi, { min: 0 }), proposedEmi: validate(f.proposedEmi, { min: 0 }), other: validate(f.other, { min: 0 }),
  };
  const started = Object.values(f).some(v => v !== '');
  const valid = Object.values(errs).every(e => !e);
  const v = (s: string) => num(s) || 0;
  const r = valid ? buffer({ income: v(f.income), essential: v(f.essential), discretionary: v(f.discretionary), existingEmi: v(f.existingEmi), proposedEmi: v(f.proposedEmi), other: v(f.other) }) : null;

  return (
    <div>
      <PageHeader eyebrow="Tool 3 of 5" title="Financial Safety Buffer" desc="A monthly snapshot of what’s left after essentials, lifestyle spending and loan repayments, with every step shown."
        actions={<><Button variant="secondary" icon={Database} onClick={() => setF(DEMO_PROFILE)}>Load demo data</Button><Button variant="secondary" icon={RotateCcw} onClick={() => setF(EMPTY)}>Reset</Button></>} />
      <div className="grid xl:grid-cols-[400px_1fr] gap-6 items-start">
        <Card title="Monthly inputs">
          <div className="grid sm:grid-cols-2 xl:grid-cols-1 gap-4">
            <NumberField id="b-inc" label="Monthly take-home income" prefix="₹" value={f.income} onChange={set('income')} error={started ? errs.income : undefined} />
            <NumberField id="b-ess" label="Essential expenses" prefix="₹" value={f.essential} onChange={set('essential')} error={started ? errs.essential : undefined} hint="Rent, groceries, utilities, transport" />
            <NumberField id="b-dis" label="Discretionary expenses (optional)" prefix="₹" value={f.discretionary} onChange={set('discretionary')} error={errs.discretionary} hint="Dining, shopping, subscriptions" />
            <NumberField id="b-eemi" label="Existing EMIs (optional)" prefix="₹" value={f.existingEmi} onChange={set('existingEmi')} error={errs.existingEmi} />
            <NumberField id="b-pemi" label="Proposed EMI (optional)" prefix="₹" value={f.proposedEmi} onChange={set('proposedEmi')} error={errs.proposedEmi} />
            <NumberField id="b-oth" label="Other recurring commitments (optional)" prefix="₹" value={f.other} onChange={set('other')} error={errs.other} hint="Insurance, SIPs, family support" />
          </div>
        </Card>
        {r ? (
          <div className="space-y-6 min-w-0">
            <section className="bg-white border border-line rounded-md p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[13px] font-medium">Monthly residual</p>
                <div className="flex gap-2 flex-wrap"><Status level={r.level}>{levelText[r.level]}</Status><Status level={dtiLevel(r.dti)}>DTI {pct(r.dti)}</Status></div>
              </div>
              <p className={`text-[38px] md:text-[44px] font-semibold tabular-nums leading-tight mt-1 ${r.level === 'bad' ? 'text-bad' : r.level === 'warn' ? 'text-[#9a6619]' : 'text-ok'}`}>{inr(r.residual)}</p>
              <p className="text-[13px] text-slate">left after all monthly outflows of {inr(r.outflow)} <TypeBadge t="Calculated" /></p>
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded border border-line bg-cloud/60 p-4"><Stat label="Debt-to-income" value={pct(r.dti)} tone={dtiLevel(r.dti)} sub="All EMIs ÷ income" /></div>
                <div className="rounded border border-line bg-cloud/60 p-4"><Stat label="Essentials share" value={pct(r.essentialRatio)} sub="Essentials ÷ income" /></div>
                <div className="rounded border border-line bg-cloud/60 p-4"><Stat label="Residual share" value={pct(r.residualRatio)} tone={r.level} sub="Residual ÷ income" /></div>
              </div>
            </section>
            <Notice><span className="flex gap-2"><Info className="w-4 h-4 shrink-0 mt-0.5 text-teal" /><span><b className="text-ink">Residual income is not the same as savings.</b> It’s what your stated monthly income would leave after stated outflows. It doesn’t reflect money actually in your bank account or an emergency fund.</span></span></Notice>
            <div className="grid lg:grid-cols-2 gap-6">
              <Card title="How it’s calculated">
                <Table caption="Residual calculation steps" head={['Step', 'Amount']} rows={[
                  ['Monthly income', inr(v(f.income))], ['− Essential expenses', inr(-v(f.essential))], ['− Discretionary expenses', inr(-v(f.discretionary))],
                  ['− Existing EMIs', inr(-v(f.existingEmi))], ['− Proposed EMI', inr(-v(f.proposedEmi))], ['− Other commitments', inr(-v(f.other))],
                  [<b key="r">= Monthly residual</b>, <b key="v" className={r.residual < 0 ? 'text-bad' : ''}>{inr(r.residual)}</b>],
                ]} />
              </Card>
              <Card title="Income allocation">
                <StackBars label="Income split into essentials, discretionary, EMIs, other and residual" rows={[{ name: 'Monthly income', segs: [
                  { label: 'Essentials', value: v(f.essential), color: '#355982' }, { label: 'Discretionary', value: v(f.discretionary), color: '#447F98' },
                  { label: 'EMIs', value: v(f.existingEmi) + v(f.proposedEmi), color: '#B9DBE1' }, { label: 'Other', value: v(f.other), color: '#DCE8EF' },
                  { label: 'Residual', value: Math.max(r.residual, 0), color: '#2F8F6B' }] }]} />
                <p className="text-[13px] text-slate mt-5">{r.residual < 0 ? `Outflows exceed income by ${inr(-r.residual)}. Adding a new EMI would deepen the gap.` : `About ${pct(r.residualRatio, 0)} of income remains after commitments.`}</p>
              </Card>
            </div>
            <div className="flex flex-wrap gap-2"><Button icon={Save} onClick={() => save({ tool: 'buffer', title: `Safety buffer: ${inr(r.residual)} residual`, inputs: f, summary: [['Residual', inr(r.residual)], ['DTI', pct(r.dti)], ['Status', levelText[r.level]]] })}>Save to reports</Button> <AskButton prompt="Explain my Safety Buffer calculation." /></div>
            <Assumptions items={['Debt-to-income (DTI) = (existing + proposed EMIs) ÷ monthly income × 100. Lenders may define DTI differently (e.g. gross income).', 'DTI bands: ≤ 35% comfortable, 35–50% caution, > 50% high. Residual bands: ≥ 20% of income comfortable, 0–20% tight, < 0 shortfall.', 'All values are monthly and as entered by you; nothing is pulled from bank accounts.']} />
          </div>
        ) : (
          <Card><Empty icon={ShieldCheck} title={started ? 'Check your inputs' : 'Start with your income'} desc={started ? 'Fix the highlighted fields to see your buffer.' : 'Enter monthly income and essential expenses to calculate your residual.'} action={!started && <Button onClick={() => setF(DEMO_PROFILE)}>Try with demo data</Button>} /></Card>
        )}
      </div>
    </div>
  );
}
