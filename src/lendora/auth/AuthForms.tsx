'use client'
import { useState, type ReactNode, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Eye, EyeOff, Loader2, CircleCheck, TriangleAlert } from 'lucide-react'

type Errs = Record<string, string | undefined>
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

async function post(url: string, data: unknown) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(data) })
  const j = await r.json().catch(() => ({}))
  return { ok: r.ok, status: r.status, error: j.error as string | undefined, fields: (j.fields ?? {}) as Errs }
}

export function AuthFrame({ title, sub, children, foot }: { title: string; sub: string; children: ReactNode; foot?: ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-[1fr_1.1fr] bg-cloud">
      <aside className="hidden lg:flex canvas border-r border-line flex-col justify-between p-10">
        <Link href="/" className="font-display text-[30px]">Lendora</Link>
        <div className="glass rounded-md p-7 max-w-md">
          <p className="font-display text-[34px] leading-[1.1]">Borrow with clarity.<br />Plan with confidence.</p>
          <ul className="mt-6 space-y-2.5 text-[13.5px] text-slate">
            {['Save loan calculations and reports to your account', 'Compare offers and stress-test your budget', 'Plain-language help from the Lendora Financial Assistant'].map(t => <li key={t} className="flex gap-2"><CircleCheck className="w-4 h-4 text-teal shrink-0 mt-0.5" />{t}</li>)}
          </ul>
        </div>
        <p className="text-xs text-slate">Informational tool. Not a lender or financial adviser.</p>
      </aside>
      <main className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[400px]">
          <Link href="/" className="lg:hidden font-display text-[28px] block mb-8">Lendora</Link>
          <h1 className="font-display text-[30px] leading-tight">{title}</h1>
          <p className="text-[14px] text-slate mt-1.5 mb-7">{sub}</p>
          <div className="bg-white border border-line rounded-md p-6">{children}</div>
          {foot && <div className="mt-5 text-[13.5px] text-slate text-center">{foot}</div>}
        </div>
      </main>
    </div>
  )
}

function Input({ id, label, type = 'text', value, onChange, error, auto, right }: { id: string; label: string; type?: string; value: string; onChange: (v: string) => void; error?: string; auto?: string; right?: ReactNode }) {
  const [show, setShow] = useState(false)
  const isPw = type === 'password'
  return (
    <div>
      <div className="flex justify-between items-baseline"><label htmlFor={id} className="text-[13px] font-medium">{label}</label>{right}</div>
      <div className={`mt-1.5 flex items-center border rounded bg-white ${error ? 'border-bad' : 'border-line focus-within:border-teal focus-within:ring-2 focus-within:ring-teal/15'}`}>
        <input id={id} type={isPw && !show ? 'password' : isPw ? 'text' : type} autoComplete={auto} value={value} onChange={e => onChange(e.target.value)} aria-invalid={!!error} aria-describedby={error ? `${id}-e` : undefined} className="flex-1 min-w-0 px-3 py-2.5 text-sm outline-none bg-transparent" />
        {isPw && <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} className="px-3 text-slate hover:text-ink">{show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>}
      </div>
      {error && <p id={`${id}-e`} className="mt-1 text-xs text-bad">{error}</p>}
    </div>
  )
}
function Banner({ tone, children }: { tone: 'bad' | 'ok' | 'warn'; children: ReactNode }) {
  const c = tone === 'bad' ? 'border-bad/30 bg-bad/5 text-bad' : tone === 'ok' ? 'border-ok/30 bg-ok/5 text-ok' : 'border-warn/40 bg-warn/5 text-[#7a5212]'
  return <div role="alert" className={`mb-5 border rounded px-3 py-2.5 text-[13px] flex gap-2 ${c}`}>{tone === 'ok' ? <CircleCheck className="w-4 h-4 shrink-0 mt-0.5" /> : <TriangleAlert className="w-4 h-4 shrink-0 mt-0.5" />}<span>{children}</span></div>
}
function Submit({ busy, children }: { busy: boolean; children: ReactNode }) {
  return <button type="submit" disabled={busy} className="w-full py-2.5 rounded bg-steel text-white text-sm font-medium hover:bg-ink disabled:opacity-60 inline-flex justify-center items-center gap-2">{busy && <Loader2 className="w-4 h-4 animate-spin" />}{children}</button>
}
const pwProblem = (p: string) => p.length < 8 ? 'Use at least 8 characters.' : !/[A-Za-z]/.test(p) || !/\d/.test(p) ? 'Include at least one letter and one number.' : undefined

export function SignInForm({ next }: { next: string }) {
  const router = useRouter()
  const [f, setF] = useState({ email: '', password: '' }); const [e, setE] = useState<Errs>({}); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const submit = async (ev: FormEvent) => {
    ev.preventDefault(); setErr('')
    const v: Errs = { email: EMAIL.test(f.email.trim()) ? undefined : 'Enter a valid email address.', password: f.password ? undefined : 'Enter your password.' }
    setE(v); if (v.email || v.password) return
    setBusy(true)
    const r = await post('/app-api/auth/login', f)
    if (r.ok) { router.replace(next); router.refresh(); return }
    setBusy(false); setErr(r.error ?? 'Sign-in failed. Please try again.'); setE(r.fields)
  }
  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      {err && <Banner tone="bad">{err}</Banner>}
      <Input id="email" label="Email" type="email" auto="email" value={f.email} onChange={v => setF({ ...f, email: v })} error={e.email} />
      <Input id="password" label="Password" type="password" auto="current-password" value={f.password} onChange={v => setF({ ...f, password: v })} error={e.password} right={<Link href="/forgot-password" className="text-[12.5px] text-steel hover:underline">Forgot password?</Link>} />
      <Submit busy={busy}>{busy ? 'Signing in…' : 'Sign in'}</Submit>
    </form>
  )
}

