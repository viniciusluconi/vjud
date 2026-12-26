import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode
} from 'react'
import { StyleSheet, View, type ViewProps } from 'react-native'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming
} from 'react-native-reanimated'
import { create } from 'zustand'

import { t } from '@/i18n'
import { useToday } from '@/lib/clock'
import { clockTime, dayName } from '@/lib/dates'
import { onSignOut } from '@/session'
import { createStyles, easing, space, useTheme, withAlpha } from '@/theme'
import { Text } from '@/ui/Text'
import { bubble, Chip, DayChip, GAPS } from './Bubble'
import { RowContext } from './context'
import { MessageBubble } from './MessageBubble'
import type { Row, Unread } from './rows'

// ---------------------------------------------------------------- the flash of a message that was looked for

type FlashKind = 'quoted' | 'found'

interface Flash {
  uuid: string | null
  kind: FlashKind
  /** A new one restarts the light. */
  id: number
}

const useFlash = create<Flash>(() => ({ uuid: null, kind: 'found', id: 0 }))

/** flash lights a message up for a moment: one that was quoted, or one opened from outside the thread. */
export const flash = (uuid: string, kind: FlashKind) =>
  useFlash.setState(({ id }) => ({ uuid, kind, id: id + 1 }))

/** putOut ends a light, unless there is already another one. */
const putOut = (light: number) =>
  useFlash.setState((now) => (now.id === light ? { uuid: null } : now))

const FLASH_MS = 2500

/** FlashLight is the light over a message, for whoever draws its row. */
export function FlashLight({ uuid }: { uuid: string }) {
  const light = useFlash((state) => (state.uuid === uuid ? state : null))
  return light ? <Light key={light.id} id={light.id} kind={light.kind} /> : null
}

function Light({ id, kind }: Pick<Flash, 'id' | 'kind'>) {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  const opacity = useSharedValue(1)
  useEffect(() => {
    opacity.set(
      withTiming(0, {
        duration: FLASH_MS,
        easing: Easing.out(Easing.quad),
        // Nothing moves, and without it nobody would know which message it is.
        reduceMotion: ReduceMotion.Never
      })
    )
    // A row that leaves the screen is drawn anew when it comes back: its light is over by then, seen or not.
    setTimeout(() => putOut(id), FLASH_MS)
  }, [id, opacity])
  const fading = useAnimatedStyle(() => ({ opacity: opacity.get() }))
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        kind === 'quoted'
          ? [styles.quoted, { backgroundColor: withAlpha(colors.chatAccent, 0.14) }]
          : [
              styles.found,
              { backgroundColor: withAlpha(colors.warning, scheme === 'dark' ? 0.2 : 0.35) }
            ],
        fading
      ]}
    />
  )
}

// ---------------------------------------------------------------- what was already on the screen

const useSeen = create<Record<string, true>>(() => ({}))
onSignOut(() => useSeen.setState({}, true))

export const markSeen = (rows: Row[]) =>
  useSeen.setState(Object.fromEntries(rows.map(({ key }) => [key, true])))

// ---------------------------------------------------------------- rows

const ENTER_MS = 200
const ENTER_FROM = 10

/** SlideIn brings what has just arrived from a little below. */
function SlideIn({ style, children }: ViewProps) {
  const progress = useSharedValue(0)
  useEffect(() => {
    progress.set(withTiming(1, { duration: ENTER_MS, easing: Easing.bezier(...easing.out) }))
  }, [progress])
  const sliding = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateY: ENTER_FROM * (1 - progress.get()) }]
  }))
  return <Animated.View style={[style, sliding]}>{children}</Animated.View>
}

interface MessageRowProps {
  id: string
  /** How much taller the row is, or shorter when it is negative. */
  onGrow: (height: number) => void
  children: ReactNode
}

/** MessageRow measures how much a message grows from the moment the person opens more of it. */
function MessageRow({ id, onGrow, children }: MessageRowProps) {
  const seen = useSeen((rows) => id in rows)
  const row = useRef<ComponentRef<typeof View>>(null)
  const height = useRef(0)
  const [times, setTimes] = useState(0)
  const measured = (now: number) => {
    const grown = now - height.current
    height.current = now
    if (times && grown) onGrow(grown)
  }
  // A text has its new height before it is on the screen, and the list moves with it. The page of an e-mail takes
  // longer, and tells its own by `onLayout`.
  useLayoutEffect(() => {
    if (times) row.current?.measure((_x, _y, _width, now) => measured(now))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [times])
  return (
    <RowContext value={{ seen, unfold: () => setTimes(times + 1) }}>
      <View ref={row} onLayout={({ nativeEvent }) => measured(nativeEvent.layout.height)}>
        {children}
      </View>
    </RowContext>
  )
}

const unreadLabel = ({ count, many }: Unread) =>
  many ? t('app.thread.unreadMany', { count }) : t('aiThread.unreadDivider', { count }, count)

interface Props {
  row: Row
  fresh: boolean
  onGrow: MessageRowProps['onGrow']
}

/** ThreadRow is one line of the thread. One that has just arrived slides in. */
export function ThreadRow({ row, fresh, onGrow }: Props) {
  const styles = useStyles()
  const today = useToday()
  // Decided once: it is no longer new by the next time it is drawn.
  const [arrives] = useState(fresh)
  if (row.kind === 'day') {
    return (
      <View style={styles.day}>
        <DayChip label={dayName(row.date, today)} />
      </View>
    )
  }
  if (row.kind === 'unread') {
    return (
      <View style={styles.run}>
        <DayChip round label={unreadLabel(row.unread)} />
      </View>
    )
  }
  const Frame = arrives ? SlideIn : View
  return (
    <Frame style={row.kind === 'message' && !row.first ? styles.same : styles.run}>
      {row.kind === 'activity' ? (
        <Chip>
          <Text size="xs" align="center">
            {row.message.content}
            <Text size="xs" color="mutedForeground" tabular>
              {` \u00a0${clockTime(row.message.updated_at)}`}
            </Text>
          </Text>
        </Chip>
      ) : (
        <MessageRow id={row.key} onGrow={onGrow}>
          <MessageBubble
            message={row.message}
            first={row.first}
            last={row.last}
            outgoing={row.outgoing}
          />
        </MessageRow>
      )}
      <FlashLight uuid={row.message.uuid} />
    </Frame>
  )
}

const useStyles = createStyles(() => ({
  // The space over a bubble tells whether it goes on with the run above it.
  run: { marginTop: GAPS.other },
  same: { marginTop: GAPS.same },
  day: { marginTop: 36, marginBottom: 1 },
  quoted: {
    ...StyleSheet.absoluteFill,
    top: -2,
    right: -space(4),
    bottom: -2,
    left: -space(4)
  },
  found: { ...StyleSheet.absoluteFill, borderRadius: bubble.radius }
}))
