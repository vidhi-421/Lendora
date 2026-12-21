import { getPayloadClient } from '@/lib/payload'
import { body, str, ok, fail, EMAIL_RE, rateLimit, clientKey, emailConfigured } from '@/lib/api'

export async function GET() { return ok({ configured: emailConfigured() }) }

export async function POST(req: Request) {
  if (!emailConfigured()) return fail(503, 'Password reset by email isn’t configured on this site yet.')
  if (!rateLimit('forgot:' + clientKey(req), 5, 15 * 60_000)) return fail(429, 'Too many requests. Please wait a few minutes.')
  const b = await body(req).catch(() => null)
  if (!b) return fail(413, 'Request too large or unreadable.')
  const email = str(b.email, 254).toLowerCase()
  if (!EMAIL_RE.test(email)) return fail(400, 'Enter a valid email address.', { email: 'Enter a valid email address.' })
  const payload = await getPayloadClient()
  try {
    const token = await payload.forgotPassword({ collection: 'users', data: { email }, disableEmail: true })
    if (token) {
      const link = `${process.env.NEXT_PUBLIC_SITE_URL}/reset-password?token=${encodeURIComponent(String(token))}`
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: process.env.RESEND_FROM_EMAIL, to: email, subject: 'Reset your Lendora password', text: `Use this link to reset your Lendora password. It expires in 1 hour.\n\n${link}\n\nIf you didn’t request this, you can ignore this email.` }),
      })
      if (!r.ok) { payload.logger.error({ msg: 'reset email failed', status: r.status }); return fail(502, 'We couldn’t send the email. Please try again later.') }
    }
  } catch (e) { payload.logger.error({ msg: 'forgot failed', err: e instanceof Error ? e.message : '' }) }
  // Same response whether or not the account exists (prevents account enumeration).
  return ok({ ok: true })
}
