'use client'
import dynamic from 'next/dynamic'

// The app reads sessionStorage and browser-only APIs, so render it on the client only.
const ClientApp = dynamic(() => import('./LendoraApp'), {
  ssr: false,
  loading: () => <div className="min-h-screen grid place-items-center text-sm text-slate">Loading Lendora…</div>,
})
export default ClientApp
