import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
  type Ref
} from 'react'
import {
  FlatList,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent
} from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { useToday } from '@/lib/clock'
import { dayName } from '@/lib/dates'
import { createStyles, space } from '@/theme'
import { useArea } from '@/ui/area'
import { Button } from '@/ui/Button'
import { useSize } from '@/ui/Screen'
import { Spinner } from '@/ui/Spinner'
import { ThreadFade } from '@/ui/ThreadFade'
import { ErrorNote } from '@/ui/states'
import { Raised, useLift } from '../compositor/raised'
import { DayChip, GAPS } from '../conversa/Bubble'
import { ChatScrollView } from '../conversa/ChatScrollView'
import { Cell, FloatingDate, PlacesContext, ToEnd, type Places } from '../conversa/Thread'
import { FlashLight } from '../conversa/ThreadRow'
import { useJump } from '../conversa/useJump'
import type { Listed, ThreadRow } from './thread'

// This close to the end, what arrives keeps it in sight.
const NEAR_END = 100
const FIRST_ROWS = 12
// The room after the last message, before the field.
const END_SPACE = 18
// Where a message that was looked for is put, of what the bars leave of the screen.
const SHOWN_AT = 0.25
// Where the day floats, under the end of the bar, and the middle of its height.
const DATE_TOP = 13
const DATE_MIDDLE = 9

export interface ThreadHandle {
  /** Goes to a message. False when it is not loaded. */
  show: (uuid: UUID) => boolean
  scrollToEnd: () => void
}

/** A message or, over it, the line of what was not read and the day it begins. */
interface Line<M extends Listed> {
  key: string
  kind: 'message' | 'unread' | 'day'
  row: ThreadRow<M>
}

const linesOf = <M extends Listed>(rows: ThreadRow<M>[]) =>
  rows.flatMap((row): Line<M>[] => [
    { key: row.key, kind: 'message', row },
    ...(row.unread ? [{ key: 'unread', kind: 'unread' as const, row }] : []),
    ...(row.day ? [{ key: `day ${row.key}`, kind: 'day' as const, row }] : [])
  ])

interface Older {
  has: boolean
  loading: boolean
  error: Error | null
  load: () => void
}

interface Props<M extends Listed> {
  ref: Ref<ThreadHandle>
  /** The newest first: the list grows from the bottom of the screen up. */
  rows: ThreadRow<M>[]
  /** How many messages were not read when the thread was opened. */
  unread?: number
  renderBubble: (row: ThreadRow<M>) => ReactElement
  older: Older
  /** What is over the very first message, such as what the thread is for. */
  beginning: ReactNode
  /** A bar that floats over the end of the messages and rises with what takes the keyboard's place. */
  footer?: ReactNode
}

/**
 * AssistantThread is the list of messages, which goes behind the bar and the field. It opens at the first one that was
 * not read, or at the end.
 */
