import { Keyboard, ScrollView, View } from 'react-native'

import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { ORDERS, SITUATIONS, type CasesOrder, type Situation } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { CheckLine } from '@/ui/controls'
import { MenuRow } from '@/ui/menus'
import { present, type OverlayProps } from '@/ui/overlay'
import { SectionLabel } from '@/ui/rows'
import { Sheet } from '@/ui/Sheet'
import { orderBy, toggleSituation, useDesk, type Desk } from './desk'

interface Options {
  software: 'projudi' | 'eproc'
  /** How many notices each situation has in the whole list. */
  counts: Record<Situation, number>
}

/** openOptions opens the order of the list and the situations it shows. Each touch already changes the list. */
export function openOptions(options: Options) {
  Keyboard.dismiss()
  void present((overlay) => <OptionsSheet {...overlay} {...options} />)
}

const directionHint = (order: CasesOrder, direction: Desk['direction']) =>
  order === 'prazo'
    ? t(direction === 'asc' ? 'viajud.sort.soonest' : 'viajud.sort.latest')
    : t(direction === 'asc' ? 'viajud.sort.az' : 'viajud.sort.za')

function OptionsSheet({
  visible,
  close,
  onClosed,
  software,
  counts
}: OverlayProps<void> & Options) {
  const styles = useStyles()
  const { order, direction, situations } = useDesk()
  const arrow: IconName = direction === 'asc' ? 'arrow-upward-rounded' : 'arrow-downward-rounded'
  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={t('app.viajud.notices.options')}
    >
      <ScrollView alwaysBounceVertical={false}>
        <SectionLabel>{t('globals.messages.sortBy')}</SectionLabel>
        <View style={styles.orders}>
          {ORDERS.map((value) => {
            const current = value === order
            return (
              <MenuRow
                key={value}
                label={t(`viajud.order.${value}`)}
                hint={current ? directionHint(value, direction) : undefined}
                icon={current ? arrow : 'swap-vert-rounded'}
                checked={current}
                onPress={() => {
                  haptics.selection()
                  orderBy(value)
                }}
              />
            )
          })}
        </View>
        <SectionLabel>{t('viajud.notices.situation')}</SectionLabel>
        <View style={styles.situations}>
          {SITUATIONS.map((situation) => (
            <CheckLine
              key={situation}
              label={t(`viajud.situation.${software}.${situation}`)}
              hint={t('viajud.count.notices', { count: counts[situation] }, counts[situation])}
              checked={situations.includes(situation)}
              onChange={() => toggleSituation(situation)}
            />
          ))}
        </View>
      </ScrollView>
    </Sheet>
  )
}

const useStyles = createStyles(() => ({
  orders: { paddingHorizontal: space(3) },
  situations: { gap: space(2), paddingHorizontal: space(6), paddingTop: space(1) }
}))
