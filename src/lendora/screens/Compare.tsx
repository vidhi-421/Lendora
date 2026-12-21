'use client'
import { AskButton } from '../components/AskButton';
import { useState } from 'react';
import { Plus, Trash2, RotateCcw, Save, Database, Download, Printer, Scale, Info } from 'lucide-react';
import { useApp, useDraft } from '../lib/store';
import { Card, Button, PageHeader, NumberField, TextField, SelectField, Notice, Empty, Table, Assumptions, Modal, TypeBadge } from '../components/ui';
import { StackBars } from '../components/charts';
import { loanCost, validate, num, inr, downloadCsv } from '../lib/finance';
import { DEMO_OFFERS } from '../lib/demo';

type Offer = (typeof DEMO_OFFERS)[number];
const blank = (i: number): Offer => ({ id: crypto.randomUUID(), name: `Offer ${String.fromCharCode(65 + i)}`, principal: '', rate: '', tenure: '', processingFee: '', otherFees: '', rateType: 'fixed' });
const errsOf = (o: Offer) => ({
  name: o.name.trim() ? undefined : 'Give this offer a name.',
  principal: validate(o.principal, { required: true, gt0: true }), rate: validate(o.rate, { required: true, min: 0, max: 100 }),
  tenure: validate(o.tenure, { required: true, integer: true, min: 1, max: 600 }), processingFee: validate(o.processingFee, { min: 0 }), otherFees: validate(o.otherFees, { min: 0 }),
});

