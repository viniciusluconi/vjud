// The conversation between an AI assistant and the team (internal/aiagent/thread.go): what each
// message is, the buttons under it and the line saying what became of it.

export const AUTHOR_AI = 'ai'

// What waits on the team or on its time, as the server's list of open items.
export function isOpenItem (msg) {
  if (!msg || msg.author !== AUTHOR_AI) return false
  if (msg.kind === 'request' || msg.kind === 'confirm') return msg.status === 'pending'
  if (msg.kind === 'schedule') return msg.status === 'scheduled' || msg.status === 'preparing'
  return false
}

// Waiting on the team now: a request to decide or a message to confirm.
export function isAwaitingTeam (msg) {
  return msg?.author === AUTHOR_AI && msg.status === 'pending' && ['request', 'confirm'].includes(msg.kind)
}

export function threadMeta (msg) {
  return msg?.meta && typeof msg.meta === 'object' ? msg.meta : {}
}

// The label over an assistant's message, by its kind and the kind of the note it came from.
const NOTE_KIND_KEYS = {
  registro: 'aiThread.kind.record',
  execucao: 'aiThread.kind.execute',
  decisao: 'aiThread.kind.decide',
  urgente: 'aiThread.kind.urgent',
  nao_receber_mensagens: 'aiThread.kind.optOut'
}

export function kindLabelKey (msg) {
  if (msg?.author !== AUTHOR_AI) return ''
  switch (msg.kind) {
    case 'request':
    case 'note':
      return NOTE_KIND_KEYS[threadMeta(msg).note_kind] || ''
    case 'confirm':
      return 'aiThread.kind.confirm'
    case 'schedule':
      return 'aiThread.kind.schedule'
    case 'lesson':
      return 'aiThread.kind.lesson'
  }
  return ''
}

// Urgent requests stand out; the rest share the primary colour.
export function kindTone (msg) {
  const noteKind = threadMeta(msg).note_kind
  if (noteKind === 'urgente') return 'destructive'
  if (msg?.kind === 'lesson') return 'success'
  return 'primary'
}

// The buttons under an assistant's message, the first one the main action.
export function threadActions (msg) {
  if (msg?.author !== AUTHOR_AI) return []
  const meta = threadMeta(msg)
  switch (msg.kind) {
    case 'request':
      if (msg.status !== 'pending') return []
      return meta.suggestion?.length ? ['accept', 'reject'] : ['resolve']
    case 'confirm':
      return msg.status === 'pending' ? ['send', 'skip'] : []
    case 'schedule':
      return ['scheduled', 'preparing'].includes(msg.status) ? ['cancel'] : []
    case 'lesson':
      if (msg.status === 'active') return ['forget']
      if (msg.status === 'forgotten') return ['restore']
      return []
  }
  return []
}

// What happened after the team decided on a request, as the existing suggestion results say it.
const RESULT_KEYS = {
  sent: 'conversation.aiSuggestion.resultSent',
  silent: 'conversation.aiSuggestion.resultSilent',
  failed: 'conversation.aiSuggestion.resultFailed',
  window_closed: 'conversation.aiSuggestion.resultWindowClosed',
  superseded: 'conversation.aiSuggestion.resultSuperseded',
  not_with_ai: 'aiThread.result.notWithAI'
}

// sentence turns the server's note on an outcome ("a conversa mudou...") into a sentence.
export function sentence (text) {
  const s = String(text || '').trim()
  if (!s) return ''
  const capital = s.charAt(0).toUpperCase() + s.slice(1)
  return /[.!?…]$/.test(capital) ? capital : capital + '.'
}

const NOT_NEEDED_LEAD = /^(não precisa mais enviar|não foi preciso enviar):\s*/i

