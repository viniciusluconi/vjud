// The suggestion an AI assistant's note to the team carries (meta.ai_suggestion), which the team
// accepts or rejects with the buttons under the note.

const RESULT_KEYS = {
  sent: 'conversation.aiSuggestion.resultSent',
  silent: 'conversation.aiSuggestion.resultSilent',
  failed: 'conversation.aiSuggestion.resultFailed',
  window_closed: 'conversation.aiSuggestion.resultWindowClosed',
  superseded: 'conversation.aiSuggestion.resultSuperseded',
  not_with_ai: 'aiThread.result.notWithAI'
}

// hasAISuggestion: a private note with a suggestion the team can decide or has decided.
export function hasAISuggestion (message) {
  const s = message?.meta?.ai_suggestion
  return !!(message?.private && s && Array.isArray(s.items) && s.items.length && s.status)
}

// suggestionResultKey is the i18n key for what happened after the decision, or '' when there is
// nothing to say (rejected, or still pending).
export function suggestionResultKey (suggestion) {
  if (suggestion?.status !== 'accepted') return ''
  if (!suggestion.applied_at) return 'conversation.aiSuggestion.working'
  return RESULT_KEYS[suggestion.result] || RESULT_KEYS.failed
}
