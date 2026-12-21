'use client'

/**
 * Microphone capture to 16 kHz mono WAV. WAV is used instead of MediaRecorder
 * because its output (webm/mp4) differs per browser; WAV works everywhere,
 * including iOS Safari.
 */
export type Recorder = { stop: () => Promise<Blob>; cancel: () => void }
type Opts = { onLevel?: (rms: number) => void; onSilence?: () => void; maxMs?: number }

const TARGET_RATE = 16000
const SPEECH_RMS = 0.025
const SILENCE_MS = 1600

export async function startRecording(ctx: AudioContext, { onLevel, onSilence, maxMs = 55_000 }: Opts = {}): Promise<Recorder> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
  try {
  if (ctx.state === 'suspended') await ctx.resume()
  const source = ctx.createMediaStreamSource(stream)
  const proc = ctx.createScriptProcessor(4096, 1, 1)
  const sink = ctx.createGain(); sink.gain.value = 0
  const chunks: Float32Array[] = []
  const started = performance.now()
  let heard = false, quietSince = 0, done = false

  proc.onaudioprocess = e => {
    if (done) return
    const input = e.inputBuffer.getChannelData(0)
    chunks.push(new Float32Array(input))
    let sum = 0; for (let i = 0; i < input.length; i++) sum += input[i] * input[i]
    const rms = Math.sqrt(sum / input.length)
    onLevel?.(rms)
    const now = performance.now()
    if (rms > SPEECH_RMS) { heard = true; quietSince = 0 }
    else if (heard) { quietSince ||= now; if (now - quietSince > SILENCE_MS) onSilence?.() }
    if (now - started > maxMs) onSilence?.()
  }
  source.connect(proc); proc.connect(sink); sink.connect(ctx.destination)

  const teardown = () => {
    done = true
    proc.onaudioprocess = null
    try { source.disconnect(); proc.disconnect(); sink.disconnect() } catch {}
    stream.getTracks().forEach(t => t.stop())
  }
  return {
    cancel: teardown,
    stop: async () => { teardown(); return encodeWav(chunks, ctx.sampleRate) },
  }
  } catch (error) { stream.getTracks().forEach(track => track.stop()); throw error }
}

function encodeWav(chunks: Float32Array[], rate: number): Blob {
  const total = chunks.reduce((n, c) => n + c.length, 0)
  const ratio = rate / TARGET_RATE
  const outLen = Math.floor(total / ratio)
  const all = new Float32Array(total); let o = 0
  for (const c of chunks) { all.set(c, o); o += c.length }
  const buf = new ArrayBuffer(44 + outLen * 2), v = new DataView(buf)
  const w = (p: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(p + i, s.charCodeAt(i)) }
  w(0, 'RIFF'); v.setUint32(4, 36 + outLen * 2, true); w(8, 'WAVE'); w(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, TARGET_RATE, true); v.setUint32(28, TARGET_RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  w(36, 'data'); v.setUint32(40, outLen * 2, true)
  for (let i = 0; i < outLen; i++) {
    // Average the samples in each window (simple low-pass) while downsampling.
    const a = Math.floor(i * ratio), b = Math.min(total, Math.floor((i + 1) * ratio))
    let s = 0; for (let k = a; k < b; k++) s += all[k]
    const x = Math.max(-1, Math.min(1, s / Math.max(1, b - a)))
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true)
  }
  return new Blob([buf], { type: 'audio/wav' })
}

export const durationMs = (wav: Blob) => ((wav.size - 44) / 2 / TARGET_RATE) * 1000

export function toBase64(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result).split(',')[1] ?? '')
    r.onerror = () => rej(r.error)
    r.readAsDataURL(blob)
  })
}

// 0.1 s of silence, used to unlock audio playback inside the user's tap on iOS.
export const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='
