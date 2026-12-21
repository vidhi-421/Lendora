'use client'
import { useState } from 'react'
import Script from 'next/script'
import { flushPendingOpen } from '../lib/botpress'

const INJECT_SRC = 'https://cdn.botpress.cloud/webchat/v5.0/inject.js'
const CONFIG_SRC = 'https://files.bpcontent.cloud/2026/11/22/18/20261122182945-Q9LX0P73.js'

/** Loads the Botpress inject script, then the Lendora Loan Guide config, once per page session. */
export function BotpressWebchat() {
  const [injected, setInjected] = useState(false)
  return (
    <>
      <Script id="botpress-inject" src={INJECT_SRC} strategy="afterInteractive" onReady={() => setInjected(true)} />
      {injected && (
        <Script
          id="botpress-config"
          src={CONFIG_SRC}
          strategy="afterInteractive"
          onReady={() => {
            const bp = window.botpress
            if (!bp) return
            bp.on('webchat:initialized', flushPendingOpen)
            bp.on('webchat:ready', flushPendingOpen)
            flushPendingOpen()
          }}
        />
      )}
    </>
  )
}
