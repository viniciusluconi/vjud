import { useState } from 'react'
import { useWindowDimensions, View } from 'react-native'
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  useTapGesture
} from 'react-native-gesture-handler'
import Svg, { Path } from 'react-native-svg'

import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { isoDayToBR } from '@/shared/viajud'
import { createStyles, radius, space, useTheme } from '@/theme'
import { shadows } from '@/theme/effects'
import { MAX_FONT_SCALE, Text } from '@/ui/Text'
import { count } from '../format'
import { axisOf } from './axis'
import { Dot } from './Dot'
import { SERIES, type Day } from './series'

const PLOT_HEIGHT = 222
const PLOT_TOP = space(2)
const DATES_HEIGHT = 30
const DATE_WIDTH = 60
const DATE_EVERY = 10
/** What two dates need from one to the other. */
const DATE_ROOM = 58
const DIGIT = 8
/** How much of its place a bar takes. */
const BAR = 0.76
/** Between the two parts of a bar. */
const GAP = 2
const CORNER = 3
const FADED = 0.3

function describe(day: Day) {
  const numbers = SERIES.map(({ field, name }) => `${name}: ${count(day[field])}`)
  return [isoDayToBR(day.dia), ...numbers].join(', ')
}

/** barPath draws a bar from its foot to its head, with round corners when nothing stands on it. */
function barPath(x: number, width: number, foot: number, head: number, round: boolean) {
  const corner = round ? Math.min(CORNER, width / 2, foot - head) : 0
  return (
    `M${x} ${foot}V${head + corner}Q${x} ${head} ${x + corner} ${head}` +
    `H${x + width - corner}Q${x + width} ${head} ${x + width} ${head + corner}V${foot}Z`
  )
}

