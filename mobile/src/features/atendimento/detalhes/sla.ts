import { differenceInMinutes } from 'date-fns'

import { t } from '@/i18n'
import { relativeTime } from '@/lib/dates'

export interface Sla {
  /** `left` while there is time, `late` when it passed or was done after it, and `met` when done in time. */
  state: 'left' | 'late' | 'met'
  /** How much is left, or how late it is. */
  time: string
}

const HOUR = 60
// From two days on it is told in days, as the other times of the app.
const LONG = 48 * HOUR

/** slaOf measures an answer against its deadline. */
export function slaOf(due: string, done: string | null, now = new Date()): Sla {
  const deadline = new Date(due)
  const moment = done ? new Date(done) : now
  const minutes = differenceInMinutes(deadline, moment)
  const amount = Math.abs(minutes)
  const [from, to] = minutes < 0 ? [deadline, moment] : [moment, deadline]
  return {
    state: minutes < 0 ? 'late' : done ? 'met' : 'left',
    time:
      amount < HOUR
        ? t('globals.relativeTime.minutes', { n: amount })
        : amount < LONG
          ? t('globals.relativeTime.hours', { n: Math.floor(amount / HOUR) })
          : relativeTime(from, to)
  }
}
