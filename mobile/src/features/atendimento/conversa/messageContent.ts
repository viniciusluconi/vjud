import { DomUtils, parseDocument } from 'htmlparser2'

import type { Message } from '@/api/types/atendimento'

// What the text of a message is made of, before it is drawn.

/** isNotice tells whether the content is the app's own words about something WhatsApp sent that is not here. */
export const isNotice = ({ meta }: Message) =>
  Boolean(meta.wa_unsupported || meta.wa_media_missing?.notice)

/** hasText: a file may go without a caption, and then the editor sends an empty paragraph. */
export function hasText(message: Message) {
  const { content, content_type: type, meta } = message
  if (isNotice(message)) return false
  if (type === 'text' || meta.is_csat) return content.trim() !== ''
  return /<img\b/i.test(content) || content.replace(/<[^>]*>|&nbsp;/g, '').trim() !== ''
}

// One picture, whatever it is made of: a flag has two letters, and a family has several people joined.
const PERSON = String.raw`\p{Extended_Pictographic}(?:\ufe0f|\p{Emoji_Modifier})?`
const EMOJI = String.raw`(?:\p{Regional_Indicator}{2}|[0-9#*]\ufe0f?\u20e3|${PERSON}(?:\u200d${PERSON})*[\u{e0020}-\u{e007f}]*)`
const FEW_EMOJI = new RegExp(`^(?:${EMOJI}\\s*){1,3}$`, 'u')
const ONE_EMOJI = new RegExp(EMOJI, 'gu')
const EMOJI_SIZES = [50, 42, 34]

/** emojiSize is how large a message with nothing but up to three emoji is written, or 0 for any other. */
export function emojiSize(text: string) {
  const all = text.trim()
  if (all.length > 60 || !FEW_EMOJI.test(all)) return 0
  return EMOJI_SIZES[all.match(ONE_EMOJI)!.length - 1]!
}

const EMPTY_END = /(?:<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>|<br\s*\/?>|\s)+$/i
const CLOSING_TAGS = /(?:\s*<\/[a-z][a-z0-9]*>)*$/i

/** The end of a link or of any text with a line under or through it, which would go on under what comes after. */
const LINED_END =
  /^(?:<\/(?:a|u|ins|s|del|strike|strong|b|em|i|span|code)>)*<\/(?:a|u|ins|s|del|strike)>/i

/**
 * withTail puts something right after the last word of an HTML. Null when it ends in something else, such as a
 * picture or a table.
 */
export function withTail(html: string, tail: string) {
  const text = html.replace(EMPTY_END, '')
  const closing = CLOSING_TAGS.exec(text)![0]
  const words = text.slice(0, text.length - closing.length)
  if (!words || words.endsWith('>') || /<\/table>/i.test(closing)) return null
  const [lined = ''] = LINED_END.exec(closing) ?? []
  return `${words}${lined}${tail}${closing.slice(lined.length)}`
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
