import { describe, expect, it } from 'vitest'
import {
  fileExtension,
  formatDuration,
  formatFileSize,
  groupAttachments,
  isStickerMessage,
  isVoiceMessage
} from './attachmentKinds'

const file = (content_type, name = 'file') => ({ uuid: name, name, content_type })

describe('groupAttachments', () => {
  it('splits media, audio and documents as WhatsApp lays them out', () => {
    const groups = groupAttachments([
      file('image/jpeg', 'a.jpg'),
      file('video/mp4', 'b.mp4'),
      file('audio/ogg; codecs=opus', 'c.ogg'),
      file('application/pdf', 'd.pdf'),
      file('image/heic', 'e.heic')
    ])
    expect(groups.media.map((a) => a.name)).toEqual(['a.jpg', 'b.mp4'])
    expect(groups.audio.map((a) => a.name)).toEqual(['c.ogg'])
    // Browsers cannot draw HEIC, so it is offered as a file.
    expect(groups.documents.map((a) => a.name)).toEqual(['d.pdf', 'e.heic'])
  })
})

describe('isStickerMessage', () => {
  it('is a lone WebP without a caption', () => {
    expect(isStickerMessage([file('image/webp')], false)).toBe(true)
    expect(isStickerMessage([file('image/webp')], true)).toBe(false)
    expect(isStickerMessage([file('image/webp'), file('image/webp')], false)).toBe(false)
    expect(isStickerMessage([file('image/jpeg')], false)).toBe(false)
  })
})

describe('isVoiceMessage', () => {
  it('tells recorded voice from shared audio files', () => {
    expect(isVoiceMessage(file('audio/ogg; codecs=opus'))).toBe(true)
    expect(isVoiceMessage(file('audio/mpeg'))).toBe(false)
  })
})

describe('formatting', () => {
  it('writes sizes and lengths the way WhatsApp does', () => {
    expect(formatFileSize(21117, 'pt-BR')).toBe('21 kB')
    expect(formatFileSize(1843200, 'pt-BR')).toBe('1,8 MB')
    expect(formatFileSize(0, 'pt-BR')).toBe('')
    expect(formatDuration(7.4)).toBe('0:07')
    expect(formatDuration(65)).toBe('1:05')
    expect(formatDuration(3729)).toBe('1:02:09')
    expect(formatDuration(NaN)).toBe('0:00')
  })

  it('reads the extension of a file name', () => {
    expect(fileExtension('Acordo.Final.PDF')).toBe('pdf')
    expect(fileExtension('sem-extensao')).toBe('')
    expect(fileExtension('.oculto')).toBe('')
  })
})
