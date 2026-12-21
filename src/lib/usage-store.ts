import 'server-only'
import { getPayloadClient } from './payload'
import type { SlotStore } from './usage-limiter'

let lastCleanup = ''
/** Payload-backed slot store (trusted system writes; app users have no access to this collection). */
export function payloadSlotStore(): SlotStore {
  return {
    async count(day, service, subject) {
      const p = await getPayloadClient()
      if (day !== 'lifetime' && lastCleanup !== day) { lastCleanup = day; const cutoff = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10); void p.delete({ collection: 'api-usage', where: { and: [{ day: { less_than: cutoff } }, { day: { not_equals: 'lifetime' } }] }, overrideAccess: true }).catch(() => {}) }
      return (await p.count({ collection: 'api-usage', where: { and: [{ day: { equals: day } }, { service: { equals: service } }, { subject: { equals: subject } }] }, overrideAccess: true })).totalDocs
    },
    async create(key, day, service, subject) {
      const p = await getPayloadClient()
      return (await p.create({ collection: 'api-usage', data: { key, day, service: service as 'stt', subject }, overrideAccess: true })).id
    },
    async remove(id) { await (await getPayloadClient()).delete({ collection: 'api-usage', id, overrideAccess: true }) },
  }
}
