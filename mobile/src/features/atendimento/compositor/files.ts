import * as DocumentPicker from 'expo-document-picker'
import * as ImagePicker from 'expo-image-picker'
import { Linking } from 'react-native'

import { isApiError, isCanceled } from '@/api/errors'
import type { UploadFile } from '@/api/multipart'
import type { Media } from '@/api/types/atendimento'
import { queryClient } from '@/api/queries'
import { t } from '@/i18n'
import { formatDay } from '@/lib/dates'
import { deleteFile } from '@/lib/files'
import { onSignOut } from '@/session'
import { confirm } from '@/ui/menus'
import { toast } from '@/ui/toast'
import { fileExtension, isAudio, isPicture, isVideo, type FileLike } from '../conversa/attachments'
import { settingsQuery, type GeneralSettings } from '../queries'
import {
  contentOf,
  edit,
  patch,
  type Content,
  type Slot,
  type StagedFile,
  type StagedMedia
} from './drafts'
import { keepFile, uploadFile } from './upload'

// The files of a message: choosing them, what each channel takes, and sending them ahead of the message.

export interface ChosenFile extends UploadFile {
  width?: number
  height?: number
}

export type FileSource = 'camera' | 'media' | 'document' | 'audio'

// ---------------------------------------------------------------- what goes through

/** What WhatsApp takes, as the server checks it (internal/inbox/channel/whatsapp/whatsapp.go). */
const WHATSAPP_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  mp4: 'video/mp4',
  '3gp': 'video/3gpp',
  '3gpp': 'video/3gpp',
  aac: 'audio/aac',
  // iOS calls it "audio/x-m4a", which WhatsApp refuses.
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  amr: 'audio/amr',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  pdf: 'application/pdf',
  txt: 'text/plain',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
}
const ACCEPTED = new Set(Object.values(WHATSAPP_TYPES))

const MB = 1024 * 1024
/** Meta's limits in MB, with the 2% the server leaves aside. */
const WHATSAPP_LIMITS = {
  image: 5 * 0.98,
  video: 16 * 0.98,
  audio: 16 * 0.98,
  document: 100 * 0.98
}

export type FileKind = 'image' | 'video' | 'audio' | 'document'

export function kindOfFile(type: string): FileKind {
  const file = { content_type: type }
  if (isPicture(file)) return 'image'
  if (isVideo(file)) return 'video'
  return isAudio(file) ? 'audio' : 'document'
}

/** typeOf is the type the server and WhatsApp know, by the file's name before what the phone says. */
export const typeOf = (name: string, given?: string | null) =>
  WHATSAPP_TYPES[fileExtension(name)] ?? (given || 'application/octet-stream')

/** refusalOf tells why a file cannot go, or null when it can. */
export function refusalOf(
  { name, type, size = 0 }: UploadFile,
  { whatsApp, settings }: { whatsApp: boolean; settings?: GeneralSettings }
): string | null {
  if (!size) return t('media.fileEmpty')
  if (whatsApp && !ACCEPTED.has(type)) return t('app.composer.typeRefused', { name })
  const limit = WHATSAPP_LIMITS[kindOfFile(type)]
  if (whatsApp && size > limit * MB) {
    return t('conversation.whatsapp.fileSizeExceeded', { name, size: Math.floor(limit) })
  }
  const largest = settings?.['app.max_file_upload_size']
  if (largest && size > largest * MB) return t('media.fileSizeTooLarge', { size: `${largest} MB` })
  const extensions = settings?.['app.allowed_file_upload_extensions'] ?? ['*']
  if (!extensions.includes('*') && !extensions.includes(fileExtension(name))) {
    return t('media.fileTypeNotAllowed')
  }
  return null
}

/** asFileLike is a chosen file as the thread knows files: on the phone, or on the server when a draft brought it. */
export const asFileLike = ({ name, type, size, uri, media }: StagedFile): FileLike => ({
  uuid: uri ? '' : (media?.uuid ?? ''),
  url: uri ?? media?.url ?? '',
  name,
  content_type: type,
  size
})

