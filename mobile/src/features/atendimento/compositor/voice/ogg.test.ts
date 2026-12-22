import fs from 'fs'
import path from 'path'

import { readOggOpus, writeCaf, type OpusRecording } from '../../conversa/opus'
import { readCaf, writeOgg } from './ogg'

const file = path.join(__dirname, '../../../../../testes/ficticio/nota-de-voz.ogg')
const original = new Uint8Array(fs.readFileSync(file))
const voice = readOggOpus(original)!

/** What the iPhone records between two pauses: a file of its own with part of the voice. */
const recorded = (from: number, to: number) =>
  writeCaf({ ...voice, packets: voice.packets.slice(from, to) } as OpusRecording)

const word = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))

/** The pages of an Ogg file, each with the checksum it has and the one it should have. */
function pagesOf(ogg: Uint8Array) {
  const pages = []
  for (let at = 0; at < ogg.length;) {
    expect(word(ogg, at)).toBe('OggS')
    const lengths = ogg.subarray(at + 27, at + 27 + ogg[at + 26]!)
    const end = at + 27 + lengths.length + lengths.reduce((sum, length) => sum + length, 0)
    const page = ogg.slice(at, end)
    const written = new DataView(page.buffer).getUint32(22, true)
    page.fill(0, 22, 26)
    let checksum = 0
    for (const byte of page) {
      checksum ^= byte << 24
      for (let bit = 0; bit < 8; bit++) {
        checksum = checksum & 0x80000000 ? (checksum << 1) ^ 0x04c11db7 : checksum << 1
      }
    }
    pages.push({ flags: page[5], written, checksum: checksum >>> 0 })
    at = end
  }
  return pages
}

test('a recording made in pieces becomes one voice message, with all of its sound in order', () => {
  const pieces = [recorded(0, 130), recorded(130, 600)].map(readCaf)
  const joined = readOggOpus(writeOgg(pieces))!
  expect(joined.packets).toEqual(voice.packets)
  expect(joined).toMatchObject({ channels: 1, skip: 312 })
  expect(joined.seconds).toBeCloseTo(12, 1)
})

test('each page is whole, and only the last one ends the sound', () => {
  // The way of checking is right for a file made by somebody else.
  for (const { written, checksum } of pagesOf(original)) expect(checksum).toBe(written)
  const pages = pagesOf(writeOgg([readCaf(recorded(0, 60))]))
  for (const { written, checksum } of pages) expect(checksum).toBe(written)
  expect(pages.map(({ flags }) => flags)).toEqual([2, 0, 0, 0, 4])
})

test('packets of different lengths count for as long as they sound', () => {
  // Three times 20 milliseconds in one packet, and 20 in the other.
  const long = Uint8Array.of(0x7b, 3, 1, 1, 1)
  const short = Uint8Array.of(0x78, 1, 1)
  const { packets } = readCaf(
    writeCaf({ channels: 1, skip: 0, packets: [long, short], seconds: 1 })
  )
  expect(packets.map(({ samples }) => samples)).toEqual([2880, 960])
  expect(readOggOpus(writeOgg([{ packets, skip: 0 }]))!.packets).toEqual([long, short])
})

test('a large packet is split as Ogg asks', () => {
  const sound = new Uint8Array(700).fill(9)
  const joined = readOggOpus(writeOgg([{ packets: [{ sound, samples: 960 }], skip: 0 }]))!
  expect(joined.packets).toEqual([sound])
})

test('what is not an Opus recording is refused', () => {
  expect(() => readCaf(original)).toThrow()
  expect(() => readCaf(new Uint8Array(80))).toThrow()
})
