import { getPayloadClient } from '@/lib/payload'
import { appAuth } from '@/lib/app-auth'
import { body, str, ok, fail, EMAIL_RE, passwordProblem, rateLimit, clientKey } from '@/lib/api'

export async function POST(req: Request) {
  if (!rateLimit('signup:' + clientKey(req), 10, 15 * 60_000)) return fail(429, 'Too many attempts. Please wait a few minutes.')
  const b = await body(req).catch(() => null)
  if (!b) return fail(413, 'Request too large or unreadable.')
  const name = str(b.name, 80), email = str(b.email, 254).toLowerCase(), password = typeof b.password === 'string' ? b.password : ''
  const fields: Record<string, string> = {}
  if (!name) fields.name = 'Enter your name.'
  if (!EMAIL_RE.test(email)) fields.email = 'Enter a valid email address.'
  const pw = passwordProblem(password); if (pw) fields.password = pw
  if (b.terms !== true) fields.terms = 'Please accept the terms to continue.'
  if (Object.keys(fields).length) return fail(400, 'Please fix the highlighted fields.', fields)
  const payload = await getPayloadClient()
  try {
    await payload.create({ collection: 'users', overrideAccess: false, data: { name, email, password, termsAcceptedAt: new Date().toISOString() } })
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (/unique|already|registered/i.test(msg) || /email/i.test(msg)) return fail(409, 'An account with this email already exists.', { email: 'This email is already registered. Try signing in.' })
    payload.logger.error({ msg: 'signup failed', err: msg })
    return fail(500, 'We couldn’t create your account. Please try again.')
  }
  try { await appAuth.login(email, password) } catch { return fail(500, 'Account created, but sign-in failed. Please sign in.') }
  return ok({ ok: true }, 201)
}
