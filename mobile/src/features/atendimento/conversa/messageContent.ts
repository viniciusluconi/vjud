import { DomUtils, parseDocument } from 'htmlparser2'

import type { Message } from '@/api/types/atendimento'

// What the text of a message is made of, before it is drawn.

/** hasText: a file may go without a caption, and then the editor sends an empty paragraph. */
export function hasText({ content, content_type: type, meta }: Message) {
  if (meta.wa_unsupported) return false
  if (type === 'text' || meta.is_csat) return content.trim() !== ''
  return /<img\b/i.test(content) || content.replace(/<[^>]*>|&nbsp;/g, '').trim() !== ''
}

const EMPTY_END = /(?:<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>|<br\s*\/?>|\s)+$/i
const CLOSING_TAGS = /(?:\s*<\/[a-z][a-z0-9]*>)*$/i

/**
 * withTail puts something right after the last word of an HTML. Null when it ends in something else, such as a
 * picture or a table.
 */
export function withTail(html: string, tail: string) {
  const text = html.replace(EMPTY_END, '')
  const closing = CLOSING_TAGS.exec(text)![0]
  const words = text.slice(0, text.length - closing.length)
  if (!words || words.endsWith('>') || /<\/table>/i.test(closing)) return null
  return `${words}${tail}${closing}`
}

// ---------------------------------------------------------------- the e-mail an e-mail answers

const MARKERS = [
  '<blockquote',
  'id="divRplyFwdMsg"',
  'id="appendonsend"',
  'id="OLK_SRC_BODY_SECTION"',
  'class="OutlookMessageHeader"',
  'class="yahoo_quoted"',
  'gmail_quote_container'
]

export const quotesEmail = (html: string) => MARKERS.some((marker) => html.includes(marker))

const QUOTE_IDS = ['divRplyFwdMsg', 'appendonsend', 'OLK_SRC_BODY_SECTION']
const QUOTE_CLASSES = ['yahoo_quoted', 'gmail_quote_container', 'protonmail_quote']

/** withoutQuotedEmail takes out the e-mail being answered, as each mail program marks it. */
export function withoutQuotedEmail(html: string) {
  const document = parseDocument(html)
  const elements = DomUtils.getElementsByTagName('*', document, true)
  for (const element of elements) {
    const { id = '', class: classes = '' } = element.attribs
    // Outlook only marks where the answered e-mail begins: everything after it is part of it.
    if (QUOTE_IDS.includes(id) || classes.includes('OutlookMessageHeader')) {
      let next = element.next
      while (next) {
        const after = next.next
        DomUtils.removeElement(next)
        next = after
      }
      DomUtils.removeElement(element)
    } else if (
      element.name === 'blockquote' ||
      QUOTE_CLASSES.some((name) => classes.includes(name))
    ) {
      DomUtils.removeElement(element)
    }
  }
  return DomUtils.getInnerHTML(document)
}
