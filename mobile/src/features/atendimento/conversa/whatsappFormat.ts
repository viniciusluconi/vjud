// WhatsApp's own formatting, read as WhatsApp reads it: *bold*, _italic_, ~strikethrough~, ```monospace```,
// `code` and "> " quotes, with web links. The web's (message/whatsappFormat.js) only gives HTML, and the app needs the
// pieces of text to draw: the test compares the two.

export interface Style {
  bold?: true
  italic?: true
  strike?: true
}

/** A piece of text with one look. */
export interface Run extends Style {
  text: string
  /** `inline` has a background; `block` came between three marks. */
  code?: 'inline' | 'block'
  /** The address it opens. */
  link?: string
}

export interface Block {
  quote: boolean
  runs: Run[]
}

const MARKS: Record<string, keyof Style> = { '*': 'bold', _: 'italic', '~': 'strike' }
const WORD_CHAR = /[\p{L}\p{N}]/u
const SPACE = /\s/

const CODE_FENCE = /```([\s\S]+?)```/g
// A link ends before trailing punctuation, so "veja https://x.com." keeps the full stop as text.
const TOKEN = /(`[^`\n]+`)|((?:https?:\/\/|www\.)[^\s<>"']*[^\s<>"'.,:;!?)\]}*_~])/gi
const QUOTE_LINE = /^> (.*)$/

// Private characters stand in for links and code while the marks are read.
const SLOT_OPEN = '\ue000'
const SLOT_CLOSE = '\ue001'
const SLOT = new RegExp(`${SLOT_OPEN}(\\d+)${SLOT_CLOSE}`)

/** closingMark finds the end of what a mark opens in a line, or -1 when the mark is only a character. */
export function closingMark(text: string, at: number) {
  // It opens after the start of the line or a character that is not a letter or digit, and its text starts neither
  // with a space nor with the same mark.
  const opens =
    (at === 0 || !WORD_CHAR.test(text[at - 1]!)) &&
    at + 1 < text.length &&
    !SPACE.test(text[at + 1]!) &&
    text[at + 1] !== text[at]
  if (!opens) return -1
  // The matching one has no space before it, and is not followed by a letter or digit.
  for (let end = at + 2; end < text.length; end++) {
    if (
      text[end] === text[at] &&
      !SPACE.test(text[end - 1]!) &&
      (end + 1 === text.length || !WORD_CHAR.test(text[end + 1]!))
    ) {
      return end
    }
  }
  return -1
}

function readMarks(text: string, style: Style, slots: Run[]): Run[] {
  const runs: Run[] = []
  // `split` with a group gives text, slot number, text, slot number…
  const plain = (piece: string) =>
    piece.split(SLOT).forEach((part, index) => {
      if (index % 2) runs.push({ ...slots[Number(part)]!, ...style })
      else if (part) runs.push({ text: part, ...style })
    })
  let from = 0
  let at = 0
  while (at < text.length) {
    const mark = MARKS[text[at]!]
    const close = mark ? closingMark(text, at) : -1
    if (mark && close > 0) {
      plain(text.slice(from, at))
      runs.push(...readMarks(text.slice(at + 1, close), { ...style, [mark]: true }, slots))
      at = from = close + 1
    } else {
      at++
    }
  }
  plain(text.slice(from))
  return runs
}

function readLine(line: string): Run[] {
  const slots: Run[] = []
  const text = line.replace(TOKEN, (_, code: string | undefined, link: string) => {
    slots.push(
      code
        ? { text: code.slice(1, -1), code: 'inline' }
        : { text: link, link: /^https?:\/\//i.test(link) ? link : `https://${link}` }
    )
    return `${SLOT_OPEN}${slots.length - 1}${SLOT_CLOSE}`
  })
  return readMarks(text, {}, slots)
}

/** readWhatsAppText splits a message into blocks: running text and quotes. */
export function readWhatsAppText(text: string): Block[] {
  const blocks: Block[] = []
  const last = (quote: boolean) => {
    const current = blocks.at(-1)
    if (current?.quote === quote) return current
    const block: Block = { quote, runs: [] }
    blocks.push(block)
    return block
  }
  // A quote ends its own line, so the break before and after it is not another line.
  const breakLine = () => blocks.at(-1)?.runs.push({ text: '\n' })

  let from = 0
  const readPlain = (piece: string) => {
    let quoted = false
    piece.split('\n').forEach((line, index) => {
      const quote = QUOTE_LINE.exec(line)
      const isQuote = quote !== null
      if (index > 0 && isQuote === quoted) breakLine()
      last(isQuote).runs.push(...readLine(quote?.[1] ?? line))
      quoted = isQuote
    })
  }
  for (const fence of text.matchAll(CODE_FENCE)) {
    readPlain(text.slice(from, fence.index))
    last(false).runs.push({ text: fence[1]!, code: 'block' })
    from = fence.index + fence[0].length
  }
  readPlain(text.slice(from))
  return blocks.filter((block) => block.runs.length > 0)
}

// An e-mail, or a phone written as one: with its "+", or with something before its last four digits. A row of digits alone
// may be a document, and a case number has other digits around these.
const EMAIL = String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)+`
const PHONE = String.raw`(?<![\w.\-/+(])(?:\+\d[\d ()-]{8,16}\d|\(?\d{2}\)?[ -]?9?\d{4}[ -]\d{4})(?![\w\-/]|\.\d)`
const CONTACT = new RegExp(`(${EMAIL})|(${PHONE})`, 'g')

/** withContacts makes the e-mails and the phones of a text open, as WhatsApp does. */
export const withContacts = (runs: Run[]): Run[] =>
  runs.flatMap((run) => {
    if (run.link || run.code) return run
    const pieces: Run[] = []
    let from = 0
    for (const { 0: text, 1: email, index } of run.text.matchAll(CONTACT)) {
      if (index > from) pieces.push({ ...run, text: run.text.slice(from, index) })
      pieces.push({
        ...run,
        text,
        link: email ? `mailto:${email}` : `tel:${text.replace(/[^\d+]/g, '')}`
      })
      from = index + text.length
    }
    if (from < run.text.length) pieces.push({ ...run, text: run.text.slice(from) })
    return pieces
  })

/** readInline is the same text in one block, for a preview of a few lines. */
export const readInline = (text: string): Run[] =>
  readWhatsAppText(text).flatMap(({ runs }, index) => (index ? [{ text: '\n' }, ...runs] : runs))
