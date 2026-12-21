'use client'
import { AskButton } from '../components/AskButton';
import { useState } from 'react';
import { Upload, FileText, RotateCcw, Pencil, Printer, Download, Save, FileWarning, Calculator, ArrowLeft } from 'lucide-react';
import { useApp, useDraft } from '../lib/store';
import { Card, Button, PageHeader, NumberField, SelectField, TypeBadge, Notice, Stat, Assumptions, Table, Empty } from '../components/ui';
import { Donut, LineChart } from '../components/charts';
import { loanCost, validate, num, inr, downloadCsv } from '../lib/finance';
import { DEMO_LOAN } from '../lib/demo';

type Form = typeof DEMO_LOAN;
type D = { tab: 'manual' | 'upload'; step: 'input' | 'review' | 'result'; form: Form; source: 'manual' | 'demo'; ack: boolean; fileName?: string; confirmed?: Form };
const EMPTY: Form = { principal: '', rate: '', tenure: '', processingFee: '', otherFees: '', repayment: 'emi' };
const DEF: D = { tab: 'manual', step: 'input', form: EMPTY, source: 'manual', ack: false };

const errorsFor = (f: Form) => ({
  principal: validate(f.principal, { required: true, gt0: true, max: 1e9 }),
  rate: validate(f.rate, { required: true, min: 0, max: 100 }),
  tenure: validate(f.tenure, { required: true, integer: true, min: 1, max: 600 }),
  processingFee: validate(f.processingFee, { min: 0 }),
  otherFees: validate(f.otherFees, { min: 0 }),
});

