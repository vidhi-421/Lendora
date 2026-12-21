'use client'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { X, Mic, Square, Send, Volume2, VolumeX, RotateCcw, Lock, Unlock, Check, Loader2, CircleDot, CircleSlash, CircleAlert, Download, Save, FileSearch, FileText, Copy, Ban, Plus, Trash2, Play, PlugZap } from 'lucide-react'
import { useApp, api } from '../lib/store'
import { startRecording, toBase64, SILENT_WAV, type Recorder } from '../lib/recorder'
import { Schedule, Sources } from './Planning'
import { sanitizeState, parseMessage, initialState, LANGS, FIELD_KEYS, fieldLabel, type AgentState, type Lang, type Step, type FieldKey, type PipelineResult } from '../lib/agent'
import { LOCK_ENFORCEMENT, EXPENSE_LOCKS, LOAN_TYPES, LOCK_LABELS, SCENARIO_LABELS, STRUCTURE_LABEL, DOC_LABEL, TERM_LABEL, reportToText, inr, type LockId, type ScenarioId, type DocKind, type TermKey, type Discrepancy } from '../lib/engine'

type Msg = { id: string; role: 'user' | 'assistant' | 'system'; text: string; lang: Lang; result?: PipelineResult; awaiting?: 'info' | 'confirm' | null; note?: string; error?: boolean }
type Turn = { state: AgentState; steps: Step[]; reply: string; awaiting: 'info' | 'confirm' | null; result?: PipelineResult; ai: { used: string[]; note?: string } }
type Tab = 'chat' | 'documents' | 'report'
export type RestorePayload = { state: AgentState; savedAt?: number }
type SR = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; abort: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }

const rid = () => crypto.randomUUID()
const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ')


