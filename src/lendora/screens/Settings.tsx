'use client'
import { useEffect, useState } from 'react'
import { Trash2, LogOut, Eye, EyeOff } from 'lucide-react'
import { useApp, api } from '../lib/store'
import { Card, Button, PageHeader, TextField, Modal, Notice } from '../components/ui'

function Toggle({ id, label, desc, checked, onChange, disabled }: { id: string; label: string; desc: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label htmlFor={id} className="flex items-start justify-between gap-4 py-3 border-b border-line last:border-0 cursor-pointer">
      <span><span className="block text-sm font-medium">{label}</span><span className="block text-[13px] text-slate mt-0.5">{desc}</span></span>
      <span className="relative shrink-0 mt-1">
        <input id={id} type="checkbox" role="switch" disabled={disabled} className="peer sr-only" checked={checked} onChange={e => onChange(e.target.checked)} />
        <span className="block w-10 h-5 rounded-sm bg-line peer-checked:bg-steel transition peer-focus-visible:ring-2 peer-focus-visible:ring-teal peer-disabled:opacity-50" />
        <span className="absolute top-0.5 left-0.5 w-4 h-4 rounded-sm bg-white shadow transition peer-checked:translate-x-5" />
      </span>
    </label>
  )
}

function PasswordInput({ id, label, value, onChange, error, auto }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; auto: string }) {
  const [show, setShow] = useState(false)
  return (
    <div>
      <label htmlFor={id} className="text-[13px] font-medium">{label}</label>
      <div className={`mt-1.5 flex items-center border rounded bg-white ${error ? 'border-bad' : 'border-line focus-within:border-teal'}`}>
        <input id={id} type={show ? 'text' : 'password'} autoComplete={auto} value={value} onChange={e => onChange(e.target.value)} aria-invalid={!!error} className="flex-1 px-3 py-2 text-sm outline-none bg-transparent" />
        <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} className="px-3 text-slate">{show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
      </div>
      {error && <p className="mt-1 text-xs text-bad">{error}</p>}
    </div>
  )
}

