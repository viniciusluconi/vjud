import { View } from 'react-native'

import type { ViajudHome } from '@/api/types/viajud'
import { t, type TextKey } from '@/i18n'
import { createStyles, radius, space } from '@/theme'
import { Text } from '@/ui/Text'
import { count } from '../format'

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

function NumberCard({ title, value, lines }: { title: string; value: number; lines: string[] }) {
  const styles = useStyles()
  return (
    <View
      style={styles.card}
      accessible
      accessibilityLabel={[`${title}: ${count(value)}`, ...lines].join(', ')}
    >
      <Text weight="medium" color="mutedForeground">
        {title}
      </Text>
      <Text size="3xl" weight="bold" tabular style={styles.number}>
        {count(value)}
      </Text>
      {lines.map((text) => (
        <Text key={text} size="xs" color="mutedForeground" tabular>
          {text}
        </Text>
      ))}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  grid: { gap: space(3) },
  row: { flexDirection: 'row', gap: space(3) },
  card: {
    flex: 1,
    padding: space(4),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card
  },
  number: { marginTop: space(1), letterSpacing: -0.75 }
}))
