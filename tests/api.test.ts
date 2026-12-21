import {scanFixture} from './scan-fixture.ts'
import {indiaDay} from '../src/lendora/lib/dates.ts'
import { makePdf } from './pdf-fixture.ts'
// Live HTTP tests against a running Lendora server (dev or preview). No paid AI calls:
// Use a dedicated offline loopback server with a separate database.
// Run: LENDORA_TEST_URL=http://localhost:3000 node --test tests/api.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'

const BASE = process.env.LENDORA_TEST_URL
const skip = !BASE && 'LENDORA_TEST_URL not set'
type R = { status: number; json: any; cookies: string[] }
async function call(path: string, init: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {}): Promise<R> {
  const r = await fetch(BASE + path, { method: init.method ?? (init.body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', ...(init.cookie ? { cookie: init.cookie } : {}), ...(init.headers ?? {}) }, body: init.body === undefined ? undefined : typeof init.body === 'string' ? init.body : JSON.stringify(init.body) })
  return { status: r.status, json: await r.json().catch(() => null), cookies: r.headers.getSetCookie() }
}
const jar = (cs: string[]) => cs.map(c => c.split(';')[0]).join('; ')
async function signup() {
  const email = `autotest+${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`, password = 'Testpass123'
  const r = await call('/app-api/auth/signup', { body: { name: 'Autotest', email, password, terms: true } })
  assert.equal(r.status, 201, JSON.stringify(r.json)); return { cookie: jar(r.cookies), password, email }
}
const cleanup = (u: { cookie: string; password: string }) => call('/app-api/account', { method: 'DELETE', cookie: u.cookie, body: { password: u.password } })

test('request body limit enforced without Content-Length (chunked)', { skip }, async () => {
  const big = JSON.stringify({ text: 'a'.repeat(300_000) })
  const status = await new Promise<number>((res, rej) => {
    const u = new URL(BASE + '/app-api/autopilot')
    const req = request({ hostname: u.hostname, port: u.port, path: u.pathname, method: 'POST', headers: { 'content-type': 'application/json', 'transfer-encoding': 'chunked' } }, r => { r.resume(); res(r.statusCode ?? 0) })
    req.on('error', rej); for (let i = 0; i < big.length; i += 16384) req.write(big.slice(i, i + 16384)); req.end()
  })
  assert.equal(status, 413)
})

test('rate limit cannot be bypassed by spoofing X-Forwarded-For', { skip }, async () => {
  const first = await call('/app-api/autopilot', { body: { text: 'hi' } })
  const cookie = jar(first.cookies); assert.match(cookie, /lendora-anon=/)
  let limited = 0
  for (let i = 0; i < 125; i++) { const r = await call('/app-api/autopilot', { cookie, body: { text: 'hi' }, headers: { 'x-forwarded-for': `10.${i}.0.1, 203.0.113.9` } }); if (r.status === 429) limited++ }
  assert.ok(limited > 0, 'session limit applies despite a different spoofed client IP each request')
  const forged = await call('/app-api/autopilot', { cookie: 'lendora-anon=00000000-0000-0000-0000-000000000000.forgedsignatureforgedsignature00', body: { text: 'hi' } })
  assert.ok(forged.cookies.some(c => c.startsWith('lendora-anon=') && !c.includes('forged')), 'forged anonymous id is replaced')
})

test('Assistant OFF enforced server-side on every Autopilot route', { skip }, async () => {
  const u = await signup()
  try {
    assert.equal((await call('/app-api/account', { method: 'PATCH', cookie: u.cookie, body: { preferences: { assistantEnabled: false } } })).status, 200)
    for (const [path, body] of [['/app-api/autopilot', { text: 'loan 5 lakh' }], ['/app-api/autopilot/stt', { audio: 'AAAA', mime: 'audio/wav' }], ['/app-api/autopilot/tts', { text: 'hello' }], ['/app-api/autopilot/documents', { docs: [{ kind: 'offer', name: 'a', text: 'Interest rate 12%' }] }]] as const)
      assert.equal((await call(path, { cookie: u.cookie, body })).status, 403, path)
    const pdf = await fetch(BASE + '/app-api/autopilot/pdf', { method: 'POST', headers: { 'content-type': 'application/pdf', cookie: u.cookie }, body: '%PDF-1.4' })
    assert.equal(pdf.status, 403)
    // Standalone calculators and saved reports keep working.
    assert.equal((await call('/app-api/calculations', { cookie: u.cookie })).status, 200)
  } finally { await cleanup(u) }
})

test('cross-user report isolation', { skip }, async () => {
  const a = await signup(), b = await signup()
  try {
    const saved = await call('/app-api/calculations', { cookie: a.cookie, body: { tool: 'decoder', title: 'Autopilot isolation test', summary: [['EMI', '₹1']], inputs: { autopilot: { v: 2, state: { f: {} } } } } })
    assert.equal(saved.status, 201)
    const listB = await call('/app-api/calculations', { cookie: b.cookie })
    assert.ok(!listB.json.some((x: { id: unknown }) => String(x.id) === String(saved.json.id)))
    assert.equal((await call(`/app-api/calculations/${saved.json.id}`, { method: 'DELETE', cookie: b.cookie })).status, 404)
    assert.ok((await call('/app-api/calculations', { cookie: a.cookie })).json.some((x: { id: unknown }) => String(x.id) === String(saved.json.id)))
    assert.equal((await call('/app-api/calculations')).status, 401)
  } finally { await cleanup(a); await cleanup(b) }
})

test('paid routes refuse cleanly in offline mode (no provider call)', { skip }, async () => {
  const r = await call('/app-api/autopilot/stt', { body: { audio: 'AAAA', mime: 'audio/wav' } })
  assert.equal(r.status, 503); assert.match(r.json.error, /configuration pending/)
  const s = await call('/app-api/autopilot/status'); assert.equal(s.json.admin, false); assert.equal(JSON.stringify(s.json).includes('vach_'), false)
})

test('PDF route: text PDF extracted, non-PDF rejected', { skip }, async () => {
  const pdf = await fetch(BASE + '/app-api/autopilot/pdf', { method: 'POST', headers: { 'content-type': 'application/pdf' }, body: makePdf(['Loan amount Rs 500000', 'Interest rate 12%']) })
  assert.equal(pdf.status, 200)
  assert.match((await pdf.json()).text, /500000/)
  const bad = await fetch(BASE + '/app-api/autopilot/pdf', { method: 'POST', headers: { 'content-type': 'application/pdf' }, body: 'not a pdf' })
  assert.equal(bad.status, 422)
})

test('saved calculator survives logout and fresh login', { skip }, async () => {
  const u = await signup()
  try {
    const saved = await call('/app-api/calculations', { cookie: u.cookie, body: {
      tool: 'decoder', title: 'Reopen test', summary: 'Test loan', inputs: { principal: 500000 }
    } })
    assert.equal(saved.status, 201)
    const logout = await call('/app-api/auth/logout', { cookie: u.cookie, method: 'POST' })
    assert.equal(logout.status, 200)
    assert.ok(logout.cookies.some(c => c.startsWith('app-session=;')))
    assert.equal((await call('/app-api/calculations')).status, 401)
    const login = await call('/app-api/auth/login', { body: { email: u.email, password: u.password } })
    assert.equal(login.status, 200)
    u.cookie = jar(login.cookies)
    const list = await call('/app-api/calculations', { cookie: u.cookie })
    assert.equal(list.json.find((row: { id: unknown }) => row.id === saved.json.id)?.inputs.principal, 500000)
  } finally { await cleanup(u) }
})

test('local English OCR reads an image-only loan page', {skip}, async()=>{
  const r=await fetch(BASE+'/app-api/autopilot/pdf',{method:'POST',headers:{'content-type':'application/pdf'},body:await scanFixture()})
  assert.equal(r.status,200)
  const doc=await r.json()
  assert.equal(doc.ocr,true)
  assert.match(doc.text,/500000/)
  assert.match(doc.text,/12%/)
})
test('reminders require consent, stay private, and stop when disabled', {skip},async()=>{
  const url='/app-api/reminders', headers={'x-lendora-action':'reminder'}
  assert.equal((await call(url)).status,401)
  const user=await signup(),other=await signup()
  try{
    const {cookie}=user, body={first:indiaDay(),count:12,consent:true}
    assert.equal((await call(url,{cookie,headers,body:{...body,consent:false}})).status,400)
    assert.equal((await call(url,{cookie,body})).status,403)
    const ok=await call(url,{cookie,headers,body})
    assert.equal(ok.status,200)
    assert.ok(ok.json.next.ready)
    const risk=url+'?watch=risk'
    assert.equal((await call(risk,{cookie,headers,body:{...body,months:[13]}})).status,400)
    assert.ok((await call(risk,{cookie,headers,body:{...body,months:[1,4]}})).json.next.ready)
    assert.equal((await call(risk,{cookie:other.cookie})).json.next,null)
    assert.equal((await call(url,{cookie})).json.next.due,body.first)
    assert.equal((await call(url,{cookie:other.cookie})).json.next,null)
    assert.equal((await call('/app-api/account',{cookie,method:'PATCH',body:{preferences:{assistantEnabled:false}}})).status,200)
    assert.equal((await call(url,{cookie,headers,body})).status,403)
    await call('/app-api/account',{cookie,method:'PATCH',body:{preferences:{assistantEnabled:true}}})
    assert.equal((await call(url,{cookie})).json.next,null)
    assert.equal((await call(risk,{cookie})).json.next,null)
  } finally {await cleanup(user);await cleanup(other)}
})
test('guest Assistant OFF blocks deterministic and voice routes',{skip},async()=>{
  for(const path of ['','/stt','/tts','/documents']){
    assert.equal((await call('/app-api/autopilot'+path,{cookie:'lendora-assistant=off',body:{text:'hello'}})).status,403)
  }
})

