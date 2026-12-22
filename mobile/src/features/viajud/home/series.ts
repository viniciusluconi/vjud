import type { ViajudHome } from '@/api/types/viajud'
import { t } from '@/i18n'

export type Day = ViajudHome['cumpridas']['serie'][number]

/** What the chart counts in each day, from the bottom of its bar to the top. */
export const SERIES = [
  { field: 'peticoes', name: t('viajud.home.chart.petitions'), color: 'primary' },
  { field: 'renuncias', name: t('viajud.home.chart.waivers'), color: 'success' }
] as const
