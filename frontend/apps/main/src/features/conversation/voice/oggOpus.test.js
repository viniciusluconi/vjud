import { describe, expect, it } from 'vitest'
import { buildOggOpus, oggCrc, opusPacketSamples, toOggOpus, webmOpusPackets } from './oggOpus'

const bytes = (...parts) => new Uint8Array(parts.flatMap((part) => (typeof part === 'number' ? [part] : [...part])))
const ascii = (text) => [...text].map((c) => c.charCodeAt(0))

// An EBML element, or one of unknown size as a live recording writes its masters.
const element = (id, body, { unknown = false } = {}) => {
  const idBytes = []
  for (let v = id; v > 0; v = Math.floor(v / 256)) idBytes.unshift(v & 0xff)
  let size
  if (unknown) size = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]
  else if (body.length < 0x7f) size = [0x80 | body.length]
  else if (body.length < 0x3fff) size = [0x40 | (body.length >> 8), body.length & 0xff]
  else size = [0x10, (body.length >> 16) & 0xff, (body.length >> 8) & 0xff, body.length & 0xff]
  return [...idBytes, ...size, ...body]
}

const opusHead = (preSkip = 312) => [
  ...ascii('OpusHead'),
  1,
  1,
  preSkip & 0xff,
  preSkip >> 8,
  0x80,
  0xbb,
  0,
  0,
  0,
  0,
  0
]

// A 20 ms CELT packet (config 31, one frame) padded to the given length.
const packet = (length, fill = 0x11) => [0xf8, ...new Array(length - 1).fill(fill)]

// What Chrome's MediaRecorder writes: a header, then a segment and clusters of unknown size.
const webm = ({ packets, head = opusHead(), laced = false, codecDelay } = {}) => {
  const entry = [
    ...element(0xd7, [1]),
    ...element(0x86, ascii('A_OPUS')),
    ...element(0x63a2, head),
    ...(codecDelay ? element(0x56aa, codecDelay) : [])
  ]
  const blocks = packets.flatMap((p, i) => element(0xa3, [0x81, 0, i, laced ? 0x82 : 0x80, ...p]))
  return bytes(
    element(0x1a45dfa3, element(0x4282, ascii('webm'))),
    element(
      0x18538067,
      [
        ...element(0x1549a966, element(0x2ad7b1, [0x0f, 0x42, 0x40])),
        ...element(0x1654ae6b, element(0xae, entry)),
        ...element(0x1f43b675, [...element(0xe7, [0]), ...blocks], { unknown: true })
      ],
      { unknown: true }
    )
  )
}

// The pages of an Ogg file, each checked against its CRC.
const readOgg = (file) => {
  const pages = []
  let pos = 0
  while (pos < file.length) {
    expect(String.fromCharCode(...file.subarray(pos, pos + 4))).toBe('OggS')
    const view = new DataView(file.buffer, file.byteOffset + pos)
    const count = file[pos + 26]
    const lacing = [...file.subarray(pos + 27, pos + 27 + count)]
    const length = 27 + count + lacing.reduce((a, b) => a + b, 0)
    const page = file.slice(pos, pos + length)
    const crc = view.getUint32(22, true)
    new DataView(page.buffer).setUint32(22, 0, true)
    expect(oggCrc(page)).toBe(crc)

    const packets = []
    let current = []
    let offset = pos + 27 + count
    for (const value of lacing) {
      current.push(...file.subarray(offset, offset + value))
      offset += value
      if (value < 255) {
        packets.push(current)
        current = []
      }
    }
    pages.push({
      flags: file[pos + 5],
      granule: view.getUint32(6, true) + view.getUint32(10, true) * 0x100000000,
      serial: view.getUint32(14, true),
      sequence: view.getUint32(18, true),
      packets
    })
    pos += length
  }
  return pages
}

describe('oggCrc', () => {
  it('is CRC-32 with polynomial 0x04C11DB7, no reflection and no final xor', () => {
    expect(oggCrc(new TextEncoder().encode('123456789'))).toBe(0x89a1897f)
  })
})

