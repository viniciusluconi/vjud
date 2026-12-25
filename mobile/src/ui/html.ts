import { ElementType, parseDocument } from 'htmlparser2'

// Reads HTML into what the phone can draw by itself. It takes what the web's editor, the server and the AI write,
// and never breaks with anything else: an unknown tag keeps its text, and what could run is left out.

/** A piece of text with one look. */
export interface Run {
  text: string
  bold?: true
  italic?: true
  underline?: true
  strike?: true
  code?: true
  /** The number of a source, above the line. */
  small?: true
  /** A person, a team or a conversation named in a note. */
  mention?: true
  /** What it opens. A path is a page of the server. */
  link?: string
}

export interface Picture {
  address: string
  label: string
  /** The size it was given, in points. */
  width?: number
  height?: number
}

export interface Cell {
  blocks: Block[]
  header: boolean
  columns: number
}

export type Block =
  | { kind: 'text'; runs: Run[] }
  | { kind: 'heading'; runs: Run[] }
  | { kind: 'code'; text: string; language?: string }
  | { kind: 'image'; picture: Picture }
  | { kind: 'quote'; blocks: Block[] }
  | { kind: 'list'; items: { marker: string; blocks: Block[] }[] }
  | { kind: 'table'; rows: Cell[][] }
  | { kind: 'line' }

type Style = Omit<Run, 'text'>
type Node = ReturnType<typeof parseDocument>['children'][number]
type Element = Extract<Node, { attribs: object }>

const isElement = (node: Node): node is Element => 'attribs' in node

const names = (text: string) => new Set(text.split(' '))

/** Left out with everything inside. */
export const DROPPED = names(
  'script style head title iframe object embed svg noscript noembed template textarea select video audio'
)

const BLOCKS = names(
  'html body p div section article header footer aside main nav figure figcaption details summary address ' +
    'center fieldset legend form dl dt dd caption'
)

// Maps, and not objects: a tag may be called "constructor".
const STYLES = new Map<string, Style>([
  ['strong', { bold: true }],
  ['b', { bold: true }],
  ['em', { italic: true }],
  ['i', { italic: true }],
  ['cite', { italic: true }],
  ['u', { underline: true }],
  ['ins', { underline: true }],
  ['s', { strike: true }],
  ['del', { strike: true }],
  ['strike', { strike: true }],
  ['code', { code: true }],
  ['kbd', { code: true }],
  ['samp', { code: true }],
  ['sup', { small: true }],
  ['sub', { small: true }]
])

// Nobody writes text this deep. Past it only the text is kept, so no message can exhaust the phone.
const MAX_DEPTH = 40
// Lists and quotes one inside the other, each narrower than the last.
const MAX_NESTING = 8

// Browsers ignore line breaks and the like inside an address.
const IGNORED = /[\u0000-\u001f\u007f]+/g

/** safeLink is an address the app may open, or undefined. */
export function safeLink(address: string | undefined): string | undefined {
  const link = address?.replace(IGNORED, '').trim().replace(/ /g, '%20')
  if (!link) return undefined
  if (/^(https?:\/\/|mailto:|tel:)./i.test(link)) return link
  // Two slashes would leave the server.
  if (/^\/(?![/\\])/.test(link)) return link
  return /^www\../i.test(link) ? `https://${link}` : undefined
}

const pictureAddress = (address: string | undefined) => {
  const link = safeLink(address)
  return link && /^(https?:|\/)/i.test(link) ? link : undefined
}

const points = (size: string | undefined) => {
  const value = /^\s*(\d+(?:\.\d+)?)(px)?\s*$/i.exec(size ?? '')?.[1]
  return value ? Number(value) : undefined
}

function readPicture({ attribs }: Element): Picture | null {
  const address = pictureAddress(attribs.src)
  const width =
    points(attribs.width) ?? points(/(?:^|;)\s*width:([^;]+)/i.exec(attribs.style ?? '')?.[1])
  const height = points(attribs.height)
  // One point wide, it only tells the sender that the message was read.
  if (!address || (width !== undefined && width < 3)) return null
  return { address, label: attribs.alt?.trim() ?? '', width, height }
}

