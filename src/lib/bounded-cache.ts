/** LRU cache bounded by entry count, total bytes and age. Pure, so it can be unit-tested. */
export class BoundedCache<V> {
  private m = new Map<string, { v: V; at: number; size: number }>()
  bytes = 0
  private maxEntries: number; private maxBytes: number; private ttlMs: number; private sizeOf: (v: V) => number; private now: () => number
  constructor(maxEntries: number, maxBytes: number, ttlMs: number, sizeOf: (v: V) => number = () => 1, now: () => number = Date.now) {
    this.maxEntries = maxEntries; this.maxBytes = maxBytes; this.ttlMs = ttlMs; this.sizeOf = sizeOf; this.now = now
  }
  get size() { return this.m.size }
  get(k: string): V | undefined {
    const e = this.m.get(k)
    if (!e) return undefined
    if (this.now() - e.at > this.ttlMs) { this.delete(k); return undefined }
    this.m.delete(k); this.m.set(k, e) // refresh LRU position
    return e.v
  }
  set(k: string, v: V) {
    const size = this.sizeOf(v)
    if (size > this.maxBytes) return // never cache an item larger than the whole budget
    this.delete(k)
    this.m.set(k, { v, at: this.now(), size }); this.bytes += size
    while (this.m.size > this.maxEntries || this.bytes > this.maxBytes) this.delete(this.m.keys().next().value!)
  }
  delete(k: string) { const e = this.m.get(k); if (e) { this.bytes -= e.size; this.m.delete(k) } }
}
