import 'server-only'
import { cookies } from 'next/headers'
import { JWTAuthentication } from 'payload'
import { getPayloadClient } from './payload'
import type { User } from '@/payload-types'

export const APP_SESSION = 'app-session'
const MAX_AGE = 60 * 60 * 24 // keep in sync with Users auth.tokenExpiration

/** App-user auth isolated from Payload Admin auth (separate cookie + collection check). */
export function createAppAuth(collection: 'users') {
  async function getUser(): Promise<(User & { collection: 'users' }) | null> {
    const token = (await cookies()).get(APP_SESSION)?.value
    if (!token) return null
    const payload = await getPayloadClient()
    try {
      // Use Payload's own JWT strategy directly with isolated headers: the platform's
      // global strategy list contains only the CMS admin OAuth strategy.
      const { user } = await JWTAuthentication({ headers: new Headers({ Authorization: `JWT ${token}` }), payload, strategyName: 'app-jwt', isGraphQL: false } as Parameters<typeof JWTAuthentication>[0])
      if (!user || user.collection !== collection) return null
      return user as User & { collection: 'users' }
    } catch {
      return null
    }
  }
  async function setSession(token: string) {
    // SameSite=None + Partitioned so the session works inside the Make preview iframe.
    (await cookies()).set(APP_SESSION, token, { httpOnly: true, secure: true, sameSite: 'none', partitioned: true, path: '/', maxAge: MAX_AGE })
  }
  async function login(email: string, password: string) {
    const payload = await getPayloadClient()
    const res = await payload.login({ collection, data: { email, password } })
    if (!res.token) throw new Error('No token')
    await setSession(res.token)
    return res.user
  }
  async function logout() {
    (await cookies()).set(APP_SESSION, '', { httpOnly: true, secure: true, sameSite: 'none', partitioned: true, path: '/', maxAge: 0 })
  }
  return { getUser, login, logout, setSession }
}

export const appAuth = createAppAuth('users')
