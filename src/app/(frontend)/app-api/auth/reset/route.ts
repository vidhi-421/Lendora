import { getPayloadClient } from '@/lib/payload'
import { appAuth } from '@/lib/app-auth'
import { body, str, ok, fail, passwordProblem } from '@/lib/api'

export async function POST(req: Request) {
  const b = await body(req).catch(() => null)
  if (!b) return fail(413, 'Request too large or unreadable.')
  const token = str(b.token, 400), password = typeof b.password === 'string' ? b.password : ''
  if (!token) return fail(400, 'This reset link is missing its token. Request a new one.')
  const pw = passwordProblem(password); if (pw) return fail(400, pw, { password: pw })
  const payload = await getPayloadClient()
  try {
    const res = await payload.resetPassword({ collection: 'users', data: { token, password }, overrideAccess: true })
    if (res.token) await appAuth.setSession(res.token)
    return ok({ ok: true })
  } catch { return fail(400, 'This reset link is invalid or has expired. Request a new one.') }
}
