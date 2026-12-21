import 'server-only'
import { createHash } from 'node:crypto'
import { BoundedCache } from './bounded-cache'
import { lifetimeLimit, reservePaid, singleFlight, usageDay } from './usage-limiter'
import { payloadSlotStore } from './usage-store'

/**
 * Gnani AI adapter (server-only). Endpoints, headers and model ids are taken from the
 * official docs at docs.gnani.ai (verified): base https://api.vachana.ai, header X-API-Key-ID,
 *  - Prisma STT:  POST /stt/v3                    (multipart: audio_file, model, language_code, format)
 *  - Timbre TTS:  POST /api/v1/tts/inference      (JSON: text, voice, model, language, audio_config) -> binary audio
 *  - Evon LLM:    POST /v1/chat/completions       (OpenAI-compatible, supports tools)
 * The key is read only from process.env.GNANI_API_KEY. No automatic retries (paid API).
 */
export const GNANI_BASE = 'https://api.vachana.ai'
export const GNANI_MODELS = { stt: 'prisma-v3.0', tts: 'timbre-v3.0', llm: 'evon-v3.5' } as const
export const GNANI_LANGS = ['hi-IN', 'en-IN', 'bn-IN', 'gu-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'pa-IN', 'ta-IN', 'te-IN']
const key = () => process.env.GNANI_API_KEY?.trim() || ''
export const gnaniConfigured = () => key().length > 0
export const PENDING = 'Gnani API configuration pending'

type Service = 'stt' | 'tts' | 'llm'
const num = (v: string | undefined, d: number) => v == null ? d : /^\d+$/.test(v) && Number.isSafeInteger(Number(v)) ? Number(v) : 0
export const limits = () => ({ perUserDaily: num(process.env.GNANI_DAILY_LIMIT_PER_USER, 60), globalDaily: num(process.env.GNANI_DAILY_LIMIT_GLOBAL, 1500) })
export const lifetimeCalls = () => lifetimeLimit(Number(process.env.GNANI_LIFETIME_CALLS), Number(process.env.GNANI_BUDGET_PAISE), Number(process.env.GNANI_MAX_CALL_PAISE))
export const voiceEnabled = () => gnaniConfigured() && lifetimeCalls() > 0 && process.env.LENDORA_OFFLINE !== '1' && process.env.LENDORA_ALLOW_PAID === '1'
export const evonEnabled = () => voiceEnabled() && process.env.GNANI_ENABLE_EVON === '1'
const lastError: Partial<Record<Service, { at: string; code: string }>> = {}
const store = payloadSlotStore()
/**
 * Durable daily budgets in Payload (survive restarts, shared by all instances). Claims a slot for the
 * user/guest session, the guest's IP, and the global budget before any paid call; false = stop.
 */
export async function takeUsage(service: Service, who: { who: string; ip: string; guest: boolean }) {
  const L = limits()
  const subjects = [{ subject: who.who, limit: L.perUserDaily }, ...(who.guest ? [{ subject: `ip:${who.ip}`, limit: L.perUserDaily }] : []), { subject: '*', limit: L.globalDaily }]
  try { return process.env.LENDORA_OFFLINE !== '1' && process.env.LENDORA_ALLOW_PAID === '1' && await reservePaid(store, service, subjects, lifetimeCalls()) } catch { return false } // fail closed
}
export async function usageSnapshot() {
  const d = usageDay()
  return Promise.all((['stt', 'tts', 'llm'] as Service[]).map(async s => ({ service: s, today: await store.count(d, s, '*').catch(() => -1), lastError: lastError[s] ?? null })))
}

/** Removes sensitive identifiers before anything is sent to Gnani. */
export function redact(t: string) {
  return t
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, '[PAN removed]')
    .replace(/\b\d{4}\s?\d{4}\s?\d{4}\b/g, '[ID removed]')
    .replace(/\b(otp|pin|password|cvv|passcode)\b\W*\S+/gi, '$1 [removed]')
    .replace(/\b\d{9,18}\b/g, '[number removed]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email removed]')
}

class GnaniError extends Error { readonly status: number; constructor(status: number, code: string) { super(code); this.status = status } }
export function gnaniMessage(e: unknown) {
  const s = e instanceof GnaniError ? e.status : 0
  if (e instanceof Error && e.message === 'not-configured') return PENDING
  if (e instanceof Error && e.message === 'limit') return 'Voice budget unavailable or exhausted. You can keep typing instead.'
  if (s === 401 || s === 403) return 'Gnani rejected the API key or this account lacks permission for the service.'
  if (s === 429) return 'Gnani usage limit reached. Please try again later.'
  if (s === 400 || s === 422) return 'Gnani could not process this request.'
  if (e instanceof Error && e.name === 'TimeoutError') return 'Gnani took too long to respond. Please try again.'
  return 'Gnani is unavailable right now. Calculations still work; please try voice again later.'
}

