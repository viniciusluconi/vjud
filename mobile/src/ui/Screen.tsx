import { useIsFocused } from 'expo-router'
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode
} from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import { KeyboardStickyView } from 'react-native-keyboard-controller'
import Animated, { SlideInUp, SlideOutUp, useSharedValue } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import { useNetwork } from '@/realtime/network'
import { useConnection } from '@/realtime/socket'
import { createStyles, space } from '@/theme'
import { EdgeEffect } from '../../modules/visualizador'
import { useAnnounce } from './announce'
import { Area, Lists, NOTHING } from './area'
import { Glass, hasGlass } from './Glass'
import { OverlayHost } from './overlay'
import { Text } from './Text'

/** Whether the screen is a sheet, which does not reach the top of the phone. */
export const InSheet = createContext(false)

/** useTopInset is what the phone's status bar takes of the screen. */
export function useTopInset() {
  const { top } = useSafeAreaInsets()
  return use(InSheet) ? 0 : top
}

/** useSize measures a view before it is seen, or what depends on it would jump to its place. */
export function useSize() {
  const ref = useRef<ComponentRef<typeof View>>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const measured = ({ width, height }: { width: number; height: number }) =>
    setSize((last) => (last.width === width && last.height === height ? last : { width, height }))
  useLayoutEffect(() => {
    const now = ref.current?.getBoundingClientRect?.()
    if (now) measured(now)
  }, [])
  return {
    ...size,
    view: { ref, onLayout: ({ nativeEvent }: LayoutChangeEvent) => measured(nativeEvent.layout) }
  }
}

interface ScreenProps {
  header?: ReactNode
  /** What stays at the end of the screen, over the content and over the keyboard: see `Footer`. */
  footer?: ReactNode
  children: ReactNode
  /** `grouped` is behind groups of rows and cards; `background` behind a plain list. */
  background?: 'grouped' | 'background' | 'card'
  /** The first screen of a tab. The iPhone's bar looks for the list that goes under it by the first view of each one. */
  tab?: boolean
}

/**
 * Screen is the base of every screen: its fill, its bars, the connection notice and its overlays. The bars float over
 * the content, which knows by `useArea` what is covered; the lists of ui/scroll already leave that room.
 */
export function Screen({ header, footer, children, background = 'grouped', tab }: ScreenProps) {
  const styles = useStyles()
  const focused = useIsFocused()
  const insets = useSafeAreaInsets()
  const scrollY = useSharedValue(0)
  const [lists, setLists] = useState(0)
  const bar = useSize()
  const end = useSize()
  const [notice, setNotice] = useState(0)
  const onList = useCallback(() => setLists((count) => count + 1), [])
  const own = footer ? end.height : 0
  const top = header ? bar.height : 0
  const area = useMemo(
    () => ({
      top: top + notice,
      bottom: own || insets.bottom,
      footer: own,
      scrollY,
      onList
    }),
    [top, notice, own, insets.bottom, scrollY, onList]
  )
  return (
    <Area value={area}>
      <Lists value={lists}>
        <View
          // With its children in it, and not beside it.
          collapsable={tab ? false : undefined}
          style={[styles.screen, styles[background]]}
        >
          <View style={styles.content}>{children}</View>
          {header ? (
            <View {...bar.view} testID="cabecalho" pointerEvents="box-none" style={styles.header}>
              {header}
            </View>
          ) : null}
          {footer ? (
            <KeyboardStickyView
              offset={{ opened: insets.bottom }}
              style={styles.footer}
              pointerEvents="box-none"
            >
              <View {...end.view} testID="rodape" pointerEvents="box-none">
                {footer}
              </View>
            </KeyboardStickyView>
          ) : null}
          {focused ? <ConnectionBanner top={top} onHeight={setNotice} /> : null}
          {/* What opens over the screen has no bars of it. */}
          <Area value={NOTHING}>
            <OverlayHost active={focused} />
          </Area>
        </View>
      </Lists>
    </Area>
  )
}

/** Footer is the bar of a screen's main buttons, for its `footer`. The content fades as it goes behind it. */
export function Footer({ children }: { children: ReactNode }) {
  const styles = useStyles()
  const { bottom } = useSafeAreaInsets()
  return (
    <View
      pointerEvents="box-none"
      style={[styles.bar, !hasGlass && styles.painted, { paddingBottom: bottom + space(2) }]}
    >
      {/* It goes up with the keyboard, and its effect with it. */}
      {hasGlass ? <EdgeEffect own edge="bottom" style={StyleSheet.absoluteFill} /> : null}
      {children}
    </View>
  )
}

const RECONNECTING_DELAY = 1500

/** Most drops recover at the first try, so the notice waits a little instead of flashing. */
function ConnectionBanner({
  top,
  onHeight
}: {
  /** What is over it. */
  top: number
  /** The room it takes, for the content to begin after it. */
  onHeight: (height: number) => void
}) {
  const styles = useStyles()
  const inset = useTopInset()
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

  const text = !online
    ? t('globals.messages.noInternetConnection')
    : connecting && late
      ? t('globals.messages.connecting')
      : ''
  useAnnounce(text)
  useEffect(() => {
    if (text) return () => onHeight(0)
  }, [text, onHeight])
  if (!text) return null
  return (
    <Animated.View
      entering={SlideInUp.duration(300)}
      exiting={SlideOutUp.duration(200)}
      onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height + space(4))}
      style={[styles.banner, { top: (top || inset) + space(2) }]}
      pointerEvents="none"
    >
      <Glass tint="warning" style={styles.notice}>
        <Text weight="medium" color="warningForeground">
          {text}
        </Text>
      </Glass>
    </Animated.View>
  )
}

const useStyles = createStyles((colors, { scheme }) => ({
  screen: { flex: 1 },
  grouped: { backgroundColor: scheme === 'dark' ? colors.background : colors.muted },
  background: { backgroundColor: colors.background },
  card: { backgroundColor: colors.card },
  content: { flex: 1 },
  header: { position: 'absolute', top: 0, left: 0, right: 0 },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  bar: { gap: space(2), paddingHorizontal: space(4), paddingTop: space(2) },
  painted: { backgroundColor: colors.card, borderTopWidth: 0.5, borderTopColor: colors.border },
  banner: { position: 'absolute', alignSelf: 'center' },
  notice: { minHeight: 36, justifyContent: 'center', paddingHorizontal: space(4) }
}))
