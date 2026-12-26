// Renders WhatsApp's own text formatting the way WhatsApp shows it: *bold*, _italic_,
// ~strikethrough~, ```monospace```, `inline code` and "> " quotes, with web links made clickable.
// The result is HTML: every piece of the message text is escaped before it is wrapped.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => ESCAPES[c])
const unescapeHtml = (html) =>
  html.replace(/&(?:amp|lt|gt|quot|#39);/g, (code) => Object.keys(ESCAPES).find((c) => ESCAPES[c] === code))

const MARK_TAGS = { '*': 'strong', _: 'em', '~': 's' }
const WORD_CHAR = /[\p{L}\p{N}]/u
const SPACE = /\s/

const CODE_FENCE = /```([\s\S]+?)```/g
// A link ends before trailing punctuation, so "veja https://x.com." keeps the full stop as text.
const TOKEN = /(`[^`\n]+`)|((?:https?:\/\/|www\.)[^\s<>"']*[^\s<>"'.,:;!?)\]}*_~])/gi
// Private-use characters stand in for links and code while the marks are parsed.
const SLOT_OPEN = ''
const SLOT_CLOSE = ''
const SLOT = /(\d+)/g

// A mark opens after the start of the line or a character that is not a letter or digit,
// and its text neither starts with a space nor with the same mark.
const canOpen = (text, i) =>
  (i === 0 || !WORD_CHAR.test(text[i - 1])) &&
  i + 1 < text.length &&
  !SPACE.test(text[i + 1]) &&
  text[i + 1] !== text[i]

// The matching mark ends a non-blank run on the same line and is not followed by a letter or digit.
const findClose = (text, i) => {
  for (let j = i + 2; j < text.length; j++) {
    if (text[j] === '\n') return -1
    if (
      text[j] === text[i] &&
      !SPACE.test(text[j - 1]) &&
      (j + 1 === text.length || !WORD_CHAR.test(text[j + 1]))
    ) {
      return j
    }
  }
  return -1
}

// parseMarks wraps marked runs from the left, so the tags it writes always nest properly.
const parseMarks = (text) => {
  let out = ''
  let plainFrom = 0
  let i = 0
  while (i < text.length) {
    const tag = MARK_TAGS[text[i]]
    if (tag && canOpen(text, i)) {
      const close = findClose(text, i)
      if (close > 0) {
        out += text.slice(plainFrom, i) + `<${tag}>${parseMarks(text.slice(i + 1, close))}</${tag}>`
        i = close + 1
        plainFrom = i
        continue
      }
    }
    i++
  }
  return out + text.slice(plainFrom)
}

const linkHtml = (url) => {
  const href = /^https?:\/\//i.test(url) ? url : `https://${url}`
  return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}</a>`
}

// formatLine formats one line of plain text (no code fences).
const formatLine = (line, link = linkHtml) => {
  const slots = []
  let text = ''
  let last = 0
  for (const match of line.matchAll(TOKEN)) {
    text += escapeHtml(line.slice(last, match.index))
    slots.push(
      match[1] ? `<code class="wa-code">${escapeHtml(match[1].slice(1, -1))}</code>` : link(match[2])
    )
    text += `${SLOT_OPEN}${slots.length - 1}${SLOT_CLOSE}`
    last = match.index + match[0].length
  }
  text += escapeHtml(line.slice(last))
  return parseMarks(text).replace(SLOT, (_, n) => slots[Number(n)])
}

// formatWhatsAppPreview turns the start of a message into the HTML of one line, as WhatsApp's list shows it: with its
// formatting, and nothing to click on.
export const formatWhatsAppPreview = (text, longest = 200) =>
  formatLine((text || '').slice(0, longest).replace(/```/g, '').replace(/\s+/g, ' ').trim(), escapeHtml)

// plainWhatsAppText is a message in one line and without its formatting marks, to be cut or searched in.
export const plainWhatsAppText = (text) =>
  unescapeHtml(formatWhatsAppPreview(text, Infinity).replace(/<[^>]*>/g, ''))

const QUOTE_LINE = /^> (.*)$/

// formatText formats text without code fences, grouping "> " lines into one quote block.
const formatText = (text) => {
  const lines = text.split('\n')
  let out = ''
  for (let i = 0; i < lines.length; i++) {
    const quote = lines[i].match(QUOTE_LINE)
    if (quote) {
      const quoted = [quote[1]]
      while (i + 1 < lines.length && QUOTE_LINE.test(lines[i + 1])) {
        quoted.push(lines[i + 1].match(QUOTE_LINE)[1])
        i++
      }
      // The block ends the line itself, so the newline after it is dropped.
      out += `<span class="wa-quote">${quoted.map((line) => formatLine(line)).join('\n')}</span>`
      continue
    }
    out += formatLine(lines[i])
    if (i < lines.length - 1) out += '\n'
  }
  return out
}

// formatWhatsAppText turns a plain text message into HTML with WhatsApp's formatting applied.
export function formatWhatsAppText(text) {
  if (!text) return ''
  let out = ''
  let last = 0
  for (const match of text.matchAll(CODE_FENCE)) {
    out += formatText(text.slice(last, match.index))
    out += `<code class="wa-mono">${escapeHtml(match[1])}</code>`
    last = match.index + match[0].length
  }
  return out + formatText(text.slice(last))
}
