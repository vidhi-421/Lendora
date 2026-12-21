'use client'
import Link from 'next/link'
import { useState } from 'react'
import { ArrowRight, FileSearch, Activity, ShieldCheck, Scale, GraduationCap, Lock, Eye, Info, Menu, X, MessageSquareText } from 'lucide-react'
import { emi, inr } from '../lib/finance'

const FEATURES = [
  { href: 'decoder', title: 'True Loan Cost Decoder', icon: FileSearch, body: 'EMI, total interest, every fee and a month-by-month amortisation schedule.' },
  { href: 'stress', title: 'Loan Stress Test', icon: Activity, body: 'See how your monthly balance responds to lower income, higher costs or a one-time shock.' },
  { href: 'buffer', title: 'Financial Safety Buffer', icon: ShieldCheck, body: 'Monthly residual and debt-to-income, with every step of the calculation shown.' },
  { href: 'compare', title: 'Compare Loan Offers', icon: Scale, body: 'Two to four offers side by side on total cost, not just the headline rate.' },
  { href: 'education', title: 'InterestSaver Education Planner', icon: GraduationCap, body: 'What a moratorium really costs, and how paying interest early or prepaying changes it.' },
]

export function Landing({ signedIn }: { signedIn: boolean }) {
  const [menu, setMenu] = useState(false)
  const app = '/app'
  const tool = (t: string) => `/app/${t}`
  const e = emi(600000, 10.5, 60)
  const rows: [string, string][] = [['Principal', inr(600000)], ['Total interest', inr(e * 60 - 600000)], ['Fees (processing + other)', inr(7500)], ['Total repayment', inr(e * 60 + 7500)]]
  return (
    <div className="min-h-screen bg-cloud overflow-x-hidden">
      <nav className="sticky top-0 z-40 glass border-b" aria-label="Primary">
        <div className="max-w-7xl mx-auto flex items-center justify-between px-4 sm:px-6 h-16">
          <Link href="/" className="font-display text-[28px] leading-none">Lendora</Link>
          <div className="hidden md:flex items-center gap-7 text-sm text-slate">
            <a href="#features" className="hover:text-ink">Tools</a>
            <a href="#how" className="hover:text-ink">How it works</a>
            <a href="#trust" className="hover:text-ink">Privacy</a>
            {signedIn ? <Link href="/app" className="px-4 py-2 rounded bg-steel text-white font-medium hover:bg-ink">Open dashboard</Link>
              : <><Link href="/sign-in" className="text-ink font-medium hover:text-steel">Sign in</Link><Link href="/sign-up" className="px-4 py-2 rounded bg-steel text-white font-medium hover:bg-ink">Create account</Link></>}
          </div>
          <button className="md:hidden p-2" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}</button>
        </div>
        {menu && <div className="md:hidden border-t border-line bg-white px-4 py-3 flex flex-col text-sm gap-1">
          {[['#features', 'Tools'], ['#how', 'How it works'], ['#trust', 'Privacy']].map(([h, l]) => <a key={h} href={h} onClick={() => setMenu(false)} className="py-2">{l}</a>)}
          {signedIn ? <Link href="/app" className="mt-2 px-4 py-2 rounded bg-steel text-white text-center">Open dashboard</Link> : <><Link href="/sign-in" className="py-2 font-medium">Sign in</Link><Link href="/sign-up" className="mt-1 px-4 py-2 rounded bg-steel text-white text-center">Create account</Link></>}
        </div>}
      </nav>

      <header className="canvas border-b border-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 md:py-20 grid lg:grid-cols-[1.1fr_1fr] gap-10 items-center">
          <div>
            <p className="text-[11px] font-semibold tracking-[.22em] uppercase text-teal">Loan clarity for Indian borrowers</p>
            <h1 className="font-display text-[38px] sm:text-[50px] md:text-[58px] leading-[1.06] mt-4">Borrow with clarity.<br />Plan with confidence.</h1>
            <p className="mt-5 text-[15px] leading-relaxed text-slate max-w-lg">Lendora turns loan terms into plain numbers: what you’ll really repay, how your budget holds up when life changes, and which offer costs less overall. Every assumption is shown.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={app} className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-steel text-white text-sm font-medium hover:bg-ink">Explore Your Financial Plan <ArrowRight className="w-4 h-4" /></Link>
              <a href="#how" className="px-5 py-2.5 rounded border border-line bg-white text-sm font-medium hover:border-teal">See How It Works</a>
            </div>
            {!signedIn && <p className="mt-5 text-[13px] text-slate">Just exploring? <Link href="/demo" className="text-steel font-medium underline underline-offset-2">Try guest mode</Link>. Nothing is saved.</p>}
          </div>
          <div className="relative" aria-label="Sample loan breakdown">
            <div className="absolute inset-0 translate-x-4 translate-y-4 border border-white/80 bg-white/30 rounded-md hidden sm:block" aria-hidden />
            <div className="glass-strong relative rounded-md">
              <div className="flex items-center justify-between px-5 py-3 border-b border-white/80">
                <p className="text-[13px] font-semibold">Personal loan · 60 months · 10.5%</p>
                <span className="text-[10.5px] px-1.5 py-0.5 rounded-sm bg-warn/15 text-[#7a5212] font-medium">Sample figures</span>
              </div>
              <div className="px-5 py-5 grid grid-cols-2 gap-5 border-b border-white/80">
                <div><p className="text-xs text-slate">Monthly EMI</p><p className="text-[30px] font-semibold tabular-nums leading-tight">{inr(e)}</p></div>
                <div><p className="text-xs text-slate">After 20% income drop</p><p className="text-[22px] font-semibold tabular-nums leading-tight text-ok mt-1.5">{inr(13050)}</p><p className="text-[11px] text-slate">left per month · Tight</p></div>
              </div>
              <div className="px-5 pt-4"><div className="h-2 flex bg-white/60"><span className="bg-steel" style={{ width: '84%' }} /><span className="bg-teal" style={{ width: '14%' }} /><span className="bg-warn" style={{ width: '2%' }} /></div></div>
              <table className="w-full text-sm mt-2"><tbody>{rows.map(([k, v], i) => <tr key={k} className={i < rows.length - 1 ? 'border-b border-white/70' : ''}><td className="px-5 py-2.5 text-slate">{k}</td><td className={`px-5 py-2.5 text-right tabular-nums ${i === rows.length - 1 ? 'font-semibold' : ''}`}>{v}</td></tr>)}</tbody></table>
            </div>
          </div>
        </div>
      </header>

      <section id="features" className="bg-white border-b border-line scroll-mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 md:py-18">
          <div className="grid md:grid-cols-[1fr_1.3fr] gap-6 items-end mb-8">
            <h2 className="font-display text-[30px] md:text-[38px] leading-tight">Five tools. One honest picture of your loan.</h2>
            <p className="text-slate text-[15px]">Each tool explains what its numbers mean. Calculations use standard, deterministic formulas.</p>
          </div>
          <div className="border border-line rounded-md divide-y divide-line">
            {FEATURES.map((f, i) => (
              <Link key={f.href} href={tool(f.href)} className="grid grid-cols-[auto_1fr_auto] sm:grid-cols-[56px_260px_1fr_auto] items-center gap-4 px-5 py-4 hover:bg-cloud group">
                <span className="hidden sm:block text-[13px] text-slate tabular-nums">0{i + 1}</span>
                <span className="flex items-center gap-3 font-semibold text-[15px]"><f.icon className="w-5 h-5 text-teal shrink-0" />{f.title}</span>
                <span className="hidden sm:block text-[13.5px] text-slate">{f.body}</span>
                <ArrowRight className="w-4 h-4 text-slate group-hover:text-steel" />
              </Link>
            ))}
          </div>
          <div className="mt-6 border border-line rounded-md bg-cloud px-5 py-4 flex gap-3 items-start">
            <MessageSquareText className="w-5 h-5 text-teal shrink-0 mt-0.5" />
            <p className="text-[13.5px] text-slate"><b className="text-ink">Lendora Financial Assistant</b> explains your results in plain language. It quotes only figures from Lendora’s calculators and your saved reports. It doesn’t invent numbers or connect to banks.</p>
          </div>
        </div>
      </section>

      <section id="how" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 md:py-18 scroll-mt-16">
        <h2 className="font-display text-[30px] md:text-[38px] leading-tight">How it works</h2>
        <ol className="mt-8 grid md:grid-cols-3 border border-line rounded-md bg-white divide-y md:divide-y-0 md:divide-x divide-line">
          {[['Enter your terms', 'Type loan details or upload a document. Anything not entered by you is marked for review.'], ['Review & calculate', 'Confirm the details. Lendora calculates EMI, interest, fees and total repayment.'], ['Test, compare, save', 'Stress-test your budget, compare offers, plan education loans and save reports to your account.']].map(([t, d], i) => (
            <li key={t} className="p-6"><span className="font-display text-[30px] text-teal leading-none">0{i + 1}</span><h3 className="font-semibold mt-3">{t}</h3><p className="text-[13.5px] text-slate mt-1.5">{d}</p></li>
          ))}
        </ol>
      </section>

      <section id="trust" className="bg-ink text-white scroll-mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid md:grid-cols-3 gap-8">
          {([[Lock, 'Your data, your account', 'Reports are stored in your own account and visible only to you. Guest mode stores nothing on our servers.'], [Eye, 'Transparent numbers', 'Every result is labelled Calculated, User-provided or Estimated, with its assumptions.'], [Info, 'Responsible use', 'Lendora is an informational tool, not a lender or adviser. Results are estimates, not approval decisions.']] as const).map(([I, t, d]) => (
            <div key={t} className="border-t border-white/20 pt-5"><I className="w-5 h-5 text-mist" /><h3 className="font-semibold mt-3">{t}</h3><p className="text-[13.5px] text-white/75 mt-1.5">{d}</p></div>
          ))}
        </div>
      </section>

      <footer className="bg-white border-t border-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid sm:grid-cols-[1.2fr_1fr_1fr] gap-8 text-sm">
          <div><p className="font-display text-2xl">Lendora</p><p className="text-slate text-[13px] mt-2">Borrow with clarity. Plan with confidence.<br />Built by Team Finnova.</p></div>
          <div><p className="font-medium mb-2">Tools</p>{FEATURES.map(f => <Link key={f.href} href={tool(f.href)} className="block text-slate hover:text-steel py-1">{f.title}</Link>)}</div>
          <div><p className="font-medium mb-2">Account</p>
            {signedIn ? <><Link href="/app" className="block text-slate hover:text-steel py-1">Dashboard</Link><Link href="/app/reports" className="block text-slate hover:text-steel py-1">Reports</Link><Link href="/app/settings" className="block text-slate hover:text-steel py-1">Settings</Link></>
              : <><Link href="/sign-in" className="block text-slate hover:text-steel py-1">Sign in</Link><Link href="/sign-up" className="block text-slate hover:text-steel py-1">Create account</Link><Link href="/demo" className="block text-slate hover:text-steel py-1">Guest mode</Link></>}
          </div>
        </div>
        <p className="text-center text-[11.5px] text-slate pb-8 px-4">Estimates only. Actual lender terms, fees and policies vary. Not financial advice.</p>
      </footer>
    </div>
  )
}
