import { View } from 'react-native'

import { createStyles, space } from '@/theme'
import { Glass } from '@/ui/Glass'
import { Text } from '@/ui/Text'

const BUTTON = 44
/** Between two buttons on the same glass. */
const BETWEEN = 6

/**
 * ViewerTitle says what is on the screen, in the middle of the bar of a viewer. Any photo or page goes behind it, so it
 * has a glass of its own.
 */
export function ViewerTitle({
  title,
  detail,
  buttons
}: {
  title: string
  /** A second line, such as when it was sent. Without one the title is a name of file, cut in the middle. */
  detail?: string
  /** How many there are at the end of the bar. At its start there is one. */
  buttons: number
}) {
  const styles = useStyles()
  const end = buttons * BUTTON + Math.max(0, buttons - 1) * BETWEEN
  return (
    <View style={styles.line}>
      {/* The two ends of the bar may not be as wide, and this is in the middle of the screen while it fits. */}
      <View style={[styles.margin, { flexBasis: Math.max(0, end - BUTTON) }]} />
      <Glass style={styles.capsule}>
        <Text
          size={detail ? 'xs' : 'sm'}
          weight="semibold"
          align="center"
          allowFontScaling={false}
          numberOfLines={1}
          ellipsizeMode={detail ? 'tail' : 'middle'}
          accessibilityRole="header"
        >
          {title}
        </Text>
        {detail ? (
          <Text
            size="11"
            color="mutedForeground"
            align="center"
            allowFontScaling={false}
            numberOfLines={1}
          >
            {detail}
          </Text>
        ) : null}
      </Glass>
      <View style={[styles.margin, { flexBasis: Math.max(0, BUTTON - end) }]} />
    </View>
  )
}

const useStyles = createStyles(() => ({
  line: { flex: 1, flexDirection: 'row' },
  // They give their room away before the title loses any.
  margin: { flexGrow: 1, flexShrink: 1000 },
  capsule: {
    flexShrink: 1,
    justifyContent: 'center',
    height: BUTTON,
    paddingHorizontal: space(4)
  }
}))
