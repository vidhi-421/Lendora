import { parentPort, workerData } from 'node:worker_threads'
import { spawnSync } from 'node:child_process'
import { pdfToText } from './pdf-text.ts'
import { getDocumentProxy } from 'unpdf'

// Poppler reads only stdin. No user-supplied path, shell, network model or temporary document.
async function readScan(bytes) {
  const pdf = await getDocumentProxy(bytes.slice(), { isEvalSupported: false, verbosity: 0 })
  const count = pdf.numPages
  await pdf.destroy?.()
  if (count > 3) return {ok:false, reason:'too_many_pages', message:'Split scanned documents into files of up to three pages.'}
  const { default: ocr } = await import('tesseract.js')
  const { default: eng } = await import('@tesseract.js-data/eng')
  const worker = await ocr.createWorker('eng', 1, {langPath: eng.langPath, gzip:true, cacheMethod:'none', errorHandler:()=>{}})
  const pages = []
  try {
    for (let i=1;i<=count;i++) {
      const page = spawnSync('pdftoppm', ['-f',String(i),'-l',String(i),'-singlefile','-scale-to','1850','-gray','-png','-'], {
        input:bytes, timeout:6000, windowsHide:true, maxBuffer:8*1024*1024, shell:false
      })
      if (page.status!==0 || !page.stdout.length) throw Error('raster')
      const result = await worker.recognize(page.stdout)
      if (result.data.confidence < 40) throw Error('low-confidence')
      pages.push(result.data.text.trim())
    }
    if (pages.some(p=>p.length<5)) throw Error('unreadable')
    return {ok:true, ocr:true, pages:count, text:pages.join('\n').slice(0,60000)}
  } finally { await worker.terminate() }
}

let result = await pdfToText(workerData.slice())
if (!result.ok && result.reason==='scanned') {
  try { result=await readScan(workerData) }
  catch { result={ok:false,reason:'scanned',message:'Local English OCR could not read every page. Check Poppler and the scan quality or paste the text.'} }
}
parentPort.postMessage(result)

