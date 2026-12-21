/**
 * Durable, atomic usage accounting. Each paid call claims a numbered slot document whose `key`
 * is unique (`day:service:subject:n`); the database's unique index makes concurrent claims of
 * the same slot fail, so the count can never exceed the limit, across restarts and instances.
 */
export type SlotStore = {
  count(day: string, service: string, subject: string): Promise<number>
  create(key: string, day: string, service: string, subject: string): Promise<string | number>
  remove(id: string | number): Promise<void>
}
export const usageDay = (d = new Date()) => d.toISOString().slice(0, 10)

async function claim(store: SlotStore, day: string, service: string, subject: string, limit: number) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const n = await store.count(day, service, subject)
    if (n >= limit) return null
    try { return await store.create(`${day}:${service}:${subject}:${n + 1}`, day, service, subject) }
    catch { /* another request claimed slot n+1; recount (database retry, not a paid retry) */ }
  }
  return null
}

/** Claims one slot per subject (e.g. user, guest IP, global). All-or-nothing: partial claims are rolled back. */
export async function reserve(store: SlotStore, service: string, subjects: { subject: string; limit: number }[], day = usageDay()) {
  const got: (string | number)[] = []
  for (const s of subjects) {
    const id = await claim(store, day, service, s.subject, s.limit)
    if (id === null) { await Promise.all(got.map(g => store.remove(g).catch(() => {}))); return { ok: false as const, blockedBy: s.subject } }
    got.push(id)
  }
  return { ok: true as const }
}

// One shared lifetime slot per attempted provider request. The sentinel sorts
// after every ISO day, so rolling daily cleanup cannot remove these records.
export function lifetimeLimit(calls: number, budgetPaise: number, maxCallPaise: number) {
  if (![calls, budgetPaise, maxCallPaise].every(n => Number.isSafeInteger(n) && n > 0) || maxCallPaise < 270) return 0
  return Math.min(calls, Math.floor(budgetPaise / maxCallPaise))
}
export async function reservePaid(store: SlotStore, service: string, subjects: { subject: string; limit: number }[], limit: number, day = usageDay()) {
  if (!limit || !(await reserve(store, service, subjects, day)).ok) return false
  // Retain the per-service reservations and also enforce an aggregate daily cap.
  const shared = subjects.map(({subject,limit}) => ({subject: 'combined:' + subject, limit}))
  if (!(await reserve(store, 'llm', shared, day)).ok) return false
  // Never release an attempted call after a timeout or provider error.
  return (await reserve(store, 'llm', [{subject:'all-providers', limit}], 'lifetime')).ok
}

export function singleFlight<T>() {
  const pending = new Map<string, Promise<T>>()
  return (id: string, task: () => Promise<T>) => {
    const existing = pending.get(id)
    if (existing) return existing
    if (pending.size >= 64) throw new Error('limit')
    const request = Promise.resolve().then(task).finally(() => pending.delete(id))
    pending.set(id, request)
    return request
  }
}
