// The office's calendar: Brasília time with no daylight saving, whatever the device's time zone is.
// A deadline is due on the office's day, not on the day of a phone that is travelling.
const OFFICE_TIME_ZONE = 'Etc/GMT+3'
const DAY_MS = 86_400_000

const officeFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: OFFICE_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})

/** officeClock gives the office's day ("2026-12-22") and time ("14:30") of an instant. */
export function officeClock(date = new Date()) {
  const parts = Object.fromEntries(
    officeFormat.formatToParts(date).map((part) => [part.type, part.value])
  )
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }
}

/** parseInstant reads an ISO instant. Without an offset it is UTC. Null when it is not an instant. */
export function parseInstant(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(value)) return null
  let iso = value.replace(' ', 'T')
  if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(iso)) iso += 'Z'
  const date = new Date(iso)
  return Number.isFinite(date.getTime()) ? date : null
}

/** courtDay takes the "dd/mm/yyyy" out of a text from a court. */
export const courtDay = (text) => (String(text || '').match(/\d{2}\/\d{2}\/\d{4}/) || [''])[0]

/** parseCourtDate gives the UTC midnight, in milliseconds, of a court's "dd/mm/yyyy". */
export function parseCourtDate(text) {
  const match = /(\d{2})\/(\d{2})\/(\d{4})/.exec(text || '')
  return match ? Date.UTC(+match[3], +match[2] - 1, +match[1]) : null
}

/** daysUntil counts the days from the office's today to a day; negative when it has passed. */
export function daysUntil(dayMs, now = new Date()) {
  if (dayMs === null || dayMs === undefined) return null
  return Math.round((dayMs - Date.parse(`${officeClock(now).day}T00:00:00Z`)) / DAY_MS)
}

/** isoDayToBR turns "2026-12-22", or an instant, into "22/12/2026". */
export function isoDayToBR(value) {
  const instant = parseInstant(value)
  const day = instant ? officeClock(instant).day : value
  return day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day.split('-').reverse().join('/') : day || ''
}

/**
 * describeWhen says how to write a past instant: today only by its time, and other days with the
 * date. Returns the i18n key and its parameters, or null when the value is not an instant.
 */
export function describeWhen(value, now = new Date()) {
  const instant = parseInstant(value)
  if (!instant) return null
  const { day, time } = officeClock(instant)
  const today = officeClock(now).day
  if (day === today) return { key: 'viajud.when.today', params: { time } }
  const [year, month, date] = day.split('-')
  const short = `${date}/${month}${year === today.slice(0, 4) ? '' : `/${year}`}`
  return { key: 'viajud.when.date', params: { date: short, time } }
}

/** describeUpcoming is describeWhen for an instant still to come. */
export function describeUpcoming(value, now = new Date()) {
  const instant = parseInstant(value)
  if (!instant) return null
  const { day, time } = officeClock(instant)
  if (day === officeClock(now).day) return { key: 'viajud.when.at', params: { time } }
  if (day === officeClock(new Date(now.getTime() + DAY_MS)).day) {
    return { key: 'viajud.when.tomorrow', params: { time } }
  }
  return describeWhen(value, now)
}

// The earliest or latest instants of a list, ignoring what is not one.
export const sortInstants = (values) =>
  values.filter((value) => parseInstant(value)).sort((a, b) => parseInstant(a) - parseInstant(b))
