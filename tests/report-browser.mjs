import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {getDocumentProxy} from 'unpdf'
import {readFileSync,mkdirSync} from 'node:fs'
const baseURL='http://127.0.0.1:3101'
const browser=await chromium.launch({channel:'msedge'})
mkdirSync('test-results',{recursive:true})
try{
for(const width of [1440,390]){
 const page=await browser.newPage({baseURL,viewport:{width,height:width===390?844:1050}})
 page.setDefaultTimeout(12000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.name))
 await page.route('**/*',r=>new URL(r.request().url()).origin===baseURL?r.continue():r.abort())
 await page.addInitScript(()=>{
 const f=Object.fromEntries(Object.entries({income:85000,expenses:33000,existingEmi:9000,savings:115000,amount:500000,rate:12,tenure:60,processingFee:7500}).map(([k,value])=>[k,{value,source:'User-provided',confirmed:true}]))
 const fixture={id:'current',title:'Personal loan · ₹5,00,000 · Demo data',tool:'decoder',createdAt:Date.now(),summary:[['Principal','₹5,00,000'],['Tenure','60 months']],inputs:{autopilot:{state:{v:1,stage:'done',f,loanType:'personal',structure:'emi',locks:[{id:'emergency_savings'}]}}}}
 sessionStorage.setItem('lendora-guest-v2',JSON.stringify({history:[fixture,{...fixture,id:'previous',title:'Previous demo loan',createdAt:Date.now()-86400000,summary:[['Principal','₹4,00,000']]}]}))
 window.speechSynthesis.speak=u=>{window.spoken=u.text;u.onend()}
 })
 await page.goto('/demo/reports',{waitUntil:'networkidle'})
 const button=name=>page.getByRole('button',{name,exact:true}).first()
 await button('Report').click()
 await page.locator('.report .rw path').first().waitFor()
 await page.mouse.move(0,0)
 await page.evaluate(()=>document.fonts.ready)
 await page.screenshot({path:'test-results/report-'+width+'.png',fullPage:true})
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 assert.ok(await page.getByText('₹4,00,000',{exact:true}).count())
 const arc=page.locator('.rw path').first()
 await arc.press('Enter')
 assert.equal(await arc.getAttribute('aria-pressed'),'true')
 await page.locator('.rw button').first().click()
 await button('Monthly').click()
 await page.getByText('View 60 payments by month').waitFor()
 await button('Explain Outstanding balance').click()
 assert.ok(await page.evaluate(()=>window.spoken.includes('Outstanding balance')))
 await page.locator('.rp svg').first().press('ArrowRight')
 await page.locator('.rp output').first().waitFor()
 await page.getByLabel('Financial scenario').selectOption('job_loss')
 await page.getByText('Adjust monthly budget').click()
 await page.locator('[name=v4]').fill('7500')
 await button('Confirm budget').click()
 await page.locator('.metrics').getByText('₹7,500',{exact:true}).waitFor()
 const download=page.waitForEvent('download')
 await button('Download PDF').click()
 const pdf=await getDocumentProxy(new Uint8Array(readFileSync(await (await download).path())))
 assert.ok(pdf.numPages>=2)
 for(let i=1;i<=pdf.numPages;i++)await (await pdf.getPage(i)).getOperatorList()
 console.log(width,'report passed',pdf.numPages,'PDF pages',errors.length,'errors')
 await pdf.destroy?.()
 assert.deepEqual(errors,[])
}
}finally{await browser.close()}

