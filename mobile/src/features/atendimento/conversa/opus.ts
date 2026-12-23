// WhatsApp records voice in Opus, inside an Ogg file. The iPhone plays Opus, but opens Ogg only since iOS 18.4; it
// opens the same recording in its own container (CAF) in every version. The sound itself is not touched.

/** A recording taken out of its Ogg file. */
export interface OpusRecording {
  channels: number
  /** Samples at the start that are not part of the sound. */
  skip: number
  packets: Uint8Array[]
  seconds: number
}

const RATE = 48_000
const text = (bytes: Uint8Array, from: number, length: number) =>
  String.fromCharCode(...bytes.subarray(from, from + length))

/** readOggOpus gives the recording of an Ogg file, or null when it is not one. */
export function readOggOpus(bytes: Uint8Array): OpusRecording | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const packets: Uint8Array[] = []
  let pieces: Uint8Array[] = []
  let samples = 0
  let at = 0
  while (at + 27 <= bytes.length && text(bytes, at, 4) === 'OggS') {
    // Where the sound is at the end of this page. A page in the middle of a packet does not say: it has -1.
    const high = view.getInt32(at + 10, true)
    if (high >= 0) samples = high * 2 ** 32 + view.getUint32(at + 6, true)
    const segments = bytes.subarray(at + 27, at + 27 + bytes[at + 26]!)
    at += 27 + segments.length
    for (const length of segments) {
      pieces.push(bytes.subarray(at, at + length))
      at += length
      // A packet goes on while its pieces are full.
      if (length < 255) {
        packets.push(join(pieces))
        pieces = []
      }
    }
  }
  const [head, , ...sound] = packets
  if (!head || text(head, 0, 8) !== 'OpusHead' || !sound.length) return null
  const skip = head[10]! | (head[11]! << 8)
  return { channels: head[9]!, skip, packets: sound, seconds: Math.max(0, samples - skip) / RATE }
}

function join(pieces: Uint8Array[]) {
  if (pieces.length === 1) return pieces[0]!
  const whole = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0))
  let at = 0
  for (const piece of pieces) {
    whole.set(piece, at)
    at += piece.length
  }
  return whole
}

/** packetSamples is how long an Opus packet sounds, which its first bytes say (RFC 6716, 3.1). */
function packetSamples(packet: Uint8Array) {
  const [first = 0, second = 0] = packet
  const kind = first >> 3
  const frame =
    kind < 12
      ? [480, 960, 1920, 2880][kind & 3]!
      : kind < 16
        ? [480, 960][kind & 1]!
        : [120, 240, 480, 960][kind & 3]!
  const count = first & 3
  return frame * (count === 0 ? 1 : count === 3 ? second & 0x3f : 2)
}

// ---------------------------------------------------------------- CAF

const MONO = 0x640001
const STEREO = 0x650002

/** writeCaf puts a recording into an Apple CAF file. */
export function writeCaf({ channels, skip, packets, seconds }: OpusRecording): Uint8Array {
  const lengths = packets.map(packetSamples)
  const first = lengths[0]!
  // Zero says that each packet has its own length, written beside its size.
  const same = lengths.every((length) => length === first)
  const table = packets.flatMap((packet, index) => [
    ...variable(packet.length),
    ...(same ? [] : variable(lengths[index]!))
  ])
  const sound = Math.round(seconds * RATE)
  const total = lengths.reduce((sum, length) => sum + length, 0)

  const description = new DataView(new ArrayBuffer(32))
  description.setFloat64(0, RATE)
  ascii(description, 8, 'opus')
  description.setUint32(20, same ? first : 0)
  description.setUint32(24, channels)

  const layout = new DataView(new ArrayBuffer(12))
  layout.setUint32(0, channels === 2 ? STEREO : MONO)

  const counts = new DataView(new ArrayBuffer(24))
  setLong(counts, 0, packets.length)
  setLong(counts, 8, sound)
  counts.setInt32(16, skip)
  counts.setInt32(20, Math.max(0, total - skip - sound))

  const start = new DataView(new ArrayBuffer(8))
  ascii(start, 0, 'caff')
  start.setUint16(4, 1)
  return join([
    bytesOf(start),
    ...chunk('desc', bytesOf(description)),
    ...chunk('chan', bytesOf(layout)),
    ...chunk('pakt', bytesOf(counts), Uint8Array.from(table)),
    // The four bytes count the changes made to the sound since it was recorded.
    ...chunk('data', new Uint8Array(4), ...packets)
  ])
}

