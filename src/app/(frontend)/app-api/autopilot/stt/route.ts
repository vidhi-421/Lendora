import { ok, fail, str } from '@/lib/api'
import { guard, readJson, TooLarge } from '@/lib/autopilot-server'
import { voiceEnabled, takeUsage, transcribe, gnaniMessage, PENDING } from '@/lib/gnani'
import { LANGS, type Lang } from '@/lendora/lib/agent'

import { recorderAudio } from '@/lib/voice-input'
const MAX_B64 = 1_400_000 // ~30 s of 16 kHz mono WAV, the Prisma REST limit

/** Gnani Prisma speech-to-text. Raw audio is forwarded once and never stored. */
export async function POST(req: Request) {
  const g = await guard(req, 'stt', 40); if ('error' in g) return g.error
  if (!voiceEnabled()) return fail(503, PENDING)
  let b: Record<string, unknown>
  try { b = await readJson(req, MAX_B64 + 4000) } catch (e) { if (e instanceof TooLarge) return fail(413, 'Recording is too long. Keep it under 30 seconds.'); throw e }
  const audio = typeof b.audio === 'string' ? b.audio : '', mime = str(b.mime, 40).split(';')[0]
  const wav = mime === 'audio/wav' ? recorderAudio(audio) : null
  if (!wav) return fail(400, 'Record up to 30 seconds of mono 16 kHz WAV audio.')
  const lang = typeof b.lang === 'string' && Object.hasOwn(LANGS, b.lang) ? (b.lang as Lang) : null
  const code = !lang ? 'indic-auto' : lang === 'hinglish' ? 'hi-IN,en-IN' : LANGS[lang].bcp
  try { return ok(await transcribe(g.who, wav, mime, code, () => takeUsage('stt', g))) }
  catch (e) { return fail((e as Error).message === 'limit' ? 429 : 502, gnaniMessage(e)) }
}
