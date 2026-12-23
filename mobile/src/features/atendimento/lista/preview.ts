import { DomUtils, parseDocument } from 'htmlparser2'

import type { Draft } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { oneLine } from '@/lib/text'

// What fits in the line of a row is far less than this.
const LONGEST = 200

/** rowText is a text for the single line of a row, where a line break would end it. */
export const rowText = (text: string | null | undefined) => oneLine(text?.slice(0, LONGEST))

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
  const text = rowText(DomUtils.textContent(parseDocument(content.replace(LINE_END, ' $&'))))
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
