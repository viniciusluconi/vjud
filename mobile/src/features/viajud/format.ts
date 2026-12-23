import { tAny } from '@/i18n'
import { describeUpcoming, describeWhen, type RuleText } from '@/shared/viajud'

const write = (text: RuleText | null, fallback: string) =>
  text ? tAny(text.key, text.params) : fallback

const grouped = new Intl.NumberFormat('pt-BR')
const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

// `today` comes from `useToday`, or a text drawn yesterday would still say "hoje".

/** "hoje às 14:30", "03/12 às 09:00" */
export const when = (value: string | null | undefined, today: Date) =>
  write(describeWhen(value, today), value ?? '')

/** "às 14:30", "amanhã às 06:00" */
export const upcoming = (value: string | null | undefined, today: Date) =>
  write(describeUpcoming(value, today), '')

const monthNames = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })
const MONTHS = Array.from({ length: 12 }, (_, month) =>
  monthNames.format(Date.UTC(2026, month)).replace('.', '')
)

/** The month of a day such as "2026-12-22": "dez". */
export const shortMonth = (day: string) => MONTHS[Number(day.slice(5, 7)) - 1] ?? ''

export const count = (value: number | null | undefined) => grouped.format(value ?? 0)

export const number = (value: number | null | undefined, decimals = 2) =>
  value === null || value === undefined
    ? '–'
    : value.toLocaleString('pt-BR', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
      })

/** Money is always in reais. */
export const money = (value: number | null | undefined) =>
  value === null || value === undefined ? '–' : reais.format(value)
