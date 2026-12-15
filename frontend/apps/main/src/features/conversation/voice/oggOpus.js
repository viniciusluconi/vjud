// WhatsApp takes a voice message only as Ogg Opus. Firefox records that already; Chrome and Edge
// record the same Opus packets inside WebM, which this file moves into an Ogg stream unchanged.

const EBML_SEGMENT = 0x18538067
const EBML_CLUSTER = 0x1f43b675
const EBML_TRACKS = 0x1654ae6b
const EBML_TRACK_ENTRY = 0xae
const EBML_BLOCK_GROUP = 0xa0
const EBML_TRACK_NUMBER = 0xd7
const EBML_CODEC_ID = 0x86
const EBML_CODEC_PRIVATE = 0x63a2
const EBML_CODEC_DELAY = 0x56aa
const EBML_SIMPLE_BLOCK = 0xa3
const EBML_BLOCK = 0xa1

// Masters read as a run of their children: a live recording leaves a segment's and a cluster's size unknown.
const CONTAINERS = new Set([
  EBML_SEGMENT,
  EBML_CLUSTER,
  EBML_TRACKS,
  EBML_TRACK_ENTRY,
  EBML_BLOCK_GROUP
])

// One EBML variable-length integer: an element ID keeps its marker bit, a size drops it.
function readVint (bytes, pos, keepMarker) {
  const first = bytes[pos]
  if (first === undefined || first === 0) return null
  let length = 1
  let mask = 0x80
  while (!(first & mask)) {
    length++
    mask >>= 1
  }
  if (pos + length > bytes.length) return null
  let value = keepMarker ? first : first & (mask - 1)
  let allOnes = (first & (mask - 1)) === mask - 1
  for (let i = 1; i < length; i++) {
    value = value * 256 + bytes[pos + i]
    if (bytes[pos + i] !== 0xff) allOnes = false
  }
  return { value, length, unknown: !keepMarker && allOnes }
}

const readUint = (bytes) => bytes.reduce((value, byte) => value * 256 + byte, 0)

/**
 * The Opus track's header and packets in a WebM recording, in order.
 * @param {Uint8Array} bytes
 * @returns {{ head: Uint8Array | null, codecDelay: number, packets: Uint8Array[] }}
 */
export function webmOpusPackets (bytes) {
  const tracks = []
  const blocks = []
  let pos = 0
  while (pos < bytes.length) {
    const id = readVint(bytes, pos, true)
    if (!id) break
    const size = readVint(bytes, pos + id.length, false)
    if (!size) break
    const start = pos + id.length + size.length
    if (CONTAINERS.has(id.value)) {
      if (id.value === EBML_TRACK_ENTRY) tracks.push({ number: 0, codec: '', head: null, codecDelay: 0 })
      pos = start
      continue
    }
    if (size.unknown) throw new Error('webm: element of unknown size')
    const end = start + size.value
    // A recording read while it still runs can end inside its last element.
    if (end > bytes.length) break
    const body = bytes.subarray(start, end)
    const track = tracks[tracks.length - 1]
    switch (id.value) {
      case EBML_TRACK_NUMBER:
        if (track) track.number = readUint(body)
        break
      case EBML_CODEC_ID:
        if (track) track.codec = String.fromCharCode(...body)
        break
      case EBML_CODEC_PRIVATE:
        if (track) track.head = body
        break
      case EBML_CODEC_DELAY:
        if (track) track.codecDelay = readUint(body)
        break
      case EBML_SIMPLE_BLOCK:
      case EBML_BLOCK:
        blocks.push(body)
        break
    }
    pos = end
  }

  const opus = tracks.find((track) => track.codec === 'A_OPUS')
  if (!opus) throw new Error('webm: no Opus track')
  const packets = []
  for (const block of blocks) {
    const number = readVint(block, 0, false)
    if (!number || number.value !== opus.number) continue
    const flags = block[number.length + 2]
    // MediaRecorder puts one packet in each block; laced blocks would need splitting.
    if ((flags >> 1) & 3) throw new Error('webm: laced blocks')
    packets.push(block.subarray(number.length + 3))
  }
  return { head: opus.head, codecDelay: opus.codecDelay, packets }
}

/**
 * How many 48 kHz samples an Opus packet decodes to, from its TOC byte (RFC 6716, 3.1).
 * @param {Uint8Array} packet
 */
export function opusPacketSamples (packet) {
  if (!packet?.length) return 0
  const toc = packet[0]
  const config = toc >> 3
  let frame
  if (config < 12) frame = [480, 960, 1920, 2880][config & 3]
  else if (config < 16) frame = [480, 960][config & 1]
  else frame = [120, 240, 480, 960][config & 3]
  const code = toc & 3
  const frames = code === 0 ? 1 : code === 3 ? (packet[1] ?? 0) & 0x3f : 2
  return frame * frames
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let r = i << 24
    for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1
    table[i] = r >>> 0
  }
  return table
})()

