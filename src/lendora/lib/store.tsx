'use client'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { openLendoraChat, closeLendoraChat } from './botpress'

export type Route = 'overview' | 'decoder' | 'stress' | 'buffer' | 'compare' | 'education' | 'reports' | 'settings'
export const ROUTES: Route[] = ['overview', 'decoder', 'stress', 'buffer', 'compare', 'education', 'reports', 'settings']
export type HistoryItem = { id: string; tool: Route; title: string; createdAt: number; summary: [string, string][]; inputs: unknown }
export type Settings = { name: string; demo: boolean; assistantEnabled: boolean; saveAssistantHistory: boolean }
export type Account = { id: string | number; name: string; email: string; createdAt: string; preferences: { showDemoData: boolean; assistantEnabled: boolean; saveAssistantHistory: boolean } }
export type Mode = 'account' | 'guest'
type Load = 'loading' | 'ready' | 'error'

const draftKey = (m: Mode, id?: string | number) => m === "guest" ? "lendora-drafts-guest" : "lendora-drafts-account-" + id
const GUEST_KEY = 'lendora-guest-v2'
const read = <T,>(k: string, d: T): T => { try { const r = sessionStorage.getItem(k); return r ? { ...d, ...JSON.parse(r) } : d } catch { return d } }

type Ctx = {
  mode: Mode; account: Account | null; route: Route; go: (r: Route) => void; base: string
  drafts: Partial<Record<Route, unknown>>; setDraft: (r: Route, v: unknown) => void
  history: HistoryItem[]; historyState: Load; reloadHistory: () => void
  save: (i: Omit<HistoryItem, 'id' | 'createdAt'>) => Promise<boolean>
  remove: (id: string) => Promise<boolean>; open: (i: HistoryItem) => void
  settings: Settings; setSettings: (s: Partial<Settings>) => Promise<boolean>
  clearDrafts: () => void; signOut: () => Promise<void>
  toast: (m: string, tone?: 'ok' | 'bad') => void
  assistant: { open: boolean; prompt?: string }; openAssistant: (prompt?: string) => void; closeAssistant: () => void
}
const C = createContext<Ctx>(null!)
export const useApp = () => useContext(C)

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) }, credentials: 'include' })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(j.error ?? 'Request failed'), { status: r.status, fields: j.fields })
  return j as T
}
export { api }

