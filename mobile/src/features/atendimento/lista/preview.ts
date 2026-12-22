import { DomUtils, parseDocument } from 'htmlparser2'

import type { ConversationListItem, Draft } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { fullName } from '@/lib/text'
import { foldText } from '@/shared/viajud'

// What fits in the line of a row is far less than this.
const LONGEST = 200

/** oneLine puts a text in the single line of a row, where a line break would end it. */
export const oneLine = (text: string | null | undefined) =>
  (text ?? '').slice(0, LONGEST).replace(/\s+/g, ' ').trim()

/**
 * draftTexts gives, by conversation, what the person began to write there. Of an answer and a note, it is the
 * kind used last, or the answer.
 */
export function draftTexts(
  drafts: Draft[] | undefined,
  last: Record<string, Draft['type']>
): Map<string, string> {
  const texts = new Map<string, string>()
  for (const draft of drafts ?? []) {
    const { conversation_uuid: uuid, type } = draft
    if (!texts.has(uuid) || type === (last[uuid] ?? 'reply')) texts.set(uuid, draftText(draft))
  }
  return texts
}

/** Where a line ends, a space keeps two words apart. */
const LINE_END = /<(\/(p|div|li|blockquote|h\d|tr)|br)\b/gi

function draftText({ content, meta }: Draft): string {
  const text = oneLine(DomUtils.textContent(parseDocument(content.replace(LINE_END, ' $&'))))
  if (text) return text
  const file = meta?.attachments?.[0]
  if (file) return fileText(file.content_type)
  return /<img\b/i.test(content) ? t('globals.terms.image') : ''
}

const fileText = (type: string) =>
  type.startsWith('image/')
    ? t('globals.terms.image')
    : type.startsWith('video/')
      ? t('globals.terms.video')
      : type.startsWith('audio/')
        ? t('globals.terms.audio')
        : t('globals.terms.file')

/** matchesSearch looks for a term in what the list knows about a conversation. */
export function matchesSearch(row: ConversationListItem, term: string): boolean {
  const query = foldText(term.trim())
  return [
    fullName(row.contact),
    row.contact.email,
    row.subject,
    row.last_message,
    row.reference_number
  ].some((field) => foldText(field).includes(query))
}
