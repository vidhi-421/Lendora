export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NEXT_PHASE !== 'phase-production-build' &&
    process.env.LENDORA_SQLITE_URL && process.env.LENDORA_REMINDER_DB) {
    const host=globalThis as typeof globalThis & { lendoraClock?: ReturnType<typeof setInterval> }
    host.lendoraClock ??= (await import('./lib/reminder-store')).startClock()
  }
}
