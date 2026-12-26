// A message is listed by its arrival. One that took long to get here (the app or WhatsApp was away) carries in
// meta.sent_at when it was sent, which is the time WhatsApp shows.
export const messageSentAt = (message) => message?.meta?.sent_at || message?.created_at

// bubbleTime writes the time in the corner of the bubble, with the day when it is not the one of the list.
export function bubbleTime(message, locale) {
  const sent = new Date(messageSentAt(message))
  if (Number.isNaN(sent.getTime())) return ''
  const time = { hour: '2-digit', minute: '2-digit' }
  return sent.toDateString() === new Date(message.created_at).toDateString()
    ? sent.toLocaleTimeString(locale, time)
    : sent.toLocaleString(locale, { day: '2-digit', month: '2-digit', ...time })
}