// The lines under a message saying what became of it: [{ key, params, text, tone }], tone being
// 'done', 'waiting', 'muted' or 'warning'. A line has either an i18n key (params name who
// decided, with the time as an ISO string the caller formats) or the server's own text.
export function threadOutcome (msg) {
  if (msg?.author !== AUTHOR_AI) return []
  const meta = threadMeta(msg)
  const by = { name: meta.decided_by || '—', at: meta.decided_at || '' }
  const extra = meta.result_text ? [{ text: sentence(meta.result_text), tone: 'muted' }] : []
  // When the assistant found nothing to send, its reason follows a fixed lead-in the line already says.
  const notNeeded = () => [
    { key: 'aiThread.outcome.notNeeded', tone: 'muted' },
    ...(meta.result_text ? [{ text: sentence(meta.result_text.replace(NOT_NEEDED_LEAD, '')), tone: 'muted' }] : [])
  ]
  const applied = () => {
    if (!meta.applied_at) return [{ key: 'conversation.aiSuggestion.working', tone: 'waiting' }]
    // After an answer the assistant followed the team's words, not its own suggestion.
    const key = msg.status === 'answered' && meta.result === 'sent' ? 'aiThread.result.sentAnswer' : RESULT_KEYS[meta.result]
    return key ? [{ key, tone: meta.result === 'sent' ? 'done' : 'muted' }] : []
  }
  switch (msg.kind) {
    case 'request':
      switch (msg.status) {
        case 'accepted':
          return [{ key: 'aiThread.outcome.accepted', params: by, tone: 'done' }, ...applied()]
        case 'answered':
          return [{ key: 'aiThread.outcome.answered', params: by, tone: 'done' }, ...applied()]
        case 'rejected':
          return [{ key: 'aiThread.outcome.rejected', params: by, tone: 'muted' }]
        case 'handled':
          return [{ key: 'aiThread.outcome.handled', params: by, tone: 'done' }]
        case 'expired':
          return [{ key: 'aiThread.outcome.expired', tone: 'muted' }, ...extra]
      }
      return []
    case 'confirm':
      switch (msg.status) {
        case 'pending':
          if (meta.window_note === 'closed') return [{ key: 'aiThread.outcome.windowClosed', tone: 'warning' }]
          if (meta.window_note === 'linked') return [{ key: 'aiThread.outcome.viaLinkedDevice', tone: 'muted' }]
          return []
        case 'revising':
          return [{ key: 'aiThread.outcome.revising', tone: 'waiting' }, ...extra]
        case 'revised':
          return meta.result === 'not_needed' ? notNeeded() : [{ key: 'aiThread.outcome.revised', tone: 'muted' }]
        case 'sending':
          return [{ key: 'aiThread.outcome.sending', params: by, tone: 'waiting' }]
        case 'sent':
          return [{ key: 'aiThread.outcome.sent', params: by, tone: 'done' }, ...extra]
        case 'skipped':
          return [{ key: 'aiThread.outcome.skipped', params: by, tone: 'muted' }]
        case 'failed':
          return [{ key: 'aiThread.outcome.failed', tone: 'warning' }, ...extra]
        case 'expired':
          return [{ key: 'aiThread.outcome.notSent', tone: 'muted' }, ...extra]
      }
      return []
    case 'schedule':
      switch (msg.status) {
        case 'scheduled':
          return [{ key: 'aiThread.outcome.scheduled', params: { at: msg.due_at || '' }, tone: 'waiting' }]
        case 'preparing':
          return [{ key: 'aiThread.outcome.preparing', tone: 'waiting' }]
        case 'asked':
          return [{ key: 'aiThread.outcome.asked', tone: 'waiting' }]
        case 'done':
          if (meta.result === 'not_needed') return notNeeded()
          return [{ key: 'aiThread.outcome.scheduleDone', tone: meta.result === 'sent' ? 'done' : 'muted' }, ...extra]
        case 'cancelled':
          return [{ key: 'aiThread.outcome.cancelled', params: by, tone: 'muted' }]
        case 'failed':
          return [{ key: 'aiThread.outcome.scheduleFailed', tone: 'warning' }, ...extra]
      }
      return []
    case 'lesson':
      if (msg.status === 'forgotten') {
        return meta.decided_by
          ? [{ key: 'aiThread.outcome.forgotten', params: by, tone: 'muted' }]
          : [{ key: 'aiThread.outcome.replaced', tone: 'muted' }, ...extra]
      }
      return []
  }
  return []
}

// The text a reply quotes and the composer shows while replying.
export function quoteText (msg) {
  const meta = threadMeta(msg)
  return meta.preview || String(msg?.content || '').replace(/\s+/g, ' ').trim()
}

// The text copied from a message.
export function copyText (msg) {
  return String(msg?.content || '').trim()
}

// Thread messages in id order, without duplicates: a message can arrive by its own request and
// by the websocket.
export function mergeMessages (list, incoming) {
  const byUUID = new Map(list.map((m) => [m.uuid, m]))
  for (const msg of incoming) {
    const known = byUUID.get(msg.uuid)
    // A late copy must not undo a newer update.
    if (known && Date.parse(known.updated_at) > Date.parse(msg.updated_at)) continue
    byUUID.set(msg.uuid, msg)
  }
  return [...byUUID.values()].sort((a, b) => a.id - b.id)
}

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
const dayDiff = (date, now) => Math.round((startOfDay(date) - startOfDay(now)) / 86400000)

// formatWhen says when something happened or will happen: "hoje às 14:05", "amanhã às 10:00",
// else the weekday and date. Empty for a missing or broken date.
export function formatWhen (value, { now = new Date(), locale, t }) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  const days = dayDiff(date, now)
  if (days === 0) return t('aiThread.when.today', { time })
  if (days === 1) return t('aiThread.when.tomorrow', { time })
  if (days === -1) return t('aiThread.when.yesterday', { time })
  const day = date.toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: '2-digit' })
  return t('aiThread.when.other', { date: day, time })
}

// listTime is the time on a row of the conversation list, as WhatsApp shows it: the clock time
// today, "Ontem", the weekday within a week, else the date.
export function listTime (value, { now = new Date(), locale, t }) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const days = -dayDiff(date, now)
  if (days <= 0) return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return t('globals.terms.yesterday')
  if (days < 7) {
    const weekday = date.toLocaleDateString(locale, { weekday: 'long' })
    return weekday.charAt(0).toUpperCase() + weekday.slice(1)
  }
  return date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' })
}
