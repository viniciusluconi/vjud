// What the contact panel's "Media, links and docs" lists, as WhatsApp does: pictures and videos
// under Media, every other file under Docs, newest first and grouped by month.
import {
  isAudio,
  isPicture,
  isVideo
} from '@main/features/conversation/message/attachment/attachmentKinds'

const typeOf = (attachment) => (attachment?.content_type || '').toLowerCase()

// WhatsApp lists neither stickers nor voice messages and audio.
export const isListedFile = (file) => {
  const attachment = file?.attachment
  return !!attachment && !isAudio(attachment) && !typeOf(attachment).startsWith('image/webp')
}

export const isMediaFile = (file) => isPicture(file.attachment) || isVideo(file.attachment)

export function splitSharedFiles (files = []) {
  const media = []
  const docs = []
  for (const file of files) {
    if (!isListedFile(file)) continue
    if (isMediaFile(file)) media.push(file)
    else docs.push(file)
  }
  return { media, docs }
}

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1)

// "Este mês", "Mês passado", then the month and year: "Outubro de 2026".
export function monthLabel (date, { now = new Date(), locale, thisMonth = 'This month', lastMonth = 'Last month' } = {}) {
  const monthsAgo = (now.getFullYear() - date.getFullYear()) * 12 + now.getMonth() - date.getMonth()
  if (monthsAgo === 0) return thisMonth
  if (monthsAgo === 1) return lastMonth
  return capitalize(new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(date))
}

// Groups items that arrive newest first by the month they were sent in, keeping their order.
export function groupByMonth (items = [], labels = {}) {
  const groups = []
  const byMonth = new Map()
  for (const item of items) {
    const date = new Date(item.created_at)
    if (Number.isNaN(date.getTime())) continue
    const key = `${date.getFullYear()}-${date.getMonth()}`
    let group = byMonth.get(key)
    if (!group) {
      group = { key, label: monthLabel(date, labels), items: [] }
      byMonth.set(key, group)
      groups.push(group)
    }
    group.items.push(item)
  }
  return groups
}

// The site a link points to, without "www.": "example.com".
export function linkHost (url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '')
  } catch {
    return url
  }
}

// "03/12/2026", as WhatsApp dates a shared file.
export const shortDate = (value, locale) =>
  new Date(value).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' })
