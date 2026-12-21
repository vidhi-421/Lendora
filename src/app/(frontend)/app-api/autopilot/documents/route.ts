import { ok, fail, str } from '@/lib/api'
import { guard, readJson, TooLarge, tooLarge } from '@/lib/autopilot-server'
import { analyzeDocuments } from '@/lendora/lib/agent'
import { clarificationRequest, DOC_LABEL, TERM_LABEL, type DocKind, type DocInput, type TermKey } from '@/lendora/lib/engine'

/** Loan Promise vs Reality. Documents are parsed as plain data (never as instructions), not stored, and not sent to any AI. */
export async function POST(req: Request) {
  const g = await guard(req, 'documents', 30); if ('error' in g) return g.error
  let b: Record<string, unknown>
  try { b = await readJson(req, 260_000) } catch (e) { if (e instanceof TooLarge) return tooLarge(); throw e }
  if (!Array.isArray(b.docs) || b.docs.length < 1 || b.docs.length > 4) return fail(400, 'Add between one and four documents.')
  const docs: DocInput[] = []
  for (const d of b.docs as Record<string, unknown>[]) {
    const kind = String(d?.kind) as DocKind
    if (!(Object.hasOwn(DOC_LABEL, kind))) return fail(400, 'Unknown document type.')
    const text = typeof d.text === 'string' ? d.text.slice(0, 60_000) : ''
    if (!text.trim()) return fail(400, 'One of the documents is empty.')
    docs.push({ kind, name: str(d.name, 80).replace(/[^\w .()-]/g, '') || DOC_LABEL[kind], text })
  }
  if (new Set(docs.map(d => d.name)).size !== docs.length) return fail(400, 'Give each document a different name.')
  const confirmed: Record<string, Partial<Record<TermKey, number>>> = {}
  if (b.confirmed && typeof b.confirmed === 'object') for (const [doc, vals] of Object.entries(b.confirmed as Record<string, Record<string, unknown>>)) {
    if (!docs.some(d => d.name === doc) || Object.hasOwn(Object.prototype, doc)) continue
    confirmed[doc] = {}
    for (const [k, v] of Object.entries(vals ?? {})) if (Object.hasOwn(TERM_LABEL, k) && typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e10 && (k !== 'tenure' || (Number.isInteger(v) && v > 0 && v <= 600)) && (k !== 'rate' || v <= 100)) confirmed[doc][k as TermKey] = v
  }
  const r = analyzeDocuments(docs, confirmed)
  return ok({ ...r, clarification: r.discrepancies.length ? clarificationRequest(r.discrepancies) : null })
}
