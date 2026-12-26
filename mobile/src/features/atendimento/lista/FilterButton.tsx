import { Pressable, View } from 'react-native'

import { Icon } from '@/icons/Icon'
import { MARGIN, createStyles, space, withAlpha } from '@/theme'
import { touched } from '@/ui/anchor'

const WIDTH = 42
const FADE = space(6)
/** What the button covers of the line of chips it is over. */
export const FILTER_ROOM = FADE + WIDTH + MARGIN

/** FilterButton stays at the end of a line of chips, which fades under it. The dot says that something is filtered. */
export function FilterButton({
  label,
  isOn,
  onPress
}: {
  label: string
  isOn?: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <View style={styles.end} pointerEvents="box-none">
      <Pressable
        onPress={(event) => {
          touched(event)
          onPress()
        }}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Icon name="tune-rounded" size={18} color="mutedForeground" />
        {isOn ? <View style={styles.dot} /> : null}
      </Pressable>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  end: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    paddingLeft: FADE,
    paddingRight: MARGIN,
    backgroundImage: `linear-gradient(to right, ${withAlpha(colors.background, 0)}, ${colors.background} ${FADE}px)`
  },
  button: {
    flex: 1,
    width: WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background
  },
  pressed: { opacity: 0.6 },
  dot: {
    position: 'absolute',
    top: -4,
    right: -3,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.primary
  }
}))
