'use client'

// Minimal surface of the Botpress Webchat v5 global used by Lendora.
type BotpressGlobal = {
  initialized: boolean
  open: () => void
  close: () => void
  on: (event: string, cb: () => void) => void
}
declare global {
  interface Window { botpress?: BotpressGlobal }
}

let pendingOpen = false

/** Opens the Lendora Loan Guide; if the widget is still loading, opens it once ready. */
export function openLendoraChat() {
  const bp = typeof window !== 'undefined' ? window.botpress : undefined
  if (bp?.initialized) bp.open()
  else pendingOpen = true
}

export function closeLendoraChat() {
  pendingOpen = false
  const bp = typeof window !== 'undefined' ? window.botpress : undefined
  if (bp?.initialized) bp.close()
}

export function flushPendingOpen() {
  if (!pendingOpen) return
  const bp = window.botpress
  if (!bp?.initialized) return
  pendingOpen = false
  bp.open()
}
