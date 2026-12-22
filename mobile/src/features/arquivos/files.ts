import { Directory, File, Paths } from 'expo-file-system'
import { router } from 'expo-router'
import * as Sharing from 'expo-sharing'

import { fileSource } from '@/api/client'
import { ApiError } from '@/api/errors'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { isOnline } from '@/realtime/network'

/** A file kept by the server: a petition, a document of the case or an attachment. */
export interface ServerFile {
  /** The name the person sees, which the file keeps when it is shared. */
  name: string
  /** Its address in the server, or a full address when it is in other storage. */
  path: string
}

// What was opened stays here only while the app is in use: it is emptied when the app opens and when the
// session ends.
const folder = () => new Directory(Paths.cache, 'arquivos')

/** clearFiles deletes every file brought from the server. */
export function clearFiles() {
  const directory = folder()
  if (directory.exists) directory.delete()
}

// A name from a court or a customer may have what a file name cannot.
const safeName = (name: string) => name.replace(/[/\\:]+/g, '-').trim() || t('globals.terms.file')

let nextFolder = 1

function newFile(name: string) {
  // Each one in its own folder: two documents may have the same name.
  const directory = new Directory(folder(), String(nextFolder++))
  directory.create({ intermediates: true, idempotent: true })
  return new File(directory, safeName(name))
}

interface DownloadOptions {
  signal?: AbortSignal
  /** From 0 to 1, when the server says how large the file is. */
  onProgress?: (fraction: number) => void
}

/** downloadFile brings a file of the server to the phone and gives where it is. */
export async function downloadFile(file: ServerFile, { signal, onProgress }: DownloadOptions = {}) {
  if (!isOnline()) throw new ApiError('offline', t('app.error.offline'))
  const source = fileSource(file.path)
  if (!source) throw new ApiError('unauthorized', t('auth.invalidOrExpiredSession'))
  try {
    const saved = await File.downloadFileAsync(source.uri, newFile(file.name), {
      headers: source.headers,
      idempotent: true,
      signal,
      onProgress: ({ bytesWritten, totalBytes }) => {
        if (totalBytes > 0) onProgress?.(bytesWritten / totalBytes)
      }
    })
    return saved.uri
  } catch (error) {
    if (signal?.aborted) throw new ApiError('canceled', '')
    throw downloadError(error)
  }
}

function downloadError(error: unknown) {
  const status = Number(/\b([45]\d\d)\b/.exec(error instanceof Error ? error.message : '')?.[1])
  if (status === 401) return new ApiError('unauthorized', t('auth.invalidOrExpiredSession'))
  if (status === 403) return new ApiError('forbidden', t('status.deniedPermission'), { status })
  if (status === 404) return new ApiError('notFound', t('app.file.notFound'), { status })
  if (status) return new ApiError('server', t('app.error.server'), { status })
  return new ApiError('offline', t('app.error.noAnswer'))
}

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
