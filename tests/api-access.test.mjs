// Integration test against the running dev server: node --test tests/api-access.test.mjs
// Verifies route protection, owner-scoped data access and assistant configuration handling.
import { test } from 'node:test'
import assert from 'node:assert/strict'

const BASE = process.env.LENDORA_URL ?? `http://localhost:${process.env.PORT ?? 3000}`
const api = (p, init = {}, token) => fetch(BASE + p, { redirect: 'manual', ...init, headers: { 'Content-Type': 'application/json', ...(token ? { Cookie: `app-session=${token}` } : {}), ...(init.headers ?? {}) } })
const sessionFrom = r => (r.headers.getSetCookie?.() ?? []).map(c => /^app-session=([^;]+)/.exec(c)?.[1]).find(Boolean)
async function signup(tag) {
  const email = `test-${tag}-${Date.now()}@example.com`
  const r = await api('/app-api/auth/signup', { method: 'POST', body: JSON.stringify({ name: `Test ${tag}`, email, password: 'Secure123', terms: true }) })
  assert.equal(r.status, 201)
  return sessionFrom(r)
}
const cleanup = t => api('/app-api/account', { method: 'DELETE', body: JSON.stringify({ password: 'Secure123' }) }, t)

test('protected app route redirects signed-out visitors to sign-in', async () => {
  const r = await api('/app/reports')
  assert.equal(r.status, 307)
  assert.match(r.headers.get('location') ?? '', /\/sign-in\?next=%2Fapp%2Freports/)
})
test('signup validates fields server-side', async () => {
  const r = await api('/app-api/auth/signup', { method: 'POST', body: JSON.stringify({ name: '', email: 'x', password: '1', terms: false }) })
  assert.equal(r.status, 400)
  const j = await r.json()
  assert.ok(j.fields.name && j.fields.email && j.fields.password && j.fields.terms)
})
test('calculations are private to their owner', async () => {
  const a = await signup('a'), b = await signup('b')
  try {
    const saved = await (await api('/app-api/calculations', { method: 'POST', body: JSON.stringify({ tool: 'decoder', title: 'T', summary: [], inputs: {} }) }, a)).json()
    assert.equal((await (await api('/app-api/calculations', {}, b)).json()).length, 0)
    assert.equal((await api(`/app-api/calculations/${saved.id}`, { method: 'DELETE' }, b)).status, 404)
    assert.equal((await api('/app-api/calculations')).status, 401)
    assert.equal((await (await api('/app-api/calculations', {}, a)).json()).length, 1)
  } finally { await cleanup(a); await cleanup(b) }
})
test('assistant never fabricates a reply when the provider is not configured', async () => {
  const s = await (await api('/app-api/assistant')).json()
  const r = await api('/app-api/assistant', { method: 'POST', body: JSON.stringify({ message: 'hello' }) })
  if (!s.configured) assert.equal(r.status, 503)
  else assert.notEqual(r.status, 500)
})
