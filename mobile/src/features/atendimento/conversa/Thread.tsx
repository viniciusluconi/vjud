import {
  createContext,
  use,
  useDeferredValue,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type Ref
} from 'react'
import {
  FlatList,
  useWindowDimensions,
  View,
  type FlatListProps,
  type NativeScrollEvent,
  type NativeSyntheticEvent
} from 'react-native'
import Animated, { FadeIn, FadeOut, ZoomIn, ZoomOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import { dayName } from '@/lib/dates'
import { createStyles, space } from '@/theme'
import { shadows } from '@/theme/effects'
import { useArea } from '@/ui/area'
import { UnreadBadge } from '@/ui/Badge'
import { Button, IconButton } from '@/ui/Button'
import { useSize } from '@/ui/Screen'
import { Spinner } from '@/ui/Spinner'
import { DayChip } from './Bubble'
import { ChatScrollView } from './ChatScrollView'
import { Raised, useLift } from '../compositor/raised'
import { useReadMark } from './live'
import type { Row } from './rows'
import { flash, markSeen, ThreadRow } from './ThreadRow'
import { TypingBubble } from './TypingBubble'
import { useJump } from './useJump'

// How close to the end counts as being there, for what arrives to keep it in sight.
const NEAR_END = 100
// A message that was looked for is shown a quarter of the way down what the bars leave of the screen.
const SHOWN_AT = 0.25
// The empty space after the last message: with it in view the person has read everything.
const END_SPACE = 18
// Where the day floats, under the end of the header, and the middle of its height.
const DATE_TOP = 13
const DATE_MIDDLE = 9
const DATE_IDLE_MS = 1500

/** Where each row that was drawn is in the list, which counts from its end. */
export type Places = Map<string, { y: number; height: number }>
export const PlacesContext = createContext<Places>(new Map())

type CellProps = ComponentProps<
  NonNullable<FlatListProps<{ key: string }>['CellRendererComponent']>
>

/** Cell is what the list puts a row in. */
export function Cell({ item, style, children, onLayout, onFocusCapture }: CellProps) {
  const places = use(PlacesContext)
  return (
    <View
      style={style}
      onFocusCapture={onFocusCapture}
      onLayout={(event) => {
        const { y, height } = event.nativeEvent.layout
        places.set(item.key, { y, height })
        onLayout?.(event)
      }}
    >
      {children}
    </View>
  )
}

export interface ThreadHandle {
  /** Goes to a row and lights it up. */
  show: (uuid: string, kind: 'quoted' | 'found') => boolean
  /** The message that was looked for is not here: the list stays where it is. */
  settle: () => void
  scrollToEnd: () => void
}

interface Props {
  ref: Ref<ThreadHandle>
  conversation: string
  /** The newest first. */
  rows: Row[]
  /** The last message, once nothing newer is on its way: what the person has read when it is in view. */
  last: string | undefined
  /** It opens at a message, and not at the end. */
  opensAtMessage: boolean
  me: number | undefined
  typing: boolean
  /** Bringing older messages, or why they did not come. */
  older: { loading: boolean; failed: boolean; load: () => void }
  /** The composer, which floats over the end of the thread and rises with the keyboard. */
  footer: ReactNode
  /** Over the composer, such as a question about the conversation. */
  notice?: ReactNode
}

/** Thread is the list of messages, from the bottom of the screen up. It goes behind the header and the composer. */
export function Thread({
  ref,
  conversation,
  rows,
  last,
  opensAtMessage,
  me,
  typing,
  older,
  footer,
  notice
}: Props) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const { height: screen } = useWindowDimensions()
  // What the header and the composer cover of the list.
  const { top } = useArea()
  const foot = useSize()
  const list = useRef<FlatList<Row>>(null)
  // What the keyboard covers of the list, and how far its end is.
  const covered = useRef(0)
  const distance = useRef(0)
  const [places] = useState<Places>(() => new Map())
  const visible = useRef<Row[]>([])
  const jump = useJump(
    list,
    rows.map(({ key }) => key)
  )
  const [atEnd, setAtEnd] = useState(!opensAtMessage)
  const [endVisible, setEndVisible] = useState(!opensAtMessage)
  const [arrived, setArrived] = useState(0)
  const [blank, setBlank] = useState(0)
  const [day, setDay] = useState('')
  const [dragging, setDragging] = useState(false)

  // What came up in the place of the keyboard, such as the tray of the "+".
  const lift = useLift()

  useReadMark({ conversation, newest: last, endVisible })

  const scrollToEnd = (animated = true) => {
    jump.cancel()
    setAtEnd(true)
    setArrived(0)
    list.current?.scrollToOffset({ offset: -covered.current, animated })
  }

  /** What being where it is means: the end is before the person's eyes, near, or away. */
  const settle = () => {
    setEndVisible(distance.current <= END_SPACE)
    if (distance.current > NEAR_END) setAtEnd(false)
    else if (!jump.isJumping()) {
      setAtEnd(true)
      setArrived(0)
    }
  }

  useImperativeHandle(ref, () => ({
    scrollToEnd,
    settle,
    show: (uuid, kind) => {
      const row = rows.find((item) => 'message' in item && item.message.uuid === uuid)
      if (!row) return false
      setAtEnd(false)
      // Its beginning is seen, however tall it is.
      const position = () => {
        const height = places.get(row.key)?.height ?? 0
        const free = Math.max(0, screen - top - foot.height - height)
        return 1 - (top + free * SHOWN_AT) / (screen - height || 1)
      }
      jump.go(row.key, position, settle)
      flash(uuid, kind)
      return true
    }
  }))

  // The list does not take another function after it is drawn.
  const [onViewable] = useState(() => ({ viewableItems }: { viewableItems: { item: Row }[] }) => {
    visible.current = viewableItems.map(({ item }) => item)
    markSeen(visible.current)
  })

  /** The day of what is where the day floats. Nothing when the day's own chip is there. */
  const dayAt = (offset: number) => {
    const line = offset + screen - top - DATE_TOP - DATE_MIDDLE
    const row = visible.current.filter(({ key }) => (places.get(key)?.y ?? Infinity) <= line).at(-1)
    return row && 'message' in row ? dayName(row.message.created_at) : ''
  }

  // The list grows from the bottom up. What the person opens in a message goes on down from the line they were
  // reading, as in the web; at the end, the end is what stays in sight.
  const onGrow = (height: number) => {
    const offset = distance.current - covered.current + height
    if (distance.current > NEAR_END) list.current?.scrollToOffset({ offset, animated: false })
  }

  const newest = rows[0]?.key
  const settled = useDeferredValue(newest)
  const freshRows =
    settled === newest
      ? 0
      : Math.max(
          0,
          rows.findIndex(({ key }) => key === settled)
        )

  const before = useRef(newest)
  useEffect(() => {
    const known = before.current ? rows.findIndex(({ key }) => key === before.current) : -1
    before.current = newest
    if (known <= 0) return
    const fresh = rows.slice(0, known).filter((row) => 'message' in row)
    const mine = fresh.some((row) => row.kind === 'message' && row.message.sender_id === me)
    if (mine) scrollToEnd()
    else if (!atEnd) setArrived((count) => count + fresh.length)
    // Only what arrives matters here, and not where the list is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newest])

  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { y } = nativeEvent.contentOffset
    distance.current = y + covered.current
    setDay(dayAt(y))
    settle()
  }

  return (
    <PlacesContext value={places}>
      <FlatList
        ref={list}
        inverted
        data={rows}
        keyExtractor={({ key }) => key}
        renderItem={({ item, index }) => (
          <ThreadRow row={item} fresh={index < freshRows} onGrow={onGrow} />
        )}
        CellRendererComponent={Cell}
        renderScrollComponent={(props) => (
          <ChatScrollView
            {...props}
            offset={(footer ? insets.bottom : 0) + blank}
            extraContentPadding={lift.extra}
            onContentInsetChange={({ top: height }) => {
              covered.current = height
            }}
          />
        )}
        // At the end what arrives pushes the rest up; away from it what is being read stays where it is.
        maintainVisibleContentPosition={atEnd ? undefined : STAY}
        // Turned over: its top is the end of the screen.
        scrollIndicatorInsets={{ top: foot.height, bottom: top }}
        contentContainerStyle={[styles.content, { paddingBottom: top }]}
        ListHeaderComponentStyle={styles.grow}
        ListHeaderComponent={
          <View style={styles.grow}>
            {typing ? <TypingBubble /> : null}
            <View style={{ height: END_SPACE + foot.height }} />
            <View
              style={styles.grow}
              onLayout={({ nativeEvent }) => setBlank(nativeEvent.layout.height)}
            />
          </View>
        }
        ListFooterComponent={<Older {...older} />}
        onEndReached={() => {
          if (!older.failed) older.load()
        }}
        onEndReachedThreshold={1}
        onScroll={onScroll}
        onScrollToIndexFailed={jump.onScrollToIndexFailed}
        onScrollBeginDrag={() => {
          jump.cancel()
          lift.close()
          setDragging(true)
        }}
        onScrollEndDrag={() => setDragging(false)}
        onMomentumScrollBegin={() => setDragging(true)}
        onMomentumScrollEnd={() => setDragging(false)}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={VIEWABLE}
        initialNumToRender={14}
        windowSize={11}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        accessibilityRole="list"
      />
      {rows.length ? null : (
        <View style={[styles.date, { top: top + DATE_TOP }]}>
          <DayChip label={t('globals.messages.noMessagesYet')} />
        </View>
      )}
      <FloatingDate day={older.loading ? '' : day} moving={dragging} top={top + DATE_TOP} />
      <Animated.View style={[styles.foot, lift.style]} pointerEvents="box-none">
        {atEnd ? null : <ToEnd count={arrived} onPress={() => scrollToEnd()} />}
        <View
          {...foot.view}
          style={[Boolean(footer) && styles.ground, { paddingBottom: insets.bottom }]}
        >
          {notice}
          <Raised value={lift.raised}>{footer}</Raised>
        </View>
      </Animated.View>
    </PlacesContext>
  )
}

const STAY = { minIndexForVisible: 0 }
const VIEWABLE = { itemVisiblePercentThreshold: 1 }

/** Older is over the first message known: more of them on their way, or a way to ask again. */
function Older({ loading, failed, load }: Props['older']) {
  const styles = useStyles()
  return (
    <View style={styles.older}>
      {loading ? (
        <View
          style={styles.olderSpinner}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={t('globals.terms.loading')}
        >
          <Spinner size={16} color="mutedForeground" />
        </View>
      ) : failed ? (
        <Button
          size="sm"
          variant="secondary"
          label={t('aiThread.loadOlder')}
          onPress={load}
          style={styles.olderButton}
        />
      ) : null}
    </View>
  )
}

/** FloatingDate says the day of what is at the top while the person goes back in the thread. */
export function FloatingDate({ day, moving, top }: { day: string; moving: boolean; top: number }) {
  const styles = useStyles()
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShown(moving), moving ? 0 : DATE_IDLE_MS)
    return () => clearTimeout(timer)
  }, [moving])
  if (!shown || !day) return null
  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(300)}
      style={[styles.date, { top }]}
      pointerEvents="none"
      accessibilityElementsHidden
    >
      <DayChip label={day} />
    </Animated.View>
  )
}