function Tag({ t }: { t: string }) {
  const tone = t === 'Confirmed difference' ? 'bg-bad/10 text-bad' : t === 'Assumed' || t === 'Unverified' || t === 'Needs clarification' || t === 'Partially funded' ? 'bg-warn/12 text-[#7a5212]' : t === 'Hypothetical' ? 'bg-mist/50 text-ink' : t === 'Calculated' ? 'bg-ice text-steel' : 'bg-cloud text-slate border border-line'
  return <span className={cx('text-[10.5px] font-medium px-1.5 py-0.5 rounded-sm whitespace-nowrap', tone)}>{t}</span>
}
const Box = ({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) => (
  <section className="border border-line rounded-md bg-white">
    <header className="flex items-center gap-2 px-3 py-2 border-b border-line"><h4 className="text-[12.5px] font-semibold text-ink flex-1">{title}</h4>{right}</header>
    <div className="p-3 text-[12.5px]">{children}</div>
  </section>
)
const KV = ({ k, v, tag }: { k: string; v: string; tag?: string }) => <div className="flex items-baseline justify-between gap-3 py-1 border-b border-line/60 last:border-0"><span className="text-slate">{k}</span><span className="flex items-center gap-1.5 font-medium tabular-nums text-right">{v}{tag && <Tag t={tag} />}</span></div>

function StepIcon({ s }: { s: Step['status'] }) {
  if (s === 'done') return <Check className="w-3.5 h-3.5 text-ok" />
  if (s === 'waiting') return <CircleDot className="w-3.5 h-3.5 text-warn" />
  if (s === 'skipped') return <CircleSlash className="w-3.5 h-3.5 text-slate" />
  return <CircleAlert className="w-3.5 h-3.5 text-bad" />
}

export function Autopilot({ open, onClose, restore, onRestored }: { open: boolean; onClose: () => void; restore?: RestorePayload | null; onRestored?: () => void }) {
  const { setDraft, save, toast, mode, account, settings } = useApp()
  const STATE_KEY = 'lendora-autopilot-v3-' + (account ? 'account-' + account.id + '-' + account.createdAt : 'guest')
  const [directory,showDirectory] = useState<'banks'|'schemes'|null>(null)
  const [purpose,setPurpose] = useState<AgentState['loanType']>()
  const [gujarat,setGujarat] = useState(false)
  const [hasKey,setHasKey] = useState(false)
  const persist = mode==='guest' || settings.saveAssistantHistory
  const [snapshot] = useState(() => {
    try {
      const saved = persist && sessionStorage.getItem(STATE_KEY)
      if (saved) {
        const data = JSON.parse(saved)
        return {state:sanitizeState(data.state),messages:Array.isArray(data.messages)?data.messages as Msg[]:[]}
      }
    } catch {}
    return {state:initialState(),messages:[] as Msg[]}
  })
  const [agent, setAgent] = useState<AgentState>(snapshot.state)
  const [msgs, setMsgs] = useState<Msg[]>(snapshot.messages)
  const signedOut = useRef(false)
  const [steps, setSteps] = useState<Step[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('chat')
  const [input, setInput] = useState('')
  const [langPick, setLangPick] = useState<Lang | 'auto'>('auto')
  const [textOnly, setTextOnly] = useState(false)
  const [muted, setMuted] = useState(false)
  const [gnani, setGnani] = useState<boolean | null>(null)
  const [rec, setRec] = useState<'idle' | 'gnani' | 'browser'>('idle')
  const [level, setLevel] = useState(0)
  const [interim, setInterim] = useState('')
  const [latest, setLatest] = useState<PipelineResult | null>(()=>snapshot.messages.at(-1)?.result ?? null)
  const abortRef = useRef<AbortController | null>(null)
  const recRef = useRef<Recorder | null>(null)
  const srRef = useRef<SR | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const voiceTurn = useRef(false)
  const end = useRef<HTMLDivElement>(null)

  useEffect(()=>{
    const clear=()=>{signedOut.current=true;sessionStorage.removeItem(STATE_KEY)}
    window.addEventListener('lendora-signout',clear)
    return ()=>window.removeEventListener('lendora-signout',clear)
  },[STATE_KEY])
  useEffect(()=>{
    try {
      sessionStorage.removeItem('lendora-autopilot-v1')
      sessionStorage.removeItem('lendora-autopilot-v2-'+(account?'account-'+account.id:'guest'))
      if(!persist || signedOut.current || !msgs.length) { sessionStorage.removeItem(STATE_KEY); return }
      const messages=msgs.slice(-30).map((m,i,a)=>i===a.length-1?m:{...m,result:undefined})
      sessionStorage.setItem(STATE_KEY,JSON.stringify({state:agent,messages}))
    } catch { /* Storage disabled or full. The active conversation remains in memory. */ }
  },[agent,msgs,persist,STATE_KEY,account])
  useEffect(() => { if (open && gnani === null) api<{ gnani: { enabled: boolean; configured: boolean } }>('/app-api/autopilot/status').then(r => {setGnani(r.gnani.enabled);setHasKey(r.gnani.configured)}).catch(() => setGnani(false)) }, [open, gnani])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs, busy, interim])
  useEffect(() => { if (!open) stopAll() }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [open, onClose])
  useEffect(() => () => stopAll(), []) // eslint-disable-line react-hooks/exhaustive-deps -- release mic/audio when Autopilot is turned off or unmounted
  useEffect(() => {
    if (!restore || !open || busy) return
    onRestored?.()
    setMsgs([{ id: rid(), role: 'system', text: `Reopened a saved report${restore.savedAt ? ` from ${new Date(restore.savedAt).toLocaleString('en-IN')}` : ''}. Figures are recalculated from the saved confirmed inputs.`, lang: agent.lang }])
    void send({ action: 'confirm', state: restore.state })
  }, [restore, open]) // eslint-disable-line react-hooks/exhaustive-deps

  const browserSR = typeof window !== 'undefined' ? ((window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition) : undefined
  const voiceMode: 'gnani' | 'browser' | 'none' = gnani ? 'gnani' : browserSR ? 'browser' : 'none'

  const silenced = useRef(false)
  const playback = useRef<AbortController | null>(null)
  const capture = useRef(0)
  const stopPlayback = () => {
    playback.current?.abort()
    if (audioRef.current?.src.startsWith('blob:')) URL.revokeObjectURL(audioRef.current.src)
    audioRef.current?.pause(); if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel() }
  const speak = useCallback(async (text: string, lang: Lang, force = false) => {
    if (textOnly || muted || silenced.current || !text.trim()) return
    stopPlayback()
    if (gnani) {
      try {
        const controller = playback.current = new AbortController()
        const r = await fetch('/app-api/autopilot/tts', { signal: controller.signal, method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ text, lang }) })
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Voice unavailable')
        const a = audioRef.current ?? (audioRef.current = new Audio())
        const blob = await r.blob()
        if (controller.signal.aborted) return
        a.src = URL.createObjectURL(blob)
        await a.play().catch(() => { throw new Error('Your browser blocked audio playback. Tap Replay to listen, or read the reply.') })
        return
      } catch (e) { if ((e as Error).name === 'AbortError') return; toast((e as Error).message, 'bad') }
    }
    if (typeof speechSynthesis !== 'undefined') {
      const u = new SpeechSynthesisUtterance(text); u.lang = LANGS[lang].bcp; u.onerror = () => toast('Speech playback isn’t available in this browser. The reply is shown as text.', 'bad'); speechSynthesis.speak(u)
    }
  }, [gnani, muted, textOnly, toast])

  const populate = (r: PipelineResult) => {
    const L = r.loan, p = r.profile, emi = Math.round(r.analysis.regularPayment)
    if (L.structure === 'emi') setDraft('decoder', { tab: 'manual', step: 'input', form: { principal: String(L.principal), rate: String(L.rate), tenure: String(L.tenure), processingFee: String(L.processingFeePct != null ? L.principal * L.processingFeePct / 100 : L.processingFee ?? 0), otherFees: String((L.otherFees ?? 0) + (L.insurance ?? 0)), repayment: 'emi' }, source: 'manual', ack: false })
    setDraft('stress', { income: String(p.income), expenses: String(p.expenses), existingEmi: String(p.existingEmi), proposedEmi: String(emi), incomeDrop: r.timeMachine.scenario.incomeDropPct ?? 20, expenseRise: r.timeMachine.scenario.expenseRisePct ?? 10, shock: r.timeMachine.scenario.shock ? String(r.timeMachine.scenario.shock) : '' })
    setDraft('buffer', { income: String(p.income), essential: String(p.expenses), discretionary: '0', existingEmi: String(p.existingEmi), proposedEmi: String(emi), other: '0' })
  }

  const send = async (payload: Record<string, unknown>, userText?: string) => {
    if (busy) return
    const command = userText?.toLowerCase().trim() ?? ''
    if (/bank rates|find lenders|compare banks|bank loans|government scheme|subsidy|योजना|યોજના|schemes? for/.test(command)) {
      showDirectory(/bank|lenders/.test(command) ? 'banks':'schemes')
      setGujarat(/gujarat|ગુજરાત|गुजरात/.test(command))
      setPurpose(parseMessage(command).loanType)
      if(voiceTurn.current) void speak('Review the dated official sources and criteria below.', 'en')
      voiceTurn.current=false
      return
    }
    if (/compare documents|compare pdf|upload pdf|promise (vs|versus) reality|compare agreement/.test(command)) {
      setTab('documents'); voiceTurn.current=false; return
    }
    if (/^(please )?(show|save|download|open|generate) (my |the )?(financial )?report[.!]?$/.test(command)) {
      if (!latest) toast('Confirm your loan details first.', 'bad')
      else if(command.includes('download')) downloadReport(latest.report)
      else setTab('report')
      voiceTurn.current=false
      return
    }
    showDirectory(null)
    if (userText) setMsgs(m => [...m, { id: rid(), role: 'user', text: userText, lang: agent.lang }])
    const ctrl = new AbortController(); abortRef.current = ctrl
    setBusy(payload.action === 'confirm' ? 'Calculating loan costs' : 'Understanding your requirements')
    setSteps([])
    try {
      const r = await fetch('/app-api/autopilot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', signal: ctrl.signal, body: JSON.stringify({ requestId: rid(), state: agent, ...(langPick !== 'auto' ? { lang: langPick } : {}), ...payload }) })
      const j = (await r.json().catch(() => ({}))) as Turn & { error?: string }
      if (!r.ok) throw new Error(j.error ?? 'Request failed')
      setAgent(j.state); setSteps(j.steps)
      setMsgs(m => [...m, { id: rid(), role: 'assistant', text: j.reply, lang: j.state.lang, result: j.result, awaiting: j.awaiting, note: [j.ai.used.length ? `Used: ${j.ai.used.join(', ')}` : '', j.ai.note ?? ''].filter(Boolean).join(' · ') || undefined }])
      setLatest(j.result ?? null); if (j.result) populate(j.result)
      if (voiceTurn.current) void speak(j.reply, j.state.lang)
    } catch (e) {
      const aborted = (e as Error).name === 'AbortError'
      setSteps(s => [...s, { tool: 'collect', label: aborted ? 'Cancelled' : 'Connection unavailable', status: aborted ? 'skipped' : 'error', ms: 0 }])
      setMsgs(m => [...m, { id: rid(), role: 'system', text: aborted ? 'Task cancelled. Nothing was changed.' : (e as Error).message || 'Connection unavailable. Please try again.', lang: agent.lang, error: !aborted }])
    } finally { setBusy(null); abortRef.current = null; voiceTurn.current = false }
  }
  const submitText = (t: string, viaVoice = false) => { const v = t.trim(); if (!v) return; voiceTurn.current = viaVoice; setInput(''); void send({ action: 'message', text: v }, v) }

  function stopAll() { capture.current++; abortRef.current?.abort(); recRef.current?.cancel(); recRef.current = null; const sr = srRef.current; srRef.current = null; sr?.abort(); setRec('idle'); setLevel(0); setInterim(''); stopPlayback() }

  useEffect(() => {
    const reset = () => { stopAll(); setAgent(initialState()); setLatest(null); setMsgs([]); setSteps([]); setInput(''); setTab('chat'); showDirectory(null) }
    window.addEventListener('lendora-reset-agent',reset)
    return ()=>window.removeEventListener('lendora-reset-agent',reset)
  },[])
  const startVoice = async () => {
    if (busy || rec !== 'idle') return
    stopPlayback()
    if (voiceMode === 'gnani') {
      try {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        const ctx = ctxRef.current ?? (ctxRef.current = new AC())
        const a = audioRef.current ?? (audioRef.current = new Audio()); a.src = SILENT_WAV; a.play().catch(() => {})
        const ticket = ++capture.current; setRec("gnani")
        const recorder = await startRecording(ctx, { maxMs: 28_000, onLevel: r => setLevel(Math.min(1, r * 12)), onSilence: () => { void stopVoice() } })
        if (ticket !== capture.current) return recorder.cancel()
        recRef.current = recorder
        setRec('gnani')
      } catch (e) {
        const n = (e as { name?: string })?.name
        toast(n === 'NotAllowedError' || n === 'SecurityError' ? 'Microphone access is blocked. Allow it in your browser’s site settings, or type instead.' : n === 'NotFoundError' ? 'No microphone was found. You can type instead.' : n === 'NotReadableError' ? 'Your microphone is in use by another app. You can type instead.' : 'Couldn’t start the microphone. You can type instead.', 'bad')
        setRec('idle'); setTimeout(() => document.getElementById('ap-input')?.focus(), 0)
      }
    } else if (voiceMode === 'browser' && browserSR) {
      const sr = new browserSR(); srRef.current = sr
      sr.lang = LANGS[langPick === 'auto' ? agent.lang : langPick].bcp; sr.interimResults = true; sr.continuous = false
      let finalText = ''
      sr.onresult = e => { let t = ''; for (let i = 0; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) finalText = t } setInterim(t) }
      sr.onerror = e => { if (e.error !== 'aborted') toast(e.error === 'not-allowed' ? 'Microphone access is blocked.' : 'Speech recognition stopped.', 'bad') }
      sr.onend = () => { if (srRef.current !== sr) return; const t = finalText || '', cancelled = false; srRef.current = null; setRec('idle'); setInterim(''); if (t && !cancelled) submitText(t, true) }
      try { sr.start(); setRec('browser') } catch { srRef.current = null; toast('Speech recognition couldn’t start. You can type instead.', 'bad') }
    }
  }
  const stopVoice = async () => {
    if (rec === 'browser') { srRef.current?.stop(); return }
    const r = recRef.current; if (!r) { stopAll(); return }
    recRef.current = null; setRec('idle'); setLevel(0)
    const ticket = capture.current
    const wav = await r.stop() // stops the microphone tracks
    if (ticket !== capture.current || wav.size < 8000) return
    const controller = new AbortController()
    abortRef.current = controller
    setBusy('Transcribing with Gnani Prisma')
    try {
      const j = await api<{ transcript: string; detected?: string }>('/app-api/autopilot/stt', { signal: controller.signal, method: 'POST', body: JSON.stringify({ audio: await toBase64(wav), mime: 'audio/wav', ...(langPick !== 'auto' ? { lang: langPick } : {}) }) })
      setBusy(null)
      if (ticket !== capture.current || controller.signal.aborted) return
      if (j.transcript.trim()) {
        const detected = (Object.keys(LANGS) as Lang[]).find(k => LANGS[k].bcp === j.detected)
        voiceTurn.current = true
        void send({ action: 'message', text: j.transcript, ...(langPick === 'auto' && detected ? { lang: detected } : {}) }, j.transcript)
      } else toast('I didn’t catch that. Please try again.', 'bad')
    } catch (e) {
      setBusy(null)
      if (!controller.signal.aborted) {
        if (browserSR) setGnani(false)
        toast((e as Error).message, 'bad')
      }
    } finally { if (abortRef.current === controller) abortRef.current = null }
  }

  if (!open) return null
  const last = [...msgs].reverse().find(m => m.role === 'assistant')
  return (
    <div className="fixed inset-0 z-[60] flex justify-end no-print" role="dialog" aria-modal="true" aria-label="Lendora AI Autopilot">
      <button className="absolute inset-0 bg-ink/20" aria-label="Close Autopilot" onClick={onClose} />
      <div className="relative w-full sm:w-[480px] h-full bg-cloud border-l border-line flex flex-col shadow-xl">
        <header className="bg-white border-b border-line px-4 pt-3 pb-2">
          <div className="flex items-start gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-[10.5px] font-semibold tracking-[.14em] uppercase text-teal">Lendora AI Autopilot</p>
              <h2 className="font-display text-[22px] leading-tight text-ink">Just Speak. Lendora Handles the Rest.</h2>
            </div>
            <button onClick={onClose} className="p-1.5 rounded hover:bg-cloud" aria-label="Close"><X className="w-5 h-5" /></button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px]">
            <span className={cx('inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm border', gnani ? 'border-ok/30 text-ok' : 'border-warn/40 text-[#7a5212] bg-warn/10')}><PlugZap className="w-3 h-3" />{gnani === null ? 'Checking Gnani…' : gnani ? 'Gnani voice enabled' : hasKey ? 'Key detected · paid voice off' : 'Gnani API configuration pending'}</span>
            {!gnani && voiceMode === 'browser' && <span className="text-slate">Voice uses your browser’s speech engine while Gnani is unavailable.</span>}
          </div>
          <nav className="mt-2 flex gap-1" role="tablist">
            {([['chat', 'Conversation'], ['documents', 'Promise vs Reality'], ['report', 'Report']] as [Tab, string][]).map(([id, l]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cx('px-1.5 sm:px-3 py-1.5 text-[12px] rounded-t border-b-2', tab === id ? 'border-steel text-steel font-medium' : 'border-transparent text-slate hover:text-ink')}>{l}</button>
            ))}
          </nav>
        </header>

        {tab === 'chat' && <>
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            {msgs.length === 0 && <div className="border border-line rounded-md bg-white p-4 text-[13px] text-slate leading-relaxed">
              <p className="text-ink font-medium mb-1">Describe what you need, in your language.</p>
              <p>For example: “Mujhe 5 lakh ka business loan chahiye. Meri monthly income 50,000 hai.” Lendora asks only for what’s missing, confirms the numbers with you, then calculates, simulates, compares alternatives and prepares a report.</p>
              <p className="mt-2 text-[11.5px]">All figures come from Lendora’s calculation engine — the AI never produces numbers. Don’t share PAN, OTPs, passwords or bank logins.</p>
            </div>}
            {(steps.length > 0 || busy) && <Box title="Agent activity" right={busy && <Button2 onClick={() => abortRef.current?.abort()} icon={Ban}>Cancel</Button2>}>
              <ol className="space-y-1">
                {steps.map((s, i) => <li key={i} className="flex items-start gap-2"><span className="mt-0.5"><StepIcon s={s.status} /></span><span className="flex-1"><span className="text-ink">{s.label}</span>{s.detail && <span className="block text-[11px] text-slate">{s.detail}</span>}</span>{s.status === 'done' && <span className="text-[10.5px] text-slate tabular-nums">{s.ms} ms</span>}</li>)}
                {busy && <li className="flex items-center gap-2 text-steel"><Loader2 className="w-3.5 h-3.5 animate-spin" />{busy}…</li>}
              </ol>
            </Box>}
            {msgs.map(m => <div key={m.id} className={cx('flex', m.role === 'user' && 'justify-end')}>
              <div className={cx('max-w-[92%] rounded-md px-3 py-2 text-[13px] leading-relaxed', m.role === 'user' ? 'bg-steel text-white' : m.error ? 'bg-bad/5 border border-bad/30 text-bad' : m.role === 'system' ? 'bg-white border border-line text-slate' : 'bg-white border border-line text-ink')}>
                <p className="whitespace-pre-wrap">{m.text}</p>
                {m.role === 'assistant' && <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate">
                  {!textOnly && <button onClick={() => speak(m.text, m.lang, true)} className="inline-flex items-center gap-1 hover:text-steel"><Play className="w-3 h-3" />Replay</button>}
                  {m.note && <span>{m.note}</span>}
                </div>}
              </div>
            </div>)}
            {last?.awaiting === 'confirm' && !busy && <ConfirmPanel agent={agent} onConfirm={p => send({ action: 'confirm', ...p })} />}
            {last?.result && <Results r={last.result} busy={!!busy} onScenario={s => send({ action: 'scenario', scenario: s })} onOffers={o => send({ action: 'offers', offers: o })} openReport={() => setTab('report')} />}
            {interim && <p className="text-[12.5px] text-slate italic">“{interim}”</p>}
            <div className="flex flex-wrap gap-3 text-xs text-steel">
              <button type="button" onClick={()=>{setPurpose(undefined);showDirectory('banks')}}>Bank rates</button>
              <button type="button" onClick={()=>{setPurpose(undefined);showDirectory('schemes')}}>Government schemes</button>
              {directory && <button type="button" onClick={()=>showDirectory(null)}>Hide sources</button>}
            </div>
            {directory && <Sources key={directory+String(gujarat)+String(purpose)} result={latest} initialPurpose={purpose} location={gujarat} focus={directory}/>}
            <div ref={end} />
          </div>

          <footer className="bg-white border-t border-line p-3 space-y-2">
            <div className="flex items-center gap-2 text-[12px]">
              <label className="sr-only" htmlFor="ap-lang">Language</label>
              <select id="ap-lang" value={langPick} onChange={e => setLangPick(e.target.value as Lang | 'auto')} className="border border-line rounded px-2 py-1 bg-white">
                <option value="auto">Auto-detect ({LANGS[agent.lang].label})</option>
                {(Object.keys(LANGS) as Lang[]).map(l => <option key={l} value={l}>{LANGS[l].label}</option>)}
              </select>
              <label className="inline-flex items-center gap-1.5 text-slate"><input type="checkbox" checked={textOnly} onChange={e => { setTextOnly(e.target.checked); if (e.target.checked) stopAll() }} />Text-only</label>
              <span className="flex-1" />
              <button onClick={() => { silenced.current = !muted; setMuted(!muted); stopPlayback() }} aria-label={muted ? 'Unmute' : 'Mute'} className="p-1.5 rounded border border-line hover:border-teal" disabled={textOnly}>{muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}</button>
              <button onClick={() => { setMsgs([]); setSteps([]); setLatest(null); void send({ action: 'reset' }) }} aria-label="Start over" className="p-1.5 rounded border border-line hover:border-teal"><RotateCcw className="w-4 h-4" /></button>
            </div>
            <form className="flex items-end gap-2" onSubmit={e => { e.preventDefault(); submitText(input) }}>
              {!textOnly && <button type="button" onClick={rec === 'idle' ? startVoice : stopVoice} disabled={voiceMode === 'none' || (!!busy && rec === 'idle')}
                aria-label={rec === 'idle' ? 'Start recording' : 'Stop recording'} title={voiceMode === 'none' ? 'Voice input unavailable in this browser' : undefined}
                className={cx('h-10 w-10 shrink-0 grid place-items-center rounded border', rec !== 'idle' ? 'bg-bad text-white border-bad' : 'bg-steel text-white border-steel hover:bg-ink', 'disabled:opacity-40')}>
                {rec === 'idle' ? <Mic className="w-4 h-4" /> : <Square className="w-4 h-4" />}
              </button>}
              {rec === 'browser' && <button type="button" onClick={stopAll} aria-label="Cancel recording" className="text-xs text-bad">Cancel</button>}
              {rec === 'gnani' ? <div className="flex-1 min-w-0 h-10 border border-line rounded flex items-center gap-[3px] px-3" aria-label="Recording level">
                {Array.from({ length: 28 }, (_, i) => <span key={i} className="w-[3px] bg-teal rounded-sm" style={{ height: `${Math.max(3, level * 30 * (0.4 + 0.6 * Math.abs(Math.sin(i * 1.7 + level * 9))))}px` }} />)}
                <span className="ml-auto text-[11px] text-slate hidden sm:inline">Listening… tap stop when done</span>
                <button type="button" onClick={stopAll} className="ml-auto sm:ml-2 text-[11.5px] text-bad underline" aria-label="Cancel recording">Cancel</button>
              </div> : <textarea value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitText(input) } }} rows={1} maxLength={2000}
                id="ap-input" aria-label="Message" placeholder={rec === 'browser' ? 'Listening…' : 'Type your loan requirement…'} className="flex-1 min-w-0 min-h-10 max-h-28 resize-none border border-line rounded px-3 py-2 text-[13px] focus:outline-none focus:border-teal" />}
              <button type="submit" disabled={!input.trim() || !!busy} aria-label="Send" className="h-10 w-10 shrink-0 grid place-items-center rounded border border-line bg-white text-steel hover:border-teal disabled:opacity-40"><Send className="w-4 h-4" /></button>
            </form>
          </footer>
        </>}

        {tab === 'documents' && <Documents />}
        {tab === 'report' && <ReportTab r={latest} mode={mode} onSave={async (consent) => {
          if (!latest || !consent) return false
          const L = latest.loan, o = latest.outcome
          return save({ tool: 'decoder', title: `Autopilot: ${LOAN_TYPES[latest.loanType].label} ${inr(L.principal)} at ${L.rate}% (${STRUCTURE_LABEL[L.structure].split(' (')[0]})`, inputs: { tab: 'manual', step: 'input', form: { principal: String(L.principal), rate: String(L.rate), tenure: String(L.tenure), processingFee: L.processingFee ? String(L.processingFee) : '', otherFees: '', repayment: 'emi' }, source: 'manual', ack: false, autopilot: { v: 2, state: agent, loanType: latest.loanType, structure: L.structure, scenario: latest.timeMachine.scenario.id, report: latest.report, consentAt: new Date().toISOString() } },
            summary: [['EMI', inr(o.emi, 2)], ['Total interest', inr(o.totalInterest, 2)], ['Total repayment', inr(o.totalRepayment, 2)], ['Monthly balance', inr(o.residual)], ['Feasible alternatives', String(o.feasibleCount)], ['Saved with consent', new Date().toLocaleString('en-IN')]] })
        }} onSpeak={() => latest && speak(last?.text ?? '', agent.lang, true)} canSpeak={!textOnly} />}
      </div>
    </div>
  )
}

