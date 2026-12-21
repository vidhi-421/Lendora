import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { recorderAudio } from '../src/lib/voice-input.ts'

// All dependencies with external side effects are replaced before importing the adapter.
test('offline voice adapter, caller isolation, replay, tools and failed requests', async t => {
  const hooks = registerHooks({
    resolve(name, ctx, next) {
      if (name === 'server-only') return { shortCircuit:true, url:'data:text/javascript,export default null' }
      if (name === './usage-store') return {shortCircuit:true,url:'data:text/javascript,export const payloadSlotStore=()=>({count:async()=>0,create:async()=>1})'}
      return next(['./bounded-cache','./usage-limiter'].includes(name) ? name+'.ts' : name, ctx)
    }
  })
  const env = {...process.env}
  t.after(()=>{hooks.deregister();process.env=env})
  const wave = Buffer.alloc(32044)
  wave.write('RIFF'); wave.writeUInt32LE(wave.length-8,4); wave.write('WAVEfmt ',8)
  wave.writeUInt32LE(16,16); wave.writeUInt16LE(1,20); wave.writeUInt16LE(1,22)
  wave.writeUInt32LE(16000,24); wave.writeUInt32LE(32000,28)
  wave.writeUInt16LE(2,32); wave.writeUInt16LE(16,34); wave.write('data',36); wave.writeUInt32LE(32000,40)
  assert.ok(recorderAudio(wave.toString('base64')))
  assert.equal(recorderAudio(Buffer.alloc(960046).toString('base64')),null)
  let calls=0
  t.mock.method(globalThis,'fetch',async (url:string, init:RequestInit)=>{
    calls++
    assert.ok(new Headers(init.headers).has('X-API-Key-ID'))
    assert.equal(init.redirect,'error')
    if (url.endsWith('/stt/v3')) {
      assert.equal((init.body as FormData).get('model'),'prisma-v3.0')
      return Response.json({transcript:'hello',detected_language_code:'en-IN'})
    }
    const body=JSON.parse(String(init.body))
    if (url.endsWith('/chat/completions')) {
      assert.equal(body.tools[0].type,'function')
      return Response.json({choices:[{message:{tool_calls:[{function:{name:'get_loan_requirements'}}]}}]})
    }
    assert.equal(body.model,'timbre-v3.0')
    return body.text==='fail' ? new Response(null,{status:429}) : new Response(wave)
  })
  Object.assign(process.env,{GNANI_API_KEY:'fixture',GNANI_LIFETIME_CALLS:'10',GNANI_MAX_CALL_PAISE:'300',GNANI_BUDGET_PAISE:'3000',GNANI_ENABLE_EVON:'1',LENDORA_OFFLINE:'1',LENDORA_ALLOW_PAID:'1'})
  const g=await import('../src/lib/gnani.ts')
  assert.equal(g.voiceEnabled(),false)
  process.env.LENDORA_OFFLINE='0'
  const budget=async()=>true
  const stt=()=>g.transcribe('A',wave,'audio/wav','indic-auto',budget)
  assert.equal((await Promise.all([stt(),stt()]))[0].detected,'en-IN')
  await stt()
  assert.equal(calls,1)
  for(const owner of ['A','A','B'])assert.deepEqual(await g.synthesize(owner,'hello','en-IN',budget),wave)
  assert.equal(calls,3)
  await assert.rejects(g.synthesize('B','fail','en-IN',budget))
  assert.equal(calls,4)
  const result=await g.evon({who:'A',guest:false,ip:'local'},[{role:'user',content:'hello'}],{tools:[{type:'function'}]})
  assert.equal(result.choices?.[0].message?.tool_calls?.[0].function?.name,'get_loan_requirements')
  assert.equal(calls,5)
})