export function Settings() {
  const { mode, account, settings, setSettings, clearDrafts, signOut, history, toast } = useApp()
  const [name, setName] = useState(account?.name ?? settings.name)
  const [savingName, setSavingName] = useState(false)
  const [pw, setPw] = useState({ current: '', next: '' }); const [pwErr, setPwErr] = useState<Record<string, string>>({}); const [pwBusy, setPwBusy] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [del, setDel] = useState(false); const [delPw, setDelPw] = useState(''); const [delErr, setDelErr] = useState(''); const [delBusy, setDelBusy] = useState(false)
  const nameErr = !name.trim() && mode === 'account' ? 'Enter your name.' : name.length > 80 ? 'Keep it under 80 characters.' : undefined

  const changePw = async () => {
    setPwBusy(true); setPwErr({})
    try { await api('/app-api/account/password', { method: 'POST', body: JSON.stringify(pw) }); setPw({ current: '', next: '' }); toast('Password updated.') }
    catch (e) { setPwErr((e as { fields?: Record<string, string> }).fields ?? { next: (e as Error).message }) }
    finally { setPwBusy(false) }
  }
  const deleteAccount = async () => {
    setDelBusy(true); setDelErr('')
    try { await api('/app-api/account', { method: 'DELETE', body: JSON.stringify({ password: delPw }) }); location.assign('/') }
    catch (e) { setDelErr((e as Error).message); setDelBusy(false) }
  }

  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" desc={mode === 'account' ? 'Manage your profile, security, preferences and saved data.' : 'You’re using Lendora as a guest. Create an account to save reports and preferences.'} />
      <div className="space-y-5">
        <Card title="Profile">
          {mode === 'account' && account ? (
            <form className="grid sm:grid-cols-[1fr_auto] gap-3 items-end" onSubmit={async e => { e.preventDefault(); if (nameErr) return; setSavingName(true); if (await setSettings({ name: name.trim() })) toast('Profile updated.'); setSavingName(false) }}>
              <TextField id="name" label="Full name" value={name} onChange={setName} error={nameErr} />
              <Button type="submit" disabled={!!nameErr || savingName || name.trim() === account.name} className={nameErr ? 'mb-5' : ''}>{savingName ? 'Saving…' : 'Save'}</Button>
              <p className="text-[13px] text-slate sm:col-span-2">Email: <b className="text-ink font-medium">{account.email}</b> · Member since {new Date(account.createdAt).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</p>
            </form>
          ) : <div className="flex flex-wrap gap-2 items-center"><p className="text-sm text-slate flex-1">No account. Nothing about you is stored on our servers.</p><a href="/sign-up" className="px-4 py-2 rounded bg-steel text-white text-sm font-medium hover:bg-ink">Create account</a><a href="/sign-in" className="px-4 py-2 rounded border border-line text-sm font-medium">Sign in</a></div>}
        </Card>

        <IntegrationStatus />

        {mode === 'account' && (
          <Card title="Security">
            <form className="grid sm:grid-cols-2 gap-4" onSubmit={e => { e.preventDefault(); changePw() }}>
              <PasswordInput id="cur" label="Current password" auto="current-password" value={pw.current} onChange={v => setPw({ ...pw, current: v })} error={pwErr.current} />
              <PasswordInput id="new" label="New password" auto="new-password" value={pw.next} onChange={v => setPw({ ...pw, next: v })} error={pwErr.next} />
              <p className="text-xs text-slate sm:col-span-2">At least 8 characters with a letter and a number. Passwords are hashed by the server and never stored in plain text.</p>
              <div><Button type="submit" disabled={pwBusy || !pw.current || !pw.next}>{pwBusy ? 'Updating…' : 'Update password'}</Button></div>
            </form>
          </Card>
        )}

        <Card title="Preferences">
          <Toggle id="demo" label="Show demo data on Overview" desc="When you haven’t entered your own numbers, Overview shows sample figures labelled “Demo data”." checked={settings.demo} onChange={v => setSettings({ demo: v })} />
          <Toggle id="ai" label="Lendora Financial Assistant" desc="Show the “Ask Lendora” assistant across the app." checked={settings.assistantEnabled} onChange={v => setSettings({ assistantEnabled: v })} />
          {mode === 'account' && <Toggle id="aih" label="Save assistant conversations" desc="Keep chat history in your account. When off, new messages aren’t stored." checked={settings.saveAssistantHistory} onChange={v => setSettings({ saveAssistantHistory: v })} />}
          <p className="text-xs text-slate mt-3">{mode === 'account' ? 'Preferences are saved to your account.' : 'Guest preferences last only for this browser tab.'}</p>
        </Card>

        <Card title="Data & reports">
          <Notice>{mode === 'account'
            ? <>You have <b className="text-ink">{history.length}</b> saved report{history.length === 1 ? '' : 's'} stored in your Lendora account. In-progress tool inputs are kept only in this browser tab until you save them.</>
            : <>Guest data ({history.length} report{history.length === 1 ? '' : 's'}) is kept in this tab’s session storage only. There is no cloud copy.</>}</Notice>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setConfirmClear(true)}>{mode === 'account' ? 'Clear unsaved tool inputs' : 'Clear guest data'}</Button>
          </div>
        </Card>

        {mode === 'account' && (
          <Card title="Account">
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={LogOut} onClick={() => signOut()}>Sign out</Button>
              <Button variant="danger" icon={Trash2} onClick={() => setDel(true)}>Delete account</Button>
            </div>
            <p className="text-xs text-slate mt-3">Deleting your account permanently removes your profile, saved reports and assistant history.</p>
          </Card>
        )}
      </div>

      <Modal open={confirmClear} onClose={() => setConfirmClear(false)} title={mode === 'account' ? 'Clear unsaved inputs?' : 'Clear guest data?'} footer={<><Button variant="secondary" onClick={() => setConfirmClear(false)}>Cancel</Button><Button variant="danger" onClick={() => { clearDrafts(); setConfirmClear(false) }}>Clear</Button></>}>
        {mode === 'account' ? 'All tool inputs in this tab will be reset. Saved reports in your account are not affected.' : 'All tool inputs and guest reports in this tab will be removed.'}
      </Modal>
      <Modal open={del} onClose={() => { setDel(false); setDelPw(''); setDelErr('') }} title="Delete your account?" footer={<><Button variant="secondary" onClick={() => setDel(false)}>Cancel</Button><Button variant="danger" icon={Trash2} disabled={!delPw || delBusy} onClick={deleteAccount}>{delBusy ? 'Deleting…' : 'Delete permanently'}</Button></>}>
        <p className="mb-4">This permanently deletes your account, {history.length} saved report{history.length === 1 ? '' : 's'} and assistant history. This can’t be undone.</p>
        <PasswordInput id="delpw" label="Confirm with your password" auto="current-password" value={delPw} onChange={setDelPw} error={delErr} />
      </Modal>
    </div>
  )
}

