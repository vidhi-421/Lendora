import { getPayloadClient } from '@/lib/payload'
import { appAuth } from '@/lib/app-auth'
import { body, ok, fail, requireUser, passwordProblem } from '@/lib/api'

export async function POST(req: Request) {
  const user = await requireUser(); if (!user) return fail(401, 'Please sign in.')
  const b = await body(req).catch(() => null)
  if (!b) return fail(413, 'Request too large or unreadable.')
  const current = typeof b.current === 'string' ? b.current : '', next = typeof b.next === 'string' ? b.next : ''
  const pw = passwordProblem(next); if (pw) return fail(400, pw, { next: pw })
  if (current === next) return fail(400, 'Choose a password different from the current one.', { next: 'Must differ from current password.' })
  const payload = await getPayloadClient()
  try { await payload.login({ collection: 'users', data: { email: user.email, password: current } }) } catch { return fail(400, 'Current password is incorrect.', { current: 'Current password is incorrect.' }) }
  await payload.update({ collection: 'users', id: user.id, data: { password: next }, user, overrideAccess: false })
  await appAuth.login(user.email, next)
  return ok({ ok: true })
}
