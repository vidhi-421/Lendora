// Accept the recorder's canonical mono PCM format. A compressed byte limit
// alone cannot bound the duration billed by the speech provider.
export function recorderAudio(data: string): Buffer | null {
  if (data.length > 1280060 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null
  const b = Buffer.from(data, 'base64')
  if (b.length <= 44 || b.length > 960044 || b.length % 2 || b.toString('base64') !== data) return null
  if (b.toString('latin1',0,4) !== 'RIFF' || b.readUInt32LE(4) !== b.length - 8 ||
      b.toString('latin1',8,16) !== 'WAVEfmt ' || b.readUInt32LE(16) !== 16 ||
      b.readUInt16LE(20) !== 1 || b.readUInt16LE(22) !== 1 || b.readUInt32LE(24) !== 16000 ||
      b.readUInt32LE(28) !== 32000 || b.readUInt16LE(32) !== 2 || b.readUInt16LE(34) !== 16 ||
      b.toString('latin1',36,40) !== 'data' || b.readUInt32LE(40) !== b.length - 44) return null
  return b
}
