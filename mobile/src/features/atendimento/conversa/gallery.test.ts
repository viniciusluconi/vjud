import { openMedia } from '@/features/arquivos/media'
import { openFile } from '@/features/arquivos/files'
import { openAttachment } from './gallery'
import { answer, attachment, ME, message } from './testMessages'

jest.mock('@/features/arquivos/files', () => ({ openFile: jest.fn() }))
jest.mock('@/features/arquivos/media', () => ({ openMedia: jest.fn() }))

const photo = (uuid: string) => attachment({ uuid, name: `${uuid}.jpg` })

test('a photo opens among the others of the conversation, the oldest first', () => {
  const [first, second, third] = [photo('p1'), photo('p2'), photo('p3')]
  const contract = attachment({ uuid: 'd1', name: 'c.pdf', content_type: 'application/pdf' })
  const last = answer({ id: 3, attachments: [third], content: '<p>Segue a <b>foto</b></p>' })
  const messages = [
    last,
    message({ id: 2, attachments: [contract] }),
    message({ id: 1, attachments: [first, second] })
  ]
  openAttachment(last, third, { messages, me: ME.id })
  const [items, index] = jest.mocked(openMedia).mock.calls[0]!
  expect(items.map(({ path }) => path)).toEqual(['/uploads/p1', '/uploads/p2', '/uploads/p3'])
  expect(index).toBe(2)
  expect(items[2]).toMatchObject({ author: 'Você', kind: 'image' })
  expect(items[0]).toMatchObject({ author: 'Marcos Antunes' })
})

test('any other file opens in the viewer of documents', () => {
  const contract = attachment({ uuid: 'd1', name: 'c.pdf', content_type: 'application/pdf' })
  openAttachment(message({ attachments: [contract] }), contract, { messages: [], me: ME.id })
  expect(openFile).toHaveBeenCalledWith({ name: 'c.pdf', path: '/uploads/d1' })
})

test('a photo that took long to arrive has the time of its bubble', () => {
  const sent_at = '2026-12-21T12:00:00Z'
  const late = message({ attachments: [photo('p9')], meta: { sent_at } })
  openAttachment(late, photo('p9'), { messages: [late], me: ME.id })
  expect(jest.mocked(openMedia).mock.lastCall![0]).toMatchObject([{ date: sent_at }])
})
