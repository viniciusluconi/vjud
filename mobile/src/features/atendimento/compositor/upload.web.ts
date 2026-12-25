import { api } from '@/api/client'
import type { UploadFile } from '@/api/multipart'
import type { Media } from '@/api/types/atendimento'
import type { UploadOptions } from './upload'

// The browser version only serves the preview used while developing: there is no disk to keep files on.

export const keepFile = async (file: UploadFile) => file

export const writeFile = async (bytes: Uint8Array, name: string, type: string) => ({
  uri: URL.createObjectURL(new Blob([bytes as BlobPart], { type })),
  name,
  type,
  size: bytes.length
})

export const clearRecordings = () => {}

export const uploadFile = (
  file: UploadFile,
  { signal, linkedModel = 'messages' }: UploadOptions = {}
) =>
  api.post<Media>('/api/v1/media', undefined, {
    form: [
      ['files', file],
      ['linked_model', linkedModel]
    ],
    timeout: 120_000,
    signal
  })
