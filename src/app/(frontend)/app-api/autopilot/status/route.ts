import { headers } from 'next/headers'
import { ok } from '@/lib/api'
import { getPayloadClient } from '@/lib/payload'
import { gnaniConfigured, voiceEnabled, limits, usageSnapshot, GNANI_MODELS, GNANI_BASE, GNANI_LANGS, PENDING } from '@/lib/gnani'
import { analyzeLoan } from '@/lendora/lib/engine'
import { toolNames } from '@/lendora/lib/agent'

/** Integration status. Everyone sees whether voice is available; details are for Payload admins only. Never returns secrets. */
export async function GET() {
  const configured = gnaniConfigured()
  const base = { gnani: { configured, enabled: voiceEnabled(), message: configured ? 'Gnani API key present (not yet verified by a live call)' : PENDING } }
  const payload = await getPayloadClient().catch(() => null)
  if (!payload) return ok({ ...base, admin: false })
  let admin = false
  try { const { user } = await payload.auth({ headers: await headers() }); admin = user?.collection === 'admins' } catch {}
  if (!admin) return ok({ ...base, admin: false })
  let engine = 'error'
  try { engine = Math.abs(analyzeLoan({ principal: 500000, rate: 12, tenure: 60, structure: 'emi' }).regularPayment - 11122.22) < 0.01 ? 'ok (self-test passed)' : 'self-test mismatch' } catch {}
  let db = 'error'
  try { await payload.count({ collection: 'calculations', overrideAccess: true }); db = 'Payload connected' } catch {}
  return ok({
    ...base, admin: true,
    models: { stt: GNANI_MODELS.stt, llm: GNANI_MODELS.llm, tts: GNANI_MODELS.tts, baseUrl: GNANI_BASE, languages: GNANI_LANGS },
    agentTools: { mode: 'Deterministic Lendora workflow controller; Gnani Evon tool calling used only for extraction fallback', tools: toolNames() },
    telephony: 'Not enabled (no outbound calling configured)',
    database: db, engine, limits: limits(), usage: await usageSnapshot(),
    setup: configured ? [] : ['Use server environment variables or .env.local.', 'Add GNANI_API_KEY with a key from the Gnani API dashboard (app.gnani.ai/voice).', 'Optional: GNANI_TTS_VOICE (Timbre v3.0 voice name), GNANI_DAILY_LIMIT_PER_USER, GNANI_DAILY_LIMIT_GLOBAL.', 'Reload the app; this panel will show the key as present.'],
  })
}
