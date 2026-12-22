import { useIsFocused } from 'expo-router'
import { useEffect, useState, type ReactNode } from 'react'
import { View } from 'react-native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import { useNetwork } from '@/realtime/network'
import { useConnection } from '@/realtime/socket'
import { createStyles, space } from '@/theme'
import { shadows } from '@/theme/effects'
import { OverlayHost } from './overlay'
import { Text } from './Text'

interface ScreenProps {
  header?: ReactNode
  children: ReactNode
  /** The conversation list sits on `background`; every other page on `card`, as in the web. */
  background?: 'card' | 'background' | 'secondary'
}

/** Screen is the base of every screen: its fill, its header, the connection notice and its overlays. */
export function Screen({ header, children, background = 'card' }: ScreenProps) {
  const styles = useStyles()
  const focused = useIsFocused()
  return (
    <View style={[styles.screen, styles[background]]}>
      {header}
      <View style={styles.content}>{children}</View>
      {focused ? <ConnectionBanner /> : null}
      <OverlayHost active={focused} />
    </View>
  )
}

const RECONNECTING_DELAY = 1500

/** Most drops recover at the first try, so the notice waits a little instead of flashing. */
function ConnectionBanner() {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const online = useNetwork((state) => state.online)
  const connecting = useConnection((state) => state.connecting)
  const [late, setLate] = useState(false)

  useEffect(() => {
    if (!connecting) return
    const timer = setTimeout(() => setLate(true), RECONNECTING_DELAY)
    return () => {
      clearTimeout(timer)
      setLate(false)
    }
  }, [connecting])

  if (online && !(connecting && late)) return null
  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(100)}
      style={[styles.banner, { top: insets.top + space(3) }]}
      pointerEvents="none"
      accessibilityLiveRegion="polite"
    >
      <View style={styles.dot} />
      <Text color="warningForeground">
        {online ? t('globals.messages.connecting') : t('globals.messages.noInternetConnection')}
      </Text>
    </Animated.View>
  )
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1 },
  card: { backgroundColor: colors.card },
  background: { backgroundColor: colors.background },
  secondary: { backgroundColor: colors.secondary },
  content: { flex: 1 },
  banner: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 32,
    paddingHorizontal: space(4),
    borderRadius: 999,
    backgroundColor: colors.warning,
    boxShadow: shadows.medium
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.warningForeground }
}))
