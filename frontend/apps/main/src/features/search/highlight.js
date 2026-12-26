/**
 * A text without case or accents, letter by letter: what is found in it is in the same place of the original.
 */
export const foldText = (text) =>
  text.replace(/[A-Z\u0080-\uffff]/g, (letter) => {
    const base = letter.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    return base.length === 1 ? base : letter
  })

export const splitHighlight = (value, term) => {
  if (!value) return []
  const text = value.normalize('NFC')
  const needle = foldText(term.normalize('NFC').trim())
  if (!needle) return [{ text, match: false }]
  const haystack = foldText(text)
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
  const needle = foldText((term || '').trim().replace(/\s+/g, ' '))
  const index = needle ? foldText(line).indexOf(needle) : -1
  if (index <= PREVIEW_LEAD) return line
  const from = index - PREVIEW_LEAD
  const space = line.indexOf(' ', from)
  const start = space !== -1 && space < index ? space + 1 : from
  return `…${line.slice(start)}`
}