type Status = { gnani: { configured: boolean; message: string }; admin: boolean; models?: { stt: string; llm: string; tts: string; baseUrl: string; languages: string[] }; agentTools?: { mode: string; tools: string[] }; telephony?: string; database?: string; engine?: string; limits?: { perUserDaily: number; globalDaily: number }; usage?: { service: string; today: number; lastError: { at: string; code: string } | null }[]; setup?: string[] }
/** Integration status. Details are returned by the server only to Payload admins; no secrets are ever exposed. */
function IntegrationStatus() {
  const [s, setS] = useState<Status | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => { api<Status>('/app-api/autopilot/status').then(setS).catch(() => setErr(true)) }, [])
  const row = (k: string, v: string) => <div key={k} className="flex justify-between gap-4 py-1.5 border-b border-line/60 last:border-0 text-[13px]"><span className="text-slate">{k}</span><span className="text-right font-medium">{v}</span></div>
  return (
    <Card title="AI Autopilot integrations">
      {err ? <Notice tone="warn">Integration status is unavailable right now.</Notice> : !s ? <p className="text-sm text-slate">Checking…</p> : <>
        {row('Gnani AI (voice & language)', s.gnani.message)}
        {row('Financial calculation engine', s.engine ?? 'Runs locally (deterministic)')}
        {s.admin && s.models && <>
          {row('Speech-to-text', `Gnani Prisma · ${s.models.stt}`)}{row('Language model', `Gnani Evon · ${s.models.llm}`)}{row('Text-to-speech', `Gnani Timbre · ${s.models.tts}`)}
          {row('Agent tool calling', s.agentTools?.mode ?? '')}{row('Registered tools', String(s.agentTools?.tools.length ?? 0))}
          {row('Database', s.database ?? '')}{row('Outbound calls', s.telephony ?? '')}
          {row('Usage limits', `${s.limits?.perUserDaily} per user / ${s.limits?.globalDaily} total per service per day`)}
          {s.usage?.map(u => row(`Usage today: ${u.service.toUpperCase()}`, `${u.today}${u.lastError ? ` · last error ${u.lastError.code}` : ''}`))}
        </>}
        {s.setup && s.setup.length > 0 && <div className="mt-3"><Notice tone="warn"><b>Configuration steps</b><ol className="list-decimal ml-5 mt-1 space-y-0.5">{s.setup.map(x => <li key={x}>{x}</li>)}</ol></Notice></div>}
        {!s.admin && <p className="mt-2 text-[12px] text-slate">Detailed status is visible to Lendora administrators signed in to the admin panel.</p>}
      </>}
    </Card>
  )
}