function Button2({ onClick, icon: I, children, disabled, tone = 'secondary', type = 'button' }: { onClick?: () => void; icon?: typeof X; children: ReactNode; disabled?: boolean; tone?: 'primary' | 'secondary'; type?: 'button' | 'submit' }) {
  return <button type={type} onClick={onClick} disabled={disabled} className={cx('inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[12.5px] font-medium disabled:opacity-50', tone === 'primary' ? 'bg-steel text-white hover:bg-ink' : 'bg-white border border-line text-ink hover:border-teal')}>{I && <I className="w-3.5 h-3.5" />}{children}</button>
}

function ConfirmPanel({ agent, onConfirm }: { agent: AgentState; onConfirm: (p: Record<string, unknown>) => void }) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(FIELD_KEYS.filter(k => agent.f[k]).map(k => [k, String(agent.f[k]!.value)])))
  const [type, setType] = useState(agent.loanType ?? 'personal')
  const [structure, setStructure] = useState(agent.structure ?? LOAN_TYPES[agent.loanType ?? 'personal'].structures[0])
  const [locks, setLocks] = useState(agent.locks)
  const [rateType, setRateType] = useState<'' | 'fixed' | 'floating'>(agent.rateType ?? '')
  const [add, setAdd] = useState<LockId | ''>('')
  const bad = Object.entries(vals).some(([, v]) => v.trim() === '' || !Number.isFinite(Number(v)) || Number(v) < 0)
  return (
    <Box title="Confirm before Lendora calculates" right={<Tag t="Waiting for your confirmation" />}>
      <div className="grid grid-cols-2 gap-2">
        <label className="col-span-1 text-[11.5px] text-slate">Loan type{agent.loanTypeSource === 'Assumed' && <> <Tag t="Assumed" /></>}
          <select value={type} onChange={e => { const t = e.target.value as keyof typeof LOAN_TYPES; setType(t); setStructure(LOAN_TYPES[t].structures[0]) }} className="mt-0.5 w-full border border-line rounded px-2 py-1.5 text-[12.5px] text-ink bg-white">{Object.entries(LOAN_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        <label className="col-span-1 text-[11.5px] text-slate">Repayment
          <select value={structure} onChange={e => setStructure(e.target.value as typeof structure)} className="mt-0.5 w-full border border-line rounded px-2 py-1.5 text-[12.5px] text-ink bg-white">{LOAN_TYPES[type].structures.map(s => <option key={s} value={s}>{STRUCTURE_LABEL[s]}</option>)}</select></label>
        <label className="text-[11.5px] text-slate">Rate type{!rateType && <> <Tag t="Assumed" /></>}
          <select value={rateType} onChange={e => setRateType(e.target.value as 'fixed')} className="mt-0.5 w-full border border-line rounded px-2 py-1.5 text-[12.5px] text-ink bg-white"><option value="">Not stated</option><option value="fixed">Fixed</option><option value="floating">Floating</option></select></label>
        {FIELD_KEYS.filter(k => agent.f[k]).map(k => (
          <label key={k} className="text-[11.5px] text-slate">{fieldLabel(k)} <Tag t={agent.f[k]!.source} />
            <input inputMode="decimal" value={vals[k] ?? ''} onChange={e => setVals(v => ({ ...v, [k]: e.target.value.replace(/[^\d.]/g, '') }))} className="mt-0.5 w-full border border-line rounded px-2 py-1.5 text-[12.5px] text-ink tabular-nums focus:outline-none focus:border-teal" />
          </label>
        ))}
      </div>
      <div className="mt-3">
        <p className="text-[11.5px] font-medium text-ink mb-1">Life Priority Lock — never reduced by any alternative</p>
        <ul className="flex flex-wrap gap-1.5">
          {locks.map(l => <li key={l.id} className="inline-flex items-center gap-1 border border-steel/40 bg-ice/50 text-steel rounded-sm px-1.5 py-0.5 text-[11.5px]" title={LOCK_ENFORCEMENT[l.id]}><Lock className="w-3 h-3" />{LOCK_LABELS[l.id]}
            {EXPENSE_LOCKS.includes(l.id) && <input aria-label={`${LOCK_LABELS[l.id]} amount per month`} inputMode="decimal" placeholder="₹/month" value={l.amount ?? ''} onChange={e => { const v = e.target.value.replace(/[^\d]/g, ''); setLocks(x => x.map(y => y.id === l.id ? { id: y.id, ...(v ? { amount: Number(v) } : {}) } : y)) }} className="w-20 border border-line rounded-sm px-1 py-0 text-[11px] text-ink bg-white" />}<button onClick={() => setLocks(x => x.filter(y => y.id !== l.id))} aria-label={`Unlock ${LOCK_LABELS[l.id]}`}><Unlock className="w-3 h-3 ml-0.5 text-slate" /></button></li>)}
          <li className="inline-flex items-center gap-1"><select value={add} onChange={e => { const v = e.target.value as LockId; if (v && !locks.some(l => l.id === v)) setLocks(x => [...x, { id: v }]); setAdd('') }} className="border border-line rounded px-1.5 py-0.5 text-[11.5px] bg-white"><option value="">+ Protect…</option>{(Object.keys(LOCK_LABELS) as LockId[]).filter(id => !locks.some(l => l.id === id)).map(id => <option key={id} value={id}>{LOCK_LABELS[id]}</option>)}</select></li>
        </ul>
      </div>
      {locks.length > 0 && <p className="mt-1.5 text-[11px] text-slate">{[...new Set(locks.map(l => LOCK_ENFORCEMENT[l.id]))].join('. ')}.</p>}
      <p className="mt-3 text-[11px] text-slate">Check every number, especially ones recognised from speech. Values marked “Assumed” were not provided by you.</p>
      <div className="mt-2 flex justify-end"><Button2 tone="primary" icon={Check} disabled={bad} onClick={() => onConfirm({ edits: Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, Number(v)])), loanType: type, structure, locks, ...(rateType ? { rateType } : {}) })}>Confirm & run analysis</Button2></div>
    </Box>
  )
}

