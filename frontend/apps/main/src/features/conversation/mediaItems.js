// The files staged for the next message, as WhatsApp's send screen lists them: in the order they
// were picked, uploaded or still uploading.
import { isAudio, isPicture, isVideo } from './message/attachment/attachmentKinds'
import { isPdf } from './message/attachment/documentKinds'

const keys = new WeakMap()
let lastKey = 0

// fileKey names a picked file for as long as it is staged, before and after its upload.
export function fileKey(file) {
  if (!keys.has(file)) keys.set(file, `file-${++lastKey}`)
  return keys.get(file)
}

/**
 * buildMediaItems joins the uploaded files and those still uploading. Uploads land in picking
 * order, so the list keeps its order as files move from one to the other.
 *
 * @param {{ uploaded?: object[], uploading?: File[], localFiles?: Map<string, File> }} files
 *   localFiles holds the picked File behind each upload made in this session, by upload UUID.
 */
export function buildMediaItems({ uploaded = [], uploading = [], localFiles = new Map() }) {
  return [
    ...uploaded.map((record) => {
      const file = localFiles.get(record.uuid) || null
      return {
        key: file ? fileKey(file) : record.uuid,
        name: record.filename || '',
        type: record.content_type || '',
        size: record.size || 0,
        url: record.url || '',
        file,
        record,
        uploading: false
      }
    }),
    ...uploading.map((file) => ({
      key: fileKey(file),
      name: file.name,
      type: file.type,
      size: file.size,
      url: '',
      file,
      record: null,
      uploading: true
    }))
  ]
}

// previewKind says how the send screen shows a staged file: a picture, a video, an audio file,
// a PDF, or a document it cannot draw.
export function previewKind(item) {
  const typed = { content_type: item.type }
  if (isPicture(typed)) return 'image'
  if (isVideo(typed)) return 'video'
  if (isAudio(typed)) return 'audio'
  if (isPdf(item)) return 'pdf'
  return 'document'
}
