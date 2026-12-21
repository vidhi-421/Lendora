'use client'
import { ArrowRight, FileSearch, Activity, ShieldCheck, Scale, GraduationCap, Wallet, History, Info } from 'lucide-react';
import { useApp, type Route } from '../lib/store';
import { Card, Glass, Button, Stat, Status, levelText, TypeBadge, Empty, Notice } from '../components/ui';
import { LineChart, Donut } from '../components/charts';
import { amortise, buffer, inr, num, pct, dtiLevel } from '../lib/finance';
import { DEMO_LOAN, DEMO_PROFILE } from '../lib/demo';

const TOOLS: { id: Route; label: string; icon: typeof Info; hint: string }[] = [
  { id: 'decoder', label: 'Decode a loan', icon: FileSearch, hint: 'True cost & schedule' },
  { id: 'stress', label: 'Run a stress test', icon: Activity, hint: 'Income & expense shocks' },
  { id: 'buffer', label: 'Check safety buffer', icon: ShieldCheck, hint: 'Monthly residual' },
  { id: 'compare', label: 'Compare offers', icon: Scale, hint: '2 to 4 offers' },
  { id: 'education', label: 'Plan education loan', icon: GraduationCap, hint: 'Moratorium strategies' },
];
const toolName: Record<string, string> = { decoder: 'Loan Cost Decoder', stress: 'Stress Test', buffer: 'Safety Buffer', compare: 'Compare Loans', education: 'Education Planner' };

