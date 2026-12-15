// What a voice message's player shows under the recording. The server writes meta.transcript and
// meta.transcript_status (pending, done, empty, failed or unsupported).
// Returns null (nothing), 'pending', 'done', 'empty', 'failed', 'unsupported' or 'available' (offer "Transcrever").
export function transcriptState ({ message, requesting = false, enabled = false, conversationUUID = '' }) {
  if (!message?.uuid || message.private) return null
  const meta = message.meta || {}
  const status = meta.transcript_status
  if (requesting || status === 'pending') return 'pending'
  if (transcriptText(message)) return 'done'
  if (['empty', 'failed', 'unsupported'].includes(status)) return status
  return enabled && conversationUUID ? 'available' : null
}

export function transcriptText (message) {
  return String(message?.meta?.transcript || '').trim()
}
