import type { Token } from './text'

// What the buttons and the lists of the composer do to the text of the field.

export interface Selection {
  start: number
  end: number
}

export interface Edit {
  text: string
  selection: Selection
}

const at = (position: number): Selection => ({ start: position, end: position })

/** insert puts a piece in the place of what is selected, and the cursor after it. */
export const insert = (text: string, { start, end }: Selection, piece: string): Edit => ({
  text: text.slice(0, start) + piece + text.slice(end),
  selection: at(start + piece.length)
})

export type Mark = '*' | '_' | '~'

/** toggleMark puts a mark around what is selected, or takes it out. */
export function toggleMark(text: string, { start, end }: Selection, mark: Mark): Edit {
  const before = text.slice(0, start)
  const selected = text.slice(start, end)
  const after = text.slice(end)
  if (before.endsWith(mark) && after.startsWith(mark)) {
    return {
      text: before.slice(0, -1) + selected + after.slice(1),
      selection: { start: start - 1, end: end - 1 }
    }
  }
  if (!selected.trim()) {
    return { text: `${before}${mark}${mark}${text.slice(start)}`, selection: at(start + 1) }
  }
  const core = selected.trim()
  const marked =
    core.length > 2 && core.startsWith(mark) && core.endsWith(mark)
      ? selected.replace(core, () => core.slice(1, -1))
      : // A mark only holds within its line, and close to the text.
        selected.replace(/[^\s](?:.*[^\s])?/g, (line) => `${mark}${line}${mark}`)
  return { text: before + marked + after, selection: { start, end: start + marked.length } }
}

const ITEM = /^(?:[-•*]|\d{1,3}[.)])\s+/

/** toggleList turns the lines of the selection into a list, or back into plain lines. */
export function toggleList(text: string, { start, end }: Selection, ordered: boolean): Edit {
  const from = text.lastIndexOf('\n', start - 1) + 1
  const next = text.indexOf('\n', end)
  const to = next < 0 ? text.length : next
  const lines = text.slice(from, to).split('\n')
  const isItem = ordered ? /^\d/ : /^[-•*]/
  const listed = lines.every((line) => ITEM.test(line) && isItem.test(line))
  const list = lines
    .map((line, index) => {
      const plain = line.replace(ITEM, '')
      return listed ? plain : `${ordered ? `${index + 1}.` : '-'} ${plain}`
    })
    .join('\n')
  return { text: text.slice(0, from) + list + text.slice(to), selection: at(from + list.length) }
}

/** What is being written calls for a list: quick replies with "/", people with "@", conversations with "#". */
export interface Trigger extends Selection {
  kind: '/' | '@' | '#'
  query: string
}

// The "@" goes last: a name has spaces, and may take the others for a part of it.
const TRIGGERS = [/(?:^|\s)(\/)(\S*)$/, /(?:^|\s)(#)(\w*)$/, /(?:^|\s)(@)([^\n@]{0,40})$/]

/** findTrigger reads what comes right before the cursor. People and conversations are only for notes. */
export function findTrigger(
  text: string,
  { start, end }: Selection,
  { note, tokens }: { note: boolean; tokens: Token[] }
): Trigger | null {
  if (start !== end) return null
  for (const pattern of note ? TRIGGERS : TRIGGERS.slice(0, 1)) {
    const match = pattern.exec(text.slice(0, end))
    if (!match) continue
    const [, kind, query] = match as unknown as [string, Trigger['kind'], string]
    const from = end - query.length - 1
    // Somebody already named is not being looked for.
    if (tokens.some((token) => text.startsWith(token.text, from))) return null
    return { kind, query, start: from, end }
  }
  return null
}
