import { differenceInCalendarMonths } from 'date-fns'

import type { SharedFile, SharedMedia } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { formatDay } from '@/lib/dates'
import { isAudio, isPicture, isVideo } from '../conversa/attachments'

// What "Mídia, links e docs" lists, as WhatsApp does: photos and videos, every other file as a document, and links,
// the newest first and by month.

/** Neither stickers nor recordings are listed. */
const isListed = ({ attachment }: SharedFile) =>
  !isAudio(attachment) && !attachment.content_type.toLowerCase().startsWith('image/webp')

export const isMedia = ({ attachment }: SharedFile) => isPicture(attachment) || isVideo(attachment)

export function splitShared({ files, links }: SharedMedia) {
  const listed = files.filter(isListed)
  return {
    listed,
    media: listed.filter(isMedia),
    documents: listed.filter((file) => !isMedia(file)),
    links,
    total: listed.length + links.length
  }
}

/** monthName is "Este mês", "Mês passado", and then "Outubro de 2026". */
export function monthName(date: string, now = new Date()) {
  const months = differenceInCalendarMonths(now, new Date(date))
  if (months === 0) return t('conversation.sidebar.thisMonth')
  if (months === 1) return t('conversation.sidebar.lastMonth')
  const name = formatDay(date, "LLLL 'de' yyyy")
  return name.charAt(0).toUpperCase() + name.slice(1)
}

export interface Month<T> {
  title: string
  data: T[]
}

/** byMonth groups what comes with the newest first, keeping the order. */
export function byMonth<T extends { created_at: string }>(items: T[], now = new Date()) {
  const months: Month<T>[] = []
  for (const item of items) {
    const title = monthName(item.created_at, now)
    if (months.at(-1)?.title === title) months.at(-1)!.data.push(item)
    else months.push({ title, data: [item] })
  }
  return months
}

/** inRows splits a list in rows of the same size, for a grid. */
export const inRows = <T>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, row) =>
    items.slice(row * size, (row + 1) * size)
  )

/** siteOf is where a link goes, without "www.": "exemplo.com". */
export function siteOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '')
  } catch {
    return url
  }
}
