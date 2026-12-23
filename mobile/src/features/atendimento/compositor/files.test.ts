import * as DocumentPicker from 'expo-document-picker'
import * as ImagePicker from 'expo-image-picker'

import { api } from '@/api/client'
import { ApiError } from '@/api/errors'
import { queryClient } from '@/api/queries'
import type { Media } from '@/api/types/atendimento'
import { deleteFile } from '@/lib/files'
import { useToasts } from '@/ui/toast'
import { signInAs } from '../../../../testes/render'
import { draftsQuery, settingsQuery, type GeneralSettings } from '../queries'
import { contentOf, slotOf, useDrafts } from './drafts'
import {
  chooseFiles,
  discardFiles,
  filesArrive,
  refusalOf,
  removeFile,
  stageFiles,
  typeOf,
  useProgress
} from './files'
import { uploadFile, type UploadOptions } from './upload'

jest.mock('./upload', () => ({
  keepFile: jest.fn(async (file: object) => file),
  uploadFile: jest.fn()
}))
jest.mock('@/lib/files', () => ({ deleteFile: jest.fn() }))
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))
jest.mock('expo-image-picker', () => ({
  UIImagePickerPreferredAssetRepresentationMode: { Compatible: 'compatible' },
  VideoExportPreset: { MediumQuality: 2 },
  launchImageLibraryAsync: jest.fn()
}))

const MB = 1024 * 1024
const settings = {
  'app.max_file_upload_size': 20,
  'app.allowed_file_upload_extensions': ['*']
} as GeneralSettings
const file = (name: string, type: string, size = 1000) => ({
  uri: `file:///${name}`,
  name,
  type,
  size
})
const photo = file('foto.jpg', 'image/jpeg')
const contract = file('contrato.pdf', 'application/pdf')

const slot = slotOf({ uuid: 'c1', inbox_channel: 'whatsapp' }, 'reply')
const files = () => contentOf(slot).files
const toasts = () => useToasts.getState().items.map(({ text }) => text)

const upload = jest.mocked(uploadFile)
let nextId = 1
const uploaded = ({ name, type, size }: { name: string; type: string; size?: number }) => {
  const id = nextId++
  return {
    id,
    uuid: `u${id}`,
    url: `/uploads/u${id}`,
    filename: name,
    content_type: type,
    size
  } as Media
}

beforeEach(() => {
  jest.useFakeTimers()
  // The draft follows the files by itself.
  jest.spyOn(api, 'post').mockResolvedValue(undefined)
  jest.spyOn(api, 'delete').mockResolvedValue(true)
  signInAs(['messages:write'])
  queryClient.setQueryData(draftsQuery.queryKey, [])
  queryClient.setQueryData(settingsQuery.queryKey, settings)
  upload.mockImplementation(async (sent) => uploaded(sent))
})
afterEach(async () => {
  await jest.runAllTimersAsync()
  jest.useRealTimers()
  useDrafts.setState({ contents: {}, open: {}, last: {} })
  useToasts.setState({ items: [] })
  queryClient.clear()
  jest.clearAllMocks()
})

