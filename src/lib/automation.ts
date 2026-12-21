import 'server-only'

/**
 * Proactive automation architecture (extensible, disabled by default).
 * Events are dispatched only to handlers for users who explicitly opted in. No handler sends
 * notifications or calls today: there is no scheduler, notification channel or Gnani
 * telephony permission configured, so dispatch reports `delivered: false` rather than
 * simulating a delivery.
 */
export type AutomationEvent =
  | { type: 'statement_uploaded'; userId: string | number; docName: string }
  | { type: 'profile_changed'; userId: string | number; fields: string[] }
  | { type: 'emi_due'; userId: string | number; dueDate: string; amount: number }
  | { type: 'shortfall_detected'; userId: string | number; month: number; amount: number }
  | { type: 'discrepancy_found'; userId: string | number; count: number }
  | { type: 'interest_saving_opportunity'; userId: string | number; estimatedSaving: number }

type Handler = (e: AutomationEvent) => Promise<{ delivered: boolean; channel: string }>
const handlers = new Map<AutomationEvent['type'], Handler[]>()
export const onAutomationEvent = (type: AutomationEvent['type'], h: Handler) => handlers.set(type, [...(handlers.get(type) ?? []), h])

export async function emitAutomationEvent(e: AutomationEvent, optedIn: boolean) {
  if (!optedIn) return { delivered: false, reason: 'User has not opted in to proactive notifications.' }
  const hs = handlers.get(e.type) ?? []
  if (!hs.length) return { delivered: false, reason: 'No notification channel is configured.' }
  const results = await Promise.all(hs.map(h => h(e).catch(() => ({ delivered: false, channel: 'error' }))))
  return { delivered: results.some(r => r.delivered), results }
}
