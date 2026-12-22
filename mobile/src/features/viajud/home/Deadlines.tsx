import { View } from 'react-native'

import type { ViajudHome } from '@/api/types/viajud'
import { t } from '@/i18n'
import { isoDayToBR } from '@/shared/viajud'
import { createStyles, radius, space, type ColorName } from '@/theme'
import { Card } from '@/ui/Card'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { useCourts } from '../courts'
import { count } from '../format'
import { CaseLine } from './CaseLine'

const BANDS = [
  ['vencido', 'destructive'],
  ['hoje', 'warning600'],
  ['amanha', 'warning600'],
  ['semana', 'foreground']
] as const satisfies [keyof ViajudHome['prazos'], ColorName][]

const NEAR = 2

const inDays = (days: number) =>
  days === 0
    ? t('globals.terms.today')
    : days === 1
      ? t('viajud.deadline.tomorrow')
      : t('viajud.deadline.inDays', { count: days }, days)

/** Deadlines is how many deadlines are near, and the cases of the next ones. */
export function Deadlines({ home }: { home: ViajudHome }) {
  const styles = useStyles()
  return (
    <Card title={t('viajud.home.deadlines')}>
      <View style={styles.bands}>
        {[BANDS.slice(0, 2), BANDS.slice(2)].map((row, index) => (
          <View key={index} style={styles.row}>
            {row.map(([band, color]) => (
              <Band
                key={band}
                label={t(`viajud.home.band.${band}`)}
                total={home.prazos[band]?.total ?? 0}
                color={color}
              />
            ))}
          </View>
        ))}
      </View>
      {home.proximas.length ? (
        home.proximas.map((entry, index) => <Next key={`${entry.id}-${index}`} entry={entry} />)
      ) : (
        <EmptyState
          icon="event-outline-rounded"
          title={t('viajud.home.noDeadline')}
          description={t('viajud.home.noDeadlineDescription')}
        />
      )}
    </Card>
  )
}

function Band({ label, total, color }: { label: string; total: number; color: ColorName }) {
  const styles = useStyles()
  return (
    <View style={styles.band} accessible accessibilityLabel={`${label}: ${count(total)}`}>
      <Text size="xs" color="mutedForeground">
        {label}
      </Text>
      <Text size="lg" weight="semibold" tabular color={total ? color : 'mutedForeground'}>
        {count(total)}
      </Text>
    </View>
  )
}

function Next({ entry }: { entry: ViajudHome['proximas'][number] }) {
  const { labelOf } = useCourts()
  const { id, numero, sistema, evento, data, dias, tipo } = entry
  const about = [tipo === 'ciencia' ? t('viajud.deadline.lastReadingDay') : '', evento]
  return (
    <CaseLine
      id={id}
      number={numero}
      text={about.filter(Boolean).join(' · ') || labelOf(sistema)}
      aside={
        <Text weight="medium" color={dias <= NEAR ? 'warning600' : 'foreground'}>
          {inDays(dias)}
        </Text>
      }
      asideBelow={
        <Text size="xs" color="mutedForeground" tabular>
          {isoDayToBR(data)}
        </Text>
      }
    />
  )
}

const useStyles = createStyles((colors) => ({
  bands: { gap: space(2), marginBottom: space(3) },
  row: { flexDirection: 'row', gap: space(2) },
  band: {
    flex: 1,
    paddingHorizontal: space(3),
    paddingVertical: space(2),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: colors.muted
  }
}))
