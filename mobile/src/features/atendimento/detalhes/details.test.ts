import type { SharedFile } from '@/api/types/atendimento'
import { byMonth, inRows, monthName, siteOf, splitShared } from './sharedMedia'
import { slaOf } from './sla'
import { visitorDevice } from './visitor'

const NOW = new Date(2026, 11, 22, 12)

const shared = (name: string, content_type: string, date = NOW): SharedFile => ({
  message_uuid: `m-${name}`,
  created_at: date.toISOString(),
  type: 'incoming',
  sender_id: 1,
  sender_name: 'Marcos Antunes',
  attachment: {
    name,
    content_type,
    size: 1,
    content: null,
    content_id: '',
    disposition: 'attachment',
    uuid: name,
    url: '',
    thumbnail_url: ''
  }
})

describe('what was shared', () => {
  test('photos and videos go apart from documents; recordings and stickers stay out', () => {
    const files = [
      shared('foto', 'image/jpeg'),
      shared('contrato', 'application/pdf'),
      shared('filme', 'video/mp4'),
      shared('voz', 'audio/ogg; codecs=opus'),
      shared('figurinha', 'image/webp'),
      shared('planilha', 'application/vnd.ms-excel')
    ]
    const { media, documents, total } = splitShared({ files, links: [] })
    expect(media.map(({ attachment }) => attachment.name)).toEqual(['foto', 'filme'])
    expect(documents.map(({ attachment }) => attachment.name)).toEqual(['contrato', 'planilha'])
    expect(total).toBe(4)
  })

  test('months are named from today, also across the new year', () => {
    const month = (year: number, index: number, now = NOW) =>
      monthName(new Date(year, index, 5).toISOString(), now)
    expect(month(2026, 11)).toBe('Este mês')
    expect(month(2026, 10)).toBe('Mês passado')
    expect(month(2026, 9)).toBe('Outubro de 2026')
    expect(month(2026, 11, new Date(2027, 0, 2))).toBe('Mês passado')
  })

  test('each month keeps the newest first', () => {
    const files = [
      shared('a', 'image/png', new Date(2026, 11, 12)),
      shared('b', 'image/png', new Date(2026, 11, 2)),
      shared('c', 'image/png', new Date(2026, 9, 20))
    ]
    expect(
      byMonth(files, NOW).map(({ title, data }) => [
        title,
        data.map((file) => file.attachment.name)
      ])
    ).toEqual([
      ['Este mês', ['a', 'b']],
      ['Outubro de 2026', ['c']]
    ])
    expect(inRows([1, 2, 3, 4], 3)).toEqual([[1, 2, 3], [4]])
  })

  test('a link is named by its site', () => {
    expect(siteOf('https://www.example.com/boleto?id=1')).toBe('example.com')
    expect(siteOf('não é um endereço')).toBe('não é um endereço')
  })
})

describe('an answer against its deadline', () => {
  const at = (hour: number, minute = 0) => new Date(2026, 11, 22, hour, minute).toISOString()
  const sla = (due: string, done: string | null) => slaOf(due, done, NOW)

  test('counts what is left while nobody answered', () => {
    expect(sla(at(12, 45), null)).toEqual({ state: 'left', time: '45min' })
    expect(sla(at(17, 59), null)).toEqual({ state: 'left', time: '5h' })
    expect(sla(new Date(2026, 11, 25, 12).toISOString(), null)).toEqual({
      state: 'left',
      time: '3d'
    })
  })

  test('is late when the time passed, and stays late when the answer came after it', () => {
    expect(sla(at(8), null)).toEqual({ state: 'late', time: '4h' })
    expect(sla(at(8), at(8, 20))).toEqual({ state: 'late', time: '20min' })
  })

  test('is met when the answer came in time, however long ago', () => {
    expect(sla(at(8), at(7)).state).toBe('met')
  })
})

test("a visitor's browser is named without its whole signature", () => {
  expect(
    visitorDevice(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    )
  ).toBe('Chrome 120 / Windows')
  expect(visitorDevice(undefined)).toBe('')
})
