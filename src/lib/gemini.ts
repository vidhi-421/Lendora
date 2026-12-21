import 'server-only'

/**
 * Server-only Gemini client. The key is read from APP_GEMINI_API_KEY at request
 * time and sent only in a request header to Google; it never reaches the browser.
 *
 * Supports both Google AI Studio keys (generativelanguage.googleapis.com) and
 * Vertex AI express-mode keys (aiplatform.googleapis.com). Express-mode keys are
 * tried against Vertex first; APP_GEMINI_PROVIDER=gemini|vertex forces one.
 */
const ENDPOINTS = {
  gemini: (model: string) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
  vertex: (model: string) => `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent`,
}
type Provider = keyof typeof ENDPOINTS

export const geminiConfigured = () => Boolean(process.env.APP_GEMINI_API_KEY)

function providers(key: string): Provider[] {
  const forced = process.env.APP_GEMINI_PROVIDER
  if (forced === 'gemini' || forced === 'vertex') return [forced]
  return key.startsWith('AQ.') ? ['vertex', 'gemini'] : ['gemini']
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type GeminiResponse = any

export async function generateContent(model: string, body: unknown, timeoutMs = 30_000): Promise<GeminiResponse> {
  const key = process.env.APP_GEMINI_API_KEY
  if (!key) throw new Error('not-configured')
  let lastStatus = 0
  for (const p of providers(key).slice(0, 1)) {
    const res = await fetch(ENDPOINTS[p](model), {
      method: 'POST', redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify(body),
    })
    if (res.ok) return res.json()
    lastStatus = res.status
    // Wrong endpoint for this key type: try the next provider. Other errors are final.
    if (![401, 403, 404].includes(res.status)) break
  }
  throw new Error(`provider-${lastStatus}`)
}

export const responseText = (j: GeminiResponse): string =>
  (j?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('').trim()

export function providerErrorMessage(code: string) {
  if (code === 'provider-429') return 'The AI service is busy. Please retry in a moment.'
  if (code === 'provider-401' || code === 'provider-403') return 'The AI service rejected the server’s API key. An administrator needs to check APP_GEMINI_API_KEY.'
  return 'The assistant couldn’t respond right now. Please retry.'
}
