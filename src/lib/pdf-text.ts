import { getDocumentProxy, extractText } from 'unpdf'

export const MAX_PDF_BYTES = 5 * 1024 * 1024
export const MAX_PDF_PAGES = 50
export type PdfResult = { ok: true; ocr?: boolean; text: string; pages: number } | { ok: false; reason: 'not_pdf' | 'too_large' | 'too_many_pages' | 'malformed' | 'scanned' | 'timeout'; message: string }

const msg = {
  not_pdf: 'This file is not a PDF.', too_large: 'PDF is larger than 5 MB.', too_many_pages: `PDF has more than ${MAX_PDF_PAGES} pages.`,
  malformed: 'This PDF could not be read. It may be damaged or password-protected.',
  scanned: 'No text layer was found. This looks like a scanned PDF, which needs OCR; Lendora does not guess its contents. Paste the text instead.',
  timeout: 'Reading this PDF took too long.',
} as const
const fail = (reason: keyof typeof msg): PdfResult => ({ ok: false, reason, message: msg[reason] })

/** Extracts the text layer of a text-based PDF with pdf.js (no eval, no fonts, no scripts). Content is data only. */
export async function pdfToText(buf: Uint8Array, timeoutMs = 15_000): Promise<PdfResult> {
  if (buf.byteLength > MAX_PDF_BYTES) return fail('too_large')
  if (new TextDecoder().decode(buf.slice(0, 1024)).indexOf('%PDF-') < 0) return fail('not_pdf')
  const work = (async (): Promise<PdfResult> => {
    let pdf
    try { pdf = await getDocumentProxy(buf, { isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: true, verbosity: 0 } as Parameters<typeof getDocumentProxy>[1]) }
    catch { return fail('malformed') }
    try {
      if (pdf.numPages > MAX_PDF_PAGES) return fail('too_many_pages')
      const { text } = await extractText(pdf, { mergePages: false })
      const joined = (Array.isArray(text) ? text : [text]).join('\n').slice(0, 60_000)
      if (Array.isArray(text) && text.some(page=>!page.trim())) return fail('scanned')
      if (joined.replace(/\s/g, '').length < 20) return fail('scanned')
      return { ok: true, text: joined, pages: pdf.numPages }
    } catch { return fail('malformed') } finally { void (pdf as unknown as { destroy?: () => unknown }).destroy?.() }
  })()
  let timer: ReturnType<typeof setTimeout> | undefined
  try { return await Promise.race([work, new Promise<PdfResult>(r => { timer = setTimeout(() => r(fail('timeout')), timeoutMs) })]) }
  finally { clearTimeout(timer) }
}



