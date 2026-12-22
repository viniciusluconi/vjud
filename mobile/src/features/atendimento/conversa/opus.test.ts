import fs from 'fs'
import path from 'path'

import { loudness, readOggOpus, writeCaf } from './opus'

const file = path.join(__dirname, '../../../../testes/ficticio/nota-de-voz.ogg')
const voice = readOggOpus(new Uint8Array(fs.readFileSync(file)))!

/** The chunks of a CAF file, by name. */
function chunksOf(caf: Uint8Array) {
  const view = new DataView(caf.buffer)
  const chunks: Record<string, Uint8Array> = {}
  for (let at = 8; at < caf.length;) {
    const name = String.fromCharCode(...caf.subarray(at, at + 4))
    const size = view.getUint32(at + 8)
    chunks[name] = caf.slice(at + 12, at + 12 + size)
    at += 12 + size
  }
  return chunks
}

test('reads the length and the packets of a voice message', () => {
  expect(voice).toMatchObject({ channels: 1, skip: 312 })
  expect(voice.packets).toHaveLength(600)
  expect(voice.seconds).toBeCloseTo(12, 1)
})

test('puts the same packets in a file the iPhone opens', () => {
  const caf = writeCaf(voice)
  expect(String.fromCharCode(...caf.subarray(0, 4))).toBe('caff')
  const { desc, pakt, data } = chunksOf(caf)
  const description = new DataView(desc!.buffer)
  expect(description.getFloat64(0)).toBe(48_000)
  expect(String.fromCharCode(...desc!.subarray(8, 12))).toBe('opus')
  // 20 milliseconds in each packet.
  expect(description.getUint32(20)).toBe(960)
  const table = new DataView(pakt!.buffer)
  expect(table.getUint32(4)).toBe(600)
  expect(table.getInt32(16)).toBe(312)
  expect(data!.subarray(4)).toEqual(Uint8Array.from(voice.packets.flatMap((packet) => [...packet])))
})

test('writes the size of a large packet in more than one byte', () => {
  const packet = new Uint8Array(300).fill(1)
  packet[0] = 0xfc
  const { pakt } = chunksOf(writeCaf({ channels: 2, skip: 0, packets: [packet], seconds: 0.02 }))
  expect([...pakt!.subarray(24)]).toEqual([0x82, 0x2c])
})

test('the bars follow the voice: the end is almost silent', () => {
  const bars = loudness(voice, 40)
  expect(bars).toHaveLength(40)
  expect(Math.max(...bars)).toBe(1)
  expect(bars.at(-1)).toBeLessThan(0.2)
})

test('another kind of file is not a recording', () => {
  expect(readOggOpus(new TextEncoder().encode('%PDF-1.7'))).toBeNull()
  expect(readOggOpus(new Uint8Array())).toBeNull()
})
