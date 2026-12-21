import {openInbox,ownerKey} from '@/lib/reminder-store'
import { getPayloadClient } from '@/lib/payload'
import { appAuth } from '@/lib/app-auth'
import { body, str, ok, fail, requireUser } from '@/lib/api'

const view = (u: { id: string | number; name: string; email: string; preferences?: Record<string, unknown> | null; createdAt: string }) =>
  ({ id: u.id, name: u.name, email: u.email, createdAt: u.createdAt, preferences: { showDemoData: u.preferences?.showDemoData !== false, assistantEnabled: u.preferences?.assistantEnabled !== false, saveAssistantHistory: u.preferences?.saveAssistantHistory !== false } })

export async function GET() {
  const user = await requireUser(); if (!user) return fail(401, 'Please sign in.')
  return ok(view(user))
}

export async function PATCH(req: Request) {
  const user = await requireUser(); if (!user) return fail(401, 'Please sign in.')
  const b = await body(req).catch(() => null)
  if (!b) return fail(413, 'Request too large or unreadable.')
  const data: { name?: string; preferences?: Record<string, boolean> } = {}
  if ('name' in b) { const n = str(b.name, 80); if (!n) return fail(400, 'Name can’t be empty.', { name: 'Enter your name.' }); data.name = n }
  if (b.preferences && typeof b.preferences === 'object') {
    const p = b.preferences as Record<string, unknown>, cur = view(user).preferences
    data.preferences = { ...cur }
    for (const k of ['showDemoData', 'assistantEnabled', 'saveAssistantHistory'] as const) if (typeof p[k] === 'boolean') data.preferences[k] = p[k] as boolean
  }
  const payload = await getPayloadClient()
  const u = await payload.update({ collection: 'users', id: user.id, data, user, overrideAccess: false })
  if (u.preferences?.assistantEnabled === false && process.env.LENDORA_REMINDER_DB && process.env.LENDORA_SQLITE_URL) {
    const db=openInbox()
    try { db.clear(ownerKey(user));db.clearRisks(ownerKey(user)) } finally { db.close() }
  }
  return ok(view(u))
}

/** Permanently deletes the account and all owned records after password confirmation. */
export async function DELETE(req: Request) {
  const user = await requireUser(); if (!user) return fail(401, 'Please sign in.')
  const b = await body(req).catch(() => null)
  if (!b) return fail(413, 'Request too large or unreadable.')
  const password = typeof b.password === 'string' ? b.password : ''
  const payload = await getPayloadClient()
  try { await payload.login({ collection: 'users', data: { email: user.email, password } }) } catch { return fail(400, 'Password is incorrect.', { password: 'Password is incorrect.' }) }
  await payload.delete({ collection: 'calculations', where: { owner: { equals: user.id } }, user, overrideAccess: false })
  await payload.delete({ collection: 'assistant-messages', where: { owner: { equals: user.id } }, user, overrideAccess: false })
  if (process.env.LENDORA_REMINDER_DB && process.env.LENDORA_SQLITE_URL) { const db=openInbox(); try { db.clear(ownerKey(user));db.clearRisks(ownerKey(user)) } finally { db.close() } }
  await payload.delete({ collection: 'users', id: user.id, user, overrideAccess: false })
  await appAuth.logout()
  return ok({ ok: true })
}
