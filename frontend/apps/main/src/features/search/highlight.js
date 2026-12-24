export const splitHighlight = (text, term) => {
  if (!text) return []
  const needle = term.trim().toLowerCase()
  if (!needle) return [{ text, match: false }]
  const haystack = text.toLowerCase()
  const parts = []
  let cursor = 0
  let index = haystack.indexOf(needle)
  while (index !== -1) {
    if (index > cursor) parts.push({ text: text.slice(cursor, index), match: false })
    parts.push({ text: text.slice(index, index + needle.length), match: true })
    cursor = index + needle.length
    index = haystack.indexOf(needle, cursor)
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), match: false })
  return parts
}

// The text kept before the match on a single line, so the match is not cut off its end.
const PREVIEW_LEAD = 24

/** One line of a message that starts near its first match, as WhatsApp's search results do. */
export const matchPreview = (text, term) => {
  const line = (text || '').replace(/\s+/g, ' ').trim()
  const needle = (term || '').trim().replace(/\s+/g, ' ').toLowerCase()
  const index = needle ? line.toLowerCase().indexOf(needle) : -1
  if (index <= PREVIEW_LEAD) return line
  const from = index - PREVIEW_LEAD
  const space = line.indexOf(' ', from)
  const start = space !== -1 && space < index ? space + 1 : from
  return `…${line.slice(start)}`
}
