import { Directory, File } from 'expo-file-system'
import { Image } from 'expo-image'
import * as Sharing from 'expo-sharing'

import { configureClient } from '@/api/client'
import { useNetwork } from '@/realtime/network'
import { clearFiles, downloadFile, fileKind, openFile, safeName, shareFile } from './files'
import { useMedia } from './media'
import { useOpenFile } from './open'

const SERVER = 'https://vjud.exemplo.invalid'
const SESSION = { Authorization: 'Bearer vja_teste' }
const petition = { name: 'Petição inicial.pdf', path: '/api/v1/viajud/arquivos?caminho=a.pdf' }

const expired = jest.fn()
// The iPhone's own folders and downloads.
const download = jest.fn()

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(async () => undefined) }))
jest.mock('expo-file-system', () => {
  const join = (parts: (string | { uri: string })[]) =>
    parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/')
  class Directory {
    static deleted: string[] = []
    uri: string
    exists = true
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts)
    }
    create = jest.fn()
    delete = () => Directory.deleted.push(this.uri)
  }
  class File {
    static downloadFileAsync = jest.fn()
    static content: number[] = []
    uri: string
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts)
    }
    get name() {
      return this.uri.split('/').pop()!
    }
    rename(name: string) {
      this.uri = join([...this.uri.split('/').slice(0, -1), name])
    }
    open = () => ({
      readBytesSync: (length: number) => File.content.slice(0, length),
      close: jest.fn()
    })
  }
  return { Directory, File, Paths: { cache: { uri: 'file:///cache' } } }
})

/** answer makes the next download end as the iPhone tells it. */
const answer = (status: number) =>
  download.mockRejectedValueOnce(
    new Error(`Unable to download a file: response has status ${status}`)
  )

beforeEach(() => {
  jest.clearAllMocks()
  useNetwork.setState({ online: true })
  File.downloadFileAsync = download as unknown as typeof File.downloadFileAsync
  download.mockImplementation(async (_: string, to: { uri: string }) => to)
  configureClient({
    connection: () => ({ server: SERVER, headers: SESSION }),
    isOnline: () => true,
    onUnauthorized: expired
  })
})

describe('the name a file keeps on the phone', () => {
  test.each([
    ['Petição inicial.pdf', 'Petição inicial.pdf'],
    ['autos/2026: minuta.docx', 'autos-2026- minuta.docx'],
    ['../../segredo.txt', '-..-segredo.txt'],
    ['.oculto', 'oculto'],
    ['Recibo nº 12. ', 'Recibo nº 12'],
    ['', 'Arquivo'],
    ['...', 'Arquivo']
  ])('%j becomes %j', (name, expected) => {
    expect(safeName(name)).toBe(expected)
  })

  test('a very long one is cut and keeps its extension', () => {
    const name = safeName(`${'ç'.repeat(400)}.pdf`)
    expect(name).toBe(`${'ç'.repeat(100)}.pdf`)
  })
})

describe('bringing a file', () => {
  test('the server receives the session', async () => {
    const uri = await downloadFile(petition)
    expect(download.mock.calls[0][0]).toBe(`${SERVER}${petition.path}`)
    expect(download.mock.calls[0][2].headers).toEqual(SESSION)
    expect(uri).toMatch(/^file:\/\/\/cache\/arquivos\/\d+\/Petição inicial\.pdf$/)
  })

  test('other storage never receives the session', async () => {
    await downloadFile({
      name: 'foto.jpg',
      path: 'https://arquivos.exemplo.invalid/foto.jpg?sig=1'
    })
    await downloadFile({ name: 'foto.jpg', path: `${SERVER}.outro.invalid/foto.jpg` })
    for (const [, , options] of download.mock.calls) expect(options.headers).toEqual({})
  })

  test('two files with the same name do not take the place of each other', async () => {
    expect(await downloadFile(petition)).not.toBe(await downloadFile(petition))
  })

  test('a file that is still on the phone is not asked of the server', async () => {
    expect(await downloadFile({ name: 'foto.jpg', path: 'file:///fotos/1.jpg' })).toBe(
      'file:///fotos/1.jpg'
    )
    expect(download).not.toHaveBeenCalled()
  })

  test('it tells how much came, when the server says how large the file is', async () => {
    const parts: number[] = []
    download.mockImplementationOnce(async (_, to, { onProgress }) => {
      onProgress({ bytesWritten: 10, totalBytes: -1 })
      onProgress({ bytesWritten: 50, totalBytes: 200 })
      return to
    })
    await downloadFile(petition, { onProgress: (fraction) => parts.push(fraction) })
    expect(parts).toEqual([0.25])
  })
})