describe('what each channel takes', () => {
  const onWhatsApp = (name: string, type: string, size?: number) =>
    refusalOf(file(name, type, size), { whatsApp: true, settings })

  test('WhatsApp refuses the kinds Meta does not take, before anything is sent', () => {
    expect(onWhatsApp('foto.jpg', 'image/jpeg')).toBeNull()
    expect(onWhatsApp('autos.zip', 'application/zip')).toContain('autos.zip')
    expect(onWhatsApp('foto.heic', 'image/heic')).toContain('foto.heic')
    expect(
      refusalOf(file('autos.zip', 'application/zip'), { whatsApp: false, settings })
    ).toBeNull()
  })

  test('WhatsApp has a limit for each kind, and the office another for all', () => {
    expect(onWhatsApp('foto.jpg', 'image/jpeg', 4.9 * MB)).toBeNull()
    expect(onWhatsApp('foto.jpg', 'image/jpeg', 4.95 * MB)).toBe(
      'foto.jpg excede o limite de 4 MB para este tipo de arquivo no WhatsApp.'
    )
    expect(onWhatsApp('video.mp4', 'video/mp4', 16 * MB)).toContain('15 MB')
    expect(onWhatsApp('autos.pdf', 'application/pdf', 21 * MB)).toBe(
      'Arquivo muito grande. Envie um arquivo menor que 20 MB'
    )
  })

  test('an empty file, or of a kind the office does not allow, does not go', () => {
    const strict = { ...settings, 'app.allowed_file_upload_extensions': ['pdf'] }
    expect(refusalOf(file('a.pdf', 'application/pdf', 0), { whatsApp: false })).toContain('0 bytes')
    expect(refusalOf(photo, { whatsApp: false, settings: strict })).toBe(
      'Tipo de arquivo não permitido'
    )
  })

  test('the types follow the names WhatsApp knows, and not what the iPhone says', () => {
    expect(typeOf('recado.m4a', 'audio/x-m4a')).toBe('audio/mp4')
    expect(typeOf('FOTO.JPG')).toBe('image/jpeg')
    expect(typeOf('autos.zip', 'application/zip')).toBe('application/zip')
    expect(typeOf('sem-extensao')).toBe('application/octet-stream')
  })
})

describe('choosing', () => {
  test('photos are asked for in a format every phone opens, and wait for the picker to leave', async () => {
    const pick = jest.mocked(ImagePicker.launchImageLibraryAsync)
    pick.mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: 'file:///1.jpg',
          fileName: null,
          fileSize: 10,
          mimeType: 'image/jpeg',
          type: 'image',
          width: 3,
          height: 4
        }
      ]
    } as never)
    let chosen: Awaited<ReturnType<typeof chooseFiles>> | undefined
    void chooseFiles('media', true).then((result) => (chosen = result))
    await jest.advanceTimersByTimeAsync(300)
    expect(chosen).toBeUndefined()
    await jest.advanceTimersByTimeAsync(400)
    expect(pick).toHaveBeenCalledWith(
      expect.objectContaining({
        preferredAssetRepresentationMode: 'compatible',
        allowsMultipleSelection: true
      })
    )
    expect(chosen).toMatchObject([{ type: 'image/jpeg', width: 3, height: 4 }])
    expect(chosen![0]!.name).toMatch(/^foto-\d{8}-\d{6}\.jpg$/)
  })

  test('for WhatsApp the files offered are only the ones it takes', async () => {
    const pick = jest.mocked(DocumentPicker.getDocumentAsync)
    pick.mockResolvedValue({ canceled: true, assets: null })
    expect(await chooseFiles('document', true)).toEqual([])
    expect(await chooseFiles('document', false)).toEqual([])
    const [onWhatsApp, elsewhere] = pick.mock.calls.map(([options]) => options?.type)
    expect(onWhatsApp).toEqual(expect.arrayContaining(['application/pdf', 'image/png']))
    expect(onWhatsApp).not.toContain('application/zip')
    expect(elsewhere).toBe('*/*')
  })
})