export function AppProvider({ children, mode, account: initialAccount, route }: { children: ReactNode; mode: Mode; account: Account | null; route: Route }) {
  const router = useRouter()
  const base = mode === 'account' ? '/app' : '/demo'
  useEffect(()=>{
    if (!initialAccount) return
    const onExit=(e:StorageEvent)=>{
      if(e.key!=='lendora-session-ended' || e.newValue!==String(initialAccount.id))return
      window.dispatchEvent(new Event('lendora-signout'))
      sessionStorage.removeItem(draftKey('account', initialAccount.id))
      sessionStorage.removeItem('lendora-autopilot-v3-account-'+initialAccount.id+'-'+initialAccount.createdAt)
      location.replace('/sign-in')
    }
    window.addEventListener('storage',onExit)
    return ()=>window.removeEventListener('storage',onExit)
  },[initialAccount])
  const [account, setAccount] = useState(initialAccount)
  const [drafts, setDrafts] = useState<Partial<Record<Route, unknown>>>(() => read(draftKey(mode, initialAccount?.id), {}))
  const [guest, setGuest] = useState(() => read(GUEST_KEY, { history: [] as HistoryItem[], settings: { name: '', demo: true, assistantEnabled: true, saveAssistantHistory: false } as Settings }))
  const [history, setHistory] = useState<HistoryItem[]>(mode === 'guest' ? guest.history : [])
  const [historyState, setHistoryState] = useState<Load>(mode === 'guest' ? 'ready' : 'loading')
  const [msg, setMsg] = useState<{ t: string; tone: 'ok' | 'bad' } | null>(null)
  const [assistant, setAssistant] = useState<{ open: boolean; prompt?: string }>({ open: false })

  useEffect(() => { try { sessionStorage.setItem(draftKey(mode, initialAccount?.id), JSON.stringify(drafts)) } catch {} }, [drafts, mode, initialAccount?.id])
  useEffect(() => { if (mode === 'guest') try { sessionStorage.setItem(GUEST_KEY, JSON.stringify({ ...guest, history })) } catch {} }, [guest, history, mode])
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 3200); return () => clearTimeout(t) }, [msg])

  const reloadHistory = useCallback(() => {
    if (mode !== 'account') return
    setHistoryState('loading')
    api<HistoryItem[]>('/app-api/calculations').then(h => { setHistory(h); setHistoryState('ready') }).catch(() => setHistoryState('error'))
  }, [mode])
  useEffect(() => { reloadHistory() }, [reloadHistory])

  const toast = (t: string, tone: 'ok' | 'bad' = 'ok') => setMsg({ t, tone })
  const go = (r: Route) => { router.push(r === 'overview' ? base : `${base}/${r}`); window.scrollTo(0, 0) }
  const settings: Settings = mode === 'account' && account
    ? { name: account.name, demo: account.preferences.showDemoData, assistantEnabled: account.preferences.assistantEnabled, saveAssistantHistory: account.preferences.saveAssistantHistory }
    : guest.settings

  const ctx: Ctx = {
    mode, account, route, go, base, drafts, history, historyState, reloadHistory, toast, settings, assistant,
    setDraft: (r, v) => setDrafts(d => ({ ...d, [r]: v })),
    save: async i => {
      if (mode === 'guest') { setHistory(h => [{ ...i, id: crypto.randomUUID(), createdAt: Date.now() }, ...h]); toast('Saved to Reports in this browser tab (guest mode).'); return true }
      try { const d = await api<HistoryItem>('/app-api/calculations', { method: 'POST', body: JSON.stringify(i) }); setHistory(h => [d, ...h]); toast('Saved to your account.'); return true }
      catch (e) { toast((e as Error).message || 'Couldn’t save. Please try again.', 'bad'); return false }
    },
    remove: async id => {
      if (mode === 'guest') { setHistory(h => h.filter(x => x.id !== id)); return true }
      try { await api(`/app-api/calculations/${encodeURIComponent(id)}`, { method: 'DELETE' }); setHistory(h => h.filter(x => String(x.id) !== String(id))); return true }
      catch (e) { toast((e as Error).message || 'Couldn’t delete. Please try again.', 'bad'); return false }
    },
    open: i => {
      // Autopilot reports reopen in the Autopilot panel (recomputed deterministically from the saved confirmed inputs).
      const ap = (i.inputs as { autopilot?: { state?: unknown } } | null)?.autopilot
      if (ap?.state) { window.dispatchEvent(new CustomEvent('lendora:autopilot-restore', { detail: { ...ap, savedAt: i.createdAt } })); return }
      setDrafts(d => ({ ...d, [i.tool]: i.inputs })); go(i.tool)
    },
    setSettings: async p => {
      if (mode === 'guest') {
        // Lets the server enforce the guest's Assistant OFF choice on direct API calls too.
        if (p.assistantEnabled !== undefined) document.cookie = `lendora-assistant=${p.assistantEnabled ? 'on' : 'off'}; path=/; SameSite=None; Secure; Partitioned`
        setGuest(g => ({ ...g, settings: { ...g.settings, ...p } })); return true
      }
      const body: Record<string, unknown> = {}
      if (p.name !== undefined) body.name = p.name
      const prefs: Record<string, boolean> = {}
      if (p.demo !== undefined) prefs.showDemoData = p.demo
      if (p.assistantEnabled !== undefined) prefs.assistantEnabled = p.assistantEnabled
      if (p.saveAssistantHistory !== undefined) prefs.saveAssistantHistory = p.saveAssistantHistory
      if (Object.keys(prefs).length) body.preferences = prefs
      try { const a = await api<Account>('/app-api/account', { method: 'PATCH', body: JSON.stringify(body) }); setAccount(a); return true }
      catch (e) { toast((e as Error).message || 'Couldn’t update settings.', 'bad'); return false }
    },
    clearDrafts: () => { window.dispatchEvent(new Event("lendora-reset-agent")); setDrafts({}); if (mode === 'guest') setHistory([]); toast(mode === 'guest' ? 'Guest data cleared.' : 'Unsaved tool inputs cleared.') },
    signOut: async () => { try { await api('/app-api/auth/logout', { method: 'POST' }) } finally { window.dispatchEvent(new Event('lendora-signout')); try { sessionStorage.removeItem('lendora-autopilot-v3-account-'+initialAccount?.id+'-'+initialAccount?.createdAt);sessionStorage.removeItem(draftKey('account', initialAccount?.id)); sessionStorage.removeItem('lendora-autopilot-v2-account-' + initialAccount?.id) } catch {} try { localStorage.setItem('lendora-session-ended',String(initialAccount?.id));localStorage.removeItem('lendora-session-ended') } catch {} location.replace('/sign-in') } },
    openAssistant: prompt => { if (!settings.assistantEnabled) return; setAssistant({ open: true, prompt }); openLendoraChat() },
    closeAssistant: () => { setAssistant({ open: false }); closeLendoraChat() },
  }
  return (
    <C.Provider value={ctx}>
      {children}
      <div aria-live="polite" className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[70] no-print">
        {msg && <div className={`bg-white border shadow-lg rounded px-4 py-2.5 text-sm font-medium ${msg.tone === 'bad' ? 'border-bad/40 text-bad' : 'border-line text-ink'}`}>{msg.t}</div>}
      </div>
    </C.Provider>
  )
}

/** Per-screen working state that survives navigation within this tab. */
export function useDraft<T>(r: Route, def: T): [T, (v: T) => void] {
  const { drafts, setDraft } = useApp()
  const v = (drafts[r] as T) ?? def
  return [v, (x: T) => setDraft(r, x)]
}
