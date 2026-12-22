import { t } from '@/i18n'
import { readBytes } from '@/lib/files'
import { ApiError } from './errors'

/** A file chosen on the phone, ready to be sent. */
export interface UploadFile {
  uri: string
  name: string
  type: string
  size?: number
}

export type FormField = [name: string, value: string | UploadFile]

// As browsers do: the name goes in UTF-8 and only what would break the header is escaped. The fetch of
// Expo writes "Peti%C3%A7%C3%A3o.pdf" instead, and that would become the document's name at the court.
const escapeName = (name: string) => name.replace(/\r\n|\r|\n/g, '%0D%0A').replace(/"/g, '%22')

const randomBoundary = () =>
  `----vjud${Array.from({ length: 24 }, () => Math.floor(Math.random() * 36).toString(36)).join('')}`

/** A file the phone can no longer read stops the request before anything leaves. */
const bytesOf = (uri: string) =>
  readBytes(uri).catch(() => {
    throw new ApiError('input', t('app.error.unreadable'))
  })

/** encodeMultipart writes a multipart/form-data body, keeping the order of the fields. */
export async function encodeMultipart(fields: FormField[], boundary = randomBoundary()) {
  const encoder = new TextEncoder()
  const parts: Uint8Array[] = []
  for (const [name, value] of fields) {
    const disposition = `--${boundary}\r\nContent-Disposition: form-data; name="${escapeName(name)}"`
    if (typeof value === 'string') {
      parts.push(encoder.encode(`${disposition}\r\n\r\n${value}\r\n`))
    } else {
      parts.push(
        encoder.encode(
          `${disposition}; filename="${escapeName(value.name)}"\r\nContent-Type: ${value.type}\r\n\r\n`
        ),
        await bytesOf(value.uri),
        encoder.encode('\r\n')
      )
    }
  }
  parts.push(encoder.encode(`--${boundary}--\r\n`))

  const body = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  let at = 0
  for (const part of parts) {
    body.set(part, at)
    at += part.length
  }
  return { body, contentType: `multipart/form-data; boundary=${boundary}` }
}