/** plainText is the text under some nodes, however deep. */
function plainText(nodes: Node[]) {
  let text = ''
  const pending = [...nodes].reverse()
  while (pending.length) {
    const node = pending.pop()!
    if (node.type === ElementType.Text) text += node.data
    else if (isElement(node) && node.name === 'br') text += '\n'
    else if ('children' in node && !(isElement(node) && DROPPED.has(node.name))) {
      for (let at = node.children.length - 1; at >= 0; at--) pending.push(node.children[at]!)
    }
  }
  return text
}

/** languageOf is what a piece of code was written in, when who wrote it says so. */
const languageOf = ({ children }: Element) =>
  children
    .filter(isElement)
    .map(({ attribs }) => /(?:^|\s)language-([\w+#.-]+)/.exec(attribs.class ?? '')?.[1])
    .find(Boolean)

/** readHtml splits an HTML into blocks to be drawn one under the other. */
export function readHtml(html: string): Block[] {
  // What was typed without any formatting keeps its lines, which HTML would join.
  const source = /<[a-z!/]/i.test(html) ? html : html.replace(/\r\n?|\n/g, '<br>')
  return readBlocks(parseDocument(source).children, {}, 0, 0)
}

function readBlocks(nodes: Node[], outer: Style, depth: number, nesting: number): Block[] {
  const blocks: Block[] = []
  let runs: Run[] = []

  const endText = (kind: 'text' | 'heading' = 'text') => {
    const line = trimRuns(runs)
    if (line.length) blocks.push({ kind, runs: line })
    runs = []
  }

  const write = (data: string, style: Style) => {
    const last = runs.at(-1)?.text
    let text = data.replace(/[ \t\r\n\f]+/g, ' ')
    // Two pieces never double the space between them, and a line never starts with one.
    if (last === undefined || /[ \n]$/.test(last)) text = text.replace(/^ /, '')
    if (text) runs.push({ ...style, text })
  }

  const visit = (children: Node[], style: Style, level: number) => {
    for (const node of children) {
      if (node.type === ElementType.Text) write(node.data, style)
      else if (!isElement(node)) continue
      else if (level > MAX_DEPTH) write(plainText([node]), style)
      else readElement(node, style, level + 1)
    }
  }

  const readElement = (node: Element, style: Style, level: number) => {
    const { name, attribs, children } = node
    const deeper = nesting < MAX_NESTING
    if (DROPPED.has(name)) return
    if (name === 'br') {
      runs.push({ text: '\n' })
    } else if (name === 'img') {
      const picture = readPicture(node)
      if (!picture) return
      endText()
      blocks.push({ kind: 'image', picture })
    } else if (name === 'hr') {
      endText()
      blocks.push({ kind: 'line' })
    } else if (name === 'pre') {
      endText()
      const text = plainText(children)
        .replace(/\r\n?/g, '\n')
        .replace(/^\n|(?<!\n)\n+$/g, '')
      if (text) blocks.push({ kind: 'code', text, language: languageOf(node) })
    } else if (/^h[1-6]$/.test(name)) {
      endText()
      visit(children, style, level)
      endText('heading')
    } else if (name === 'blockquote' && deeper) {
      endText()
      const quoted = readBlocks(children, style, level, nesting + 1)
      if (quoted.length) blocks.push({ kind: 'quote', blocks: quoted })
    } else if ((name === 'ul' || name === 'ol') && deeper) {
      endText()
      const items = readItems(node, style, level, nesting + 1)
      if (items.length) blocks.push({ kind: 'list', items })
    } else if (name === 'table' && deeper) {
      endText()
      blocks.push(...readTable(node, style, level, nesting + 1))
    } else if (name === 'a') {
      visit(children, { ...style, ...linkStyle(node) }, level)
    } else if (attribs.class?.split(/\s+/).includes('ld-mention')) {
      visit(children, { ...style, mention: true }, level)
    } else if (BLOCKS.has(name) || name === 'li' || name === 'tr') {
      endText()
      visit(children, style, level)
      endText()
    } else {
      visit(children, { ...style, ...STYLES.get(name) }, level)
    }
  }

  visit(nodes, outer, depth)
  endText()
  return blocks
}

function linkStyle({ attribs }: Element): Style {
  const link = safeLink(attribs.href)
  if (!link) return {}
  return attribs.class?.includes('ld-conversation-reference') ? { link, mention: true } : { link }
}

function readItems(node: Element, style: Style, depth: number, nesting: number) {
  const items: { marker: string; blocks: Block[] }[] = []
  let number = Number.parseInt(node.attribs.start ?? '', 10)
  if (!Number.isFinite(number)) number = 1
  for (const child of node.children) {
    // What is loose between the items belongs to the one before it, such as a list inside the list.
    const loose = !isElement(child) || child.name !== 'li'
    const blocks = readBlocks(loose ? [child] : child.children, style, depth, nesting)
    if (loose) {
      if (blocks.length && items.length) items.at(-1)!.blocks.push(...blocks)
      else if (blocks.length) items.push({ marker: '', blocks })
    } else {
      items.push({ marker: node.name === 'ol' ? `${number++}.` : '•', blocks })
    }
  }
  return items
}

function readTable(node: Element, style: Style, depth: number, nesting: number): Block[] {
  const rows: Cell[][] = []
  const other: Block[] = []
  const readRows = (nodes: Node[], level: number) => {
    for (const child of nodes) {
      if (!isElement(child) || level > MAX_DEPTH) continue
      if (/^(thead|tbody|tfoot)$/.test(child.name)) readRows(child.children, level + 1)
      else if (child.name === 'caption')
        other.push(...readBlocks(child.children, style, depth, nesting))
      else if (child.name === 'tr') {
        const cells = child.children.filter(isElement).filter(({ name }) => /^t[dh]$/.test(name))
        const row = cells.map((cell) => ({
          blocks: readBlocks(cell.children, style, depth, nesting),
          header: cell.name === 'th',
          columns: Math.min(Math.max(1, points(cell.attribs.colspan) ?? 1), 20)
        }))
        if (row.some(({ blocks }) => blocks.length)) rows.push(row)
      }
    }
  }
  readRows(node.children, depth)
  // With one cell in each line it only held the text in place.
  if (rows.every((row) => row.length === 1)) {
    return [...other, ...rows.flatMap(([cell]) => cell!.blocks)]
  }
  return [...other, { kind: 'table', rows }]
}

/**
 * trimRuns leaves out the spaces around each line and the break that only ends the text. A break on its own is
 * an empty line.
 */
function trimRuns(runs: Run[]): Run[] {
  const kept = [...runs]
  let breaks = 0
  while (kept.length && !kept.at(-1)!.text.trim() && !kept.at(-1)!.text.includes('\u00a0')) {
    if (kept.pop()!.text === '\n') breaks++
  }
  if (!kept.length) return breaks ? [{ text: ' ' }] : []
  const last = kept.at(-1)!
  kept[kept.length - 1] = { ...last, text: last.text.replace(/ $/, '') }
  // All but the break that ended the text are empty lines.
  if (breaks > 1) kept.push({ text: '\n'.repeat(breaks - 1) })
  return kept.map((run, at) =>
    kept[at + 1]?.text.startsWith('\n') ? { ...run, text: run.text.replace(/ $/, '') } : run
  )
}

// ---------------------------------------------------------------- plain text

const MARKS = new Map([
  ['strong', '*'],
  ['b', '*'],
  ['em', '_'],
  ['i', '_'],
  ['s', '~'],
  ['del', '~'],
  ['strike', '~'],
  ['code', '`']
])
const LINES = names('p div blockquote pre h1 h2 h3 h4 h5 h6 tr')

/**
 * htmlToText is the text of an HTML as WhatsApp shows it: a line per paragraph, *bold*, _italic_ and
 * ~strikethrough~. It is what gets copied (message/messageActions.js in the web).
 */
export function htmlToText(html: string): string {
  return textOf(parseDocument(html).children, 0)
    .replace(/(?<![ \t])[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function textOf(nodes: Node[], depth: number): string {
  let text = ''
  for (const node of nodes) {
    if (node.type === ElementType.Text) text += node.data.replace(/\u00a0/g, ' ')
    else if (!isElement(node) || DROPPED.has(node.name)) continue
    else if (node.name === 'br') text += '\n'
    else if (depth > MAX_DEPTH) text += plainText([node])
    else {
      const inner = textOf(node.children, depth + 1)
      const core = inner.trim()
      const mark = MARKS.get(node.name)
      if (mark && core) {
        // Close to the text, or WhatsApp would not read the mark.
        const start = inner.indexOf(core)
        text += `${inner.slice(0, start)}${mark}${core}${mark}${inner.slice(start + core.length)}`
      } else if (node.name === 'li') text += `\n• ${core}\n`
      else text += LINES.has(node.name) ? `\n${inner}\n` : inner
    }
  }
  return text
}
