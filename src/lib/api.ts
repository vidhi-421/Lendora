import { readJson } from './request-body'
import 'server-only'
import { appAuth } from './app-auth'

export const ok = (data: unknown, status = 200) => Response.json(data, { status })
export const fail = (status: number, message: string, fields?: Record<string, string>) => Response.json({ error: message, fields }, { status })

export async function body(req: Request): Promise<Record<string, unknown>> {
  return readJson(req)
}
export const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function passwordProblem(pw: string): string | undefined {
  if (pw.length < 8) return 'Use at least 8 characters.'
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Include at least one letter and one number.'
  if (pw.length > 128) return 'Use 128 characters or fewer.'
}

export async function requireUser() {
  const user = await appAuth.getUser()
  return user
}

/** Simple in-memory sliding-window limiter (per server instance). */
const runtime = globalThis as typeof globalThis & { lendoraHits?: Map<string, number[]> }
const hits = runtime.lendoraHits ??= new Map<string, number[]>()
export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now()
  if (hits.size >= 10000 && !hits.has(key)) {
    for (const [k, times] of hits) if ((times.at(-1) ?? 0) < now - 86400000) hits.delete(k)
    if (hits.size >= 10000) return false
  }
  const list = (hits.get(key) ?? []).filter(t => now - t < windowMs)
  if (list.length >= limit) { hits.set(key, list); return false }
  list.push(now); hits.set(key, list)
  return true
}
export const clientKey = (req: Request) => process.env.TRUST_PROXY === '1' ? req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim().slice(0, 64) || 'local' : 'local'

/** Password-reset email is sent through Resend only when configured server-side. */
export const emailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL)

