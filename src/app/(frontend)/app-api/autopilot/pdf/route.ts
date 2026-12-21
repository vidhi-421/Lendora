import { ok, fail } from '@/lib/api'
import { guard, readBytes, TooLarge } from '@/lib/autopilot-server'
import { parseIsolated } from '@/lib/isolated-pdf'
import { MAX_PDF_BYTES } from '@/lib/pdf-text'

/** Text-layer extraction for text-based PDFs (pdf.js, no AI). The file is not stored; its text is returned to the user to review. */
export async function POST(req: Request) {
  const g = await guard(req, 'pdf', 20); if ('error' in g) return g.error
  if (!/^application\/pdf\b/.test(req.headers.get('content-type') ?? '')) return fail(415, 'Upload a PDF file.')
  let buf: Uint8Array
  try { buf = await readBytes(req, MAX_PDF_BYTES) } catch (e) { if (e instanceof TooLarge) return fail(413, 'PDF is larger than 5 MB.'); throw e }
  const r = await parseIsolated(buf)
  return r.ok ? ok(r) : fail(r.reason === 'too_large' ? 413 : 422, r.message, { reason: r.reason })
}

