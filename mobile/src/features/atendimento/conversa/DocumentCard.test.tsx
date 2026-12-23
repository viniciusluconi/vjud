import { screen } from '@testing-library/react-native'

import { downloadFile } from '@/features/arquivos/files'
import { renderUi } from '../../../../testes/render'
import { countPages } from '../../../../modules/visualizador'
import { RowContext } from './context'
import { DocumentCard } from './DocumentCard'
import { attachment } from './testMessages'

jest.mock('@/features/arquivos/files', () => ({ downloadFile: jest.fn() }))
jest.mock('../../../../modules/visualizador', () => ({ countPages: jest.fn() }))

const bring = jest.mocked(downloadFile)

const document = (uuid: string, fields: Parameters<typeof attachment>[0] = {}) =>
  attachment({ uuid, name: 'acordo.pdf', content_type: 'application/pdf', size: 2048, ...fields })
const show = (file: ReturnType<typeof document>) =>
  renderUi(<DocumentCard file={file} room={300} onOpen={() => undefined} />)

beforeEach(() => {
  bring.mockReset().mockResolvedValue('file:///cache/acordo.pdf')
  jest.mocked(countPages).mockReset().mockResolvedValue(3)
})

test('a PDF says how many pages it has, and is brought once', async () => {
  await show(document('d1'))
  expect(await screen.findByText('3 páginas • PDF • 2 kB')).toBeOnTheScreen()
  await screen.unmount()
  await show(document('d1'))
  expect(await screen.findByText('3 páginas • PDF • 2 kB')).toBeOnTheScreen()
  expect(bring).toHaveBeenCalledTimes(1)
  expect(bring).toHaveBeenCalledWith({ name: 'acordo.pdf', path: '/uploads/d1' })
})

test('one that did not come says the rest, and is brought again the next time', async () => {
  bring.mockRejectedValueOnce(new Error('offline'))
  await show(document('d2'))
  expect(await screen.findByText('PDF • 2 kB')).toBeOnTheScreen()
  await screen.unmount()
  await show(document('d2'))
  expect(await screen.findByText('3 páginas • PDF • 2 kB')).toBeOnTheScreen()
})

test('it is only brought when the message comes to the screen', async () => {
  const card = (seen: boolean) => (
    <RowContext value={{ seen, unfold: () => undefined }}>
      <DocumentCard file={document('d5')} room={300} onOpen={() => undefined} />
    </RowContext>
  )
  await renderUi(card(false))
  expect(await screen.findByText('PDF • 2 kB')).toBeOnTheScreen()
  expect(bring).not.toHaveBeenCalled()
  await screen.rerender(card(true))
  expect(await screen.findByText('3 páginas • PDF • 2 kB')).toBeOnTheScreen()
})

test('neither a large PDF nor another kind of file is brought only for it', async () => {
  await show(document('d3', { size: 26 * 1024 * 1024 }))
  expect(await screen.findByText('PDF • 26 MB')).toBeOnTheScreen()
  await screen.unmount()
  await show(document('d4', { name: 'acordo.docx' }))
  expect(await screen.findByText('DOCX • 2 kB')).toBeOnTheScreen()
  expect(bring).not.toHaveBeenCalled()
})