const bytesOf = ({ buffer }: DataView) => new Uint8Array(buffer)

function ascii(view: DataView, at: number, word: string) {
  for (let index = 0; index < word.length; index++)
    view.setUint8(at + index, word.charCodeAt(index))
}

function setLong(view: DataView, at: number, value: number) {
  view.setUint32(at, Math.floor(value / 2 ** 32))
  view.setUint32(at + 4, value % 2 ** 32)
}

function chunk(name: string, ...parts: Uint8Array[]) {
  const header = new DataView(new ArrayBuffer(12))
  ascii(header, 0, name)
  setLong(
    header,
    4,
    parts.reduce((sum, part) => sum + part.length, 0)
  )
  return [bytesOf(header), ...parts]
}

/** variable writes a number in groups of seven bits, the highest first, as CAF's tables do. */
function variable(value: number) {
  const bytes = [value & 0x7f]
  for (let rest = value >> 7; rest > 0; rest >>= 7) bytes.unshift((rest & 0x7f) | 0x80)
  return bytes
}

// ---------------------------------------------------------------- loudness

/**
 * loudness gives the height of each bar of the player, from 0 to 1. The web decodes the whole sound for it. The
 * phone reads only how loud each packet of a voice says it is, and the packet's size when it does not say.
 */
export function loudness({ channels, packets }: OpusRecording, bars: number): number[] {
  const gains = channels === 1 ? packets.map(voiceGain) : []
  const known = gains.length > 0 && gains.every((gain) => gain !== null)
  const levels = known
    ? gains.map((gain) => 10 ** (gain! / 20))
    : packets.map(({ length }) => length)
  const heights = Array.from({ length: bars }, (_, bar) => {
    const from = Math.floor((bar * levels.length) / bars)
    const part = levels.slice(
      from,
      Math.max(from + 1, Math.floor(((bar + 1) * levels.length) / bars))
    )
    return Math.sqrt(part.reduce((sum, level) => sum + level * level, 0) / part.length)
  })
  const loudest = Math.max(...heights)
  return heights.map((height) => (loudest > 0 ? height / loudest : 0))
}

// How likely each value is, as the encoder counted it (RFC 6716, tables 9, 11 and 12).
const QUIET_TYPES = [230, 0]
const VOICE_TYPES = [232, 158, 10, 0]
const HIGH_BITS = [
  [224, 112, 44, 15, 3, 2, 1, 0],
  [254, 237, 192, 132, 70, 23, 4, 0],
  [255, 252, 226, 155, 61, 11, 2, 0]
]
const LOW_BITS = [224, 192, 160, 128, 96, 64, 32, 0]
const GAIN_STEP = 86 / 63

/** voiceGain is the first gain of a packet, in decibels: null when the packet is not coded as voice. */
function voiceGain(packet: Uint8Array): number | null {
  const kind = packet[0]! >> 3
  const count = packet[0]! & 3
  if (kind >= 16 || count !== 0) return null
  // Almost empty, it only says that there is silence.
  if (packet.length < 3) return 0
  const read = rangeDecoder(packet.subarray(1))
  const flag = () => read([1, 0], 2)
  const frames = kind < 12 ? [1, 1, 2, 3][kind & 3]! : 1
  const [active] = Array.from({ length: frames }, flag)
  // With a spare copy of the sound before, the gain is further on.
  if (flag()) return null
  const type = active ? 1 + (read(VOICE_TYPES) >> 1) : read(QUIET_TYPES) >> 1
  return ((read(HIGH_BITS[type]!) << 3) + read(LOW_BITS)) * GAIN_STEP
}

/** rangeDecoder reads Opus' packed numbers (RFC 6716, 4.1): each call takes one, given how likely each is. */
function rangeDecoder(bytes: Uint8Array) {
  let at = 1
  let left = bytes[0] ?? 0
  let range = 128
  let value = 127 - (left >> 1)
  const fill = () => {
    while (range <= 0x800000) {
      const next = bytes[at++] ?? 0
      const symbol = ((left << 8) | next) >> 1
      left = next
      range *= 256
      value = (value * 256 + (255 & ~symbol)) % 0x80000000
    }
  }
  fill()
  return (likely: number[], parts = 256) => {
    const step = Math.floor(range / parts)
    let high = range
    let index = 0
    let low = step * likely[0]!
    while (value < low) {
      high = low
      low = step * likely[++index]!
    }
    value -= low
    range = high - low
    fill()
    return index
  }
}
