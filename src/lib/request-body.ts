export const MAX_BODY = 256_000
export class TooLarge extends Error {}

/** Reads the body as a stream and stops at `max` bytes, regardless of Content-Length (which may be absent or wrong). */
export async function readBytes(req: Request, max: number): Promise<Uint8Array> {
  const declared = Number(req.headers.get('content-length') ?? NaN)
  if (Number.isFinite(declared) && declared > max) throw new TooLarge()
  if (!req.body) return new Uint8Array()
  const reader = req.body.getReader(), parts: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) { await reader.cancel().catch(() => {}); throw new TooLarge() }
    parts.push(value)
  }
  const out = new Uint8Array(total); let o = 0
  for (const p of parts) { out.set(p, o); o += p.byteLength }
  return out
}
export async function readJson(req: Request, max = MAX_BODY): Promise<Record<string, unknown>> {
  const raw = await readBytes(req, max)
  try { const j = JSON.parse(new TextDecoder().decode(raw)); return j && typeof j === 'object' && !Array.isArray(j) ? j : {} } catch { return {} }
}

