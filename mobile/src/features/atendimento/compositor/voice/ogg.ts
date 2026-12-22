// WhatsApp only shows a voice message for Opus in an Ogg file. The iPhone records the same Opus, but in a file of
// its own (CAF): here the sound goes from one to the other as it is, and what was recorded in pieces becomes one.

/** What was recorded between two pauses. Times are in samples at 48 kHz. */
export interface Piece {
  packets: { sound: Uint8Array; samples: number }[]
  /** What is at the start and is not part of the sound. */
  skip: number
}

const RATE = 48_000

/** readCaf takes the sound out of the iPhone's file (Core Audio Format). It throws when it is not Opus. */
export function readCaf(bytes: Uint8Array): Piece {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const word = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  const chunks = new Map<string, number>()
  let end = bytes.length
  for (let at = 8; at + 12 <= bytes.length;) {
    const size = view.getInt32(at + 4) * 2 ** 32 + view.getUint32(at + 8)
    chunks.set(word(at), at + 12)
    // Of unknown size, the sound goes to the end of the file.
    if (size < 0) break
    if (word(at) === 'data') end = at + 12 + size
    at += 12 + size
  }
  const description = chunks.get('desc')
  const table = chunks.get('pakt')
  const sound = chunks.get('data')
  if (word(0) !== 'caff' || !description || !sound || word(description + 8) !== 'opus') {
    throw new Error('not an Opus recording')
  }
  const at48k = RATE / view.getFloat64(description)
  // What changes from packet to packet is zero here, and written in the table for each one.
  const sameSize = view.getUint32(description + 16)
  const sameLength = view.getUint32(description + 20)
  if (!table && !(sameSize && sameLength)) throw new Error('without the table of packets')

  let entry = (table ?? 0) + 24
  /** Numbers come in groups of seven bits; the eighth says that there is another group. */
  const nextNumber = () => {
    let value = 0
    let group: number
    do {
      group = bytes[entry++] ?? 0
      value = value * 128 + (group & 0x7f)
    } while (group & 0x80)
    return value
  }
  const count = table ? view.getInt32(table) * 2 ** 32 + view.getUint32(table + 4) : Infinity
  const packets: Piece['packets'] = []
  // The first four bytes count the changes made to the sound since it was recorded.
  let at = sound + 4
  while (packets.length < count && at < end) {
    const size = sameSize || nextNumber()
    const samples = Math.round((sameLength || nextNumber()) * at48k)
    packets.push({ sound: bytes.subarray(at, at + size), samples })
    at += size
  }
  return { packets, skip: table ? Math.round(view.getInt32(table + 16) * at48k) : 0 }
}

// ---------------------------------------------------------------- Ogg

const PACKETS_PER_PAGE = 25
const FIRST_PAGE = 2
const LAST_PAGE = 4
const SKIP = 312

const ascii = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0))

/** writeOgg puts the pieces of a recording in one Ogg Opus file (RFC 7845). */
export function writeOgg(
  pieces: Piece[],
  serial = Math.floor(Math.random() * 2 ** 32)
): Uint8Array {
  const packets = pieces.flatMap((piece) => piece.packets)
  const pages = [
    page([opusHead(pieces[0]?.skip || SKIP)], {
      serial,
      number: 0,
      flags: FIRST_PAGE,
      position: 0
    }),
    page([opusTags('Vjud')], { serial, number: 1, flags: 0, position: 0 })
  ]
  let position = 0
  for (let from = 0; from < packets.length; from += PACKETS_PER_PAGE) {
    const part = packets.slice(from, from + PACKETS_PER_PAGE)
    position += part.reduce((sum, { samples }) => sum + samples, 0)
    pages.push(
      page(
        part.map(({ sound }) => sound),
        {
          serial,
          number: pages.length,
          flags: from + PACKETS_PER_PAGE < packets.length ? 0 : LAST_PAGE,
          position
        }
      )
    )
  }
  return join(pages)
}

export function join(parts: Uint8Array[]) {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}

function opusHead(skip: number) {
  const head = new Uint8Array(19)
  const view = new DataView(head.buffer)
  head.set(ascii('OpusHead'))
  head[8] = 1 // version
  head[9] = 1 // channels
  view.setUint16(10, skip, true)
  view.setUint32(12, RATE, true)
  return head
}

function opusTags(vendor: string) {
  const tags = new Uint8Array(16 + vendor.length)
  tags.set(ascii('OpusTags'))
  new DataView(tags.buffer).setUint32(8, vendor.length, true)
  tags.set(ascii(vendor), 12)
  return tags
}

interface PageHeader {
  serial: number
  number: number
  flags: number
  /** Where the sound is at the end of the page. */
  position: number
}

function page(packets: Uint8Array[], { serial, number, flags, position }: PageHeader) {
  // Each packet's length is a run of 255 and what is left.
  const lengths = packets.flatMap(({ length }) => [
    ...Array<number>(Math.floor(length / 255)).fill(255),
    length % 255
  ])
  const header = new Uint8Array(27)
  const view = new DataView(header.buffer)
  header.set(ascii('OggS'))
  header[5] = flags
  view.setUint32(6, position % 2 ** 32, true)
  view.setUint32(10, Math.floor(position / 2 ** 32), true)
  view.setUint32(14, serial, true)
  view.setUint32(18, number, true)
  header[26] = lengths.length
  const whole = join([header, Uint8Array.from(lengths), ...packets])
  new DataView(whole.buffer).setUint32(22, checksum(whole), true)
  return whole
}

const CHECKSUMS = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index << 24
  for (let bit = 0; bit < 8; bit++)
    value = value & 0x80000000 ? (value << 1) ^ 0x04c11db7 : value << 1
  return value >>> 0
})

const checksum = (bytes: Uint8Array) =>
  bytes.reduce((sum, byte) => ((sum << 8) ^ CHECKSUMS[((sum >>> 24) ^ byte) & 0xff]!) >>> 0, 0)
