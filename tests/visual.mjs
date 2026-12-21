import sharp from 'sharp'
import {chromium} from 'playwright-core'
import {mkdirSync,readFileSync} from 'node:fs'
const baseURL='http://127.0.0.1:3101'
const browser=await chromium.launch({channel:'msedge'})
mkdirSync('test-results',{recursive:true})
try {
for (const width of [390,1440]){
 const page=await browser.newPage({baseURL,viewport:{width,height:950}})
 await page.route('**/*',r=>new URL(r.request().url()).origin===baseURL?r.continue():r.abort())
 for(const slug of ['','decoder','stress','education','compare','buffer','settings']){
  const res=await page.goto('/demo/'+slug,{waitUntil:'networkidle'})
  if(!res.ok())throw Error(String(res.status()))
  await page.locator('main').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  const path='test-results/'+width+'-'+(slug||'overview')+'.png'
  const shot=await page.screenshot({animations:'disabled',fullPage:true})
  if(process.argv.includes('--baseline'))(await import('node:fs')).writeFileSync(path,shot)
  else if(!shot.equals(readFileSync(path))){const raw=img=>sharp(img).raw().toBuffer({resolveWithObject:true});const [a,b]=await Promise.all([raw(shot),raw(readFileSync(path))]); if(a.info.width!==b.info.width||a.info.height!==b.info.height||a.data.length!==b.data.length||a.data.some((v,i)=>Math.abs(v-b.data[i])>1)){console.log('Difference',width,slug);process.exitCode=1}else console.log('Within one level per channel',width,slug)}
 }
 console.log('Compared',width)
}
}finally{await browser.close()}