// Ogg's page checksum: CRC-32 with polynomial 0x04C11DB7, unreflected, starting from zero.
export function oggCrc (bytes) {
  let crc = 0
  for (const byte of bytes) crc = ((crc << 8) ^ CRC_TABLE[((crc >>> 24) ^ byte) & 0xff]) >>> 0
  return crc
}

const OGG_BOS = 0x02
const OGG_EOS = 0x04

function oggPage ({ packets, granule, serial, sequence, flags }) {
  const lacing = []
  for (const packet of packets) {
    let left = packet.length
    while (left >= 255) {
      lacing.push(255)
      left -= 255
    }
    lacing.push(left)
  }
  const bodyLength = packets.reduce((sum, packet) => sum + packet.length, 0)
  const page = new Uint8Array(27 + lacing.length + bodyLength)
  const view = new DataView(page.buffer)
  page.set([0x4f, 0x67, 0x67, 0x53], 0)
  page[5] = flags
  view.setUint32(6, granule % 0x100000000, true)
  view.setUint32(10, Math.floor(granule / 0x100000000), true)
  view.setUint32(14, serial, true)
  view.setUint32(18, sequence, true)
  page[26] = lacing.length
  page.set(lacing, 27)
  let offset = 27 + lacing.length
  for (const packet of packets) {
    page.set(packet, offset)
    offset += packet.length
  }
  view.setUint32(22, oggCrc(page), true)
  return page
}

// The identification header for a mono stream, when the recording came without one.
function defaultHead (preSkip) {
  const head = new Uint8Array(19)
  const view = new DataView(head.buffer)
  head.set([...'OpusHead'].map((c) => c.charCodeAt(0)), 0)
  head[8] = 1
  head[9] = 1
  view.setUint16(10, preSkip, true)
  view.setUint32(12, 48000, true)
  return head
}

function tagsPacket (vendor) {
  const name = new TextEncoder().encode(vendor)
  const packet = new Uint8Array(8 + 4 + name.length + 4)
  const view = new DataView(packet.buffer)
  packet.set([...'OpusTags'].map((c) => c.charCodeAt(0)), 0)
  view.setUint32(8, name.length, true)
  packet.set(name, 12)
  return packet
}

// A page holds about a second of audio, as most encoders write them.
const PAGE_SAMPLES = 48000
const PAGE_SEGMENTS = 240

/**
 * An Ogg Opus file of the given packets (RFC 7845).
 * @param {{ head?: Uint8Array | null, codecDelay?: number, packets: Uint8Array[], serial?: number, vendor?: string }} stream
 * @returns {Uint8Array}
 */
export function buildOggOpus ({ head, codecDelay = 0, packets, serial, vendor = 'Libredesk' }) {
  if (!packets.length) throw new Error('ogg: no audio')
  // WebM may carry the encoder's delay apart from the header, in nanoseconds.
  const delay = Math.round((codecDelay * 48000) / 1e9)
  let opusHead = head?.length >= 19 ? new Uint8Array(head) : defaultHead(delay || 312)
  const headView = new DataView(opusHead.buffer)
  if (headView.getUint16(10, true) === 0 && delay > 0) headView.setUint16(10, delay, true)

  const streamSerial = serial ?? Math.floor(Math.random() * 0xffffffff)
  const pages = [
    oggPage({ packets: [opusHead], granule: 0, serial: streamSerial, sequence: 0, flags: OGG_BOS }),
    oggPage({ packets: [tagsPacket(vendor)], granule: 0, serial: streamSerial, sequence: 1, flags: 0 })
  ]

  let granule = 0
  let pending = []
  let pendingSamples = 0
  let pendingSegments = 0
  const flush = (last) => {
    pages.push(
      oggPage({
        packets: pending,
        granule,
        serial: streamSerial,
        sequence: pages.length,
        flags: last ? OGG_EOS : 0
      })
    )
    pending = []
    pendingSamples = 0
    pendingSegments = 0
  }
  packets.forEach((packet, i) => {
    const segments = Math.floor(packet.length / 255) + 1
    if (pending.length && pendingSegments + segments > PAGE_SEGMENTS) flush(false)
    const samples = opusPacketSamples(packet)
    pending.push(packet)
    pendingSegments += segments
    pendingSamples += samples
    granule += samples
    const last = i === packets.length - 1
    if (last || pendingSamples >= PAGE_SAMPLES) flush(last)
  })

  const file = new Uint8Array(pages.reduce((sum, page) => sum + page.length, 0))
  let offset = 0
  for (const page of pages) {
    file.set(page, offset)
    offset += page.length
  }
  return file
}

/**
 * The recording as Ogg Opus: as it is when it already is one, moved out of WebM otherwise.
 * Returns null for any other format, such as Safari's MP4.
 * @param {Blob} blob
 * @returns {Promise<Blob | null>}
 */
export async function toOggOpus (blob) {
  const type = (blob.type || '').toLowerCase()
  if (type.startsWith('audio/ogg')) return new Blob([blob], { type: 'audio/ogg' })
  if (!type.includes('webm')) return null
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return new Blob([buildOggOpus(webmOpusPackets(bytes))], { type: 'audio/ogg' })
}
