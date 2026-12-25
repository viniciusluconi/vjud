import { Directory, File, Paths, UploadType } from 'expo-file-system'

import { buildUrl, currentConnection, readEnvelope, untilSignOut } from '@/api/client'
import { ApiError } from '@/api/errors'
import type { UploadFile } from '@/api/multipart'
import type { Media } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { isOnline } from '@/realtime/network'

// The iPhone sends the file straight from the disk: a long video does not go through the app's memory, and it
// tells how much has gone.

export interface UploadOptions {
  signal?: AbortSignal
  /** From 0 to 1. */
  onProgress?: (fraction: number) => void
  /** What it goes in: a message of a conversation, unless it is said. */
  linkedModel?: string
}

let nextFolder = Date.now()

/** keepFile moves a chosen file to where the app empties by itself, under the name the contact will see. */
export async function keepFile(file: UploadFile): Promise<UploadFile> {
  const folder = new Directory(Paths.cache, 'arquivos', 'envio', String(nextFolder++))
  folder.create({ intermediates: true, idempotent: true })
  const kept = new File(folder, file.name.replace(/[/\\:"]+/g, '-'))
  await new File(file.uri).move(kept)
  return { ...file, uri: kept.uri, size: file.size ?? kept.size }
}

/** writeFile keeps what was made on the phone, such as a voice message. */
export async function writeFile(
  bytes: Uint8Array,
  name: string,
  type: string
): Promise<UploadFile> {
  const file = new File(Paths.cache, name)
  await file.write(bytes)
  return keepFile({ uri: file.uri, name, type, size: bytes.length })
}

/** clearRecordings deletes what the microphone left on the phone: only the finished message is kept. */
export function clearRecordings() {
  const folder = new Directory(Paths.cache, 'ExpoAudio')
  if (folder.exists) folder.delete()
}

/** uploadFile sends a file to the server, once. It only reaches somebody inside a message. */
export const uploadFile = (file: UploadFile, options?: UploadOptions) =>
  untilSignOut(upload(file, options))

async function upload(
  file: UploadFile,
  { signal, onProgress, linkedModel = 'messages' }: UploadOptions = {}
) {
  if (!isOnline()) throw new ApiError('offline', t('app.error.offline'))
  const { server, headers } = currentConnection()
  let answer
  try {
    answer = await new File(file.uri).upload(buildUrl(server, '/api/v1/media'), {
      uploadType: UploadType.MULTIPART,
      fieldName: 'files',
      mimeType: file.type,
      parameters: { linked_model: linkedModel },
      headers: { Accept: 'application/json', ...headers },
      sessionType: 'foreground',
      signal,
      onProgress: ({ bytesSent, totalBytes }) => {
        if (totalBytes > 0) onProgress?.(Math.min(1, bytesSent / totalBytes))
      }
    })
  } catch {
    if (signal?.aborted) throw new ApiError('canceled', '')
    throw new ApiError('offline', t('app.error.noAnswer'))
  }
  const { status, body: text } = answer
  return readEnvelope<Media>({
    status,
    text,
    ok: status >= 200 && status < 300,
    headers: new Headers(),
    bytes: null
  })
}