export function AssistantThread<M extends Listed>({
  ref,
  rows,
  unread = 0,
  renderBubble,
  older,
  beginning,
  footer
}: Props<M>) {
  const styles = useStyles()
  const today = useToday()
  const insets = useSafeAreaInsets()
  const { height: screen } = useWindowDimensions()
  const area = useArea()
  const foot = useSize()
  const lift = useLift()
  const { top } = area
  // The bar is the thread's, or the screen's.
  const bar = footer ? foot.height : area.footer
  const bottom = footer ? foot.height : area.bottom
  const list = useRef<FlatList<Line<M>>>(null)
  // What the keyboard covers of the list.
  const covered = useRef(0)
  const [places] = useState<Places>(() => new Map())
  const visible = useRef<Line<M>[]>([])
  const lines = linesOf(rows)
  const jump = useJump(
    list,
    lines.map(({ key }) => key)
  )
  const [atEnd, setAtEnd] = useState(true)
  const [blank, setBlank] = useState(0)
  const [day, setDay] = useState('')
  const [dragging, setDragging] = useState(false)
  // The last message there was when the person was at the end.
  const newest = rows[0]?.key
  const [seen, setSeen] = useState(newest)
  if (atEnd && seen !== newest) setSeen(newest)
  const arrived = Math.max(
    0,
    rows.findIndex(({ key }) => key === seen)
  )

  /** Where a line goes, from the top of what the bars leave of the screen. */
  const at = (key: string, part: number) => () => {
    const height = places.get(key)?.height ?? 0
    const free = Math.max(0, screen - top - bottom - height)
    return 1 - (top + free * part) / (screen - height || 1)
  }
  const scrollToEnd = () => {
    jump.cancel()
    setAtEnd(true)
    list.current?.scrollToOffset({ offset: -covered.current, animated: true })
  }
  useImperativeHandle(ref, () => ({
    show: (uuid) => {
      if (!rows.some(({ key }) => key === uuid)) return false
      setAtEnd(false)
      jump.go(uuid, at(uuid, SHOWN_AT))
      return true
    },
    scrollToEnd
  }))

  const firstUnread = lines.findIndex(({ kind }) => kind === 'unread')
  const moved = useRef(false)
  useEffect(() => {
    // Only when it opens: from then on the person is the one who moves the list.
    if (moved.current || firstUnread < 0) return
    moved.current = true
    jump.go('unread', at('unread', 0))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstUnread])

  // The list does not take another function after it is drawn.
  const [onViewable] = useState(
    () =>
      ({ viewableItems }: { viewableItems: { item: Line<M> }[] }) => {
        visible.current = viewableItems.map(({ item }) => item)
      }
  )

  /** The day of what is where the day floats. Nothing when the day's own chip is there. */
  const dayAt = (offset: number) => {
    const height = offset + screen - top - DATE_TOP - DATE_MIDDLE
    const line = visible.current.filter(({ key }) => (places.get(key)?.y ?? Infinity) <= height)
    const highest = line.at(-1)
    return highest?.kind === 'message' ? dayName(highest.row.message.created_at) : ''
  }

  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { y } = nativeEvent.contentOffset
    setDay(dayAt(y))
    setAtEnd(y + covered.current < NEAR_END)
  }

  return (
    <PlacesContext value={places}>
      <FlatList
        ref={list}
        inverted
        data={lines}
        keyExtractor={({ key }) => key}
        renderItem={({ item: { kind, row } }) =>
          kind === 'day' ? (
            <View style={styles.day}>
              <DayChip label={dayName(row.message.created_at, today)} />
            </View>
          ) : kind === 'unread' ? (
            <View style={styles.run}>
              <DayChip round label={t('aiThread.unreadDivider', unread)} />
            </View>
          ) : (
            <View style={row.first ? styles.run : styles.same}>
              {renderBubble(row)}
              <FlashLight uuid={row.key} />
            </View>
          )
        }
        CellRendererComponent={Cell}
        renderScrollComponent={(props) => (
          <ChatScrollView
            {...props}
            offset={(bar ? insets.bottom : 0) + blank}
            extraContentPadding={lift.extra}
            onContentInsetChange={({ top: height }) => {
              covered.current = height
            }}
          />
        )}
        // At the end what arrives pushes the rest up; away from it what is being read stays where it is.
        maintainVisibleContentPosition={atEnd ? undefined : STAY}
        // Turned over: its top is the end of the screen.
        scrollIndicatorInsets={{ top: bottom, bottom: top }}
        contentContainerStyle={[styles.content, { paddingBottom: top }]}
        ListHeaderComponentStyle={styles.grow}
        ListHeaderComponent={
          <View style={styles.grow}>
            <View style={{ height: END_SPACE + bottom }} />
            <View
              style={styles.grow}
              onLayout={({ nativeEvent }) => setBlank(nativeEvent.layout.height)}
            />
          </View>
        }
        ListFooterComponent={<Start older={older}>{beginning}</Start>}
        onEndReached={() => {
          if (!older.error) older.load()
        }}
        onScroll={onScroll}
        onScrollBeginDrag={() => {
          moved.current = true
          jump.cancel()
          lift.close()
          setDragging(true)
        }}
        onScrollEndDrag={() => setDragging(false)}
        onMomentumScrollBegin={() => setDragging(true)}
        onMomentumScrollEnd={() => setDragging(false)}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={VIEWABLE}
        onScrollToIndexFailed={jump.onScrollToIndexFailed}
        initialNumToRender={Math.max(FIRST_ROWS, firstUnread + 3)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        accessibilityRole="list"
      />
      <FloatingDate day={older.loading ? '' : day} moving={dragging} top={top + DATE_TOP} />
      <Animated.View style={[styles.over, lift.style]} pointerEvents="box-none">
        {atEnd ? null : <ToEnd count={arrived} onPress={scrollToEnd} />}
        {footer ? (
          <View {...foot.view} style={{ paddingBottom: insets.bottom }} pointerEvents="box-none">
            <ThreadFade edge="bottom" />
            <Raised value={lift.raised}>{footer}</Raised>
          </View>
        ) : (
          // As tall as the screen's own bar, which the button is over.
          <View style={{ height: bottom }} pointerEvents="none" />
        )}
      </Animated.View>
    </PlacesContext>
  )
}

const STAY = { minIndexForVisible: 0 }
const VIEWABLE = { itemVisiblePercentThreshold: 1 }

/** Start is over the first message known: older ones on their way or, at the very beginning, what is there. */
function Start({ older, children }: { older: Older; children: ReactNode }) {
  const styles = useStyles()
  if (older.loading) {
    return (
      <View
        style={styles.start}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t('globals.terms.loading')}
      >
        <View style={styles.spinner}>
          <Spinner size={16} color="mutedForeground" />
        </View>
      </View>
    )
  }
  if (older.error) {
    return (
      <View style={styles.failed}>
        <ThreadNote error={older.error} onRetry={older.load} />
      </View>
    )
  }
  if (older.has) {
    return (
      <View style={styles.start}>
        <Button
          size="sm"
          variant="secondary"
          label={t('aiThread.loadOlder')}
          onPress={older.load}
          style={styles.more}
        />
      </View>
    )
  }
  return <View style={styles.start}>{children}</View>
}

/** NoteUnderHeader says it right under the bar, over the messages. */
export function NoteUnderHeader(props: ComponentProps<typeof ErrorNote>) {
  const styles = useStyles()
  const { top } = useArea()
  return (
    <View style={[styles.under, { top: top + space(2) }]}>
      <ThreadNote {...props} />
    </View>
  )
}

/** ThreadNote says what went wrong, over a fill of its own: the messages and the drawing would be seen through it. */
function ThreadNote(props: ComponentProps<typeof ErrorNote>) {
  const styles = useStyles()
  return (
    <View style={styles.note}>
      <ErrorNote {...props} />
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  content: { flexGrow: 1, paddingHorizontal: space(4) },
  grow: { flexGrow: 1 },
  // The space over a bubble tells whether it goes on with the run above it.
  run: { marginTop: GAPS.other },
  same: { marginTop: GAPS.same },
  day: { marginTop: 36, marginBottom: 1 },
  over: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  start: { alignItems: 'center', gap: GAPS.other, paddingTop: GAPS.other },
  spinner: { padding: space(2), borderRadius: 999, backgroundColor: colors.chatBubbleIn },
  more: { backgroundColor: colors.chatBubbleIn },
  failed: { paddingTop: GAPS.other },
  under: { position: 'absolute', left: space(4), right: space(4) },
  note: { borderRadius: 20, borderCurve: 'continuous', backgroundColor: colors.card }
}))
