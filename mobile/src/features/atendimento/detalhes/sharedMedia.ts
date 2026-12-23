import type { SharedMedia } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { groupByMonth, isListedFile } from '@/shared/atendimento'
import { isMedia } from '../conversa/attachments'

// What "Mídia, links e docs" lists, as WhatsApp does: photos and videos, every other file as a document, and links,
// the newest first and by month.

export function splitShared({ files, links }: SharedMedia) {
  const listed = files.filter(isListedFile)
  return {
    listed,
    media: listed.filter(({ attachment }) => isMedia(attachment)),
    documents: listed.filter(({ attachment }) => !isMedia(attachment)),
    links,
    total: listed.length + links.length
  }
}

export interface Month<T> {
  title: string
  data: T[]
}

/** byMonth groups what comes with the newest first: "Este mês", "Mês passado" and then "Outubro de 2026". */
export const byMonth = <T extends { created_at: string }>(items: T[], now?: Date): Month<T>[] =>
  groupByMonth(items, {
    now,
    locale: 'pt-BR',
    thisMonth: t('conversation.sidebar.thisMonth'),
    lastMonth: t('conversation.sidebar.lastMonth')
  }).map(({ label, items: data }) => ({ title: label, data }))

/** inRows splits a list in rows of the same size, for a grid. */
export const inRows = <T>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, row) =>
    items.slice(row * size, (row + 1) * size)
  )
