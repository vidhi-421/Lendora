import { guard } from '@/lib/autopilot-server'
import { takeUsage } from '@/lib/gnani'
import { getPayloadClient } from '@/lib/payload'
import { body, str, ok, fail, requireUser, rateLimit, clientKey } from '@/lib/api'
import { callModel, gatherFacts, cleanHistory, saveTurn } from '@/lib/assistant'
import { geminiConfigured as configured, providerErrorMessage } from '@/lib/gemini'

export async function GET() {
  const user = await requireUser()
  if (user?.preferences?.assistantEnabled === false) return fail(403, "Assistant is off.")
  if (!user || user.preferences?.saveAssistantHistory === false) return ok({ configured: configured(), history: [] })
  const payload = await getPayloadClient()
  const r = await payload.find({ collection: 'assistant-messages', where: { owner: { equals: user.id } }, sort: '-createdAt', limit: 40, depth: 0, user, overrideAccess: false })
  return ok({ configured: configured(), history: r.docs.reverse().map(d => ({ role: d.role, content: d.content, at: Date.parse(d.createdAt) })) })
}

export async function POST(req: Request) {
  if (!configured()) return fail(503, 'The Lendora Financial Assistant isn’t configured yet. An administrator needs to add an AI provider key.')
  const g = await guard(req, 'assistant', 8)
  if ('error' in g) return g.error
  const user = g.user
  const b = await body(req).catch(() => null)
  if (!b) return fail(413, 'Request too large or unreadable.')
  const message = str(b.message, 1500)
  if (!message) return fail(400, 'Type a question first.')

  // Facts: the screen the user is on (sent from client) + their own saved calculations (server-side, owner-scoped).
  const { facts, usedFacts } = await gatherFacts(user, b.context)
  const prior = cleanHistory(b.history)
  let reply: string
  if (process.env.ENABLE_GEMINI !== '1' || !(await takeUsage('llm', g))) return fail(429, 'AI budget unavailable.')
  try { reply = await callModel([...prior, { role: 'user', content: message }], facts) }
  catch (e) {
    const m = e instanceof Error ? e.message : ''
    ;(await getPayloadClient()).logger.warn({ msg: 'assistant provider error', code: m.slice(0, 40) }) // never log message content
    return fail(502, providerErrorMessage(m))
  }
  await saveTurn(user, message, reply)
  return ok({ reply, at: Date.now(), usedFacts })
}

export async function DELETE() {
  const user = await requireUser(); if (!user) return fail(401, 'Please sign in.')
  const payload = await getPayloadClient()
  await payload.delete({ collection: 'assistant-messages', where: { owner: { equals: user.id } }, user, overrideAccess: false })
  return ok({ ok: true })
}
