import {BoundedCache} from './bounded-cache'
import { clientKey } from './api'
export * from './request-body'
import 'server-only'
import { createHmac, randomUUID, timingSafeEqual, createHash } from 'node:crypto'
import { cookies } from 'next/headers'
import { requireUser, rateLimit, fail } from './api'

const ANON = 'lendora-anon'
const secret = () => process.env.PAYLOAD_SECRET || (() => { throw new Error('Missing server signing secret') })()
const sign = (id: string) => createHmac('sha256', secret()).update(`anon:${id}`).digest('base64url').slice(0, 32)
/** Server-signed anonymous session id for guests (cannot be forged; a cleared cookie just gets a new id, and per-IP + global limits still apply). */
async function anonId() {
  const jar = await cookies()
  const raw = jar.get(ANON)?.value ?? ''
  const [id, mac] = raw.split('.')
  if (id && mac && /^[a-zA-Z0-9_-]{32}$/.test(mac) && timingSafeEqual(Buffer.from(mac), Buffer.from(sign(id)))) return id
  const fresh = randomUUID()
  jar.set(ANON, `${fresh}.${sign(fresh)}`, { httpOnly: true, secure: true, sameSite: 'none', partitioned: true, path: '/', maxAge: 60 * 60 * 24 * 30 })
  return fresh
}
/**
 * Client IP as seen by the nearest proxy: the right-most X-Forwarded-For entry. Entries a client
 * prepends are ignored, so spoofing the header cannot mint new identities. Hashed before use.
 */
export function proxyIp(req: Request) {
  const ip = clientKey(req)
  return createHash('sha256').update(ip).digest('hex').slice(0, 16)
}

export type Who = { user: Awaited<ReturnType<typeof requireUser>>; who: string; ip: string; guest: boolean }
/**
 * Common guard for every Autopilot route: verified identity, Assistant OFF enforcement,
 * and per-identity + per-IP rate limits. Identity never comes from client-controlled headers.
 */
export async function guard(req: Request, name: string, limit: number): Promise<{ error: Response } | Who> {
  const user = await requireUser()
  if (user && user.preferences?.assistantEnabled === false) return { error: fail(403, 'The assistant is turned off in your settings. Turn it on in Settings to use Autopilot.') }
  if (!user && (await cookies()).get('lendora-assistant')?.value === 'off') return { error: fail(403, 'The assistant is turned off in your settings.') }
  const ip = proxyIp(req)
  const who = user ? `u:${user.id}` : `g:${await anonId()}`
  if (!rateLimit(`${name}:${who}`, limit, 10 * 60_000) || !rateLimit(`${name}:ip:${ip}`, limit * 5, 10 * 60_000)) return { error: fail(429, 'Too many requests. Please wait a few minutes.') }
  return { user, who, ip, guest: !user }
}
export const tooLarge = () => fail(413, 'Request is too large.')

/** Short-lived duplicate-request cache keyed by verified identity + client request id. */
const recent = new BoundedCache<unknown>(200, 8000000, 120000, body=>JSON.stringify(body).length*2)
export function dedupe(who: string, id: unknown) {
  if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id)) return { key: null as string | null, hit: null as unknown }
  const key = `${who}:${id}`
  return { key, hit: recent.get(key) ?? null }
}
export const remember = (key: string | null, body: unknown) => { if (key) recent.set(key,body) }
