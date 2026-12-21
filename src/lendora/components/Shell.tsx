'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { LayoutDashboard, FileSearch, Activity, ShieldCheck, Scale, GraduationCap, FolderClock, Settings, Menu, X, MessageSquareText, LogOut, UserRound, ChevronDown, Mic, Sparkles } from 'lucide-react'
import { useApp, type Route } from '../lib/store'
import { BotpressWebchat } from './BotpressWebchat'
import { ReminderBanner } from './Planning'
import { Autopilot, type RestorePayload } from './Autopilot'
import { closeLendoraChat } from '../lib/botpress'

export const NAV: { id: Route; label: string; icon: typeof Menu }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'decoder', label: 'Loan Cost Decoder', icon: FileSearch },
  { id: 'stress', label: 'Stress Test', icon: Activity },
  { id: 'buffer', label: 'Safety Buffer', icon: ShieldCheck },
  { id: 'compare', label: 'Compare Loans', icon: Scale },
  { id: 'education', label: 'Education Loan Planner', icon: GraduationCap },
  { id: 'reports', label: 'Reports / History', icon: FolderClock },
  { id: 'settings', label: 'Settings', icon: Settings },
]

function AccountMenu() {
  const { mode, account, signOut, go } = useApp()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { const f = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }; addEventListener('mousedown', f); return () => removeEventListener('mousedown', f) }, [])
  if (mode === 'guest') return (
    <div className="flex items-center gap-2">
      <span className="hidden sm:inline text-[12px] px-2 py-1 rounded-sm bg-warn/12 text-[#7a5212] font-medium">Guest mode</span>
      <Link href="/sign-up" className="text-[13px] font-medium px-3 py-1.5 rounded bg-steel text-white hover:bg-ink">Create account</Link>
    </div>
  )
  const initials = (account?.name ?? '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" className="flex items-center gap-2 pl-1 pr-2 py-1 rounded hover:bg-white/70 border border-transparent hover:border-line">
        <span className="w-8 h-8 rounded bg-steel text-white text-[12px] font-semibold grid place-items-center">{initials}</span>
        <span className="hidden md:block text-left leading-tight"><span className="block text-[13px] font-medium max-w-[160px] truncate">{account?.name}</span><span className="block text-[11px] text-slate max-w-[160px] truncate">{account?.email}</span></span>
        <ChevronDown className="w-4 h-4 text-slate" />
      </button>
      {open && <div role="menu" className="absolute right-0 mt-1 w-56 bg-white border border-line rounded-md shadow-lg py-1 z-50">
        <button role="menuitem" onClick={() => { setOpen(false); go('settings') }} className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-cloud"><UserRound className="w-4 h-4" />Account settings</button>
        <button role="menuitem" onClick={() => signOut()} className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-cloud text-bad"><LogOut className="w-4 h-4" />Sign out</button>
      </div>}
    </div>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  const { route, go, history, openAssistant, settings, mode, account } = useApp()
  const [open, setOpen] = useState(false)
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [restore, setRestore] = useState<RestorePayload | null>(null)
  useEffect(() => {
    const f = (e: Event) => { closeLendoraChat(); setRestore((e as CustomEvent<RestorePayload>).detail); setVoiceOpen(true) }
    addEventListener('lendora:autopilot-restore', f); return () => removeEventListener('lendora:autopilot-restore', f)
  }, [])
  const current = NAV.find(n => n.id === route)
  // Respect the Settings toggle, and keep the Botpress launcher out of the way while the voice panel is open.
  useEffect(() => {
    const el = document.documentElement
    if (!settings.assistantEnabled) { closeLendoraChat(); setVoiceOpen(false); setRestore(null) }
    if (settings.assistantEnabled && !voiceOpen) delete el.dataset.bpHidden
    else el.dataset.bpHidden = ''
    return () => { delete el.dataset.bpHidden }
  }, [settings.assistantEnabled, voiceOpen])
  const links = (
    <nav aria-label="Main">
      {NAV.map((n, i) => (
        <div key={n.id}>
          {i === 1 && <p className="px-4 pt-4 pb-1 text-[10.5px] font-semibold tracking-[.14em] uppercase text-slate/80">Tools</p>}
          {i === 6 && <p className="px-4 pt-4 pb-1 text-[10.5px] font-semibold tracking-[.14em] uppercase text-slate/80">Workspace</p>}
          <button onClick={() => { go(n.id); setOpen(false) }} aria-current={route === n.id ? 'page' : undefined}
            className={`w-full flex items-center gap-3 px-4 py-2 text-[13.5px] text-left border-l-[3px] transition ${route === n.id ? 'border-steel bg-ice/60 text-steel font-medium' : 'border-transparent text-slate hover:bg-cloud hover:text-ink'}`}>
            <n.icon className="w-[17px] h-[17px] shrink-0" aria-hidden />{n.label}
            {n.id === 'reports' && history.length > 0 && <span className="ml-auto text-[11px] rounded-sm bg-white border border-line text-steel px-1.5">{history.length}</span>}
          </button>
        </div>
      ))}
    </nav>
  )
  return (
    <div className="app-bg min-h-screen">
      <div className="md:flex">
        <aside className="hidden md:flex flex-col w-60 shrink-0 sticky top-0 h-screen bg-white border-r border-line no-print">
          <Link href="/" className="font-display text-[28px] px-4 h-16 flex items-center border-b border-line">Lendora</Link>
          <div className="flex-1 overflow-y-auto py-2">{links}</div>
          <div className="border-t border-line p-4 text-[11.5px] text-slate leading-relaxed">
            {mode === 'account' ? 'Signed in. Saved reports and preferences are stored in your Lendora account.' : 'Guest mode. Data stays in this browser tab only and is cleared when it closes.'}
          </div>
        </aside>
        <div className="flex-1 min-w-0">
          <header className="sticky top-0 z-40 glass h-16 flex items-center gap-3 px-4 sm:px-6 border-b no-print">
            <button className="md:hidden p-2 -ml-2" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}</button>
            <Link href="/" className="md:hidden font-display text-xl">Lendora</Link>
            <p className="hidden md:block text-[13px] text-slate">Lendora <span className="mx-1.5">/</span><span className="text-ink font-medium">{current?.label}</span></p>
            <span className="flex-1" />
            {settings.assistantEnabled && <button onClick={() => openAssistant()} className="flex items-center gap-2 px-3 py-1.5 rounded border border-line bg-white text-[13px] font-medium text-steel hover:border-teal"><MessageSquareText className="w-4 h-4" /><span className="hidden sm:inline">Ask Lendora</span></button>}
            {settings.assistantEnabled && <button onClick={() => { closeLendoraChat(); setVoiceOpen(true) }} aria-label="Open Lendora AI Autopilot" className="flex items-center gap-2 px-3 py-1.5 rounded bg-steel text-white text-[13px] font-medium hover:bg-ink"><Sparkles className="w-4 h-4" /><span className="hidden sm:inline">AI Autopilot</span></button>}
            <AccountMenu />
          </header>
          {open && <div className="md:hidden fixed inset-x-0 top-16 z-40 bg-white border-b border-line shadow-lg py-2 no-print">{links}</div>}
          <main className="px-4 sm:px-6 lg:px-8 py-6 max-w-[1280px]">{mode==='account' && settings.assistantEnabled && <ReminderBanner/>}{children}</main>
          {settings.assistantEnabled && <BotpressWebchat />}
          {settings.assistantEnabled && <Autopilot key={account ? account.id+'-'+account.createdAt : 'guest'} open={voiceOpen} onClose={() => setVoiceOpen(false)} restore={restore} onRestored={() => setRestore(null)} />}
          {settings.assistantEnabled && !voiceOpen && <button onClick={() => { closeLendoraChat(); setVoiceOpen(true) }} aria-label="Speak to Lendora AI Autopilot" title="Just Speak. Lendora Handles the Rest."
            className="fixed z-40 bottom-24 right-5 h-12 w-12 grid place-items-center rounded-md bg-steel text-white shadow-lg hover:bg-ink border border-ink/20 no-print"><Mic className="w-5 h-5" /></button>}
        </div>
      </div>
    </div>
  )
}
