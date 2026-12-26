import * as DocumentPicker from 'expo-document-picker'
import * as ImagePicker from 'expo-image-picker'
import { create } from 'zustand'

import { isApiError, isCanceled } from '@/api/errors'
import type { UploadFile } from '@/api/multipart'
import type { Media } from '@/api/types/atendimento'
import { queryClient } from '@/api/queries'
import { t } from '@/i18n'
import { formatDay } from '@/lib/dates'
import { deleteFile } from '@/lib/files'
import { onSignOut } from '@/session'
import { fileExtension, isAudio, isPicture, isVideo } from '@/shared/atendimento'
import { cameraAllowed } from '@/ui/photo'
import { toast } from '@/ui/toast'
import { photoFile, type RecentPhoto } from '../../../../modules/visualizador'
import type { FileLike } from '../conversa/attachments'
import { settingsQuery, type GeneralSettings } from '../queries'
import type { Content, FilePlace, StagedFile, StagedMedia } from './content'
import { keepFile, uploadFile } from './upload'

// The files of a message: choosing them, what each channel takes, and sending them ahead of the message.

export interface ChosenFile extends UploadFile {
  width?: number
  height?: number
}

/** A screen of the iPhone's where files are chosen. */
type Picker = 'camera' | 'media' | 'document' | 'audio'
/** Where a file comes from: one of those, or a photo already in sight in the tray. */
export type FileSource = Picker | RecentPhoto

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

const ANY: Partial<Record<Picker, string>> = { audio: 'audio/*', document: '*/*' }
const OF_WHATSAPP: Partial<Record<Picker, string[]>> = {
  audio: [...ACCEPTED, 'audio/x-m4a'].filter((type) => type.startsWith('audio/')),
  document: [...ACCEPTED, 'audio/x-m4a']
}

// The iPhone gives the files while its own screen still slides away, and presents nothing else until it is gone.
const PICKER_LEAVES_MS = 600

/** chooseFiles opens the camera, the photos or the iPhone's files. An empty list when the person gives up. */
export async function chooseFiles(source: FileSource, whatsApp: boolean): Promise<ChosenFile[]> {
  if (typeof source === 'object') return [await copyPhoto(source)]
  const chosen =
    source === 'camera' || source === 'media'
      ? await choosePictures(source)
      : await chooseDocuments((whatsApp && OF_WHATSAPP[source]) || ANY[source], true)
  if (chosen.length) await new Promise((resolve) => setTimeout(resolve, PICKER_LEAVES_MS))
  return chosen
}

/** copyPhoto gives a photo of the tray as the iPhone's own screen would: JPEG, or MP4 for a video. */
async function copyPhoto({ id, isVideo: video }: RecentPhoto): Promise<ChosenFile> {
  const { name: given, ...file } = await photoFile(id)
  const name = given ? `${given}.${video ? 'mp4' : 'jpg'}` : madeUpName(video)
  return { ...file, name, type: typeOf(name) }
}

const madeUpName = (video: boolean) =>
  `${video ? 'video' : 'foto'}-${formatDay(new Date(), 'yyyyMMdd-HHmmss')}.${video ? 'mp4' : 'jpg'}`

async function chooseDocuments(
  type: string | string[] | undefined,
  multiple: boolean
): Promise<ChosenFile[]> {
  const { assets } = await DocumentPicker.getDocumentAsync({ type, multiple, base64: false })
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
  if (source === 'camera' && !(await cameraAllowed())) return []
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
    const name = fileName || madeUpName(type === 'video')
    return { uri, name, size: fileSize, type: typeOf(name, mimeType), width, height }
  })
}

// ---------------------------------------------------------------- sending ahead

const PDF = 'application/pdf'

/**
 * takePdf asks for a PDF and sends it to the server, to go in a message later. `onChosen` tells its name once there is
 * one. Nothing comes back when the person gives up, or when it cannot go, which it says by itself.
 */
export async function takePdf(
  onChosen: (name: string) => void,
  signal: AbortSignal
): Promise<StagedMedia | undefined> {
  const [chosen] = await chooseDocuments(PDF, false)
  if (!chosen || signal.aborted) return undefined
  const settings = await queryClient.fetchQuery(settingsQuery).catch(() => undefined)
  const refusal =
    chosen.type === PDF
      ? refusalOf(chosen, { whatsApp: true, settings })
      : t('media.fileTypeNotAllowed')
  if (refusal) {
    toast.error(refusal)
    return undefined
  }
  onChosen(chosen.name)
  const file = await keepFile(chosen)
  try {
    return asStaged(await uploadFile(file, { signal }))
  } catch (error) {
    if (!isCanceled(error)) toast.error(error)
    return undefined
  } finally {
    deleteFile(file.uri)
  }
}

