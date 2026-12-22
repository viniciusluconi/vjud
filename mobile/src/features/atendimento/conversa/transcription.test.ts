import { answer, message } from './testMessages'
import { transcriptState } from './transcription'

const idle = { asking: false, canAsk: true }

test('a recording without a transcription offers one, only to who can ask', () => {
  expect(transcriptState(message(), idle)).toBe('available')
  expect(transcriptState(message(), { asking: false, canAsk: false })).toBeNull()
})

test('it is being read while the server says so, or while it was just asked', () => {
  const waiting = message({ meta: { transcript_status: 'pending' } })
  expect(transcriptState(waiting, idle)).toBe('pending')
  expect(transcriptState(message(), { asking: true, canAsk: true })).toBe('pending')
})

test('what was read is shown to everyone, whatever became of a second try', () => {
  const done = message({ meta: { transcript: 'Bom dia', transcript_status: 'failed' } })
  expect(transcriptState(done, { asking: false, canAsk: false })).toBe('done')
})

test('a recording without words, or that could not be read, says it', () => {
  for (const status of ['empty', 'failed', 'unsupported'] as const) {
    expect(transcriptState(message({ meta: { transcript_status: status } }), idle)).toBe(status)
  }
})

test('there is none in a note, nor in what is still leaving the phone', () => {
  expect(transcriptState(answer({ private: true }), idle)).toBeNull()
  expect(transcriptState(answer({ id: 0 }), idle)).toBeNull()
})