/** Bars is one bar a day. A touch, or a finger sliding over them, shows the numbers of a day. */
export function Bars({ series }: { series: Day[] }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { fontScale } = useWindowDimensions()
  const [width, setWidth] = useState(0)
  const [chosen, setChosen] = useState<string | null>(null)

  const { top, labels, lines } = axisOf(
    Math.max(...series.map((day) => day.peticoes + day.renuncias))
  )
  // The numbers are at the end of their lines, as in the iPhone's own charts.
  const letters = Math.min(fontScale, MAX_FONT_SCALE)
  const end = Math.max(0, width - String(top).length * DIGIT * letters - space(2))
  const slot = end / series.length
  const last = series.length - 1
  // With large letters in a narrow phone only the first and the last day are dated.
  const hasRoom = slot * DATE_EVERY > DATE_ROOM * letters
  const heightOf = (value: number) => PLOT_TOP + PLOT_HEIGHT * (1 - value / top)
  const chosenAt = series.findIndex((day) => day.dia === chosen)
  const chosenDay = series[chosenAt]

  const choose = (index: number) => {
    const day = series[Math.min(last, Math.max(0, index))]!.dia
    if (day === chosen) return
    haptics.selection()
    setChosen(day)
  }
  const dayAt = (x: number) => Math.floor(x / slot)
  const slide = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-6, 6],
    failOffsetY: [-10, 10],
    onActivate: ({ x }) => choose(dayAt(x)),
    onUpdate: ({ x }) => choose(dayAt(x))
  })
  const touch = useTapGesture({
    runOnJS: true,
    onActivate: ({ x }) => (dayAt(x) === chosenAt ? setChosen(null) : choose(dayAt(x)))
  })
  const gesture = useCompetingGestures(slide, touch)

  const draw = (field: (typeof SERIES)[number]['field'], only?: string) =>
    series
      .map((day, index) => {
        if (!day[field] || (only && day.dia !== only)) return ''
        const base = field === 'renuncias' ? day.peticoes : 0
        const alone = field === 'renuncias' || !day.renuncias
        const x = index * slot + (slot * (1 - BAR)) / 2
        const head = heightOf(base + day[field])
        const foot = heightOf(base) - (base ? Math.min(GAP, (heightOf(base) - head) / 3) : 0)
        return barPath(x, slot * BAR, foot, head, alone)
      })
      .join('')

  return (
    <GestureDetector gesture={gesture}>
      <View
        collapsable={false}
        style={styles.plot}
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t('viajud.home.chart.label', { days: series.length })}
        accessibilityValue={{ text: describe(chosenDay ?? series[last]!) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) =>
          choose((chosenDay ? chosenAt : last) + (nativeEvent.actionName === 'increment' ? 1 : -1))
        }
      >
        {width ? (
          <Svg width={width} height={PLOT_TOP + PLOT_HEIGHT + 1}>
            <Path
              d={lines
                .slice(1)
                .map((value) => `M0 ${heightOf(value)}H${end}`)
                .join('')}
              stroke={colors.muted}
            />
            {chosenDay ? (
              <Path
                d={`M${(chosenAt + 0.5) * slot} ${PLOT_TOP}V${heightOf(0)}`}
                stroke={colors.mutedForeground}
              />
            ) : null}
            {SERIES.map(({ field, color }) => (
              <Path
                key={field}
                d={draw(field)}
                fill={colors[color]}
                opacity={chosenDay ? FADED : 1}
              />
            ))}
            {chosenDay
              ? SERIES.map(({ field, color }) => (
                  <Path key={field} d={draw(field, chosenDay.dia)} fill={colors[color]} />
                ))
              : null}
            <Path d={`M0 ${heightOf(0)}H${end}`} stroke={colors.border} />
          </Svg>
        ) : null}
        {labels.map((value) => (
          <View key={value} style={[styles.number, { top: heightOf(value) }]}>
            <Text size="12" color="mutedForeground" tabular>
              {value}
            </Text>
          </View>
        ))}
        {series.map(({ dia }, index) =>
          width && (index === 0 || index === last || (hasRoom && index % DATE_EVERY === 0)) ? (
            <Text
              key={dia}
              size="12"
              color="mutedForeground"
              align={index === 0 ? 'left' : index === last ? 'right' : 'center'}
              tabular
              style={[
                styles.date,
                {
                  left:
                    index === 0
                      ? 0
                      : index === last
                        ? end - DATE_WIDTH
                        : (index + 0.5) * slot - DATE_WIDTH / 2
                }
              ]}
            >
              {isoDayToBR(dia).slice(0, 5)}
            </Text>
          ) : null
        )}
        {chosenDay ? (
          // On the other half of the chart, so neither the finger nor the bar is covered.
          <View
            style={[
              styles.balloon,
              { maxWidth: end },
              chosenAt < series.length / 2 ? { right: width - end } : styles.start
            ]}
            pointerEvents="none"
          >
            <Text weight="semibold" tabular>
              {isoDayToBR(chosenDay.dia)}
            </Text>
            {SERIES.map(({ field, name, color }) => (
              <View key={field} style={styles.name}>
                <Dot color={color} />
                <Text size="xs" color="mutedForeground" style={styles.grow}>
                  {name}
                </Text>
                <Text size="xs" weight="semibold" tabular>
                  {count(chosenDay[field])}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </GestureDetector>
  )
}

const useStyles = createStyles((colors) => ({
  plot: { height: PLOT_TOP + PLOT_HEIGHT + DATES_HEIGHT },
  // Without a height, the number is centred on its line at any text size.
  number: { position: 'absolute', right: 0, height: 0, justifyContent: 'center' },
  date: { position: 'absolute', bottom: 0, width: DATE_WIDTH },
  balloon: {
    position: 'absolute',
    top: PLOT_TOP,
    gap: space(1),
    minWidth: 168,
    paddingHorizontal: space(3),
    paddingVertical: space(2.5),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: colors.popover,
    boxShadow: shadows.menu
  },
  name: { flexDirection: 'row', alignItems: 'center', gap: space(1.5) },
  start: { left: 0 },
  grow: { flexGrow: 1, flexShrink: 1 }
}))
