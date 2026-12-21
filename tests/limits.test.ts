import test from 'node:test'
import assert from 'node:assert/strict'
import { lifetimeLimit, reservePaid, singleFlight, type SlotStore } from '../src/lib/usage-limiter.ts'
import { schedule, balanceAfter, analyzeLoan, compareOffers, type Offer } from '../src/lendora/lib/engine.ts'

test('opening principal, high APR and comparable funding', () => {
  const loan = { principal:12000, rate:0, tenure:12, structure:'emi' as const }
  assert.equal(balanceAfter(schedule(loan),0),12000)
  assert.ok(Math.abs(analyzeLoan({...loan, tenure:1, processingFeePct:60}).apr!.nominal-1800)<0.001)
  const offers = [500000,250000].map(principal=>({principal,rate:12,tenure:60,processingFee:0,otherFees:0} as Offer))
  const rows = compareOffers(offers,500000)
  assert.equal(rows[1].lowestTotalCost,false)
  assert.equal(rows[1].fundingGap,250000)
})
test('lifetime budget survives daily cleanup and spans services', async () => {
  const keys = new Set<string>()
  const store:SlotStore={
    async count(d,s,u){return [...keys].filter(k=>k.startsWith([d,s,u,''].join(':'))).length},
    async create(k){if(keys.has(k))throw Error();keys.add(k);return k},
    async remove(k){keys.delete(String(k))}
  }
  assert.equal(lifetimeLimit(4,0,300),0)
  const max = lifetimeLimit(4,600,300)
  const daily = [{subject:'*',limit:20}]
  assert.equal(await reservePaid(store,'stt',daily,max,'2026-01-01'),true)
  for(const k of keys) if(k.startsWith('2026'))keys.delete(k)
  const results = await Promise.all(['tts','llm','stt'].map(s=>reservePaid(store,s,daily,max,'2026-02-01')))
  assert.equal(results.filter(Boolean).length,1)
})
test('duplicate requests coalesce without retry on failure', async () => {
  const run = singleFlight<number>()
  let calls=0
  const task=async()=>++calls
  assert.deepEqual(await Promise.all([run('a',task),run('a',task),run('b',task)]),[1,1,2])
  await assert.rejects(run('a',async()=>{ calls++;throw Error() }))
  assert.equal(calls,3)
})