// ---------------------------------------------------------------- choosing

const ANY: Partial<Record<FileSource, string>> = { audio: 'audio/*', document: '*/*' }
const OF_WHATSAPP: Partial<Record<FileSource, string[]>> = {
  audio: [...ACCEPTED, 'audio/x-m4a'].filter((type) => type.startsWith('audio/')),
  document: [...ACCEPTED, 'audio/x-m4a']
}

/** askPermission explains what is missing when the person had refused before, and offers the iPhone's settings. */
export async function askPermission(granted: boolean, title: string, description: string) {
  if (granted) return true
  if (await confirm({ title, description, action: t('app.composer.openSettings') })) {
    await Linking.openSettings()
  }
  return false
}

// The iPhone gives the files while its own screen still slides away, and presents nothing else until it is gone.
const PICKER_LEAVES_MS = 600

/** chooseFiles opens the camera, the photos or the iPhone's files. An empty list when the person gives up. */
export async function chooseFiles(source: FileSource, whatsApp: boolean): Promise<ChosenFile[]> {
  const chosen =
    source === 'camera' || source === 'media'
      ? await choosePictures(source)
      : await chooseDocuments((whatsApp && OF_WHATSAPP[source]) || ANY[source])
  if (chosen.length) await new Promise((resolve) => setTimeout(resolve, PICKER_LEAVES_MS))
  return chosen
}

async function chooseDocuments(type: string | string[] | undefined): Promise<ChosenFile[]> {
  const { assets } = await DocumentPicker.getDocumentAsync({ type, multiple: true, base64: false })
  return (assets ?? []).map(({ uri, name, size, mimeType }) => ({
    uri,
    name,
    size,
    type: typeOf(name, mimeType)
  }))
}

async function choosePictures(source: 'camera' | 'media'): Promise<ChosenFile[]> {
  // Neither WhatsApp nor a browser shows the iPhone's own formats: photos come as JPEG and videos as MP4.
  const options: ImagePicker.ImagePickerOptions = {
    quality: 0.8,
    preferredAssetRepresentationMode:
      ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    videoExportPreset: ImagePicker.VideoExportPreset.MediumQuality
  }
  if (source === 'camera') {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync()
    if (
      !(await askPermission(
        granted,
        t('app.composer.cameraTitle'),
        t('app.composer.cameraDescription')
      ))
    )
      return []
  }
  const { assets } =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync({ ...options, mediaTypes: ['images'] })
      : await ImagePicker.launchImageLibraryAsync({
          ...options,
          mediaTypes: ['images', 'videos'],
          allowsMultipleSelection: true,
          orderedSelection: true
        })
  return (assets ?? []).map(({ uri, fileName, fileSize, mimeType, type, width, height }) => {
    const video = type === 'video'
    const name =
      fileName ||
      `${video ? 'video' : 'foto'}-${formatDay(new Date(), 'yyyyMMdd-HHmmss')}.${video ? 'mp4' : 'jpg'}`
    return { uri, name, size: fileSize, type: typeOf(name, mimeType), width, height }
  })
}

// ---------------------------------------------------------------- sending ahead

/** What is going up now. */
const uploads = new Map<string, { controller: AbortController; done: Promise<void> }>()
let nextKey = 1

const withFile =
  (key: string, change: Partial<StagedFile>) =>
  (content: Content): Content => ({
    ...content,
    files: content.files.map((file) => (file.key === key ? { ...file, ...change } : file))
  })

/** asStaged is what the draft keeps of a file the server has. */
const asStaged = ({ disposition, ...media }: Media): StagedMedia => ({
  id: media.id,
  uuid: media.uuid,
  url: media.url,
  size: media.size,
  filename: media.filename,
  content_type: media.content_type,
  disposition: disposition ?? undefined
})