export function SignUpForm() {
  const router = useRouter()
  const [f, setF] = useState({ name: '', email: '', password: '', terms: false }); const [e, setE] = useState<Errs>({}); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const submit = async (ev: FormEvent) => {
    ev.preventDefault(); setErr('')
    const v: Errs = { name: f.name.trim() ? undefined : 'Enter your name.', email: EMAIL.test(f.email.trim()) ? undefined : 'Enter a valid email address.', password: pwProblem(f.password), terms: f.terms ? undefined : 'Please accept the terms to continue.' }
    setE(v); if (Object.values(v).some(Boolean)) return
    setBusy(true)
    const r = await post('/app-api/auth/signup', f)
    if (r.ok) { router.replace('/app'); router.refresh(); return }
    setBusy(false); setErr(r.error ?? 'Sign-up failed. Please try again.'); setE(r.fields)
  }
  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      {err && <Banner tone="bad">{err}</Banner>}
      <Input id="name" label="Full name" auto="name" value={f.name} onChange={v => setF({ ...f, name: v })} error={e.name} />
      <Input id="email" label="Email" type="email" auto="email" value={f.email} onChange={v => setF({ ...f, email: v })} error={e.email} />
      <div>
        <Input id="password" label="Password" type="password" auto="new-password" value={f.password} onChange={v => setF({ ...f, password: v })} error={e.password} />
        {!e.password && <p className="mt-1 text-xs text-slate">At least 8 characters, including a letter and a number.</p>}
      </div>
      <div>
        <label className="flex gap-2.5 items-start text-[13px] text-slate">
          <input type="checkbox" checked={f.terms} onChange={ev => setF({ ...f, terms: ev.target.checked })} className="mt-0.5 w-4 h-4 accent-[#355982]" aria-invalid={!!e.terms} />
          <span>I understand Lendora provides estimates and educational information, not loan approval or financial advice, and I agree to my data being stored in my Lendora account.</span>
        </label>
        {e.terms && <p className="mt-1 text-xs text-bad ml-6">{e.terms}</p>}
      </div>
      <Submit busy={busy}>{busy ? 'Creating account…' : 'Create account'}</Submit>
    </form>
  )
}

export function ForgotForm({ configured }: { configured: boolean }) {
  const [email, setEmail] = useState(''); const [e, setE] = useState(''); const [err, setErr] = useState(''); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false)
  if (!configured) return <><Banner tone="warn">Password reset by email isn’t set up on this site yet, so no reset email can be sent.</Banner><p className="text-[13px] text-slate">If you’re signed in, you can change your password in <Link href="/app/settings" className="text-steel underline">Settings → Security</Link>.</p></>
  if (done) return <Banner tone="ok">If an account exists for {email}, we’ve sent a reset link. It expires in 1 hour.</Banner>
  return (
    <form noValidate className="space-y-4" onSubmit={async ev => {
      ev.preventDefault(); setErr('')
      if (!EMAIL.test(email.trim())) { setE('Enter a valid email address.'); return }
      setE(''); setBusy(true)
      const r = await post('/app-api/auth/forgot', { email }); setBusy(false)
      if (r.ok) setDone(true); else setErr(r.error ?? 'Something went wrong. Please try again.')
    }}>
      {err && <Banner tone="bad">{err}</Banner>}
      <Input id="email" label="Email" type="email" auto="email" value={email} onChange={setEmail} error={e} />
      <Submit busy={busy}>{busy ? 'Sending…' : 'Send reset link'}</Submit>
    </form>
  )
}

export function ResetForm({ token }: { token: string }) {
  const router = useRouter()
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [e, setE] = useState<Errs>({}); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  if (!token) return <><Banner tone="bad">This reset link is missing its token.</Banner><Link href="/forgot-password" className="text-sm text-steel underline">Request a new link</Link></>
  return (
    <form noValidate className="space-y-4" onSubmit={async ev => {
      ev.preventDefault(); setErr('')
      const v: Errs = { pw: pwProblem(pw), pw2: pw === pw2 ? undefined : 'Passwords don’t match.' }
      setE(v); if (v.pw || v.pw2) return
      setBusy(true)
      const r = await post('/app-api/auth/reset', { token, password: pw })
      if (r.ok) { router.replace('/app'); router.refresh(); return }
      setBusy(false); setErr(r.error ?? 'Couldn’t reset your password.')
    }}>
      {err && <Banner tone="bad">{err} <Link href="/forgot-password" className="underline">Request a new link</Link></Banner>}
      <Input id="pw" label="New password" type="password" auto="new-password" value={pw} onChange={setPw} error={e.pw} />
      <Input id="pw2" label="Confirm new password" type="password" auto="new-password" value={pw2} onChange={setPw2} error={e.pw2} />
      <Submit busy={busy}>{busy ? 'Saving…' : 'Set new password'}</Submit>
    </form>
  )
}
