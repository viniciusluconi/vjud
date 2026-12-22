import { errorMessage, isApiError } from '@/api/errors'
import type { UploadFile } from '@/api/multipart'
import { queryClient } from '@/api/queries'
import { deleteFile } from '@/lib/files'
import { onSignOut } from '@/session'
import { toast } from '@/ui/toast'
import { refusalOf, type ChosenFile } from '../compositor/files'
import { keepFile, uploadFile } from '../compositor/upload'
import { settingsQuery } from '../queries'
import { editEmail, useNewConversation, type DraftFile } from './draft'

// The files of the first e-mail. They go up as soon as they are chosen, and the message only names them.

/** Where each file waits on the phone, until the server has it. */
const waiting = new Map<string, UploadFile>()
const uploads = new Map<string, AbortController>()
let nextKey = 1

const files = () => useNewConversation.getState().email.files

const mark = (key: string, change: Partial<DraftFile>) =>
  editEmail({ files: files().map((file) => (file.key === key ? { ...file, ...change } : file)) })

export const isUploading = (list: DraftFile[]) =>
  list.some(({ id, failed }) => id === undefined && !failed)

/** attach puts the chosen files in the message, without the ones the server does not take. */
export async function attach(chosen: ChosenFile[]) {
  const settings = await queryClient.fetchQuery(settingsQuery).catch(() => undefined)
  for (const file of chosen) {
    const refusal = refusalOf(file, { whatsApp: false, settings })
    if (refusal) {
      toast.error(refusal)
      continue
    }
    const key = `${Date.now()}-${nextKey++}`
    waiting.set(key, await keepFile(file))
    editEmail({ files: [...files(), { key, name: file.name, size: file.size ?? 0 }] })
    void sendFile(key)
  }
}

/** sendFile puts a file on the server. After a dropped connection the person may ask for it again. */
export async function sendFile(key: string) {
  const file = waiting.get(key)
  if (!file || uploads.has(key)) return
  const controller = new AbortController()
  uploads.set(key, controller)
  mark(key, { failed: false })
  try {
    const { id } = await uploadFile(file, { signal: controller.signal })
    mark(key, { id })
    forget(key)
  } catch (error) {
    if (controller.signal.aborted) return
    toast.error(errorMessage(error))
    const refused = isApiError(error) && error.status !== undefined && error.status < 500
    if (refused) detach(key)
    else mark(key, { failed: true })
  } finally {
    uploads.delete(key)
  }
}

/** detach takes a file out of the message, even while it is going up. */
export function detach(key: string) {
  editEmail({ files: files().filter((file) => file.key !== key) })
  uploads.get(key)?.abort()
  forget(key)
}

function forget(key: string) {
  const file = waiting.get(key)
  waiting.delete(key)
  if (file) deleteFile(file.uri)
}

/** stopUploads gives up on what is still going, when the draft is thrown away. */
export function stopUploads() {
  uploads.forEach((controller) => controller.abort())
  ;[...waiting.keys()].forEach(forget)
}

onSignOut(stopUploads)
