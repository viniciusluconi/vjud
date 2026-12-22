import { DomUtils, ElementType, parseDocument } from 'htmlparser2'

import { t } from '@/i18n'

// On the phone a message is plain text with WhatsApp's marks (*bold*, _italic_, ~strike~); the server keeps HTML
// and turns it back into WhatsApp's text when it sends. Both ways follow the server's own rules
// (internal/stringutil/whatsapphtml.go and htmlwhatsapp.go), so the contact gets the lines that were typed.

/** A piece of the text that stands for something else: a mention, or what a plain field cannot show. */
export interface Token {
  text: string
  html: string
  /** Who is told about the note. */
  mention?: Mention
}

export interface Mention {
  id: number
  type: 'agent' | 'team'
}

interface Options {
  /**
   * Keeps lists, quotes, pictures and tables. Everywhere but in an answer by WhatsApp, which only has the
   * marks: there a list is just its lines.
   */
  rich: boolean
}

type Node = ReturnType<typeof parseDocument>['children'][number]

const escapeText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeAttribute = (text: string) => escapeText(text).replace(/"/g, '&quot;')

// ---------------------------------------------------------------- tokens

export const mentionToken = (mention: Mention, name: string): Token => ({
  text: `@${name}`,
  html:
    `<span class="ld-mention" data-type="${mention.type}" data-id="${mention.id}" ` +
    `data-label="${escapeAttribute(name)}" data-mention-suggestion-char="@">@${escapeText(name)}</span>`,
  mention
})

/** referenceToken points to another conversation, by its number. */
export const referenceToken = (uuid: string, number: string): Token => ({
  text: `#${number}`,
  html:
    `<a class="ld-conversation-reference" data-id="${escapeAttribute(uuid)}" ` +
    `data-label="${escapeAttribute(number)}" data-mention-suggestion-char="#" ` +
    `href="/inboxes/all/conversation/${encodeURIComponent(uuid)}">#${escapeText(number)}</a>`
})

/** mentionsIn lists who the text still names, each once. */
export function mentionsIn(text: string, tokens: Token[]): Mention[] {
  const named = new Map<string, Mention>()
  for (const { text: name, mention } of tokens) {
    if (mention && text.includes(name)) named.set(`${mention.type}:${mention.id}`, mention)
  }
  return [...named.values()]
}

// ---------------------------------------------------------------- text to HTML

const TAGS: Record<string, string> = { '*': 'strong', _: 'em', '~': 's' }
const WORD = /[\p{L}\p{N}]/u
const CODE = /```[\s\S]+?```|`[^`\n]+`/g
// A link ends before the punctuation of the sentence. Without "http" it is left alone: its address would be
// another text, and WhatsApp would show both.
const LINK = /https?:\/\/[^\s<>"']*[^\s<>"'.,:;!?)\]}*_~]/gi

// Private-use characters hold the place of what the marks must not touch.
const SLOT_OPEN = '\uE000'
const SLOT_CLOSE = '\uE001'
const SLOT = /\uE000(\d+)\uE001/g
const LONE_SLOT = /^\uE000(\d+)\uE001$/

/** toHtml writes what was typed the way the server expects it: a paragraph per block of lines. */
export function toHtml(text: string, tokens: Token[], { rich }: Options): string {
  const typed = text.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '')
  if (!typed.trim()) return ''

  const slots: string[] = []
  const keep = (html: string) => `${SLOT_OPEN}${slots.push(html) - 1}${SLOT_CLOSE}`
  let marked = typed
  // The longest first: "@Ana Lima" is not "@Ana" and a surname.
  for (const token of [...tokens].sort((a, b) => b.text.length - a.text.length)) {
    if (marked.includes(token.text)) marked = marked.replaceAll(token.text, keep(token.html))
  }
  marked = marked
    .replace(CODE, (code) => keep(escapeText(code).replace(/\n/g, '<br>')))
    .replace(LINK, (url) =>
      keep(
        `<a target="_blank" rel="noopener noreferrer nofollow" href="${escapeAttribute(url)}">${escapeText(url)}</a>`
      )
    )

  const block = (lines: string[]) => {
    const alone = lines.length === 1 && LONE_SLOT.exec(lines[0]!)
    if (alone && slots[Number(alone[1])]!.startsWith('<table')) return lines[0]!
    return `<p>${lines.map(withMarks).join('<br>')}</p>`
  }
  return marked
    .split(/\n{2,}/)
    .map((paragraph) =>
      rich ? richBlocks(paragraph.split('\n'), block) : block(paragraph.split('\n'))
    )
    .join('')
    .replace(SLOT, (_, index) => slots[Number(index)] ?? '')
}

// A mark opens after anything but a letter or a digit, and right before its text.
const opens = (line: string, at: number) =>
  (at === 0 || !WORD.test(line[at - 1]!)) &&
  at + 1 < line.length &&
  !/\s/.test(line[at + 1]!) &&
  line[at + 1] !== line[at]

const closing = (line: string, from: number) => {
  for (let at = from + 2; at < line.length; at++) {
    if (
      line[at] === line[from] &&
      !/\s/.test(line[at - 1]!) &&
      (at + 1 === line.length || !WORD.test(line[at + 1]!))
    )
      return at
  }
  return -1
}

function withMarks(line: string): string {
  let html = ''
  let plain = 0
  for (let at = 0; at < line.length; at++) {
    const tag = TAGS[line[at]!]
    const end = tag && opens(line, at) ? closing(line, at) : -1
    if (end < 0) continue
    html += `${escapeText(line.slice(plain, at))}<${tag}>${withMarks(line.slice(at + 1, end))}</${tag}>`
    plain = end + 1
    at = end
  }
  return html + escapeText(line.slice(plain))
}

const BULLET = /^\s*[-•*]\s+(?=\S)/
const NUMBER = /^\s*(\d{1,3})[.)]\s+(?=\S)/
const QUOTE = /^>\s?/

const kindOf = (line: string) =>
  BULLET.test(line) ? 'ul' : NUMBER.test(line) ? 'ol' : QUOTE.test(line) ? 'blockquote' : 'p'

/** richBlocks turns the lines that look like a list or a quote into one. */
function richBlocks(lines: string[], block: (lines: string[]) => string): string {
  let html = ''
  for (let from = 0; from < lines.length;) {
    const kind = kindOf(lines[from]!)
    let to = from + 1
    while (to < lines.length && kindOf(lines[to]!) === kind) to++
    const run = lines.slice(from, to)
    if (kind === 'p') html += block(run)
    else if (kind === 'blockquote')
      html += `<blockquote>${block(run.map((line) => line.replace(QUOTE, '')))}</blockquote>`
    else {
      const first = Number(NUMBER.exec(run[0]!)?.[1] ?? 1)
      const items = run.map(
        (line) => `<li>${withMarks(line.replace(BULLET, '').replace(NUMBER, ''))}</li>`
      )
      html += `<${kind}${kind === 'ol' && first !== 1 ? ` start="${first}"` : ''}>${items.join('')}</${kind}>`
    }
    from = to
  }
  return html
}

// ---------------------------------------------------------------- HTML to text

const MARKS: Record<string, string> = {
  strong: '*',
  b: '*',
  em: '_',
  i: '_',
  s: '~',
  del: '~',
  strike: '~',
  code: '`'
}
const BLOCKS = new Set(
  'p div section article header footer aside main nav figure figcaption details summary li tr dd dt dl'.split(
    ' '
  )
)
const LEFT_OUT = new Set('script style head title img iframe video audio'.split(' '))