function Results({ r, busy, onScenario, onOffers, openReport }: { r: PipelineResult; busy: boolean; onScenario: (s: ScenarioId) => void; onOffers: (o: unknown[]) => void; openReport: () => void }) {
  const a = r.analysis, f = r.affordability, tm = r.timeMachine, alts = r.alternatives
  const maxAbs = Math.max(1, ...tm.months.map(m => Math.abs(m.savings)))
  const [offers, setOffers] = useState<{ name: string; rate: string; processingFee: string; rateKind: 'advertised' | 'personalized'; sourceUrl: string; asOf: string }[]>(() => (r.offers ?? []).map(o => ({ name: o.offer.name, rate: String(o.offer.rate), processingFee: String(o.offer.processingFee), rateKind: o.offer.rateKind, sourceUrl: o.offer.sourceUrl ?? '', asOf: o.offer.asOf ?? '' })))
  return (
    <div className="space-y-3">
      {(r.outcome.residual < 0 || r.timeMachine.depletionMonth) && <p role="alert" className="p-2 border border-warn rounded text-[12px]">Check your cash flow. {r.outcome.residual<0 ? 'Monthly shortfall '+inr(-r.outcome.residual)+'. ' : ''}{r.timeMachine.depletionMonth ? 'Simulated savings deficit in month '+r.timeMachine.depletionMonth+'. ' : ''}Review the recalculated alternatives below.</p>}
      <Box title={`Loan cost — ${LOAN_TYPES[r.loanType].label}`} right={<Tag t="Calculated" />}>
        <KV k={r.loan.structure === 'bullet' ? 'Monthly payment' : 'Monthly EMI'} v={inr(a.regularPayment, 2)} />
        {r.loan.structure !== 'emi' && <KV k="Final payment" v={inr(a.finalPayment, 2)} />}
        <KV k="Total lifetime interest" v={inr(a.totalInterest, 2)} /><KV k="Fees & charges" v={inr(a.fees)} /><KV k="Total repayment" v={inr(a.totalRepayment, 2)} />
        <KV k="APR (cash-flow)" v={a.apr ? `${a.apr.nominal.toFixed(2)}%` : 'n/a'} /><KV k="Structure" v={STRUCTURE_LABEL[r.loan.structure]} />
      </Box>
      <Box title="Affordability" right={<Tag t="Calculated" />}>
        <KV k="Left each month after EMI" v={inr(f.residual)} /><KV k="Debt-to-income" v={Number.isFinite(f.dti) ? `${f.dti.toFixed(1)}%` : 'n/a'} /><KV k="Meets your minimum buffer" v={f.meetsBuffer ? 'Yes' : 'No'} />
      </Box>
      <Box title="Loan Time Machine" right={<Tag t="Hypothetical" />}>
        <select value={tm.scenario.id} disabled={busy} onChange={e => onScenario(e.target.value as ScenarioId)} className="w-full border border-line rounded px-2 py-1.5 mb-2 bg-white">{(Object.keys(SCENARIO_LABELS) as ScenarioId[]).map(s => <option key={s} value={s}>{SCENARIO_LABELS[s]}</option>)}</select>
        <div className="h-16 flex items-center gap-px border-b border-line mb-2" aria-label="Projected savings by month">
          {tm.months.slice(0, 24).map(m => <div key={m.month} className="flex-1 h-full flex flex-col justify-center" title={`Month ${m.month}: ${inr(m.savings)}`}>
            <div className={cx('w-full', m.savings >= 0 ? 'bg-teal/70 self-end' : 'bg-bad/70')} style={{ height: `${(Math.abs(m.savings) / maxAbs) * 50}%`, marginTop: m.savings >= 0 ? 0 : '50%' }} />
          </div>)}
        </div>
        <KV k="Months with a shortfall" v={String(tm.shortfallMonths)} /><KV k="Total shortfall" v={inr(tm.totalShortfall)} />
        <KV k="Savings depletion" v={tm.depletionMonth ? `Month ${tm.depletionMonth}` : 'Not depleted'} /><KV k="Extra reserve needed" v={inr(tm.extraSavingsNeeded)} />
        {tm.rateChange && <p className="mt-1.5 text-[11px] text-steel">{tm.rateChange.note}</p>}
        <p className="mt-1.5 text-[11px] text-slate">A what-if simulation, not a prediction.</p>
      </Box>
      <Box title="Alternatives (Reverse Time Machine)" right={<Tag t="Calculated" />}>
        {alts.possibleDoubleCount && <p className="mb-2 text-[12px] text-[#7a5212]">Protected items add up to more than your stated expenses (possible double counting); {inr(alts.effectiveExpenses)} was used.</p>}
        {!alts.anyFeasible && <p className="mb-2 text-[12px] text-bad">No alternative satisfies every protected condition. Lendora won’t recommend one that doesn’t.</p>}
        <ul className="space-y-2">
          {alts.alternatives.map(x => <li key={x.id} className={cx('border rounded p-2', x.feasible ? 'border-ok/30' : 'border-line bg-cloud/60')}>
            <div className="flex items-start gap-2"><span className="flex-1 font-medium text-ink">{x.title}</span>
              <span className={cx('text-[10.5px] px-1.5 py-0.5 rounded-sm font-medium', x.feasible ? 'bg-ok/10 text-ok' : 'bg-bad/10 text-bad')}>{x.feasible ? 'Feasible' : 'Not feasible'}</span></div>
            <p className="text-[11.5px] text-slate tabular-nums mt-0.5 break-words">EMI {inr(x.payment)} · interest {inr(x.totalInterest)} · total {inr(x.totalRepayment + x.downPayment)} · buffer {inr(x.residual)}</p>
            {x.fundingGap > 0 && <p className="text-[11.5px] text-[#7a5212] mt-0.5">Partially funded — funding gap {inr(x.fundingGap)} not covered. Not compared on cost with fully funded options.</p>}
            {x.maturityPayment > 0 && <p className={cx('text-[11.5px] mt-0.5', x.maturityShortfall > 0 ? 'text-bad' : 'text-slate')}>Maturity payment {inr(x.maturityPayment)} in month {x.loan.tenure}{x.maturityShortfall > 0 ? ` — projected shortfall ${inr(x.maturityShortfall)}` : ' — covered by projected savings'}</p>}
            {x.lockChecks.length > 0 && <p className="text-[11px] text-steel mt-0.5 inline-flex items-start gap-1"><Lock className="w-3 h-3 mt-0.5 shrink-0" />{x.lockChecks.join(' · ')}</p>}
            <div className="flex flex-wrap gap-1 mt-1">{x.lowestTotalCost && <Tag t="Lowest total cost" />}{x.fullyFunded ? null : <Tag t="Partially funded" />}{x.requiresLenderApproval && <Tag t="Needs lender approval" />}{!x.survivesScenario && <Tag t="Hypothetical" />}</div>
            {[...x.violations.map(v => ({ v, bad: true })), ...x.tradeoffs.map(v => ({ v, bad: false }))].map((t, i) => <p key={i} className={cx('text-[11px] mt-0.5', t.bad ? 'text-bad' : 'text-slate')}>{t.bad ? '✕ ' : '· '}{t.v}</p>)}
          </li>)}
        </ul>
        <p className="mt-2 text-[11px] text-slate">The lowest EMI isn’t automatically best: longer tenures usually cost more total interest.</p>
      </Box>
      {r.prepayment && r.prepayment.extraMonthly > 0 && <Box title="Prepayment savings" right={<Tag t="Estimated" />}><KV k="Extra principal each month" v={inr(r.prepayment.extraMonthly)} /><KV k="Interest saved" v={inr(r.prepayment.interestSaved)} /><KV k="Loan closes earlier by" v={`${r.prepayment.monthsSaved} months`} /></Box>}
      <Schedule key={JSON.stringify(r.loan)} r={r}/>
      <Box title="Compare actual offers" right={<Tag t="Unverified" />}>
        <p className="text-[11.5px] text-slate mb-2">No live bank feed is connected. Enter offers you received or found on an official bank site. Advertised rates are not personalised offers.</p>
        {offers.map((o, i) => <div key={i} className="grid grid-cols-6 gap-1.5 mb-1.5">
          <input aria-label="Lender" placeholder="Lender" value={o.name} onChange={e => setOffers(x => x.map((y, j) => j === i ? { ...y, name: e.target.value } : y))} className="col-span-2 border border-line rounded px-1.5 py-1" />
          <input aria-label="Rate %" placeholder="Rate %" inputMode="decimal" value={o.rate} onChange={e => setOffers(x => x.map((y, j) => j === i ? { ...y, rate: e.target.value } : y))} className="border border-line rounded px-1.5 py-1" />
          <input aria-label="Fee ₹" placeholder="Fee ₹" inputMode="decimal" value={o.processingFee} onChange={e => setOffers(x => x.map((y, j) => j === i ? { ...y, processingFee: e.target.value } : y))} className="border border-line rounded px-1.5 py-1" />
          <select aria-label="Rate kind" value={o.rateKind} onChange={e => setOffers(x => x.map((y, j) => j === i ? { ...y, rateKind: e.target.value as 'advertised' } : y))} className="border border-line rounded px-1 py-1 bg-white text-[11px]"><option value="advertised">Advertised</option><option value="personalized">Personal offer</option></select>
          <button onClick={() => setOffers(x => x.filter((_, j) => j !== i))} aria-label="Remove offer" className="grid place-items-center border border-line rounded"><Trash2 className="w-3.5 h-3.5 text-slate" /></button>
          <input aria-label="Source URL" placeholder="Official source URL (https://…)" value={o.sourceUrl} onChange={e => setOffers(x => x.map((y, j) => j === i ? { ...y, sourceUrl: e.target.value } : y))} className="col-span-4 border border-line rounded px-1.5 py-1" />
          <input aria-label="Date of information" type="date" value={o.asOf} onChange={e => setOffers(x => x.map((y, j) => j === i ? { ...y, asOf: e.target.value } : y))} className="col-span-2 border border-line rounded px-1 py-1" />
        </div>)}
        <div className="flex gap-2">
          {offers.length < 5 && <Button2 icon={Plus} onClick={() => setOffers(x => [...x, { name: `Offer ${x.length + 1}`, rate: '', processingFee: '0', rateKind: 'personalized', sourceUrl: '', asOf: '' }])}>Add offer</Button2>}
          <Button2 tone="primary" disabled={busy || !offers.length || offers.some(o => !(Number(o.rate) >= 0) || o.rate === '')} onClick={() => onOffers(offers.map(o => ({ name: o.name, rate: Number(o.rate), processingFee: Number(o.processingFee) || 0, otherFees: 0, principal: r.loan.principal, tenure: r.loan.tenure, rateKind: o.rateKind, source: 'user-provided', sourceUrl: o.sourceUrl || undefined, asOf: o.asOf || undefined })))}>Compare</Button2>
        </div>
        {r.offers && <ul className="mt-2 space-y-1">{r.offers.map(o => <li key={o.offer.name} className="flex justify-between gap-2 text-[11.5px]"><span>{o.offer.name} · {o.offer.rate}% {o.offer.rateKind}{o.lowestTotalCost && ' · lowest total cost'}<span className="block text-slate">{o.verification}{o.offer.asOf ? ` · as of ${o.offer.asOf}` : ''}</span></span><span className="tabular-nums font-medium">{inr(o.totalRepayment)}</span></li>)}</ul>}
      </Box>
      <p className="text-[11.5px] text-slate">Your Loan Cost Decoder, Stress Test and Safety Buffer have been filled with these confirmed values. <button onClick={openReport} className="text-steel underline">View full report</button></p>
    </div>
  )
}

