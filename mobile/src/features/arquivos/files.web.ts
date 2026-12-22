import { router } from 'expo-router'

import { fileSource } from '@/api/client'
import { ApiError, kindOfStatus } from '@/api/errors'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { isOnline } from '@/realtime/network'
import { fileExtension } from '@/shared/viajud'
import type { FileKind, ServerFile } from './files'

// The browser version only serves the preview used while developing.

export type { FileKind, ServerFile }

export const clearFiles = () => {}

export async function downloadFile(
  { name, path }: ServerFile,
  { signal }: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {}
) {
  if (!isOnline()) throw new ApiError('offline', t('app.error.offline'))
  const source = fileSource(path)
  if (!source) throw new ApiError('unauthorized', t('auth.invalidOrExpiredSession'))
  const answer = await globalThis['fetch'](source.uri, { headers: source.headers, signal })
  if (!answer.ok) {
    const { status } = answer
    const text = status === 404 ? t('app.file.notFound') : t('app.error.server')
    throw new ApiError(kindOfStatus(status), text, { status })
  }
  // The browser gives it an address without a name, which is what tells one kind from another.
  return `${URL.createObjectURL(await answer.blob())}#${encodeURIComponent(name)}`
}

export function fileKind(uri: string): FileKind {
  const extension = fileExtension(uri)
  if (extension === 'pdf') return 'pdf'
  return extension === 'txt' || extension === 'md' ? 'text' : 'other'
}

export const readText = async (uri: string) => (await globalThis['fetch'](uri)).text()

export const openFile = (file: ServerFile) => router.push(routes.file(file))

export const shareLocalFile = async (uri: string) => void window.open(uri)

export const shareFile = async (file: ServerFile) => shareLocalFile(await downloadFile(file))

export const shareBytes = async (bytes: Uint8Array) =>
  shareLocalFile(URL.createObjectURL(new Blob([bytes as BlobPart])))
