import { getPayloadClient } from '@/lib/payload'
import { body, str, ok, fail, requireUser } from '@/lib/api'
import { TOOLS } from '@/collections/Calculations'

export async function GET() {
  const user = await requireUser(); if (!user) return fail(401, 'Please sign in.')
  const payload = await getPayloadClient()
  const r = await payload.find({ collection: 'calculations', where: { owner: { equals: user.id } }, sort: '-createdAt', limit: 200, depth: 0, user, overrideAccess: false })
  return ok(r.docs.map(d => ({ id: d.id, tool: d.tool, title: d.title, summary: d.summary, inputs: d.inputs, createdAt: Date.parse(d.createdAt) })))
}

export async function POST(req: Request) {
  const user = await requireUser(); if (!user) return fail(401, 'Please sign in.')
  const b = await body(req).catch(() => null)
  if (!b) return fail(413, 'Request too large or unreadable.')
  const tool = str(b.tool, 20) as (typeof TOOLS)[number], title = str(b.title, 160)
  if (!TOOLS.includes(tool)) return fail(400, 'Unknown tool.')
  if (!title) return fail(400, 'A title is required.')
  const summary = Array.isArray(b.summary) ? b.summary.slice(0, 12).filter((x): x is [string, string] => Array.isArray(x) && x.length === 2).map(([k, v]) => [String(k).slice(0, 80), String(v).slice(0, 80)]) : []
  const inputs = (b.inputs ?? {}) as { [k: string]: unknown } | unknown[]
  if (JSON.stringify(inputs).length > 20_000) return fail(413, 'Calculation inputs are too large to save.')
  const payload = await getPayloadClient()
  const d = await payload.create({ collection: 'calculations', data: { tool, title, summary, inputs, owner: user.id }, user, overrideAccess: false })
  return ok({ id: d.id, tool: d.tool, title: d.title, summary: d.summary, inputs: d.inputs, createdAt: Date.parse(d.createdAt) }, 201)
}
