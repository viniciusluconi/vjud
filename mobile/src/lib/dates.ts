import {
  differenceInCalendarDays,
  differenceInDays,
  differenceInHours,
  differenceInMinutes,
  differenceInMonths,
  differenceInYears,
  format,
  isSameDay
} from 'date-fns'
import { ptBR } from 'date-fns/locale'

import { t } from '@/i18n'

// Conversations, contacts and notifications use the phone's own clock. Viajud uses the office's: its dates are
// in src/shared/viajud.ts.

type DateLike = string | number | Date

const toDate = (value: DateLike) => (value instanceof Date ? value : new Date(value))

/** clockTime is "14:05". */
export const clockTime = (value: DateLike) => format(toDate(value), 'HH:mm')

/** shortDay is "02/12/2026". */
export const shortDay = (value: DateLike) => format(toDate(value), 'dd/MM/yyyy')

/** longDay is "2 de dezembro de 2026". */
export const longDay = (value: DateLike) => format(toDate(value), 'PPP', { locale: ptBR })

/** fullMoment is "2 dez 2026, 14:05". */
export const fullMoment = (value: DateLike) =>
  format(toDate(value), 'd MMM yyyy, HH:mm', { locale: ptBR })

/** formatDay writes a date in a pattern of date-fns, in Portuguese. */
export const formatDay = (value: DateLike, pattern: string) =>
  format(toDate(value), pattern, { locale: ptBR })

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** nearDay names a day of the last week. Nothing for the others. */
function nearDay(date: Date, now: Date) {
  const days = differenceInCalendarDays(now, date)
  if (days === 0) return t('globals.terms.today')
  if (days === 1) return t('globals.terms.yesterday')
  return days > 1 && days < 7 ? format(date, 'EEEE', { locale: ptBR }) : ''
}

/**
 * dayName is how WhatsApp names a day in a conversation: "Hoje", "Ontem", "Quarta-feira", "ter., 15 de dez." or
 * "sex., 5 de dez. de 2025".
 */
export function dayName(value: DateLike, now = new Date()) {
  const date = toDate(value)
  const near = nearDay(date, now)
  if (near) return capitalize(near)
  // The library shortens the weekdays in another way.
  const weekday = format(date, 'EEEE', { locale: ptBR }).slice(0, 3)
  const year = date.getFullYear() === now.getFullYear() ? '' : " 'de' yyyy"
  return `${weekday}., ${format(date, `d 'de' MMM'.'${year}`, { locale: ptBR })}`
}

/** listTime is the time of a row in a list: "14:05", "Ontem", "quarta-feira" or "02/12/2026". */
export function listTime(value: DateLike, now = new Date()) {
  const date = toDate(value)
  return isSameDay(date, now) ? clockTime(date) : nearDay(date, now) || shortDay(date)
}

/** relativeTime is the web's short time: "agora", "5min", "3h", "2d", "4 meses". */
export function relativeTime(value: DateLike, now = new Date()) {
  const date = toDate(value)
  const minutes = differenceInMinutes(now, date)
  if (minutes < 1) return t('globals.relativeTime.now')
  if (minutes < 60) return t('globals.relativeTime.minutes', { n: minutes })
  const hours = differenceInHours(now, date)
  if (hours < 24) return t('globals.relativeTime.hours', { n: hours })
  const days = differenceInDays(now, date)
  if (days < 31) return t('globals.relativeTime.days', { n: days })
  const months = differenceInMonths(now, date)
  if (months < 12) return t('globals.relativeTime.months', { n: Math.max(1, months) }, months || 1)
  const years = differenceInYears(now, date)
  return t('globals.relativeTime.years', { n: years }, years)
}
