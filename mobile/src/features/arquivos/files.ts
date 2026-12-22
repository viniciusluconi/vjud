import { Directory, File, Paths } from 'expo-file-system'
import { Image } from 'expo-image'
import { router } from 'expo-router'
import * as Sharing from 'expo-sharing'

import { fileSource, reportUnauthorized } from '@/api/client'
import { ApiError, kindOfStatus } from '@/api/errors'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { isOnline } from '@/realtime/network'
import { fileExtension } from '@/shared/viajud'
import { useMedia } from './media'

/** A file kept by the server: a petition, a document of the case or an attachment. */
export interface ServerFile {
  /** The name the person sees, which the file keeps when it is shared. */
  name: string
  /** Its address in the server, or a full address when it is in other storage or on the phone. */
  path: string
}

// A photo takes some 50 MB while it is open, and iOS closes an app that keeps too many of them in memory. Past
// this, the oldest leave.
Image.configureCache({ maxMemoryCost: 256 * 1024 * 1024 })

// What was opened stays here only while the app is in use: it is emptied when the app opens and when the
// session ends.
const folder = () => new Directory(Paths.cache, 'arquivos')

/** clearFiles deletes every file and picture brought from the server, and forgets what was in the viewer. */
export function clearFiles() {
  // The second is where the file picker leaves its copies, when the app closed before deleting them.
  for (const directory of [folder(), new Directory(Paths.cache, 'DocumentPicker')]) {
    if (directory.exists) directory.delete()
  }
  void Image.clearMemoryCache()
  void Image.clearDiskCache()
  useMedia.setState({ items: [], index: 0 })
}

const LONGEST_NAME = 100

/** extensionOf is what a name says about its file. The end of a case number only looks like an extension. */
function extensionOf(name: string) {
  const extension = fileExtension(name)
  return /[a-z]/.test(extension) ? extension : ''
}

/** safeName keeps a name that comes from a court or a customer within what the phone takes as one. */
export function safeName(name: string) {
  const clean = name
    .replace(/[/\\:\u0000-\u001f]+/g, '-')
    // Only with dots it would be another folder, and with one in front a hidden file.
    .replace(/^[\s.]+|[\s.]+$/g, '')
  const extension = extensionOf(clean)
  const base = extension ? clean.slice(0, -extension.length - 1) : clean
  const short = [...base].slice(0, LONGEST_NAME).join('').trim() || t('globals.terms.file')
  return extension ? `${short}.${extension}` : short
}

let nextFolder = 1

function newFile(name: string) {
  // Each one in its own folder: two documents may have the same name.
  const directory = new Directory(folder(), String(nextFolder++))
  directory.create({ intermediates: true, idempotent: true })
  return new File(directory, safeName(name))
}

// How the kinds that most often come without an extension begin.
const BEGINNINGS = [
  ['%PDF-', 'pdf'],
  ['\u00ff\u00d8\u00ff', 'jpg'],
  ['\u0089PNG', 'png']
] as const

/**
 * completeName gives an extension to a file whose name has none. The iPhone goes by it to show the file, to save a
 * photo and to choose which apps can receive it.
 */
function completeName(file: File) {
  if (extensionOf(file.name)) return
  const content = file.open()
  const start = String.fromCharCode(...content.readBytesSync(5))
  content.close()
  const found = BEGINNINGS.find(([beginning]) => start.startsWith(beginning))
  if (found) file.rename(`${file.name}.${found[1]}`)
}

interface DownloadOptions {
  signal?: AbortSignal
  /** From 0 to 1, when the server says how large the file is. */
  onProgress?: (fraction: number) => void
}

/** downloadFile brings a file of the server to the phone and gives where it is. */
export async function downloadFile(file: ServerFile, { signal, onProgress }: DownloadOptions = {}) {
  // Chosen on the phone a moment ago, to be read before it is sent.
  if (file.path.startsWith('file:')) return file.path
  if (!isOnline()) throw new ApiError('offline', t('app.error.offline'))
  const source = fileSource(file.path)
  if (!source) throw new ApiError('unauthorized', t('auth.invalidOrExpiredSession'))
  const saved = await File.downloadFileAsync(source.uri, newFile(file.name), {
    headers: source.headers,
    idempotent: true,
    signal,
    onProgress: ({ bytesWritten, totalBytes }) => {
      if (totalBytes > 0) onProgress?.(bytesWritten / totalBytes)
    }
  }).catch((error: unknown) => {
    if (signal?.aborted) throw new ApiError('canceled', '')
    throw downloadError(error, file.path)
  })
  completeName(saved)
  return saved.uri
}

function downloadError(error: unknown, path: string) {
  // The iPhone gives the answer of the server only inside this sentence: "response has status 404".
  const status = Number(/\b([45]\d\d)\b/.exec(error instanceof Error ? error.message : '')?.[1])
  if (!status) return new ApiError('offline', t('app.error.noAnswer'))
  // For an attachment, 401 is how the server says that this person may not see it.
  const denied = status === 403 || (status === 401 && !path.startsWith('/api/'))
  if (denied) return new ApiError('forbidden', t('status.deniedPermission'), { status })
  if (status === 401) {
    reportUnauthorized()
    return new ApiError('unauthorized', t('auth.invalidOrExpiredSession'), { status })
  }
  if (status === 404) return new ApiError('notFound', t('app.file.notFound'), { status })
  return new ApiError(kindOfStatus(status), t('app.error.server'), { status })
}

/** How a file is shown: pages, plain text, or by the iPhone itself. */
export type FileKind = 'pdf' | 'text' | 'other'

/** fileKind goes by the extension of a file on the phone, as the web does. */
export function fileKind(uri: string): FileKind {
  const extension = fileExtension(uri)
  if (extension === 'pdf') return 'pdf'
  return extension === 'txt' || extension === 'md' ? 'text' : 'other'
}

/** readText reads a text file. It fails when the text was not written as the iPhone expects. */
export const readText = (uri: string): Promise<string> => new File(uri).text()

/** openFile shows a file of the server in the app's viewer, with zoom and sharing. */
export const openFile = (file: ServerFile) => router.push(routes.file(file))

/** shareLocalFile opens the iPhone's share sheet for a file already on the phone. */
export const shareLocalFile = (uri: string) => Sharing.shareAsync(uri)

/** shareFile brings a file of the server and opens the share sheet, where it can be saved or sent. */
export async function shareFile(file: ServerFile, options?: DownloadOptions) {
  await shareLocalFile(await downloadFile(file, options))
}

/** shareBytes is shareFile for what was made on the spot, such as a ZIP. */
export async function shareBytes(bytes: Uint8Array, name: string) {
  const file = newFile(name)
  await file.write(bytes)
  await shareLocalFile(file.uri)
}