/** stageVoice sends a voice message to the server and puts it in the message. It rejects when it cannot. */
export async function stageVoice(slot: Slot, file: UploadFile) {
  const { uri, name, type, size = 0 } = file
  const media = asStaged(await uploadFile(file))
  const staged = { key: `arquivo-${nextKey++}`, uri, name, type, size, media }
  edit(slot, (content) => ({ ...content, files: [...content.files, staged] }))
}

/** stageFiles puts in the message the files that can go, and begins to send them. It gives the first one's key. */
export async function stageFiles(slot: Slot, chosen: ChosenFile[], whatsApp: boolean) {
  const settings = await queryClient.fetchQuery(settingsQuery).catch(() => undefined)
  const added: StagedFile[] = []
  for (const file of chosen) {
    const refusal = refusalOf(file, { whatsApp, settings })
    if (refusal) toast.error(refusal)
    else {
      const { uri, size = 0 } = await keepFile(file)
      const { name, type, width, height } = file
      added.push({ key: `arquivo-${nextKey++}`, name, type, size, uri, width, height, progress: 0 })
    }
  }
  if (!added.length) return undefined
  edit(slot, (content) => ({ ...content, files: [...content.files, ...added] }))
  added.forEach(({ key }) => void sendAhead(slot, key))
  return added[0]!.key
}

/** sendAhead sends a file of the message to the server, where it waits for it. */
export function sendAhead(slot: Slot, key: string): Promise<void> {
  const running = uploads.get(key)
  if (running) return running.done
  const file = contentOf(slot).files.find((item) => item.key === key)
  if (!file?.uri || file.media) return Promise.resolve()
  const controller = new AbortController()
  const done = send(slot, { ...file, uri: file.uri }, controller.signal).finally(() =>
    uploads.delete(key)
  )
  uploads.set(key, { controller, done })
  return done
}

async function send(slot: Slot, file: StagedFile & { uri: string }, signal: AbortSignal) {
  const { key, uri, name, type, size } = file
  patch(slot, withFile(key, { progress: 0, failed: false }))
  try {
    const media = await uploadFile(
      { uri, name, type, size },
      { signal, onProgress: (progress) => patch(slot, withFile(key, { progress })) }
    )
    edit(slot, withFile(key, { progress: undefined, media: asStaged(media) }))
  } catch (error) {
    if (isCanceled(error)) return
    toast.error(error)
    // A dropped connection may do better the next time; what the server refuses will not.
    const refused = isApiError(error) && error.status !== undefined && error.status < 500
    if (refused) removeFile(slot, key)
    else patch(slot, withFile(key, { progress: undefined, failed: true }))
  }
}

/** filesArrive waits until the server has every file of the message. False when it will not have one of them. */
export async function filesArrive(slot: Slot) {
  const { files } = contentOf(slot)
  if (!files.length) return true
  await Promise.all(files.map(({ key }) => sendAhead(slot, key)))
  const { files: left } = contentOf(slot)
  // With all of them taken out meanwhile, there is no longer a message to send.
  return left.length > 0 && left.every(({ media }) => media)
}

/** removeFile takes a file out of the message, even while it is going up. */
export function removeFile(slot: Slot, key: string) {
  uploads.get(key)?.controller.abort()
  const uri = contentOf(slot).files.find((file) => file.key === key)?.uri
  if (uri) deleteFile(uri)
  edit(slot, (content) => ({ ...content, files: content.files.filter((file) => file.key !== key) }))
}

/** discardFiles takes every file out. The text stays. */
export const discardFiles = (slot: Slot) =>
  contentOf(slot).files.forEach(({ key }) => removeFile(slot, key))

export const isUploading = ({ files }: Content) =>
  files.some(({ media, failed }) => !media && !failed)

onSignOut(() => uploads.forEach(({ controller }) => controller.abort()))