const downloadReport = (rep: PipelineResult["report"]) => { const url = URL.createObjectURL(new Blob([reportToText(rep)], { type: 'text/plain' })); const a = document.createElement('a'); a.href = url; a.download = 'lendora-autopilot-report.txt'; a.click(); URL.revokeObjectURL(url) }
function ReportTab({ r, onSave, onSpeak, canSpeak, mode }: { r: PipelineResult | null; onSave: (consent: boolean) => Promise<boolean>; onSpeak: () => void; canSpeak: boolean; mode: string }) {
  const [consent, setConsent] = useState(false)
  const [saved, setSaved] = useState(false)
  if (!r) return <div className="flex-1 p-6 text-[13px] text-slate">Complete a conversation to generate your report. Every figure in it comes from Lendora’s calculation engine.</div>
  const rep = r.report
  const download = () => downloadReport(rep)
  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-3">
      <div className="flex flex-wrap gap-2"><Button2 icon={Download} onClick={download}>Download</Button2>{canSpeak && <Button2 icon={Volume2} onClick={onSpeak}>Spoken summary</Button2>}</div>
      {rep.sections.map(s => <Box key={s.title} title={s.title}>{s.rows.map(([k, v, t], i) => <KV key={i} k={k} v={v} tag={t} />)}{s.notes?.map(n => <p key={n} className="text-[11px] text-slate mt-1">{n}</p>)}</Box>)}
      <Box title="Limitations & verification status">{rep.limitations.map(l => <p key={l} className="text-[11.5px] text-slate mb-1">{l}</p>)}</Box>
      <Box title="Save this report">
        <label className="flex items-start gap-2 text-[12px]"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-0.5" />I agree to store this report {mode === 'account' ? 'in my Lendora account' : 'in this browser tab (guest mode)'}. It contains the financial values shown above.</label>
        <div className="mt-2"><Button2 tone="primary" icon={Save} disabled={!consent || saved} onClick={async () => { setSaved(await onSave(consent)) }}>{saved ? 'Saved' : 'Save report'}</Button2></div>
      </Box>
    </div>
  )
}

