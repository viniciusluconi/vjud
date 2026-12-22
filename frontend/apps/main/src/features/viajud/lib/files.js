import { fileUrl } from '@main/api/viajud'
import { fileExtension } from './text'

const KNOWN_KINDS = [
  'peca_pdf',
  'peca_docx',
  'calculo_pdf',
  'calculo_docx',
  'relatorio',
  'pacote',
  'documentos',
  'processo_completo'
]

/** fileLabelKey is the i18n key of a file's name by its kind, or null when the file brings its own. */
export const fileLabelKey = (file) =>
  KNOWN_KINDS.includes(file.tipo) ? `viajud.file.${file.tipo}` : null

export const canPreview = (name) => ['pdf', 'docx', 'txt', 'md'].includes(fileExtension(name))

/** viewerFile is what the file viewer needs to open a file of the case. */
export const viewerFile = (file) => ({
  name: file.nome,
  url: fileUrl(file.caminho, { inline: true }),
  downloadUrl: fileUrl(file.caminho)
})

export const petitionPdf = (files) => (files || []).find((file) => file.tipo === 'peca_pdf')
export const petitionDocx = (files) => (files || []).find((file) => file.tipo === 'peca_docx')