describe('when a file does not come', () => {
  test('without internet nothing is asked', async () => {
    useNetwork.setState({ online: false })
    await expect(downloadFile(petition)).rejects.toMatchObject({ kind: 'offline' })
    expect(download).not.toHaveBeenCalled()
  })

  test('a connection that falls is told as such', async () => {
    download.mockRejectedValueOnce(new Error('The network connection was lost.'))
    await expect(downloadFile(petition)).rejects.toMatchObject({ kind: 'offline' })
  })

  test('a file that is gone is told as such', async () => {
    answer(404)
    await expect(downloadFile(petition)).rejects.toMatchObject({
      kind: 'notFound',
      message: 'O arquivo não está mais disponível.'
    })
  })

  test('an expired session ends', async () => {
    answer(401)
    await expect(downloadFile(petition)).rejects.toMatchObject({ kind: 'unauthorized' })
    expect(expired).toHaveBeenCalled()
  })

  test('an attachment the person may not see does not end the session', async () => {
    answer(401)
    await expect(
      downloadFile({ name: 'foto.jpg', path: '/uploads/811b61b0' })
    ).rejects.toMatchObject({ kind: 'forbidden', message: 'Permissão negada' })
    expect(expired).not.toHaveBeenCalled()
  })

  test('giving up is not an error to show', async () => {
    const controller = new AbortController()
    download.mockImplementationOnce(async () => {
      controller.abort()
      throw new Error('The operation was aborted')
    })
    await expect(downloadFile(petition, { signal: controller.signal })).rejects.toMatchObject({
      kind: 'canceled'
    })
  })
})

describe('a file whose name does not say what it is', () => {
  const bring = async (name: string, content: number[]) => {
    const mock = File as unknown as { content: number[] }
    mock.content = content
    return (await downloadFile({ name, path: '/uploads/811b61b0' })).split('/').pop()
  }
  const text = (value: string) => [...value].map((letter) => letter.charCodeAt(0))

  test('is named by what is in it', async () => {
    expect(await bring('Certidão', text('%PDF-1.7'))).toBe('Certidão.pdf')
    expect(await bring('Assinatura', [0xff, 0xd8, 0xff, 0xe0, 0])).toBe('Assinatura.jpg')
    expect(await bring('Logo', [0x89, 0x50, 0x4e, 0x47, 0x0d])).toBe('Logo.png')
  })

  test('the number of a case at the end is not an extension', async () => {
    expect(await bring('Certidão 0001204-00.2026.8.16.0999', text('%PDF-1.4'))).toBe(
      'Certidão 0001204-00.2026.8.16.0999.pdf'
    )
  })

  test('what is not known keeps its name', async () => {
    expect(await bring('Planilha', text('PK\u0003\u0004'))).toBe('Planilha')
    expect(await bring('minuta.docx', text('%PDF-1.4'))).toBe('minuta.docx')
  })
})

test('when the session ends nothing that was opened stays', () => {
  useMedia.setState({
    items: [{ kind: 'image', name: 'recibo.jpg', path: '/uploads/a1' }],
    index: 0
  })
  const cleared = [
    jest.spyOn(Image, 'clearMemoryCache').mockResolvedValue(true),
    jest.spyOn(Image, 'clearDiskCache').mockResolvedValue(true)
  ]
  openFile(petition)
  clearFiles()
  const mock = Directory as unknown as { deleted: string[] }
  // The app's own folder, and where the pickers, the recorder and the uploads leave copies.
  expect(mock.deleted).toEqual(
    ['arquivos', 'DocumentPicker', 'ImagePicker', 'ExpoAudio', 'uploads'].map(
      (name) => `file:///cache/${name}`
    )
  )
  for (const clear of cleared) expect(clear).toHaveBeenCalled()
  expect(useMedia.getState().items).toEqual([])
  expect(useOpenFile.getState().file).toBeNull()
})

test('a file goes to the viewer that can show it', () => {
  const kinds = ['a.pdf', 'A.PDF', 'a.txt', 'pacote.md', 'a.docx', 'a.zip', 'a.jpg', 'a'].map(
    (name) => fileKind(`file:///cache/${name}`)
  )
  expect(kinds).toEqual(['pdf', 'pdf', 'text', 'text', 'other', 'other', 'other', 'other'])
})

test('sharing brings the file first', async () => {
  await shareFile(petition)
  expect(Sharing.shareAsync).toHaveBeenCalledWith(expect.stringContaining('Petição inicial.pdf'))
})

test('what is opened is not in the address of the screen, where a link could choose it', () => {
  const { router } = jest.requireMock('expo-router')
  openFile(petition)
  expect(router.navigate).toHaveBeenCalledWith('/arquivo')
  expect(useOpenFile.getState().file).toEqual(petition)
})
