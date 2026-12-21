import { appAuth } from '@/lib/app-auth'
import { ok } from '@/lib/api'
export async function POST() { await appAuth.logout(); return ok({ ok: true }) }
