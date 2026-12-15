// What a document does when opened, following WhatsApp Web: a PDF opens in the full-screen viewer and
// other files download. Word files open in the same viewer, which WhatsApp itself does not offer.
import { fileExtension, formatFileSize } from './attachmentKinds'

const WORD_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

// Attachments in a message carry name and content_type, uploads filename, and picked files name and type.
const nameOf = (file) => file?.name || file?.filename || ''
const typeOf = (file) => (file?.content_type || file?.type || '').toLowerCase()

export const isPdf = (file) => typeOf(file) === 'application/pdf' || fileExtension(nameOf(file)) === 'pdf'

// Only the Office Open XML format (.docx); the older binary .doc downloads.
export const isWordDocument = (file) =>
  typeOf(file) === WORD_TYPE || fileExtension(nameOf(file)) === 'docx'

// The kinds the viewer can draw: PDFs with PDF.js, Word files with docx-preview.
const VIEWER_KINDS = ['pdf', 'docx']

// documentViewerKind says how the viewer draws a document, or '' when it downloads instead.
export function documentViewerKind(file) {
  const kind = isPdf(file) ? 'pdf' : isWordDocument(file) ? 'docx' : ''
  return VIEWER_KINDS.includes(kind) ? kind : ''
}

// documentLabel is the short type WhatsApp prints for a document: PDF, DOCX, XLSX.
export const documentLabel = (file) => fileExtension(nameOf(file)).slice(0, 4).toUpperCase()

// documentMeta is the line under a document's name, as in WhatsApp: "3 páginas • PDF • 622 kB".
// pageLabel turns a page count into words; pages stays 0 until the document has been read.
export function documentMeta(file, { pages = 0, locale, pageLabel = String } = {}) {
  return [pages > 0 ? pageLabel(pages) : '', documentLabel(file), formatFileSize(file?.size, locale)].filter(
    Boolean
  )
}

// unavailableMeta is the line under "Preview unavailable" in WhatsApp's send screen: "6 B - DOCX".
export function unavailableMeta(file, locale) {
  return [formatFileSize(file?.size, locale), documentLabel(file)].filter(Boolean).join(' - ')
}
