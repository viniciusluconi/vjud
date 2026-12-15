import { describe, expect, it } from 'vitest'
import {
  documentLabel,
  documentMeta,
  documentViewerKind,
  isPdf,
  isWordDocument,
  unavailableMeta
} from './documentKinds'

const pages = (count) => (count === 1 ? '1 página' : `${count} páginas`)

describe('documentViewerKind', () => {
  it('opens PDFs and Word files, by type or by extension', () => {
    expect(documentViewerKind({ name: 'boleto.pdf', content_type: 'application/pdf' })).toBe('pdf')
    expect(documentViewerKind({ filename: 'ACORDO.PDF', content_type: '' })).toBe('pdf')
    expect(documentViewerKind({ name: 'contrato.docx' })).toBe('docx')
    expect(
      documentViewerKind({
        name: 'contrato',
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      })
    ).toBe('docx')
  })

  it('downloads every other file, the old Word format included', () => {
    expect(documentViewerKind({ name: 'planilha.xlsx' })).toBe('')
    expect(documentViewerKind({ name: 'antigo.doc', content_type: 'application/msword' })).toBe('')
    expect(documentViewerKind(null)).toBe('')
  })

  it('reads the picked file, the upload and the attachment alike', () => {
    expect(isPdf({ type: 'application/pdf', name: 'x' })).toBe(true)
    expect(isPdf({ filename: 'x.pdf' })).toBe(true)
    expect(
      isWordDocument({
        name: 'contrato',
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      })
    ).toBe(true)
    expect(isWordDocument({ name: 'contrato.DOCX' })).toBe(true)
    expect(isWordDocument({ name: 'x.pdf' })).toBe(false)
  })
})

describe('documentMeta', () => {
  it('lists pages, type and size as WhatsApp does', () => {
    const file = { name: 'Agenda.pdf', size: 636928 }
    expect(documentMeta(file, { pages: 3, locale: 'pt-BR', pageLabel: pages })).toEqual([
      '3 páginas',
      'PDF',
      '622 kB'
    ])
  })

  it('leaves the pages out until the document has been read', () => {
    expect(documentMeta({ name: 'contrato.docx', size: 2048 }, { locale: 'pt-BR' })).toEqual([
      'DOCX',
      '2 kB'
    ])
  })

  it('keeps at most four letters of the type', () => {
    expect(documentLabel({ name: 'video.download' })).toBe('DOWN')
    expect(documentLabel({ name: 'sem-extensao' })).toBe('')
  })
})

describe('unavailableMeta', () => {
  it('writes size and type joined by a dash', () => {
    expect(unavailableMeta({ name: 'contrato-exemplo.docx', size: 6 }, 'pt-BR')).toBe('6 B - DOCX')
    expect(unavailableMeta({ name: 'arquivo', size: 0 }, 'pt-BR')).toBe('')
  })
})
