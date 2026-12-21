import { appAuth } from '@/lib/app-auth'
import { body, str, ok, fail, rateLimit, clientKey } from '@/lib/api'

export async function POST(req: Request) {
  const b = await body(req).catch(() => null)
  if (!b) return fail(413, 'Request too large or unreadable.')
  const email = str(b.email, 254).toLowerCase(), password = typeof b.password === 'string' ? b.password : ''
  if (!email || !password) return fail(400, 'Enter your email and password.', { ...(email ? {} : { email: 'Enter your email.' }), ...(password ? {} : { password: 'Enter your password.' }) })
  if (!rateLimit('login:' + clientKey(req) + email, 10, 10 * 60_000)) return fail(429, 'Too many attempts. Please wait a few minutes.')
  try { await appAuth.login(email, password); return ok({ ok: true }) }
  catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (/locked/i.test(msg)) return fail(423, 'This account is temporarily locked after too many attempts. Try again in 10 minutes.')
    return fail(401, 'Email or password is incorrect.')
  }
}
