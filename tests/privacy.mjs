import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const origin='http://127.0.0.1:3101'
const browser=await chromium.launch({channel:'msedge'})
const context=await browser.newContext({baseURL:origin})
const page=await context.newPage()
page.setDefaultTimeout(15000); page.on('response',r=>{if(r.url().includes('/logout')||r.url().includes('/sign-in'))console.log(new URL(r.url()).pathname,r.status())})
const password='Qa'+crypto.randomUUID()+'9'
let active=false
const cleanup=async()=>{if(active){const res=await page.evaluate(async password=>(await fetch('/app-api/account',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({password})})).status,password); assert.equal(res,200);active=false}}
const button=name=>page.getByRole('button',{name,exact:true})
await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.fulfill({body:'',contentType:'application/javascript'}))
async function open(){
  await page.goto('/app',{waitUntil:'domcontentloaded'})
  console.log('opened',new URL(page.url()).pathname)
  await button('Open Lendora AI Autopilot').click()
}
await page.goto('/demo')
async function credentials(action,data){
  const status=await page.evaluate(async ({action,data})=>(await fetch('/app-api/auth/'+action,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)})).status,{action,data})
  return {status:()=>status}
}
try{
  for(const name of ['Alpha','Beta']){
    const email=crypto.randomUUID()+'@example.com'
    const response=await credentials('signup',{email,name,password,terms:true})
    assert.equal(response.status(),201);active=true
    await open()
    const marker='Loan 547321'
    if(name==='Beta'){
      assert.equal(await page.getByText(marker,{exact:true}).count(),0)
      console.log('Second account has no previous transcript')
      await cleanup();break
    }
    await page.locator('#ap-input').fill(marker)
    await page.locator('#ap-input').press('Enter')
    await button('Replay').first().waitFor()
    await open()
    await page.getByText(marker,{exact:true}).waitFor()
    await button('Close').last().click()
    await page.locator('button[aria-haspopup="menu"]').first().click()
    await page.getByRole('menuitem',{name:'Sign out'}).click()
    await page.waitForURL('**/sign-in')
    assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).some(k=>k.startsWith('lendora-autopilot-v3-account-'))),false)
    console.log('Reload and sign-out cleanup passed')
    assert.equal((await credentials('login',{email,password})).status(),200)
    await cleanup()
  }
  await page.addInitScript(()=>{
    window.SpeechRecognition=class{
      start(){setTimeout(()=>{const row=[{transcript:'loan 700000'}];row.isFinal=true;this.onresult({results:[row]});this.onend()},200)}
      abort(){}
    }
    window.speechSynthesis.speak=()=>{window.spoken=true}
    navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError')}
  })
  await page.route('**/app-api/autopilot/status',route=>route.fulfill({json:{gnani:{configured:true,enabled:true}}}))
  await page.goto('/demo')
  await button('Open Lendora AI Autopilot').click()
  await page.getByText('Gnani voice enabled').waitFor()
  await button('Start recording').click()
  await page.getByText(/Microphone access is blocked/).first().waitFor()
  console.log('Permission refusal handled')
  await page.unroute('**/app-api/autopilot/status')
  await page.reload()
  await button('Open Lendora AI Autopilot').click()
  await page.getByText(/Voice uses your browser/).waitFor()
  await button('Start recording').click()
  await page.waitForFunction(()=>window.spoken)
  console.log('Browser speech fallback with simulated transcript passed')
} finally {await cleanup().finally(()=>browser.close())}


