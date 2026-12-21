import { fail, str } from '@/lib/api'
import { guard, readJson, TooLarge, tooLarge } from '@/lib/autopilot-server'
import { voiceEnabled, takeUsage, synthesize, gnaniMessage, PENDING } from '@/lib/gnani'
import { LANGS, type Lang } from '@/lendora/lib/agent'

/** Gnani Timbre text-to-speech for a visible assistant reply. Requested explicitly by the client only. */
export async function POST(req: Request) {
  const g = await guard(req, 'tts', 60); if ('error' in g) return g.error
  if (!voiceEnabled()) return fail(503, PENDING)
  let b: Record<string, unknown>
  try { b = await readJson(req, 8_000) } catch (e) { if (e instanceof TooLarge) return tooLarge(); throw e }
  const text = str(b.text, 1500)
  if (!text) return fail(400, 'Nothing to speak.')
  const lang = typeof b.lang === 'string' && Object.hasOwn(LANGS, b.lang) ? (b.lang as Lang) : 'en'
  try { return new Response(new Uint8Array(await synthesize(g.who, text, LANGS[lang].bcp, () => takeUsage('tts', g))), { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, no-store' } }) }
  catch (e) { return fail((e as Error).message === 'limit' ? 429 : 502, gnaniMessage(e)) }
}
