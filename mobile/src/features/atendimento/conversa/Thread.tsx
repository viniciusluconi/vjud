import {
  useDeferredValue,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref
} from 'react'
import { FlatList, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native'
import { KeyboardStickyView } from 'react-native-keyboard-controller'
import Animated, { Easing, FadeIn, FadeOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import { dayName } from '@/lib/dates'
import { createStyles, space } from '@/theme'
import { shadows } from '@/theme/effects'
import { Button, IconButton } from '@/ui/Button'
import { countText } from '@/ui/Badge'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { DayChip } from './Bubble'
import { ChatScrollView } from './ChatScrollView'
import { useReadMark } from './live'
import type { Row } from './rows'
import { flash, markSeen, ThreadRow } from './ThreadRow'
import { TypingBubble } from './TypingBubble'
import { useJump } from './useJump'

// How close to the end counts as being there, for what arrives to keep it in sight.
const NEAR_END = 100
// A message that was looked for is shown a quarter of the way down the screen. The list counts from the bottom.
const SHOWN_AT = 0.75
// The empty space after the last message: with it in view the person has read everything.
const END_SPACE = 40
const DATE_IDLE_MS = 1500

export interface ThreadHandle {
  /** Goes to a row and lights it up. */
  show: (uuid: string, kind: 'quoted' | 'found') => boolean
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
  /** The composer, which rises with the keyboard. Without it the thread takes the whole screen. */
  footer: ReactNode
  /** Between the thread and the composer, such as a question about the conversation. */
  notice?: ReactNode
}

/** Thread is the list of messages, from the bottom of the screen up. */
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
  const list = useRef<FlatList<Row>>(null)
  // What the keyboard covers of the list, and how far its end is.
  const covered = useRef(0)
  const distance = useRef(0)
  const jump = useJump(
    list,
    rows.map(({ key }) => key)
  )
  const [atEnd, setAtEnd] = useState(!opensAtMessage)
  const [endVisible, setEndVisible] = useState(!opensAtMessage)
  const [arrived, setArrived] = useState(0)
  const [blank, setBlank] = useState(0)
  const [top, setTop] = useState<Row>()
  const [dragging, setDragging] = useState(false)

  useReadMark({ conversation, newest: last, endVisible })

  const scrollToEnd = (animated = true) => {
    jump.cancel()
    setAtEnd(true)
    setArrived(0)
    list.current?.scrollToOffset({ offset: -covered.current, animated })
  }

  useImperativeHandle(ref, () => ({
    scrollToEnd,
    show: (uuid, kind) => {
      const row = rows.find((item) => 'message' in item && item.message.uuid === uuid)
      if (!row) return false
      setAtEnd(false)
      jump.go(row.key, SHOWN_AT, () => setEndVisible(distance.current <= END_SPACE))
      flash(uuid, kind)
      return true
    }
  }))

  // The list does not take another function after it is drawn.
  const [onViewable] = useState(() => ({ viewableItems }: { viewableItems: { item: Row }[] }) => {
    setTop(viewableItems.at(-1)?.item)
    markSeen(viewableItems.map(({ item }) => item))
  })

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
    distance.current = nativeEvent.contentOffset.y + covered.current
    setEndVisible(distance.current <= END_SPACE)
    if (distance.current > NEAR_END) setAtEnd(false)
    else if (!jump.isJumping()) {
      setAtEnd(true)
      setArrived(0)
    }
  }

  return (
    <View style={styles.fill}>
      <View style={styles.fill}>
        <FlatList
          ref={list}
          inverted
          data={rows}
          keyExtractor={({ key }) => key}
          renderItem={({ item, index }) => (
            <ThreadRow row={item} fresh={index < freshRows} onGrow={onGrow} />
          )}
          renderScrollComponent={(props) => (
            <ChatScrollView
              {...props}
              offset={(footer ? insets.bottom : 0) + blank}
              onContentInsetChange={({ top: height }) => {
                covered.current = height
              }}
            />
          )}
          // At the end what arrives pushes the rest up; away from it what is being read stays where it is.
          maintainVisibleContentPosition={atEnd ? undefined : STAY}
          contentContainerStyle={styles.content}
          ListHeaderComponentStyle={styles.grow}
          ListHeaderComponent={
            <View style={styles.grow}>
              {typing ? <TypingBubble /> : null}
              <View style={{ height: footer ? END_SPACE : Math.max(END_SPACE, insets.bottom) }} />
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
          <View style={styles.date}>
            <DayChip label={t('globals.messages.noMessagesYet')} />
          </View>
        )}
        <FloatingDate row={older.loading ? undefined : top} moving={dragging} />
      </View>
      <KeyboardStickyView offset={{ opened: insets.bottom }}>
        <View
          style={[styles.floating, !footer && { paddingBottom: insets.bottom }]}
          pointerEvents="box-none"
        >
          {atEnd ? null : <ToEnd count={arrived} onPress={() => scrollToEnd()} />}
        </View>
        {notice}
        {footer ? <View style={{ paddingBottom: insets.bottom }}>{footer}</View> : null}
      </KeyboardStickyView>
    </View>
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
function FloatingDate({ row, moving }: { row: Row | undefined; moving: boolean }) {
  const styles = useStyles()
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShown(moving), moving ? 0 : DATE_IDLE_MS)
    return () => clearTimeout(timer)
  }, [moving])
  // The day's own chip is already there.
  if (!shown || !row || !('message' in row)) return null
  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(300)}
      style={styles.date}
      pointerEvents="none"
      accessibilityElementsHidden
    >
      <DayChip label={dayName(row.message.created_at)} />
    </Animated.View>
  )
}

/** ToEnd goes back to the last message, and counts the ones that arrived meanwhile. */
function ToEnd({ count, onPress }: { count: number; onPress: () => void }) {
  const styles = useStyles()
  const label = t('globals.messages.scrollToBottom')
  return (
    <Animated.View
      entering={FadeIn.duration(200).easing(Easing.out(Easing.quad))}
      exiting={FadeOut.duration(150)}
      style={styles.toEnd}
    >
      <IconButton
        variant="outline"
        icon="expand-more-rounded"
        color="primary"
        label={count ? `${label}: ${t('aiThread.unreadCount', { count }, count)}` : label}
        onPress={onPress}
        style={styles.toEndButton}
      >
        {count ? (
          <View style={styles.count}>
            <Text size="xs" weight="medium" color="primaryForeground" tabular>
              {countText(count)}
            </Text>
          </View>
        ) : null}
      </IconButton>
    </Animated.View>
  )
}

const useStyles = createStyles((colors) => ({
  fill: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: space(4) },
  grow: { flexGrow: 1 },
  older: { minHeight: space(1), alignItems: 'center' },
  olderSpinner: {
    marginVertical: space(2),
    padding: space(2),
    borderRadius: 999,
    backgroundColor: colors.background,
    boxShadow: shadows.small
  },
  olderButton: { marginVertical: space(2) },
  date: { position: 'absolute', top: space(2), left: 0, right: 0 },
  floating: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '100%',
    alignItems: 'flex-end'
  },
  toEnd: { marginRight: space(6), marginBottom: space(5) },
  toEndButton: { backgroundColor: colors.background, boxShadow: shadows.large },
  count: {
    position: 'absolute',
    top: -space(1),
    right: -space(1),
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(1.5),
    borderRadius: 999,
    backgroundColor: colors.primary
  }
}))