/** fromHtml writes a draft, a quick reply or the AI's answer as text for the field. */
export function fromHtml(html: string, { rich }: Options): { text: string; tokens: Token[] } {
  const tokens: Token[] = []

  /** What the field cannot show keeps its place under a name: "[Imagem 1]". */
  const stand = (name: string, node: Node) => {
    const count = tokens.filter((token) => token.text.startsWith(`[${name}`)).length + 1
    const token = { text: `[${name} ${count}]`, html: DomUtils.getOuterHTML(node) }
    tokens.push(token)
    return token.text
  }

  const inside = (nodes: Node[], preserved: boolean) => {
    let text = ''
    for (const node of nodes) {
      let piece = write(node, preserved)
      // Two pieces never double the space between them.
      if (!preserved && /[ \n]$/.test(text)) piece = piece.replace(/^ +/, '')
      text += piece
    }
    return text
  }

  const write = (node: Node, preserved: boolean): string => {
    if (node.type === ElementType.Text) {
      return preserved ? node.data.replace(/\r/g, '') : node.data.replace(/[\s\u00a0]+/g, ' ')
    }
    if (!('name' in node) || !('children' in node)) return ''
    const { name, attribs } = node
    const classes = attribs.class?.split(/\s+/) ?? []

    if (rich && classes.includes('ld-mention')) {
      const label = attribs['data-label'] || DomUtils.textContent(node).replace(/^@/, '')
      const token = mentionToken(
        {
          id: Number(attribs['data-id']),
          type: attribs['data-type'] === 'team' ? 'team' : 'agent'
        },
        label
      )
      tokens.push(token)
      return token.text
    }
    if (rich && classes.includes('ld-conversation-reference') && attribs['data-id']) {
      const number = attribs['data-label'] || DomUtils.textContent(node).replace(/^#/, '')
      const token = referenceToken(attribs['data-id'], number)
      tokens.push(token)
      return token.text
    }
    if (rich && name === 'img') return stand(t('globals.terms.image', 1), node)
    if (rich && name === 'table') return asBlock(stand(t('app.composer.table'), node))

    if (LEFT_OUT.has(name)) return ''
    if (name === 'br') return '\n'
    if (name === 'hr') return asBlock('---')
    if (name === 'pre') {
      const code = inside(node.children, true).replace(/^\n+|\n+$/g, '')
      return asBlock(`\`\`\`\n${code}\n\`\`\``)
    }
    if (name === 'a')
      return link(tidy(inside(node.children, preserved)), attribs.href?.trim() ?? '')
    if (/^h[1-6]$/.test(name)) return asBlock(wrap(inside(node.children, preserved), '*'))
    if (name === 'blockquote') {
      const lines = tidy(inside(node.children, preserved)).split('\n')
      return asBlock(lines.map((line) => (line ? `> ${line}` : '>')).join('\n'))
    }
    if (name === 'ul' || name === 'ol') return asBlock(list(node.children, name, attribs.start))
    if (name === 'table') return asBlock(rows(node.children).join('\n'))
    const mark = MARKS[name]
    if (mark)
      return preserved ? inside(node.children, true) : wrap(inside(node.children, false), mark)
    const text = inside(node.children, preserved)
    return BLOCKS.has(name) ? asBlock(text) : text
  }

  const list = (nodes: Node[], kind: 'ul' | 'ol', start?: string) => {
    let number = Number(start) || 1
    return nodes
      .filter((node) => 'name' in node && node.name === 'li')
      .map((item) => {
        const bullet = kind === 'ol' ? `${number++}. ` : '- '
        const lines = tidy(inside('children' in item ? item.children : [], false))
          .replace(/\n\n/g, '\n')
          .split('\n')
        return lines.map((line, at) => (at ? ' '.repeat(bullet.length) : bullet) + line).join('\n')
      })
      .join('\n')
  }

  const rows = (nodes: Node[]): string[] =>
    nodes.flatMap((node) => {
      if (!('name' in node) || !('children' in node)) return []
      if (/^(thead|tbody|tfoot)$/.test(node.name)) return rows(node.children)
      if (node.name !== 'tr') return []
      const cells = node.children
        .filter((cell) => 'name' in cell && /^t[dh]$/.test(cell.name))
        .map((cell) => tidy(write(cell, false)).replace(/\n/g, ' '))
      return cells.some(Boolean) ? [cells.join(' | ')] : []
    })

  return { text: tidy(inside(parseDocument(html).children, false)), tokens }
}

const asBlock = (text: string) => `\n\n${text.replace(/^[ \t]+|[ \t]+$/g, '')}\n\n`

const link = (text: string, address: string) => {
  if (!address || /^(#|javascript:)/i.test(address)) return text
  const shown = address.replace(/^(mailto|tel):/, '')
  if (!text) return shown
  return text === address || text === shown ? text : `${text} (${address})`
}

/** wrap puts a mark around each line, close to the text, or WhatsApp would not read it. */
const wrap = (text: string, mark: string) =>
  text
    .split('\n')
    .map((line) => {
      const core = line.trim()
      if (!core || (core.length > 2 && core.startsWith(mark) && core.endsWith(mark))) return line
      const start = line.indexOf(core)
      return `${line.slice(0, start)}${mark}${core}${mark}${line.slice(start + core.length)}`
    })
    .join('\n')

/** tidy leaves at most one blank line in a row, and none at the ends. */
const tidy = (text: string) =>
  text
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
