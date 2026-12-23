import { View, type DimensionValue } from 'react-native'
import Animated from 'react-native-reanimated'

import { t } from '@/i18n'
import { createStyles, greyFill, space } from '@/theme'
import { useArea } from '@/ui/area'
import { usePulse } from '@/ui/usePulse'
import { bubble, Bubble, GAPS } from './Bubble'

// Runs of bubbles from each side, from the top to the end of the screen.
const BUBBLES: { sent: boolean; first: boolean; width: number; lines: DimensionValue[] }[] = [
  { sent: false, first: true, width: 190, lines: ['100%', '78%'] },
  { sent: false, first: false, width: 140, lines: ['100%'] },
  { sent: true, first: true, width: 220, lines: ['100%', '92%', '60%'] },
  { sent: false, first: true, width: 240, lines: ['100%', '85%'] },
  { sent: true, first: true, width: 170, lines: ['100%'] },
  { sent: true, first: false, width: 130, lines: ['100%'] },
  { sent: false, first: true, width: 200, lines: ['100%', '70%'] },
  { sent: true, first: true, width: 180, lines: ['100%', '88%'] },
  { sent: false, first: true, width: 190, lines: ['100%', '78%'] },
  { sent: false, first: false, width: 140, lines: ['100%'] }
]

/** What the composer takes, over what the phone does. */
const COMPOSER = 48

/** ThreadSkeleton holds the place of the messages while they come for the first time. */
export function ThreadSkeleton() {
  const styles = useStyles()
  const { bottom } = useArea()
  const pulsing = usePulse(1, 0.55, 1200)
  return (
    <View
      style={[styles.skeleton, { paddingBottom: bottom + COMPOSER + 18 }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('globals.terms.loading')}
    >
      {BUBBLES.map(({ sent, first, width, lines }, index) => (
        <View key={index} style={[sent && styles.sent, first ? styles.run : styles.same]}>
          <Bubble tone={sent ? 'out' : 'in'} tail={BUBBLES[index + 1]?.first ?? true}>
            <Animated.View style={[styles.lines, { width }, pulsing]}>
              {lines.map((line, at) => (
                <View key={at} style={[styles.line, { width: line }]} />
              ))}
            </Animated.View>
          </Bubble>
        </View>
      ))}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  // From the bottom up, as the messages that will take its place.
  skeleton: {
    flex: 1,
    alignItems: 'flex-start',
    justifyContent: 'flex-end',
    overflow: 'hidden',
    paddingHorizontal: space(4)
  },
  sent: { alignSelf: 'flex-end' },
  run: { marginTop: GAPS.other },
  same: { marginTop: GAPS.same },
  // The first line and the last are as far from the edges as those of a text.
  lines: { gap: 10, paddingVertical: 13 - bubble.paddingVertical },
  line: { height: 13, borderRadius: 4, backgroundColor: greyFill(colors) }
}))