type DocSlot = { ocr?:boolean; kind: DocKind; name: string; text: string }
type DocResult = { documents: { kind: DocKind; name: string; label: string; terms: { key: TermKey; value: number | null; unit: string; evidence: string; line: number; confidence: 'high' | 'low' }[] }[]; discrepancies: Discrepancy[]; needsConfirmation: { doc: string; key: TermKey }[]; clarification: string | null; steps: Step[] }
function Documents() {
  const [docs, setDocs] = useState<DocSlot[]>([{ kind: 'offer', name: 'offer', text: '' }, { kind: 'agreement', name: 'agreement', text: '' }])
  const [res, setRes] = useState<DocResult | null>(null)
  const [confirmed, setConfirmed] = useState<Record<string, Record<string, number>>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [reviewed,setReviewed]=useState(false)
  const [showLetter, setShowLetter] = useState(false)
  const run = async (conf = confirmed) => {
    setBusy(true); setErr(null)
    try { setRes(await api<DocResult>('/app-api/autopilot/documents', { method: 'POST', body: JSON.stringify({ docs: docs.filter(d => d.text.trim()), confirmed: conf }) })) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const readFile = async (i: number, f?: File) => {
    if (!f) return
    setErr(null)
    let text = '', ocr=false
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
      if (f.size > 5 * 1024 * 1024) { setErr('PDF is larger than 5 MB.'); return }
      setBusy(true)
      try {
        const r = await fetch('/app-api/autopilot/pdf', { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, credentials: 'include', body: f })
        const j = await r.json().catch(() => ({}))
        if (!r.ok) { setErr(j.error ?? 'This PDF could not be read.'); return }
        text = String(j.text ?? ''); ocr = j.ocr === true
      } catch { setErr('Connection unavailable. Please try again.'); return } finally { setBusy(false) }
    } else {
      if (f.size > 200_000 || !/text|csv|plain/.test(f.type || 'text/plain')) { setErr('Upload a PDF (English scans up to 3 pages) or a .txt file under 200 KB, or paste the text below.'); return }
      text = await f.text()
    }
    setReviewed(false);setConfirmed({});setRes(null)
    text = text.slice(0, 60_000)
    setDocs(d => d.map((x, j) => (j === i ? { ...x, text, ocr, name: f.name.replace(/[^\w .()-]/g, '').slice(0, 60) || x.name } : x)))
  }
  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-3">
      <p className="text-[12.5px] text-slate">Compare what you were promised with what you signed or are being charged. Text is analysed by Lendora’s rules engine only — it isn’t stored, isn’t sent to any AI, and is treated as data, never as instructions.</p>
      {docs.map((d, i) => <Box key={i} title={`Document ${i + 1}`} right={docs.length > 1 && <button onClick={() => {setRes(null);setConfirmed({});setDocs(x => x.filter((_, j) => j !== i))}} aria-label="Remove document"><Trash2 className="w-3.5 h-3.5 text-slate" /></button>}>
        <div className="flex flex-wrap gap-2 mb-2">
          <select value={d.kind} onChange={e => {setRes(null);setConfirmed({});setDocs(x => x.map((y, j) => j === i ? { ...y, kind: e.target.value as DocKind } : y))}} className="w-full min-w-0 max-w-full border border-line rounded px-2 py-1 bg-white">{(Object.keys(DOC_LABEL) as DocKind[]).map(k => <option key={k} value={k}>{DOC_LABEL[k]}</option>)}</select>
          <label className="relative inline-flex max-w-full items-center gap-1 px-2 py-1 border border-line rounded cursor-pointer hover:border-teal"><FileText className="w-3.5 h-3.5" />Upload PDF or .txt<input type="file" accept=".pdf,application/pdf,.txt,text/plain" className="sr-only" onChange={e => readFile(i, e.target.files?.[0])} /></label>
        </div>
        <textarea value={d.text} onChange={e => {setReviewed(false);setConfirmed({});setRes(null);setDocs(x => x.map((y, j) => j === i ? { ...y, text: e.target.value.slice(0, 60_000) } : y))}} rows={4} placeholder="Paste the document text (remove account numbers, PAN and signatures)" className="w-full border border-line rounded px-2 py-1.5 text-[12px] focus:outline-none focus:border-teal" />
      </Box>)}
      {docs.some(d=>d.ocr) && <label className="block text-xs"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/> I checked and corrected the local English OCR text against the original scans.</label>}
      <div className="flex gap-2">
        {docs.length < 4 && <Button2 icon={Plus} onClick={() => setDocs(x => [...x, { kind: 'statement', name: `document-${x.length + 1}`, text: '' }])}>Add document</Button2>}
        <Button2 tone="primary" icon={busy ? Loader2 : FileSearch} disabled={busy || (docs.some(d=>d.ocr) && !reviewed) || docs.filter(d => d.text.trim()).length < 1} onClick={() => run()}>Analyse</Button2>
      </div>
      {err && <p className="text-[12px] text-bad">{err}</p>}
      {res && <>
        {res.documents.map(d => <Box key={d.name} title={d.label}>
          {d.terms.length === 0 && <p className="text-slate">No recognisable loan terms found.</p>}
          {d.terms.map(t => <div key={t.key} className="py-1 border-b border-line/60 last:border-0">
            <div className="flex justify-between gap-2"><span className="text-slate">{TERM_LABEL[t.key]}</span><span className="font-medium tabular-nums">{t.value == null ? 'See text' : t.unit === '₹' ? inr(t.value) : `${t.value}${t.unit === '%' ? '%' : t.unit === 'months' ? ' months' : ''}`}</span></div>
            <p className="text-[11px] text-slate">Line {t.line}: “{t.evidence}”</p>
            {t.confidence === 'low' && t.value != null && <label className="flex items-center gap-1.5 text-[11px] text-[#7a5212] mt-0.5"><input type="checkbox" checked={confirmed[d.name]?.[t.key] !== undefined} onChange={e => setConfirmed(c => { const n = { ...c, [d.name]: { ...(c[d.name] ?? {}) } }; if (e.target.checked) n[d.name][t.key] = t.value!; else delete n[d.name][t.key]; return n })} />Uncertain extraction — confirm this value is correct</label>}
          </div>)}
        </Box>)}
        <Box title={`Potential discrepancies (${res.discrepancies.length})`}>
          {res.discrepancies.length === 0 && <p className="text-slate">No differences found between the terms Lendora could read.</p>}
          {res.discrepancies.map((x, i) => <div key={i} className="py-1.5 border-b border-line/60 last:border-0">
            <p className="font-medium text-ink flex flex-wrap items-center gap-1.5">{TERM_LABEL[x.key]}: {x.reference.value} → {x.found.value} <Tag t={x.status === 'confirmed' ? 'Confirmed difference' : 'Needs clarification'} /></p>
            {x.reason && <p className="text-[11px] text-[#7a5212]">{x.reason}</p>}
            {x.calculation && <p className="text-[11px] text-steel break-words">{x.calculation}</p>}
            <p className="text-[11px] text-slate">{x.reference.doc}, line {x.reference.line}: “{x.reference.evidence}”</p>
            <p className="text-[11px] text-slate">{x.found.doc}, line {x.found.line}: “{x.found.evidence}”</p>
            <p className="text-[11.5px] mt-0.5">{x.impact != null ? <>Impact: <span className="font-medium">{inr(x.impact)}</span> </> : null}<span className="text-slate">{x.impactNote}</span></p>
          </div>)}
          {res.discrepancies.length > 0 && <p className="text-[11px] text-slate mt-1">A difference needs clarification from the lender; it is not by itself evidence of wrongdoing.</p>}
          {res.needsConfirmation.length > 0 && <div className="mt-2"><Button2 onClick={() => run(confirmed)}>Re-run with confirmed values</Button2></div>}
        </Box>
        {res.clarification && <Box title="Clarification request (draft)" right={<Button2 icon={Copy} onClick={() => { void navigator.clipboard?.writeText(res.clarification!) }}>Copy</Button2>}>
          {!showLetter ? <Button2 onClick={() => setShowLetter(true)}>Generate draft</Button2> : <pre className="whitespace-pre-wrap text-[11.5px] font-sans">{res.clarification}</pre>}
          <p className="text-[11px] text-slate mt-2">Lendora never contacts lenders. Review the draft and send it yourself only if you choose to.</p>
        </Box>}
      </>}
    </div>
  )
}
