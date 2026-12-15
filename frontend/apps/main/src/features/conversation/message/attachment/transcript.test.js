import { describe, expect, it } from 'vitest'
import { transcriptState, transcriptText } from './transcript'

const voice = (meta = {}, extra = {}) => ({ uuid: 'm1', meta, ...extra })

describe('transcriptState', () => {
  it('shows the transcript once the server stored it', () => {
    expect(transcriptState({ message: voice({ transcript: 'Bom dia', transcript_status: 'done' }) })).toBe('done')
  })

  it('keeps an earlier transcript when a retry failed', () => {
    expect(transcriptState({ message: voice({ transcript: 'Bom dia', transcript_status: 'failed' }) })).toBe('done')
  })

  it('shows progress while the server or this agent transcribes', () => {
    expect(transcriptState({ message: voice({ transcript_status: 'pending' }) })).toBe('pending')
    expect(transcriptState({ message: voice(), requesting: true })).toBe('pending')
  })

  it('reports silence, failures and unreadable formats', () => {
    for (const status of ['empty', 'failed', 'unsupported']) {
      expect(transcriptState({ message: voice({ transcript_status: status }) })).toBe(status)
    }
  })

  it('offers to transcribe only when transcription is set up', () => {
    expect(transcriptState({ message: voice(), enabled: true, conversationUUID: 'c1' })).toBe('available')
    expect(transcriptState({ message: voice(), enabled: false, conversationUUID: 'c1' })).toBeNull()
    expect(transcriptState({ message: voice(), enabled: true })).toBeNull()
  })

  it('shows nothing on private notes or unsaved messages', () => {
    expect(transcriptState({ message: voice({}, { private: true }), enabled: true, conversationUUID: 'c1' })).toBeNull()
    expect(transcriptState({ message: { meta: {} }, enabled: true, conversationUUID: 'c1' })).toBeNull()
    expect(transcriptState({ message: null })).toBeNull()
  })
})

describe('transcriptText', () => {
  it('trims and tolerates missing meta', () => {
    expect(transcriptText(voice({ transcript: '  oi  ' }))).toBe('oi')
    expect(transcriptText({ uuid: 'm1' })).toBe('')
  })
})
