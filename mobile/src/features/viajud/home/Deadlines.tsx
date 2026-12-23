import { useWindowDimensions, View } from 'react-native'

import type { ViajudHome } from '@/api/types/viajud'
import { t } from '@/i18n'
import { isoDayToBR } from '@/shared/viajud'
import { createStyles, greyFill, radius, space, withAlpha, type ColorName } from '@/theme'
import { Group, Row } from '@/ui/rows'
import { Text } from '@/ui/Text'
import { useCourts } from '../courts'
import { count, shortMonth } from '../format'
import { CASE_LINE_GAP, CaseLine } from './CaseLine'
import { Lines } from './Lines'
import { Section } from './Section'

const BANDS = [
  ['vencido', 'destructive'],
  ['hoje', 'warning600'],
  ['amanha', 'warning600'],
  ['semana', 'foreground']
] as const satisfies [keyof ViajudHome['prazos'], ColorName][]

const NEAR = 2
/** With letters larger than this, the four bands take two lines. */
const LARGE_TEXT = 1.15

/** The side of the page of a calendar. */
const DAY = 46

const inDays = (days: number) =>
  days === 0
    ? t('globals.terms.today')
    : days === 1
      ? t('viajud.deadline.tomorrow')
      : t('viajud.deadline.inDays', { count: days }, days)

/** Deadlines is how many deadlines are near, and the cases of the next ones. */
export function Deadlines({ home }: { home: ViajudHome }) {
  const styles = useStyles()
  const { fontScale } = useWindowDimensions()
  return (
    <Section title={t('viajud.home.deadlines')}>
      <View style={styles.bands}>
        {BANDS.map(([band, color]) => (
          <Band
            key={band}
            label={t(`viajud.home.band.${band}`)}
            total={home.prazos[band]?.total ?? 0}
            color={color}
            wide={fontScale > LARGE_TEXT}
          />
        ))}
      </View>
      <Group>
        {home.proximas.length ? (
          <Lines from={space(4) + DAY + CASE_LINE_GAP}>
            {home.proximas.map((entry, index) => (
              <Next key={`${entry.id}-${index}`} entry={entry} />
            ))}
          </Lines>
        ) : (
          <Row
            icon="event-outline-rounded"
            title={t('viajud.home.noDeadline')}
            value={t('viajud.home.noDeadlineDescription')}
          />
        )}
      </Group>
    </Section>
  )
}

function Band({
  label,
  total,
  color,
  wide
}: {
  label: string
  total: number
  color: ColorName
  wide: boolean
}) {
  const styles = useStyles()
  return (
    <View
      style={[styles.band, wide && styles.wide]}
      accessible
      accessibilityLabel={`${label}: ${count(total)}`}
    >
      <Text size="xl" weight="semibold" color={total ? color : 'mutedForeground'}>
        {count(total)}
      </Text>
      <Text size="12" color="mutedForeground">
        {label}
      </Text>
    </View>
  )
}

function Next({ entry }: { entry: ViajudHome['proximas'][number] }) {
  const { labelOf } = useCourts()
  const { id, numero, sistema, evento, data, dias, tipo } = entry
  const near = dias <= NEAR
  const when = inDays(dias)
  const about =
    [tipo === 'ciencia' ? t('viajud.deadline.lastReadingDay') : '', evento]
      .filter(Boolean)
      .join(' · ') || labelOf(sistema)
  return (
    <CaseLine
      id={id}
      number={numero}
      lead={when}
      color={near ? 'warning600' : 'foreground'}
      text={about}
      leading={<Day day={data} near={near} />}
      label={[numero, when, isoDayToBR(data), about].join(', ')}
    />
  )
}

/** Day is a page of a calendar. */
function Day({ day, near }: { day: string; near: boolean }) {
  const styles = useStyles()
  const color = near ? 'warning600' : 'mutedForeground'
  return (
    <View style={[styles.day, near && styles.near]}>
      <Text size="11" weight="semibold" color={color} uppercase>
        {shortMonth(day)}
      </Text>
      <Text size="lg" weight="semibold" color={near ? 'warning600' : 'foreground'}>
        {day.slice(-2)}
      </Text>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  bands: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(3) },
  band: {
    flexGrow: 1,
    flexBasis: 0,
    gap: 2,
    padding: space(2.5),
    borderRadius: 20,
    borderCurve: 'continuous',
    backgroundColor: colors.card
  },
  wide: { flexBasis: '40%' },
  day: {
    minWidth: DAY,
    minHeight: DAY,
    paddingVertical: space(0.5),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: greyFill(colors)
  },
  near: { backgroundColor: withAlpha(colors.warning, 0.14) }
}))