export function Overview() {
  const { go, drafts, history, historyState, reloadHistory, settings, mode, account, openAssistant } = useApp();
  const userProfile = drafts.buffer as typeof DEMO_PROFILE | undefined;
  const userLoan = (drafts.decoder as { confirmed?: typeof DEMO_LOAN } | undefined)?.confirmed;
  const profile = userProfile && num(userProfile.income) > 0 ? userProfile : settings.demo ? DEMO_PROFILE : null;
  const loan = userLoan ?? (settings.demo ? DEMO_LOAN : null);
  const isDemoP = profile === DEMO_PROFILE, isDemoL = loan === DEMO_LOAN;
  const n = (s: string) => num(s) || 0;
  const b = profile && buffer({ income: n(profile.income), essential: n(profile.essential), discretionary: n(profile.discretionary), existingEmi: n(profile.existingEmi), proposedEmi: n(profile.proposedEmi), other: n(profile.other) });
  const sched = loan && amortise(n(loan.principal), n(loan.rate), n(loan.tenure));
  const h = new Date().getHours();
  const greet = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div>
      {mode === 'guest' && <div className="mb-4"><Notice tone="warn"><b className="text-ink">Guest mode.</b> Nothing is saved to an account; data stays in this browser tab. <a href="/sign-up" className="text-steel font-medium underline">Create an account</a> to keep reports.</Notice></div>}
      <Glass className="p-5 md:p-6 mb-6 relative overflow-hidden">
        <div className="relative grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-6 items-end">
          <div>
            <p className="text-[13px] text-slate">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
            <h1 className="font-display text-[30px] md:text-[42px] leading-[1.1] mt-1">{greet}{mode === 'account' && account ? `, ${account.name.split(' ')[0]}` : ''}.</h1>
            <p className="text-slate text-[15px] mt-2">Here’s your borrowing picture at a glance. Pick a tool below to go deeper.</p>
          </div>
          <div className="flex flex-wrap gap-2 lg:justify-end">
            {TOOLS.map(t => <button key={t.id} onClick={() => go(t.id)} className="bg-white/80 border border-line rounded pl-1.5 pr-3 py-1.5 text-[13px] font-medium inline-flex items-center gap-2 hover:border-teal hover:text-steel"><span className="w-6 h-6 rounded-sm bg-ice text-teal grid place-items-center"><t.icon className="w-3.5 h-3.5" /></span>{t.label}</button>)}
          </div>
        </div>
      </Glass>

      {b && profile ? (
        <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-6">
          <Glass className="p-6">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="font-semibold text-[17px] flex items-center gap-2">Monthly snapshot {isDemoP ? <TypeBadge t="Demo data" /> : <TypeBadge t="User-provided" />}</h2>
              <Button variant="ghost" size="sm" onClick={() => go('buffer')}>{isDemoP ? 'Enter your numbers' : 'Edit inputs'}</Button>
            </div>
            <div className="mt-5 grid grid-cols-2 md:grid-cols-4 gap-5">
              <Stat label="Monthly income" value={inr(n(profile.income))} />
              <Stat label="Expenses" value={inr(n(profile.essential) + n(profile.discretionary) + n(profile.other))} sub="Essential, lifestyle, other" />
              <Stat label="EMIs (existing + proposed)" value={inr(n(profile.existingEmi) + n(profile.proposedEmi))} />
              <Stat label="Estimated remaining" value={inr(b.residual)} tone={b.level} badge={<TypeBadge t="Calculated" />} />
            </div>
            <div className="mt-6 rounded-md bg-white/70 border border-white p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
              <div className="flex items-center gap-3 flex-wrap"><span className="text-[13px] font-medium">Safety indicator</span><Status level={b.level}>{levelText[b.level]}</Status><Status level={dtiLevel(b.dti)}>DTI {pct(b.dti)}</Status></div>
              <p className="text-xs text-slate sm:max-w-xs">Remaining = income − all expenses − EMIs. Comfortable when ≥ 20% of income remains; DTI = EMIs ÷ income.</p>
            </div>
          </Glass>
          <Card title="Where the money goes">
            <Donut label="Monthly outflow breakdown" center={inr(b.outflow)} sub="monthly outflow" parts={[
              { label: 'Essentials', value: n(profile.essential), color: '#355982' },
              { label: 'Lifestyle', value: n(profile.discretionary), color: '#447F98' },
              { label: 'EMIs', value: n(profile.existingEmi) + n(profile.proposedEmi), color: '#B9DBE1' },
              { label: 'Other', value: n(profile.other), color: '#DCE8EF' },
            ]} />
          </Card>
        </div>
      ) : (
        <Card><Empty icon={Wallet} title="No financial snapshot yet" desc="Add your monthly income and expenses in Safety Buffer, or turn on demo data in Settings." action={<><Button onClick={() => go('buffer')}>Add my numbers</Button><Button variant="secondary" onClick={() => go('settings')}>Settings</Button></>} /></Card>
      )}

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-6">
        <Card title={<span className="flex items-center gap-2">Loan repayment {loan && (isDemoL ? <TypeBadge t="Demo data" /> : <TypeBadge t="User-provided" />)}</span>} action={<Button variant="ghost" size="sm" onClick={() => go('decoder')}>Open decoder</Button>}>
          {sched && loan ? <>
            <div className="grid grid-cols-3 gap-4 mb-5">
              <Stat label="Loan amount" value={inr(n(loan.principal))} sub={`${loan.rate}% · ${loan.tenure} months`} />
              <Stat label="Monthly EMI" value={inr(sched.emi)} />
              <Stat label="Total interest" value={inr(sched.totalInterest)} />
            </div>
            <LineChart label="Outstanding balance and cumulative interest by month" series={[
              { name: 'Outstanding balance', color: '#355982', values: sched.rows.map(r => r.balance) },
              { name: 'Cumulative interest', color: '#447F98', dashed: true, values: sched.rows.reduce<number[]>((a, r) => [...a, (a.at(-1) ?? 0) + r.interest], []) },
            ]} />
          </> : <Empty icon={FileSearch} title="No loan analysed yet" desc="Decode a loan to see its repayment curve here." action={<Button onClick={() => go('decoder')}>Decode a loan</Button>} />}
        </Card>
        <Card title="Recent activity" action={history.length > 0 && <Button variant="ghost" size="sm" onClick={() => go('reports')}>View all</Button>}>
          {historyState === 'loading' ? <div className="space-y-2" aria-label="Loading">{[0, 1, 2].map(i => <div key={i} className="h-12 bg-cloud animate-pulse rounded" />)}</div>
          : historyState === 'error' ? <Notice tone="bad">Couldn’t load your saved calculations. <button className="underline font-medium" onClick={reloadHistory}>Retry</button></Notice>
          : history.length ? (
            <ul className="divide-y divide-line -my-2">
              {history.slice(0, 5).map(i => <li key={i.id}><button onClick={() => go('reports')} className="w-full text-left py-3 flex gap-3 items-start group">
                <span className="w-9 h-9 rounded bg-ice text-teal grid place-items-center shrink-0"><History className="w-4 h-4" /></span>
                <span className="flex-1 min-w-0 break-words"><span className="block text-sm font-medium truncate">{i.title}</span><span className="block text-xs text-slate">{toolName[i.tool]} · {new Date(i.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span></span>
                <ArrowRight className="w-4 h-4 text-slate mt-2 group-hover:text-teal" /></button></li>)}
            </ul>
          ) : <Empty icon={History} title="No saved calculations" desc="Results you save during this session will appear here." />}
        </Card>
      </div>
      {settings.assistantEnabled && <button onClick={() => openAssistant('Can I manage this EMI with my monthly income?')} className="mt-6 w-full text-left bg-white border border-line rounded-md px-5 py-4 flex items-center gap-4 hover:border-teal"><span className="w-9 h-9 rounded bg-ice text-steel grid place-items-center shrink-0"><History className="w-4 h-4" /></span><span className="flex-1"><span className="block font-medium text-sm">Ask the Lendora Financial Assistant</span><span className="block text-[12.5px] text-slate">Plain-language explanations of your results, using Lendora’s own calculations.</span></span><ArrowRight className="w-4 h-4 text-slate" /></button>}
      <p className="mt-4 text-xs text-slate flex items-start gap-2"><Info className="w-4 h-4 shrink-0" />Lendora does not connect to bank accounts. Figures come from what you enter{settings.demo ? ' or from labelled demo data' : ''}.</p>
    </div>
  );
}

