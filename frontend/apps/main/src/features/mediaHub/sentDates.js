// How WhatsApp Web's "Media" dates and groups what was shared: today without a heading, then
// yesterday, the week before and each month, with the dates each group covers.
const DAY_MS = 86400000
const WEEK_DAYS = 7

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
const daysAgo = (date, now) => Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS)
const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)

const FULL_DATE = { day: 'numeric', month: 'long', year: 'numeric' }

// The engine of the phone's app does not write a range by itself.
const rangeText = (format, from, to) =>
  format.formatRange ? format.formatRange(from, to) : `${format.format(from)} – ${format.format(to)}`

function periodOf (date, now) {
  const days = daysAgo(date, now)
  if (days <= 0) return { key: 'today' }
  if (days === 1) return { key: 'yesterday', from: date }
  if (days <= WEEK_DAYS) return { key: 'week', from: addDays(now, -WEEK_DAYS), to: addDays(now, -2) }
  return {
    key: `${date.getFullYear()}-${date.getMonth()}`,
    from: new Date(date.getFullYear(), date.getMonth(), 1),
    to: new Date(date.getFullYear(), date.getMonth() + 1, 0),
    month: true
  }
}

/**
 * Groups items that arrive in date order, keeping that order.
 * @param {Array<{ created_at: string }>} items
 * @param {{ now?: Date, locale?: string, yesterday: string, lastWeek: string }} labels
 * @returns {Array<{ key: string, title: string, range: string, items: Array<object> }>}
 */
export function groupByPeriod (items, { now = new Date(), locale, yesterday, lastWeek }) {
  const format = new Intl.DateTimeFormat(locale, FULL_DATE)
  const month = new Intl.DateTimeFormat(locale, { month: 'long' })
  const groups = new Map()
  for (const item of items) {
    const date = new Date(item.created_at)
    if (Number.isNaN(date.getTime())) continue
    const period = periodOf(date, now)
    let group = groups.get(period.key)
    if (!group) {
      const titles = { today: '', yesterday, week: lastWeek }
      group = {
        key: period.key,
        title: period.month ? month.format(period.from) : titles[period.key],
        range: !period.from ? '' : period.to ? rangeText(format, period.from, period.to) : format.format(period.from),
        items: []
      }
      groups.set(period.key, group)
    }
    group.items.push(item)
  }
  return [...groups.values()]
}

/**
 * The day and time of a message, to join as "Hoje às 15:05" or "22/12/2026 às 13:19".
 * @param {{ now?: Date, locale?: string, today: string, yesterday: string }} labels
 */
export function sentAt (value, { now = new Date(), locale, today, yesterday }) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const days = daysAgo(date, now)
  let day = date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' })
  if (days <= 0) day = today
  else if (days === 1) day = yesterday
  return { date: day, time: date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) }
}
