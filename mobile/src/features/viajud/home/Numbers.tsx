import { View } from 'react-native'

import type { ViajudHome } from '@/api/types/viajud'
import { t, type TextKey } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { createStyles, space, type ColorName } from '@/theme'
import { BLOCK_RADIUS } from '@/ui/Card'
import { Text } from '@/ui/Text'
import { count } from '../format'
import { Tile } from './Tile'

/** Beside its symbol, "1.234" is the longest that fits in the size of a large title. */
const LONG_NUMBER = 5

const line = (key: TextKey, value: number) => t(key, { count: count(value) })

/** Numbers is what was settled today, in the week and in the month, and what is still on the lists. */
export function Numbers({ home }: { home: ViajudHome }) {
  const styles = useStyles()
  const { cumpridas: done, recebidas: received, pendentes: pending } = home
  const mine = (value: number) => (value ? [line('viajud.home.byYou', value)] : [])
  return (
    <View style={styles.grid}>
      <View style={styles.row}>
        <NumberCard
          title={t('viajud.home.doneToday')}
          value={done.hoje}
          lines={[line('viajud.home.yesterday', done.ontem), ...mine(done.minhas.hoje)]}
        />
        <NumberCard
          title={t('viajud.home.doneWeek')}
          value={done.semana}
          lines={[line('viajud.home.lastWeek', done.semana_anterior), ...mine(done.minhas.semana)]}
        />
      </View>
      <View style={styles.row}>
        <NumberCard
          title={t('viajud.home.doneMonth')}
          value={done.mes}
          lines={[line('viajud.home.lastMonth', done.mes_anterior), ...mine(done.minhas.mes)]}
        />
        <NumberCard
          icon="inbox-outline-rounded"
          color="primary"
          title={t('viajud.home.pending')}
          value={pending.todas.total}
          lines={[
            line('viajud.home.receivedToday', received.hoje),
            line('viajud.home.receivedWeek', received.semana)
          ]}
        />
      </View>
    </View>
  )
}

function NumberCard({
  icon = 'check-rounded',
  color = 'success',
  title,
  value,
  lines
}: {
  icon?: IconName
  color?: ColorName
  title: string
  value: number
  lines: string[]
}) {
  const styles = useStyles()
  const number = count(value)
  return (
    <View
      style={styles.card}
      accessible
      accessibilityLabel={[`${title}: ${number}`, ...lines].join(', ')}
    >
      <View style={styles.top}>
        <Tile icon={icon} color={value ? color : undefined} />
        <Text
          size={number.length > LONG_NUMBER ? '2xl' : '3xl'}
          weight="bold"
          align="right"
          numberOfLines={1}
          adjustsFontSizeToFit
          style={styles.number}
        >
          {number}
        </Text>
      </View>
      <Text size="xs" weight="semibold">
        {title}
      </Text>
      <View>
        {lines.map((text) => (
          <Text key={text} size="xs" color="mutedForeground">
            {text}
          </Text>
        ))}
      </View>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  grid: { gap: space(3) },
  row: { flexDirection: 'row', gap: space(3) },
  card: {
    flex: 1,
    gap: space(1),
    padding: space(4),
    paddingTop: space(3),
    borderRadius: BLOCK_RADIUS,
    borderCurve: 'continuous',
    backgroundColor: colors.card
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  number: { flex: 1, letterSpacing: -0.4 }
}))