/** What is going up now. */
const uploads = new Map<string, { controller: AbortController; done: Promise<boolean> }>()
let nextKey = 1
/** With the time, because the files of a new e-mail are still there when the app is opened again. */
const newKey = () => `${Date.now()}-${nextKey++}`

/** How much of each file went up, from 0 to 1, while it goes. */
export const useProgress = create<Record<string, number>>(() => ({}))

const changeFiles = (place: FilePlace, change: (files: StagedFile[]) => StagedFile[]) =>
  place.change((content) => ({ ...content, files: change(content.files) }))

const changeFile = (place: FilePlace, key: string, change: Partial<StagedFile>) =>
  changeFiles(place, (files) =>
    files.map((file) => (file.key === key ? { ...file, ...change } : file))
  )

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
export async function stageVoice(place: FilePlace, file: UploadFile) {
  const { uri, name, type, size = 0 } = file
  const media = asStaged(await uploadFile(file, { linkedModel: place.linkedModel }))
  const staged = { key: newKey(), uri, name, type, size, media }
  changeFiles(place, (files) => [...files, staged])
}

/** stageFiles puts in the message the files that can go, and begins to send them. It gives the first one's key. */
export async function stageFiles(place: FilePlace, chosen: ChosenFile[], whatsApp: boolean) {
  const settings = await queryClient.fetchQuery(settingsQuery).catch(() => undefined)
  const added: StagedFile[] = []
  for (const file of chosen) {
    const refusal = refusalOf(file, { whatsApp, settings })
    if (refusal) toast.error(refusal)
    else {
      const { uri, size = 0 } = await keepFile(file)
      const { name, type, width, height } = file
      added.push({ key: newKey(), name, type, size, uri, width, height })
    }
  }
  if (!added.length) return undefined
  changeFiles(place, (files) => [...files, ...added])
  added.forEach(({ key }) => void sendAhead(place, key))
  return added[0]!.key
}

const fileOf = (place: FilePlace, key: string) =>
  place.read().files.find((file) => file.key === key)

/** sendAhead sends a file of the message to the server, where it waits for it. False when it did not get there. */
export function sendAhead(place: FilePlace, key: string): Promise<boolean> {
  const running = uploads.get(key)
  if (running) return running.done
  const file = fileOf(place, key)
  if (!file?.uri || file.media) return Promise.resolve(Boolean(file?.media))
  const controller = new AbortController()
  const done = send(place, { ...file, uri: file.uri }, controller.signal).finally(() => {
    uploads.delete(key)
    useProgress.setState(({ [key]: _, ...others }) => others, true)
  })
  uploads.set(key, { controller, done })
  return done
}

async function send(place: FilePlace, file: StagedFile & { uri: string }, signal: AbortSignal) {
  const { key, uri, name, type, size } = file
  changeFile(place, key, { failed: false })
  try {
    const media = await uploadFile(
      { uri, name, type, size },
      {
        signal,
        linkedModel: place.linkedModel,
        onProgress: (progress) => useProgress.setState({ [key]: progress })
      }
    )
    changeFile(place, key, { media: asStaged(media) })
    return true
  } catch (error) {
    // The person took it out, and the others go without it.
    if (isCanceled(error)) return true
    toast.error(error)
    // A dropped connection may do better the next time; what the server refuses will not.
    const refused = isApiError(error) && error.status !== undefined && error.status < 500
    if (refused) removeFile(place, key)
    else changeFile(place, key, { failed: true })
    return false
  }
}

/** filesArrive waits until the server has every file of the message. False when it will not have one of them. */
export async function filesArrive(place: FilePlace) {
  const { files } = place.read()
  if (!files.length) return true
  const arrived = await Promise.all(files.map(({ key }) => sendAhead(place, key)))
  const { files: left } = place.read()
  // With all of them taken out meanwhile, there is no longer a message to send.
  return arrived.every(Boolean) && left.length > 0 && left.every(({ media }) => media)
}

/** removeFile takes a file out of the message, even while it is going up. */
export function removeFile(place: FilePlace, key: string) {
  uploads.get(key)?.controller.abort()
  const uri = fileOf(place, key)?.uri
  if (uri) deleteFile(uri)
  changeFiles(place, (files) => files.filter((file) => file.key !== key))
}

/** discardFiles takes every file out. The text stays. */
export const discardFiles = (place: FilePlace) =>
  place.read().files.forEach(({ key }) => removeFile(place, key))

export const isUploading = ({ files }: Content) =>
  files.some(({ media, failed }) => !media && !failed)

onSignOut(() => uploads.forEach(({ controller }) => controller.abort()))
