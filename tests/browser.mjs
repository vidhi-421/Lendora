// Isolated browser QA. The test server must run with LENDORA_OFFLINE=1.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const origin='http://127.0.0.1:3101'
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']})
try {
 for (const width of [390,1366]){
  const page=await browser.newPage({viewport:{width,height:844},acceptDownloads:true})
  page.setDefaultTimeout(60000)
  const errors=[]
  page.on('pageerror',e=>errors.push([e.name,e.message.replace(/vach_\S+/g,'[hidden]').slice(0,120)]))
  let spoken=0,transcribed=0
  await page.route('**/*',async route=>{
    const request=route.request(),u=new URL(request.url())
    if(u.origin!==origin) return request.resourceType()==='script' ? route.fulfill({body:'',contentType:'application/javascript'}) : route.abort()
    if(u.pathname==='/app-api/autopilot/status')return route.fulfill({json:{gnani:{enabled:true,configured:true}}})
    if(u.pathname==='/app-api/autopilot/stt'){
      const data=request.postDataJSON()
      assert.equal(data.mime,'audio/wav')
      assert.ok(Buffer.from(data.audio,'base64').length>8000)
      transcribed++
      return route.fulfill({json:{transcript:'Personal loan 500000, 12%, 60 months, income 50000, expenses 20000',detected:'en-IN'}})
    }
    if(u.pathname==='/app-api/autopilot/tts'){
      spoken++
      const audio=Buffer.alloc(16044)
      audio.write('RIFF');audio.writeUInt32LE(16036,4);audio.write('WAVEfmt ',8);audio.writeUInt32LE(16,16)
      audio.writeUInt16LE(1,20);audio.writeUInt16LE(1,22);audio.writeUInt32LE(16000,24);audio.writeUInt32LE(32000,28);audio.writeUInt16LE(2,32);audio.writeUInt16LE(16,34);audio.write('data',36);audio.writeUInt32LE(16000,40)
      for(let i=0;i<8000;i++)audio.writeInt16LE(Math.round(5000*Math.sin(2*Math.PI*440*i/16000)),44+i*2)
      return route.fulfill({body:audio,contentType:'audio/wav'})
    }
    return route.continue()
  })
  await page.addInitScript(()=>{
    window.played=0
    const play=HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play=function(){
      if(this.src.startsWith('blob:'))this.addEventListener('ended',()=>window.played++,{once:true})
      return play.call(this)
    }
  })
  await page.goto(origin+'/demo',{waitUntil:'domcontentloaded'})
  const button=name=>page.getByRole('button',{name,exact:true})
  const check=async label=>{
    const extra=await page.evaluate(()=>Math.max(document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('[role="dialog"],[role="dialog"] .overflow-y-auto')].map(e=>e.scrollWidth-e.clientWidth)))
    console.log(width,label,'horizontal overflow',extra)
    if(extra>3)console.log(await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1||el.scrollWidth>el.clientWidth+4).slice(-16).map(e=>[e.tagName,String(e.className).slice(0,42),e.scrollWidth,e.clientWidth,e.getBoundingClientRect().right])))
    assert.ok(extra<4)
  }
  await button('Open Lendora AI Autopilot').waitFor()
  await check('dashboard')
  await button('Open Lendora AI Autopilot').click()
  await page.getByText('Gnani voice enabled').waitFor()
  await check('conversation')
  await button('Start recording').click()
  await button('Cancel recording').click()
  await page.waitForTimeout(400)
  assert.equal(transcribed,0)
  await button('Start recording').click()
  await page.waitForTimeout(1150)
  if(await button('Stop recording').isVisible())await button('Stop recording').click()
  await page.getByText(/Please confirm —/).first().waitFor()
  await page.waitForFunction(()=>window.played===1)
  await button('Mute').click()
  await button('Replay').first().click()
  await page.waitForTimeout(300)
  assert.equal(spoken,1)
  await button('Unmute').click()
  await button('Replay').first().click()
  await page.waitForFunction(()=>window.played===2)
  const msg=page.getByLabel('Message',{exact:true})
  const say=async text=>{await msg.fill(text);await msg.press('Enter')}
  await say('yes')
  await page.getByText('Repayment schedule and reminders').waitFor()
  await check('results')
  await button('Bank rates').click()
  await page.getByText(/SBI · Xpress/).waitFor()
  await say('Gujarat government schemes for education loan')
  await page.getByText('Gujarat GBCDC educational loan').waitFor()
  await check('discovery')
  await say('save report')
  await page.getByRole('checkbox',{name:/I agree/}).check()
  await button('Save report').click()
  await button('Saved').waitFor()
  await page.getByRole('tab',{name:'Promise vs Reality'}).click()
  await check('documents')
  await page.getByRole('tab',{name:'Conversation'}).click()
  const download=page.waitForEvent('download')
  await say('download report')
  assert.equal((await download).suggestedFilename(),'lendora-autopilot-report.txt')
  console.log({width,transcribed,spoken,errors})
  assert.deepEqual(errors,[])
  await page.close()
 }
} finally {await browser.close()}