export function Decoder() {
  const { save, toast } = useApp();
  const [d, setD] = useDraft<D>('decoder', DEF);
  const [touched, setTouched] = useState(false);
  const [fileErr, setFileErr] = useState('');
  const [view, setView] = useState<'yearly' | 'monthly'>('yearly');
  const up = (p: Partial<D>) => setD({ ...d, ...p });
  const setF = (k: keyof Form) => (v: string) => up({ form: { ...d.form, [k]: v } });
  const errs = errorsFor(d.form);
  const valid = Object.values(errs).every(e => !e);
  const show = (k: keyof typeof errs) => (touched ? errs[k] : undefined);
  const badge = d.source === 'demo' ? <TypeBadge t="Demo candidate" /> : undefined;

  const onFile = (f?: File) => {
    if (!f) return;
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(f.type)) { setFileErr('Unsupported file type. Please use PDF, JPG or PNG.'); return; }
    if (f.size > 10 * 1024 * 1024) { setFileErr('This file is larger than 10 MB.'); return; }
    setFileErr(''); up({ fileName: f.name });
  };
  const toReview = () => { setTouched(true); if (valid) up({ step: 'review' }); else toast('Please fix the highlighted fields.'); };
  const confirm = () => {
    setTouched(true);
    if (!valid || (d.source === 'demo' && !d.ack)) return;
    // Calculation is synchronous and deterministic; no artificial delay.
    up({ step: 'result', confirmed: d.form });
  };
  const reset = () => { setTouched(false); setFileErr(''); setD(DEF); };

  const c = d.confirmed;
  const res = c && loanCost({ principal: num(c.principal), rate: num(c.rate), tenure: num(c.tenure), processingFee: num(c.processingFee) || 0, otherFees: num(c.otherFees) || 0 });
  const yearly = res ? Array.from({ length: Math.ceil(res.rows.length / 12) }, (_, y) => {
    const s = res.rows.slice(y * 12, y * 12 + 12);
    return { label: `Year ${y + 1}`, payment: s.reduce((a, r) => a + r.payment, 0), principal: s.reduce((a, r) => a + r.principal, 0), interest: s.reduce((a, r) => a + r.interest, 0), balance: s.at(-1)!.balance };
  }) : [];
  const rows = view === 'yearly' ? yearly : (res?.rows ?? []).map(r => ({ label: `Month ${r.month}`, ...r }));

  const fields = (
    <div className="grid sm:grid-cols-2 gap-4">
      <NumberField id="principal" label="Principal amount" prefix="₹" value={d.form.principal} onChange={setF('principal')} error={show('principal')} hint="Amount sanctioned" badge={badge} />
      <NumberField id="rate" label="Annual interest rate" suffix="% p.a." value={d.form.rate} onChange={setF('rate')} error={show('rate')} hint="Nominal yearly rate" badge={badge} />
      <NumberField id="tenure" label="Tenure" suffix="months" value={d.form.tenure} onChange={setF('tenure')} error={show('tenure')} hint="e.g. 60 for 5 years" badge={badge} />
      <SelectField id="repayment" label="Repayment type" value={d.form.repayment} onChange={setF('repayment')} options={[['emi', 'Reducing-balance EMI (monthly)']]} hint="Other repayment types aren’t supported yet." />
      <NumberField id="processingFee" label="Processing fee (optional)" prefix="₹" value={d.form.processingFee} onChange={setF('processingFee')} error={show('processingFee')} hint="One-time, paid separately" badge={badge} />
      <NumberField id="otherFees" label="Other mandatory fees (optional)" prefix="₹" value={d.form.otherFees} onChange={setF('otherFees')} error={show('otherFees')} hint="Documentation, stamp duty, etc." badge={badge} />
    </div>
  );

  return (
    <div>
      <PageHeader eyebrow="Tool 1 of 5" title="True Loan Cost Decoder" desc="See the full cost behind a loan: monthly EMI, total interest, fees and total repayment, with a full amortisation schedule."
        actions={d.step !== 'input' || d.form !== EMPTY ? <Button variant="secondary" icon={RotateCcw} onClick={reset}>Reset</Button> : undefined} />

      <ol className="flex items-center gap-2 text-[12.5px] mb-6 no-print" aria-label="Progress">
        {(['input', 'review', 'result'] as const).map((s, i) => {
          const active = d.step === s, done = ['input', 'review', 'result'].indexOf(d.step) > i;
          return <li key={s} className="flex items-center gap-2">
            <span className={`w-6 h-6 rounded grid place-items-center text-[11px] font-semibold ${active ? 'grad-primary text-white' : done ? 'bg-ice text-steel' : 'bg-white border border-line text-slate'}`}>{i + 1}</span>
            <span className={active ? 'font-medium' : 'text-slate'}>{['Enter details', 'Review & confirm', 'Results'][i]}</span>
            {i < 2 && <span className="w-6 sm:w-10 h-px bg-line" />}
          </li>;
        })}
      </ol>

      {d.step === 'input' && (
        <div className="grid lg:grid-cols-[1.5fr_1fr] gap-6">
          <Card>
            <div role="tablist" className="inline-flex bg-cloud border border-line rounded p-1 mb-6">
              {(['manual', 'upload'] as const).map(k => <button key={k} role="tab" aria-selected={d.tab === k} onClick={() => up({ tab: k })} className={`px-4 sm:px-5 py-2 rounded text-[13px] font-medium ${d.tab === k ? 'bg-steel text-white' : 'text-slate'}`}>{k === 'manual' ? 'Manual Entry' : 'Upload Document'}</button>)}
            </div>
            {d.tab === 'manual' ? (
              <form noValidate onSubmit={e => { e.preventDefault(); up({ source: 'manual', ack: false }); toReview(); }}>
                {fields}
                <div className="mt-6 flex flex-wrap gap-3">
                  <Button type="submit">Continue to review</Button>
                  <Button variant="ghost" onClick={() => { setTouched(false); up({ form: DEMO_LOAN, source: 'manual' }); }}>Fill with demo values</Button>
                </div>
              </form>
            ) : (
              <div>
                <label onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }}
                  className={`block rounded-md border-2 border-dashed p-8 text-center cursor-pointer transition ${fileErr ? 'border-bad bg-bad/5' : 'border-line hover:border-teal hover:bg-cloud'}`}>
                  <span className="mx-auto w-12 h-12 rounded bg-ice text-teal grid place-items-center"><Upload className="w-5 h-5" /></span>
                  <span className="block mt-3 font-medium text-sm">Upload your loan document</span>
                  <span className="block text-xs text-slate mt-0.5">PDF, JPG or PNG, up to 10 MB</span>
                  <span className="inline-block mt-4 rounded bg-steel text-white text-[13px] px-5 py-2">Choose file</span>
                  <span className="block text-xs text-slate mt-2">or drag and drop here</span>
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="sr-only" onChange={e => onFile(e.target.files?.[0])} />
                </label>
                {fileErr && <p role="alert" className="mt-3 text-xs text-bad flex items-center gap-1.5"><FileWarning className="w-4 h-4" />{fileErr}</p>}
                {d.fileName && !fileErr && (
                  <div className="mt-4 space-y-3">
                    <div className="flex items-center gap-3 rounded border border-line px-4 py-3"><FileText className="w-5 h-5 text-teal" /><span className="text-sm font-medium truncate flex-1">{d.fileName}</span><span className="text-xs text-slate">Not analysed</span></div>
                    <Notice tone="warn"><b className="text-ink">Document extraction isn’t connected in this preview.</b> Nothing was read from your file. You can try the review flow with demo candidate values, or enter your terms manually.</Notice>
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => { setTouched(true); up({ form: DEMO_LOAN, source: 'demo', ack: false, step: 'review' }); }}>Use demo candidate values</Button>
                      <Button variant="secondary" onClick={() => up({ tab: 'manual' })}>Enter manually</Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </Card>
          <Card title="What you’ll get">
            <ul className="space-y-3 text-[13.5px]">
              {['Monthly EMI', 'Total interest over the tenure', 'All fees, shown separately from interest', 'Total repayment', 'Principal vs interest breakdown', 'Year-by-year and monthly schedule'].map(t => <li key={t} className="flex gap-2.5"><Calculator className="w-4 h-4 text-teal shrink-0 mt-0.5" />{t}</li>)}
            </ul>
            <p className="text-xs text-slate mt-5 border-t border-line pt-4">You’ll always review and confirm your details before anything is calculated.</p>
          </Card>
        </div>
      )}

      {d.step === 'review' && (
        <Card title="Review & confirm details" action={<Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => up({ step: 'input' })}>Back</Button>}>
          {d.source === 'demo' && <div className="mb-5"><Notice tone="warn">These are <b className="text-ink">demo candidate values</b>, not extracted from your document. Edit each one to match your loan papers.</Notice></div>}
          {fields}
          {d.source === 'demo' && (
            <label className="mt-5 flex items-start gap-3 text-[13.5px]">
              <input type="checkbox" checked={d.ack} onChange={e => up({ ack: e.target.checked })} className="mt-1 accent-steel w-4 h-4" />
              I have checked these values against my loan document and confirm they are correct.
            </label>
          )}
          {touched && d.source === 'demo' && !d.ack && <p className="text-xs text-bad mt-1 ml-7">Please confirm the values before calculating.</p>}
          <div className="mt-6 flex flex-wrap gap-3 items-center">
            <Button onClick={confirm} disabled={!valid || (d.source === 'demo' && !d.ack)}>Confirm details & calculate</Button>
            {!valid && <span className="text-xs text-bad">Fix the highlighted fields to continue.</span>}
          </div>
        </Card>
      )}

      {d.step === 'result' && res && c && (
        <div className="space-y-6">
          <div className="grad-panel rounded-md border border-line p-6 md:p-8">
            <div className="flex flex-wrap justify-between gap-4">
              <div>
                <p className="text-[13px] text-slate flex items-center gap-2">Monthly EMI <TypeBadge t="Calculated" /></p>
                <p className="text-[34px] md:text-[40px] font-semibold tabular-nums leading-tight">{inr(res.emi, 2)}</p>
                <p className="text-[13px] text-slate mt-1">{inr(num(c.principal))} at {c.rate}% for {c.tenure} months</p>
              </div>
              <div className="flex flex-wrap gap-2 no-print items-start">
                <Button variant="secondary" size="sm" icon={Pencil} onClick={() => up({ step: 'review' })}>Edit inputs</Button>
                <Button variant="secondary" size="sm" icon={Save} onClick={() => save({ tool: 'decoder', title: `Loan of ${inr(num(c.principal))} at ${c.rate}%`, inputs: d, summary: [['EMI', inr(res.emi)], ['Total interest', inr(res.totalInterest)], ['Fees', inr(res.fees)], ['Total repayment', inr(res.totalRepayment)]] })}>Save</Button>
                <Button variant="secondary" size="sm" icon={Download} onClick={() => downloadCsv('lendora-schedule.csv', [['Month', 'Payment', 'Principal', 'Interest', 'Balance'], ...res.rows.map(r => [r.month, r.payment.toFixed(2), r.principal.toFixed(2), r.interest.toFixed(2), r.balance.toFixed(2)])])}>CSV</Button>
                <Button variant="secondary" size="sm" icon={Printer} onClick={() => print()}>Print</Button>
                <AskButton prompt="Explain the total cost of my loan." label="Ask Lendora" />
              </div>
            </div>
            <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-5 border-t border-line pt-6">
              <Stat label="Principal" value={inr(num(c.principal))} badge={<TypeBadge t="User-provided" />} />
              <Stat label="Total interest" value={inr(res.totalInterest)} />
              <Stat label="Total fees" value={inr(res.fees)} sub="Processing + other" />
              <Stat label="Total repayment" value={inr(res.totalRepayment)} sub="EMIs × tenure + fees" />
            </div>
            <p className="text-[13px] text-slate mt-5">For every ₹1 borrowed you repay about <b className="text-ink">₹{(res.totalRepayment / num(c.principal)).toFixed(2)}</b>. Fees add {inr(res.fees)} on top of interest.</p>
          </div>
          <div className="grid lg:grid-cols-2 gap-6">
            <Card title="Repayment breakdown"><Donut label="Principal, interest and fees share of total repayment" center={inr(res.totalRepayment)} sub="total repayment" parts={[{ label: 'Principal', value: num(c.principal), color: '#355982' }, { label: 'Interest', value: res.totalInterest, color: '#447F98' }, { label: 'Fees', value: res.fees, color: '#C98A2A' }]} /></Card>
            <Card title="Principal vs interest over time">
              <LineChart label="Monthly principal and interest components" series={[{ name: 'Principal part', color: '#355982', values: res.rows.map(r => r.principal) }, { name: 'Interest part', color: '#447F98', values: res.rows.map(r => r.interest) }]} height={200} />
            </Card>
          </div>
          <Card title="Amortisation schedule" action={
            <div role="tablist" className="inline-flex bg-cloud border border-line rounded p-0.5 no-print">
              {(['yearly', 'monthly'] as const).map(k => <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`px-3 py-1 rounded text-xs font-medium ${view === k ? 'bg-steel text-white' : 'text-slate'}`}>{k === 'yearly' ? 'Yearly' : 'Monthly'}</button>)}
            </div>}>
            {rows.length ? <div className="max-h-[420px] overflow-auto"><Table caption="Amortisation schedule" head={['Period', 'Paid', 'Principal', 'Interest', 'Balance']} rows={rows.map(r => [r.label, inr(r.payment), inr(r.principal), inr(r.interest), inr(r.balance)])} /></div> : <Empty icon={Calculator} title="No schedule" desc="Calculate a loan to see its schedule." />}
          </Card>
          <Assumptions items={['Fixed annual rate for the full tenure, compounded monthly on the reducing balance.', 'EMI = P × r × (1+r)^n ÷ ((1+r)^n − 1); for 0% interest EMI = P ÷ n.', 'Fees are one-time, paid upfront, added to total repayment and not financed or charged interest.', 'Taxes (e.g. GST on fees), insurance and late-payment charges are not included.', 'Actual lender day-count and rounding rules may differ slightly.']} />
        </div>
      )}
    </div>
  );
}