describe('opusPacketSamples', () => {
  it('reads the frame size and count from the TOC byte', () => {
    expect(opusPacketSamples(bytes(0xf8, 0))).toBe(960) // CELT 20 ms, one frame
    expect(opusPacketSamples(bytes(0xf9, 0))).toBe(1920) // two frames
    expect(opusPacketSamples(bytes(0x1b, 3))).toBe(3 * 2880) // SILK 60 ms (config 3), three frames
    expect(opusPacketSamples(bytes(0x60, 0))).toBe(480) // hybrid 10 ms (config 12)
    expect(opusPacketSamples(bytes(0x68, 0))).toBe(960) // hybrid 20 ms (config 13)
    expect(opusPacketSamples(bytes(0x80, 0))).toBe(120) // CELT 2.5 ms
    expect(opusPacketSamples(new Uint8Array())).toBe(0)
  })
})

describe('webmOpusPackets', () => {
  it('takes the Opus header and packets out of a live WebM recording', () => {
    const packets = [packet(40), packet(70, 0x22), packet(300, 0x33)]
    const result = webmOpusPackets(webm({ packets }))
    expect([...result.head]).toEqual(opusHead())
    expect(result.packets.map((p) => [...p])).toEqual(packets)
  })

  it('stops at a block cut short at the end', () => {
    const file = webm({ packets: [packet(40), packet(70)] })
    expect(webmOpusPackets(file.subarray(0, file.length - 10)).packets).toHaveLength(1)
  })

  it('refuses laced blocks and recordings without Opus', () => {
    expect(() => webmOpusPackets(webm({ packets: [packet(40)], laced: true }))).toThrow(/laced/)
    expect(() => webmOpusPackets(bytes(element(0x1a45dfa3, [])))).toThrow(/Opus/)
  })
})

describe('buildOggOpus', () => {
  it('writes the headers, then the packets in pages with running granule positions', () => {
    // 120 packets of 20 ms: two and a half pages of about a second each.
    const packets = Array.from({ length: 120 }, (_, i) => new Uint8Array(packet(30 + (i % 7) * 50)))
    const pages = readOgg(buildOggOpus({ head: new Uint8Array(opusHead()), packets, serial: 7 }))

    expect(pages[0]).toMatchObject({ flags: 0x02, granule: 0, sequence: 0, serial: 7 })
    expect(pages[0].packets).toEqual([opusHead()])
    expect(String.fromCharCode(...pages[1].packets[0].slice(0, 8))).toBe('OpusTags')
    expect(pages[1]).toMatchObject({ flags: 0, granule: 0, sequence: 1 })

    const audio = pages.slice(2)
    expect(audio.map((page) => page.granule)).toEqual([48000, 96000, 115200])
    expect(audio.map((page) => page.sequence)).toEqual([2, 3, 4])
    expect(audio.map((page) => page.flags)).toEqual([0, 0, 0x04])
    expect(audio.flatMap((page) => page.packets)).toEqual(packets.map((p) => [...p]))
  })

  it('ends a packet whose length is a multiple of 255 with a zero lacing value', () => {
    const pages = readOgg(buildOggOpus({ packets: [new Uint8Array(packet(510))], serial: 1 }))
    expect(pages[2].packets.map((p) => p.length)).toEqual([510])
  })

  it('takes the pre-skip from WebM codec delay when the header has none', () => {
    // 6.5 ms in nanoseconds: 312 samples at 48 kHz.
    const file = webm({ packets: [packet(40)], head: opusHead(0), codecDelay: [0x63, 0x2e, 0xa0] })
    const pages = readOgg(buildOggOpus({ ...webmOpusPackets(file), serial: 1 }))
    const head = pages[0].packets[0]
    expect(head[10] | (head[11] << 8)).toBe(312)
  })

  it('refuses an empty recording', () => {
    expect(() => buildOggOpus({ packets: [] })).toThrow()
  })
})

describe('toOggOpus', () => {
  it('moves a WebM recording into Ogg and keeps an Ogg one', async () => {
    const recorded = new Blob([webm({ packets: [packet(40), packet(50)] })], { type: 'audio/webm;codecs=opus' })
    const ogg = await toOggOpus(recorded)
    expect(ogg.type).toBe('audio/ogg')
    const pages = readOgg(new Uint8Array(await ogg.arrayBuffer()))
    expect(pages.at(-1).granule).toBe(1920)

    const native = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/ogg;codecs=opus' })
    expect(new Uint8Array(await (await toOggOpus(native)).arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]))

    expect(await toOggOpus(new Blob([], { type: 'audio/mp4' }))).toBeNull()
  })
})
