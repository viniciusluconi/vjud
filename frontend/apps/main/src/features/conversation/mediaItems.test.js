import { describe, expect, it } from 'vitest'
import { buildMediaItems, fileKey, previewKind } from './mediaItems'

const picked = (name, type = 'application/pdf') => ({ name, type, size: 10 })

describe('fileKey', () => {
  it('names each picked file once', () => {
    const a = picked('a.pdf')
    const b = picked('a.pdf')
    expect(fileKey(a)).toBe(fileKey(a))
    expect(fileKey(a)).not.toBe(fileKey(b))
  })
})

describe('buildMediaItems', () => {
  it('keeps picking order and keys while files finish uploading', () => {
    const a = picked('a.pdf')
    const b = picked('b.png', 'image/png')
    const before = buildMediaItems({ uploading: [a, b] })
    expect(before.map((item) => item.name)).toEqual(['a.pdf', 'b.png'])
    expect(before.every((item) => item.uploading)).toBe(true)

    const record = { uuid: 'u-a', filename: 'a.pdf', content_type: 'application/pdf', size: 10, url: '/uploads/u-a' }
    const after = buildMediaItems({
      uploaded: [record],
      uploading: [b],
      localFiles: new Map([['u-a', a]])
    })
    expect(after.map((item) => item.key)).toEqual(before.map((item) => item.key))
    expect(after[0]).toMatchObject({ uploading: false, file: a, record, url: '/uploads/u-a' })
  })

  it('keys a file restored from a draft by its upload', () => {
    const [item] = buildMediaItems({
      uploaded: [{ uuid: 'u-draft', filename: 'contrato.docx', content_type: '', size: 2, url: '/uploads/u-draft' }]
    })
    expect(item).toMatchObject({ key: 'u-draft', file: null, name: 'contrato.docx' })
  })
})

describe('previewKind', () => {
  it('shows pictures, videos and audio as themselves', () => {
    expect(previewKind({ name: 'a.png', type: 'image/png' })).toBe('image')
    expect(previewKind({ name: 'a.mp4', type: 'video/mp4' })).toBe('video')
    expect(previewKind({ name: 'a.ogg', type: 'audio/ogg' })).toBe('audio')
  })

  it('tells PDFs from documents it cannot draw', () => {
    expect(previewKind({ name: 'boleto.pdf', type: 'application/pdf' })).toBe('pdf')
    expect(previewKind({ name: 'contrato.docx', type: '' })).toBe('document')
    expect(previewKind({ name: 'foto.heic', type: 'image/heic' })).toBe('document')
  })
})