/** ToEnd goes back to the last message, and counts the ones that arrived meanwhile. */
export function ToEnd({ count, onPress }: { count: number; onPress: () => void }) {
  const styles = useStyles()
  const label = t('globals.messages.scrollToBottom')
  return (
    <Animated.View
      entering={ZoomIn.duration(200)}
      exiting={ZoomOut.duration(150)}
      style={styles.toEnd}
    >
      <IconButton
        icon="expand-more-rounded"
        size="icon-sm"
        label={count ? `${label}: ${t('aiThread.unreadCount', { count }, count)}` : label}
        onPress={onPress}
        style={styles.toEndCircle}
      />
      {count ? (
        <View style={styles.countPlace} pointerEvents="none">
          <UnreadBadge count={count} />
        </View>
      ) : null}
    </Animated.View>
  )
}

const useStyles = createStyles((colors) => ({
  content: { flexGrow: 1, paddingHorizontal: space(4) },
  grow: { flexGrow: 1 },
  older: { minHeight: space(1), alignItems: 'center' },
  olderSpinner: {
    marginVertical: space(2),
    padding: space(2),
    borderRadius: 999,
    backgroundColor: colors.chatBubbleIn
  },
  olderButton: { marginVertical: space(2), backgroundColor: colors.chatBubbleIn },
  date: { position: 'absolute', left: space(4), right: space(4) },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  ground: { backgroundColor: colors.chatWallpaper },
  // Over the composer, in line with what sends.
  toEnd: { position: 'absolute', right: 9, bottom: '100%', marginBottom: 25 },
  toEndCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.chatBubbleIn,
    boxShadow: shadows.small
  },
  // On the edge of the button.
  countPlace: { position: 'absolute', top: -9, left: 0, right: 0, alignItems: 'center' }
}))
