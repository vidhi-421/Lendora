import 'server-only'
import { Worker } from 'node:worker_threads'
import path from 'node:path'
import type { PdfResult } from './pdf-text'

// Keep PDF.js separate from libraries that extend Array.prototype in the app.
let active = 0
export async function parseIsolated(bytes: Uint8Array): Promise<PdfResult> {
  const failed: PdfResult = { ok: false, reason: 'malformed', message: 'Unable to read this document. Check the PDF or paste the text.' }
  const timeout: PdfResult = { ok: false, reason: 'timeout', message: 'Document processing is busy or timed out. Please try again.' }
  if (active >= 2) return timeout
  active++
  let worker: Worker | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const parser = worker = new Worker(path.resolve(process.cwd(), 'src/lib/pdf-worker.mjs'), {
      workerData: bytes, env: { PATH:process.env.PATH, SystemRoot:process.env.SystemRoot, TEMP:process.env.TEMP }, execArgv: [], resourceLimits: {maxOldGenerationSizeMb: 192}
    })
    return await new Promise<PdfResult>(resolve => {
      timer = setTimeout(() => resolve(timeout), 45000)
      parser.once('message', resolve)
      parser.once('error', () => resolve(failed))
      parser.once('exit', () => resolve(failed))
    })
  } catch { return failed }
  finally {
    clearTimeout(timer)
    await worker?.terminate().catch(() => {})
    active--
  }
}