describe('sending ahead', () => {
  test('several go at once, keep their order and tell how much went', async () => {
    const waiting: (() => void)[] = []
    upload.mockImplementation(
      (sent, { onProgress }: UploadOptions = {}) =>
        new Promise((resolve) => {
          onProgress?.(0.5)
          waiting.push(() => resolve(uploaded(sent)))
        })
    )
    const first = await stageFiles(slot, [photo, contract], true)
    expect(first).toBe(files()[0]!.key)
    expect(files().map(({ key }) => useProgress.getState()[key])).toEqual([0.5, 0.5])
    const arrived = filesArrive(slot)
    waiting.reverse().forEach((finish) => finish())
    expect(await arrived).toBe(true)
    expect(useProgress.getState()).toEqual({})
    expect(upload).toHaveBeenCalledTimes(2)
    expect(files().map(({ media }) => media?.filename)).toEqual(['foto.jpg', 'contrato.pdf'])
  })

  test('what cannot go is left out, with the reason, and the rest goes', async () => {
    const key = await stageFiles(slot, [file('autos.zip', 'application/zip'), contract], true)
    expect(files().map(({ name }) => name)).toEqual(['contrato.pdf'])
    expect(key).toBe(files()[0]!.key)
    expect(toasts()).toEqual([expect.stringContaining('autos.zip')])
    expect(await stageFiles(slot, [file('autos.zip', 'application/zip')], true)).toBeUndefined()
  })

  /** An upload that ends when the test says so. */
  function heldUpload() {
    let fail: (error: ApiError) => void = () => undefined
    upload.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)))
    return (error: ApiError) => fail(error)
  }

  test('a file the server refuses leaves the message, and what waited for it does not go', async () => {
    const fail = heldUpload()
    await stageFiles(slot, [photo], true)
    const arrived = filesArrive(slot)
    fail(new ApiError('server', 'Arquivo não permitido', { status: 400 }))
    expect(await arrived).toBe(false)
    expect(files()).toEqual([])
    expect(toasts()).toEqual(['Arquivo não permitido'])
  })

  test('the others do not go without the one the server refused, but go without one that was taken out', async () => {
    const refuse = heldUpload()
    await stageFiles(slot, [photo, contract], true)
    const waiting = filesArrive(slot)
    refuse(new ApiError('server', 'Arquivo não permitido', { status: 400 }))
    expect(await waiting).toBe(false)
    expect(files()).toMatchObject([{ name: 'contrato.pdf' }])

    const cancel = heldUpload()
    const key = (await stageFiles(slot, [photo], true))!
    const again = filesArrive(slot)
    removeFile(slot, key)
    cancel(new ApiError('canceled', ''))
    expect(await again).toBe(true)
    expect(files()).toMatchObject([{ name: 'contrato.pdf' }])
  })

  test('without connection the file stays, and only goes again when the person asks', async () => {
    const fail = heldUpload()
    await stageFiles(slot, [photo], true)
    const arrived = filesArrive(slot)
    fail(new ApiError('offline', 'Sem conexão'))
    expect(await arrived).toBe(false)
    await jest.advanceTimersByTimeAsync(10_000)
    expect(files()).toMatchObject([{ name: 'foto.jpg', failed: true }])
    expect(upload).toHaveBeenCalledTimes(1)
    // Sending the message, or touching the file, is asking.
    expect(await filesArrive(slot)).toBe(true)
    expect(files()).toMatchObject([{ failed: false, media: { filename: 'foto.jpg' } }])
    expect(upload).toHaveBeenCalledTimes(2)
  })

  test('taking a file out stops it on its way, deletes it from the phone and gives up on sending', async () => {
    let signal: AbortSignal | undefined
    upload.mockImplementation(
      (_file, options) =>
        new Promise((_resolve, reject) => {
          signal = options?.signal
          signal?.addEventListener('abort', () => reject(new ApiError('canceled', '')))
        })
    )
    const key = (await stageFiles(slot, [photo], true))!
    const arrived = filesArrive(slot)
    removeFile(slot, key)
    expect(signal?.aborted).toBe(true)
    expect(await arrived).toBe(false)
    expect(files()).toEqual([])
    expect(toasts()).toEqual([])
    expect(deleteFile).toHaveBeenCalledWith('file:///foto.jpg')
  })

  test('throwing the files away keeps the text', async () => {
    await stageFiles(slot, [photo, contract], true)
    useDrafts.setState(({ contents }) => ({
      contents: { 'c1::reply': { ...contents['c1::reply']!, text: 'Segue o contrato' } }
    }))
    discardFiles(slot)
    expect(contentOf(slot)).toMatchObject({ text: 'Segue o contrato', files: [] })
  })
})