async function call(service: Service, path: string, init: RequestInit, ms: number) {
  if (!voiceEnabled() || (service === 'llm' && !evonEnabled())) throw new Error('not-configured')
  const res = await fetch(GNANI_BASE + path, { ...init, redirect: 'error', headers: { 'X-API-Key-ID': key(), ...(init.headers ?? {}) }, signal: AbortSignal.timeout(ms), cache: 'no-store' })
  if (!res.ok) { lastError[service] = { at: new Date().toISOString(), code: `HTTP ${res.status}` }; throw new GnaniError(res.status, `gnani-${res.status}`) }
  return res
}

// Bounded by entries, bytes and age; keys include the caller's identity so cached content is never served to another user.
const textCache = new BoundedCache<{ transcript: string; detected: string | null }>(300, 2_000_000, 600_000, v => v.transcript.length * 2 + 64)
const audioCache = new BoundedCache<Buffer>(40, 16_000_000, 3_600_000, v => v.byteLength)
const hash = (...p: (string | Buffer)[]) => { const h = createHash('sha256'); for (const x of p) h.update(String(Buffer.byteLength(x)) + ':').update(x); return h.digest('hex') }

const speechFlight = singleFlight<{ transcript: string; detected: string | null }>()
const audioFlight = singleFlight<Buffer>()
/** Prisma STT. Identical audio is never transcribed twice (10-minute cache). Audio is not stored. */
export async function transcribe(owner: string, audio: Buffer, mime: string, languageCode: string, budget: () => Promise<boolean>) {
  const k = `stt:${hash(owner, mime, audio, languageCode)}`
  return speechFlight(k, async () => {
  const hit = textCache.get(k); if (hit) return hit // same audio is never transcribed (or billed) twice
  if (!(await budget())) throw new Error('limit')
  const v = await (async () => {
    const form = new FormData()
    form.append('audio_file', new Blob([new Uint8Array(audio)], { type: mime }), mime.includes('wav') ? 'speech.wav' : 'speech.webm')
    form.append('model', GNANI_MODELS.stt)
    form.append('language_code', languageCode)
    form.append('format', 'transcribe') // numbers and money as digits
    const j = (await (await call('stt', '/stt/v3', { method: 'POST', body: form }, 30_000)).json()) as { transcript?: string; detected_language_code?: string }
    return { transcript: String(j.transcript ?? '').slice(0, 2000), detected: j.detected_language_code ?? null }
  })()
  textCache.set(k, v)
  return v
  })
}

/** Timbre TTS (WAV). Cached per text+language so replay does not cost another call. */
export async function synthesize(owner: string, text: string, language: string, budget: () => Promise<boolean>) {
  const k = `tts:${hash(owner, text, language)}`
  return audioFlight(k, async () => {
  const hit = audioCache.get(k); if (hit) return hit // replay costs nothing
  if (!(await budget())) throw new Error('limit')
  const v = await (async () => {
    const res = await call('tts', '/api/v1/tts/inference', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text.slice(0, 1500), voice: process.env.GNANI_TTS_VOICE || 'Shivani', model: GNANI_MODELS.tts, language, audio_config: { sample_rate: 24000, container: 'wav' } }),
    }, 30_000)
    const audio = Buffer.from(await res.arrayBuffer())
    if (audio.length <= 44 || audio.toString('ascii', 0, 4) !== 'RIFF' || audio.toString('ascii', 8, 12) !== 'WAVE') throw new Error('invalid-audio')
    return audio
  })()
  audioCache.set(k, v)
  return v
  })
}

type Msg = { role: 'system' | 'user' | 'assistant'; content: string }
/** Evon chat completion. Thinking disabled and short outputs to minimise tokens. */
async function complete(messages: Msg[], extra: Record<string, unknown> = {}) {
  const res = await call('llm', '/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: GNANI_MODELS.llm, messages, temperature: 0.1, max_tokens: 500, reasoning_effort: 'none', ...extra }),
  }, 25_000)
  return (await res.json()) as { choices?: { message?: { content?: string | null; tool_calls?: { function?: { name?: string; arguments?: string } }[] } }[] }
}

const evonFlight = singleFlight<Awaited<ReturnType<typeof complete>>>()
const replies = new BoundedCache<Awaited<ReturnType<typeof complete>>>(100, 1000000, 300000, v => JSON.stringify(v).length * 2)
export async function evon(who: Parameters<typeof takeUsage>[1], messages: Msg[], extra: Record<string, unknown> = {}) {
  const id = hash(who.who, JSON.stringify([messages, extra]))
  return evonFlight(id, async () => {
    const cached = replies.get(id)
    if (cached) return cached
    if (!evonEnabled() || !(await takeUsage('llm', who))) throw new Error('limit')
    const result = await complete(messages, extra)
    replies.set(id, result)
    return result
  })
}
