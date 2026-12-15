// Why the linked device does not send, worded for the agent. The codes come from
// internal/whatsapp/linked: a signal kind (ban, spam flag, rate limit...) or a block code.

// An inbox with no linked device just has a closed 24h window: nothing to explain.
export const isLinkedBlocked = (status) =>
  !!status && !status.ready && !!status.code && status.code !== 'unlinked'

// Returns the lines to show: the reason, when sending comes back and the template hint.
export const linkedBlockLines = (status, t, formatTime) => {
  if (!isLinkedBlocked(status)) return []
  const reason = (code) => t(`conversation.whatsapp.linkedBlocked.reason.${code}`)
  // An ended restriction: what it was, and that an admin has to resume.
  if (status.code === 'awaiting_confirmation') {
    const lines = status.kind ? [reason(status.kind)] : []
    return [...lines, reason(status.code), t('conversation.whatsapp.linkedBlocked.useTemplate')]
  }
  const lines = [reason(status.code)]
  const until = status.until ? formatTime(new Date(status.until)) : ''
  if (status.auto_resume) {
    lines.push(
      until
        ? t('conversation.whatsapp.linkedBlocked.resumesAt', { time: until })
        : t('conversation.whatsapp.linkedBlocked.autoResume')
    )
  } else if (until) {
    lines.push(t('conversation.whatsapp.linkedBlocked.endsAt', { time: until }))
  } else {
    lines.push(t('conversation.whatsapp.linkedBlocked.needsConfirmation'))
  }
  lines.push(t('conversation.whatsapp.linkedBlocked.useTemplate'))
  return lines
}

// One state of a past or current restriction, for the admin history.
export const restrictionState = (restriction, t, formatTime, now = Date.now()) => {
  const prefix = 'admin.inbox.whatsapp.linkedDevice.health.'
  if (restriction.resolved_at) {
    const time = formatTime(new Date(restriction.resolved_at))
    return restriction.resolved_by === 'auto'
      ? t(prefix + 'resolvedAuto', { time })
      : t(prefix + 'resolvedBy', { name: restriction.resolved_by, time })
  }
  const ends = new Date(restriction.ends_at).getTime()
  if (!restriction.lifted_at && ends > now) {
    return t(prefix + 'inForce', { time: formatTime(new Date(restriction.ends_at)) })
  }
  return t(prefix + 'awaiting')
}
