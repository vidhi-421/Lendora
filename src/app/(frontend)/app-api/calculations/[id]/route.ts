import { getPayloadClient } from '@/lib/payload'
import { ok, fail, requireUser } from '@/lib/api'

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(); if (!user) return fail(401, 'Please sign in.')
  const { id } = await params
  const payload = await getPayloadClient()
  // Access rules scope deletes to the owner; a non-owned id yields an empty result.
  const r = await payload.delete({ collection: 'calculations', where: { and: [{ id: { equals: id } }, { owner: { equals: user.id } }] }, user, overrideAccess: false })
  if (!r.docs.length) return fail(404, 'Calculation not found.')
  return ok({ ok: true })
}
