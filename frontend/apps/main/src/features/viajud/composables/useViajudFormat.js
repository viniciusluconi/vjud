import { useI18n } from 'vue-i18n'
import { describeUpcoming, describeWhen, isoDayToBR } from '../lib/dates'

/** useViajudFormat writes instants, money and numbers in the app's language. Money is always in reais. */
export function useViajudFormat() {
  const { t, locale } = useI18n()

  const write = (description, fallback) =>
    description ? t(description.key, description.params) : fallback || ''

  const number = (value, decimals = 2) =>
    value === null || value === undefined
      ? '—'
      : Number(value).toLocaleString(locale.value, {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals
        })

  return {
    /** "hoje às 14:30", "03/12 às 09:00" */
    when: (value) => write(describeWhen(value), value),
    /** "às 14:30", "amanhã às 06:00" */
    upcoming: (value) => write(describeUpcoming(value), ''),
    day: isoDayToBR,
    number,
    count: (value) => Number(value || 0).toLocaleString(locale.value),
    money: (value, currency = 'BRL') =>
      value === null || value === undefined
        ? '—'
        : Number(value).toLocaleString(locale.value, { style: 'currency', currency })
  }
}
