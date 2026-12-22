import { useEffect } from 'react'
import { View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming
} from 'react-native-reanimated'
import Svg, { Circle, Path } from 'react-native-svg'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, space, useTheme, type ColorName } from '@/theme'
import { Text } from './Text'

function Turning({ children }: { children: React.ReactNode }) {
  const turn = useSharedValue(0)
  useEffect(() => {
    turn.set(withRepeat(withTiming(360, { duration: 1000, easing: Easing.linear }), -1))
    return () => cancelAnimation(turn)
  }, [turn])
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }))
  return <Animated.View style={style}>{children}</Animated.View>
}

/** Spinner is the small turning mark inside buttons, badges and rows. */
export function Spinner({ size = 16, color = 'primary' }: { size?: number; color?: ColorName }) {
  return (
    <Turning>
      <Icon name="progress-activity-rounded" size={size} color={color} />
    </Turning>
  )
}

/** Loading fills the screen's place while there is nothing to show yet. */
export function Loading({ text }: { text?: string }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View
      style={styles.loading}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={text ?? t('globals.terms.loading')}
    >
      <Turning>
        <Svg width={20} height={20} viewBox="0 0 20 20">
          <Circle
            cx={10}
            cy={10}
            r={9}
            stroke={colors.mutedForeground}
            strokeWidth={2}
            fill="none"
          />
          <Path
            d="M3.64 3.64 A9 9 0 0 1 16.36 3.64"
            stroke={colors.primary}
            strokeWidth={2}
            fill="none"
          />
        </Svg>
      </Turning>
      {text ? <Text color="mutedForeground">{text}</Text> : null}
    </View>
  )
}

const useStyles = createStyles(() => ({
  loading: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(2),
    minHeight: space(40),
    padding: space(6)
  }
}))
