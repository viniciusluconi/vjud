import { describe, expect, it } from 'vitest'
import { isGalleryMedia, mediaEntry, mergeGallery, messageMedia } from './mediaGallery'

const photo = (uuid, type = 'image/jpeg') => ({ uuid, url: `/f/${uuid}`, content_type: type })

describe('media viewer gallery', () => {
  it('pages through photos and videos, not stickers, audio or documents', () => {
    expect(isGalleryMedia(photo('a'))).toBe(true)
    expect(isGalleryMedia(photo('v', 'video/mp4'))).toBe(true)
    expect(isGalleryMedia(photo('s', 'image/webp'))).toBe(false)
    expect(isGalleryMedia(photo('o', 'audio/ogg'))).toBe(false)
    expect(isGalleryMedia(photo('d', 'application/pdf'))).toBe(false)
  })

  it('leaves out private notes, deleted messages and inline files', () => {
    const base = { type: 'incoming', attachments: [photo('a'), { ...photo('b'), disposition: 'inline' }] }
    expect(messageMedia(base).map((a) => a.uuid)).toEqual(['a'])
    expect(messageMedia({ ...base, private: true })).toEqual([])
    expect(messageMedia({ ...base, meta: { deleted_at: '2026-12-01T10:00:00Z' } })).toEqual([])
    expect(messageMedia({ ...base, type: 'activity' })).toEqual([])
  })

  it('joins the thread and the panel lists once each, oldest first', () => {
    const thread = [
      mediaEntry({ attachment: photo('b'), createdAt: '2026-12-10T10:00:00Z', senderName: 'Thread' }),
      mediaEntry({ attachment: photo('c'), createdAt: '2026-12-11T10:00:00Z' })
    ]
    const panel = [
      mediaEntry({ attachment: photo('c'), createdAt: '2026-12-11T10:00:00Z' }),
      mediaEntry({ attachment: photo('b'), createdAt: '2026-12-10T10:00:00Z', senderName: 'Panel' }),
      mediaEntry({ attachment: photo('a'), createdAt: '2026-11-02T10:00:00Z' })
    ]
    const gallery = mergeGallery(thread, panel)
    expect(gallery.map((entry) => entry.key)).toEqual(['a', 'b', 'c'])
    expect(gallery[1].senderName).toBe('Thread')
  })
})
