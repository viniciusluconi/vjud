import { Keyboard } from 'react-native'

import type { ViajudCase } from '@/api/types/viajud'
import { t } from '@/i18n'
import {
  countNotices,
  inSituation,
  isEproc,
  ORDERS,
  SITUATIONS,
  type CasesOrder
} from '@/shared/viajud'
import { showMenu } from '@/ui/menus'
import { orderBy, toggleSituation, useDesk, type Desk } from './desk'

const directionOf = (order: CasesOrder, direction: Desk['direction']) =>
  order === 'prazo'
    ? t(direction === 'asc' ? 'viajud.sort.soonest' : 'viajud.sort.latest')
    : t(direction === 'asc' ? 'viajud.sort.az' : 'viajud.sort.za')

/**
 * openOptions opens the order of the list of a court and the situations it shows, with how many notices each has. The
 * order in use, chosen again, turns around.
 */
export function openOptions(system: string, items: ViajudCase[]) {
  Keyboard.dismiss()
  const { order, direction, situations } = useDesk.getState()
  const software = isEproc(system) ? 'eproc' : 'projudi'
  void showMenu({
    title: t('globals.messages.sortBy'),
    items: [
      ...ORDERS.map((value) => ({
        label: t(`viajud.order.${value}`),
        hint: value === order ? directionOf(value, direction) : undefined,
        checked: value === order,
        onPress: () => orderBy(value)
      })),
      { heading: t('viajud.notices.situation') },
      ...SITUATIONS.map((situation) => {
        const count = countNotices(
          items.filter((item) => inSituation(item, [situation])),
          [situation]
        )
        return {
          label: t(`viajud.situation.${software}.${situation}`),
          hint: t('viajud.count.notices', { count }, count),
          checked: situations.includes(situation),
          onPress: () => toggleSituation(situation)
        }
      })
    ]
  })
}