export function Compare() {
  const { save } = useApp();
  const [offers, setOffers] = useDraft<Offer[]>('compare', [blank(0), blank(1)]);
  const [del, setDel] = useState<string | null>(null);
  const upd = (id: string, k: keyof Offer) => (v: string) => setOffers(offers.map(o => (o.id === id ? { ...o, [k]: v } : o)));
  const started = (o: Offer) => [o.principal, o.rate, o.tenure].some(x => x !== '');
  const results = offers.map(o => {
    const e = errsOf(o); const ok = Object.values(e).every(x => !x);
    return { o, e, ok, r: ok ? loanCost({ principal: num(o.principal), rate: num(o.rate), tenure: num(o.tenure), processingFee: num(o.processingFee) || 0, otherFees: num(o.otherFees) || 0 }) : null };
  });
  const done = results.filter(x => x.r) as (typeof results[number] & { r: NonNullable<typeof results[number]['r']> })[];
  const comparable = done.length >= 2 && done.every(x => num(x.o.principal) === num(done[0].o.principal) && num(x.o.tenure) === num(done[0].o.tenure));
  const lowest = comparable ? done.reduce((a, b) => (b.r.totalRepayment < a.r.totalRepayment ? b : a)) : null;
  const csv = () => downloadCsv('lendora-comparison.csv', [['Offer', 'Principal', 'Rate %', 'Rate type', 'Tenure (months)', 'EMI', 'Total interest', 'Total fees', 'Total repayment'], ...done.map(x => [x.o.name, x.o.principal, x.o.rate, x.o.rateType, x.o.tenure, x.r.emi.toFixed(2), x.r.totalInterest.toFixed(2), x.r.fees.toFixed(2), x.r.totalRepayment.toFixed(2)])]);

  return (
    <div>
      <PageHeader eyebrow="Tool 4 of 5" title="Compare Loan Offers" desc="Enter 2 to 4 offers you’ve received. Lendora compares their total cost, including fees, not just the headline rate."
        actions={<><Button variant="secondary" icon={Database} onClick={() => setOffers(DEMO_OFFERS.map(o => ({ ...o, id: crypto.randomUUID() })))}>Load demo offers</Button><Button variant="secondary" icon={RotateCcw} onClick={() => setOffers([blank(0), blank(1)])}>Reset</Button></>} />

      <div className="grid md:grid-cols-2 2xl:grid-cols-4 gap-4 no-print">
        {results.map(({ o, e }, i) => (
          <Card key={o.id} className={lowest?.o.id === o.id ? 'ring-2 ring-teal/40' : ''}>
            <div className="flex items-center justify-between mb-4"><span className="text-xs font-medium text-slate">Offer {i + 1}</span>
              <button aria-label={`Remove ${o.name}`} disabled={offers.length <= 2} onClick={() => setDel(o.id)} className="p-1.5 rounded-lg text-slate hover:text-bad hover:bg-bad/5 disabled:opacity-30 disabled:hover:bg-transparent"><Trash2 className="w-4 h-4" /></button></div>
            <div className="space-y-3.5">
              <TextField id={`n-${o.id}`} label="Lender / offer name" value={o.name} onChange={upd(o.id, 'name')} error={e.name} />
              <NumberField id={`p-${o.id}`} label="Principal" prefix="₹" value={o.principal} onChange={upd(o.id, 'principal')} error={started(o) ? e.principal : undefined} />
              <div className="grid grid-cols-2 gap-3">
                <NumberField id={`r-${o.id}`} label="Rate" suffix="%" value={o.rate} onChange={upd(o.id, 'rate')} error={started(o) ? e.rate : undefined} />
                <NumberField id={`t-${o.id}`} label="Tenure" suffix="mo" value={o.tenure} onChange={upd(o.id, 'tenure')} error={started(o) ? e.tenure : undefined} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <NumberField id={`f-${o.id}`} label="Processing fee" prefix="₹" value={o.processingFee} onChange={upd(o.id, 'processingFee')} error={e.processingFee} />
                <NumberField id={`o-${o.id}`} label="Other charges" prefix="₹" value={o.otherFees} onChange={upd(o.id, 'otherFees')} error={e.otherFees} />
              </div>
              <SelectField id={`rt-${o.id}`} label="Rate type" value={o.rateType} onChange={upd(o.id, 'rateType')} options={[['fixed', 'Fixed'], ['floating', 'Floating (assumed constant)']]} />
            </div>
          </Card>
        ))}
        {offers.length < 4 && (
          <button onClick={() => setOffers([...offers, blank(offers.length)])} className="rounded-md border-2 border-dashed border-line hover:border-teal hover:bg-white/60 grid place-items-center p-8 text-slate hover:text-teal transition min-h-[200px]">
            <span className="text-center"><Plus className="w-6 h-6 mx-auto" /><span className="block mt-2 text-sm font-medium">Add offer</span><span className="block text-xs">{4 - offers.length} more allowed</span></span>
          </button>
        )}
      </div>

      <div className="mt-8 space-y-6">
        {done.length >= 2 ? <>
          {!comparable && <Notice tone="warn"><b className="text-ink">These offers aren’t directly comparable.</b> Principal or tenure differs between offers, so no lowest-cost option is highlighted. Match principal and tenure for a fair comparison.</Notice>}
          {lowest && <div className="bg-ice/50 border border-mist rounded-md p-4 flex gap-3 items-start"><Info className="w-5 h-5 text-teal shrink-0 mt-0.5" /><p className="text-[13.5px]"><b>{lowest.o.name}</b> has the lowest total repayment ({inr(lowest.r.totalRepayment)}) among the {done.length} complete offers, assuming the same principal of {inr(num(lowest.o.principal))}, {lowest.o.tenure} months, rates held constant, and fees paid upfront. This is not a recommendation; check prepayment terms, insurance and lender service too.</p></div>}
          <Card title="Side-by-side comparison" action={<div className="flex gap-2 no-print"><Button size="sm" variant="secondary" icon={Download} onClick={csv}>CSV</Button><Button size="sm" variant="secondary" icon={Printer} onClick={() => print()}>Print</Button></div>}>
            <Table caption="Loan offer comparison" head={['Offer', 'Monthly EMI', 'Total interest', 'Total fees', 'Total repayment', lowest ? 'vs lowest' : 'Rate']}
              rows={done.map(x => [
                <span key="n" className="font-medium">{x.o.name}<span className="block text-xs text-slate font-normal">{x.o.rate}% {x.o.rateType} · {x.o.tenure} mo</span></span>,
                inr(x.r.emi), inr(x.r.totalInterest), inr(x.r.fees), <b key="t">{inr(x.r.totalRepayment)}</b>,
                lowest ? (x === lowest ? <span key="l" className="text-ok font-medium">Lowest</span> : <span key="d" className="text-bad">+{inr(x.r.totalRepayment - lowest.r.totalRepayment)}</span>) : `${x.o.rate}%`,
              ])} />
            {done.length < offers.length && <p className="text-xs text-slate mt-3">{offers.length - done.length} incomplete offer(s) excluded until all required fields are filled.</p>}
          </Card>
          <Card title="Total cost composition">
            <StackBars label="Principal, interest and fees by offer" rows={done.map(x => ({ name: x.o.name, segs: [{ label: 'Principal', value: num(x.o.principal), color: '#355982' }, { label: 'Interest', value: x.r.totalInterest, color: '#447F98' }, { label: 'Fees', value: x.r.fees, color: '#C98A2A' }] }))} />
          </Card>
          <div className="flex flex-wrap gap-2"><Button icon={Save} onClick={() => save({ tool: 'compare', title: `Comparison of ${done.length} offers`, inputs: offers, summary: done.map(x => [x.o.name, inr(x.r.totalRepayment)] as [string, string]) })}>Save to reports</Button> <AskButton prompt="Compare these loan offers." /></div>
          <Assumptions items={['EMI uses the standard reducing-balance formula at the stated annual rate, compounded monthly.', 'Floating rates are assumed constant for the full tenure; actual payments will change if rates move.', 'Total fees = processing fee + other charges, paid upfront and not financed.', 'Total repayment = EMI × tenure + total fees. GST, insurance and prepayment penalties are excluded.', <>Every figure is <TypeBadge t="Calculated" /> from values you entered.</>]} />
        </> : <Card><Empty icon={Scale} title="Complete at least two offers" desc="Fill in principal, rate and tenure for two or more offers to see the comparison." /></Card>}
      </div>

      <Modal open={!!del} onClose={() => setDel(null)} title="Remove this offer?" footer={<><Button variant="secondary" onClick={() => setDel(null)}>Cancel</Button><Button variant="danger" icon={Trash2} onClick={() => { setOffers(offers.filter(o => o.id !== del)); setDel(null); }}>Remove</Button></>}>
        The offer and its details will be removed from this comparison.
      </Modal>
    </div>
  );
}
