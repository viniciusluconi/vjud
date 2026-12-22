import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactElement,
  type Ref
} from 'react'
import { FlatList, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native'
import { KeyboardStickyView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { dayName } from '@/lib/dates'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { ChatScrollView } from '../conversa/ChatScrollView'
import { Chip, DayChip } from '../conversa/Bubble'
import type { ThreadRow } from './thread'

// This close to the end, what arrives keeps it in sight.
const NEAR_END = 120
const FIRST_ROWS = 12
const LANDING_TRIES = 8
const LANDING_MS = 50
// Where a row is put on the screen. The list counts from the bottom.
const TOP = 1
const MIDDLE = 0.5

export interface ThreadHandle {
  /** Goes to a message. False when it is not loaded. */
  show: (uuid: UUID) => boolean
  scrollToEnd: () => void
}

interface Props {
  ref: Ref<ThreadHandle>
  /** The newest first: the list grows from the bottom of the screen up. */
  rows: ThreadRow[]
  /** How many messages were not read when the thread was opened. */
  unread: number
  renderBubble: (row: ThreadRow) => ReactElement
  older: { has: boolean; loading: boolean; failed: boolean; load: () => void }
  /** The field to write in, which rises with the keyboard. */
  footer: ReactElement | null
}

/** AssistantThread is the list of messages. It opens at the first one that was not read, or at the end. */
export function AssistantThread({ ref, rows, unread, renderBubble, older, footer }: Props) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const list = useRef<FlatList<ThreadRow>>(null)
  // What the keyboard covers of the list.
  const covered = useRef(0)
  const [atEnd, setAtEnd] = useState(true)
  const [blank, setBlank] = useState(0)

  const known = useRef(rows)
  useEffect(() => {
    known.current = rows
  }, [rows])

  // The place of a row is a guess until the ones around it are drawn, so it is asked for again until it settles.
  const landing = useRef<ReturnType<typeof setTimeout>>(undefined)
  const land = (uuid: UUID, viewPosition: number, tries = LANDING_TRIES) => {
    clearTimeout(landing.current)
    const index = known.current.findIndex(({ message }) => message.uuid === uuid)
    if (index >= 0) list.current?.scrollToIndex({ index, viewPosition, animated: false })
    if (tries) landing.current = setTimeout(() => land(uuid, viewPosition, tries - 1), LANDING_MS)
  }
  useEffect(() => () => clearTimeout(landing.current), [])

  useImperativeHandle(ref, () => ({
    show: (uuid) => {
      if (!rows.some(({ message }) => message.uuid === uuid)) return false
      land(uuid, MIDDLE)
      return true
    },
    scrollToEnd: () => {
      clearTimeout(landing.current)
      list.current?.scrollToOffset({ offset: -covered.current, animated: true })
    }
  }))

  const firstUnread = rows.findIndex((row) => row.unread)
  const moved = useRef(false)
  useEffect(() => {
    // Only when it opens: from then on the person is the one who moves the list.
    if (moved.current || firstUnread < 0) return
    moved.current = true
    land(rows[firstUnread]!.message.uuid, TOP)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstUnread])

  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) =>
    setAtEnd(nativeEvent.contentOffset.y + covered.current < NEAR_END)

  return (
    <View style={styles.fill}>
      <FlatList
        ref={list}
        inverted
        data={rows}
        keyExtractor={({ message }) => message.uuid}
        renderItem={({ item }) => (
          <View style={item.first ? styles.run : styles.same}>
            {item.day ? (
              <View style={styles.chip}>
                <DayChip label={dayName(item.message.created_at)} />
              </View>
            ) : null}
            {item.unread ? (
              <View style={styles.chip}>
                <DayChip round label={t('aiThread.unreadDivider', unread)} />
              </View>
            ) : null}
            {renderBubble(item)}
          </View>
        )}
        renderScrollComponent={(props) => (
          <ChatScrollView
            {...props}
            offset={(footer ? insets.bottom : 0) + blank}
            onContentInsetChange={({ top }) => {
              covered.current = top
            }}
          />
        )}
        // At the end what arrives pushes the rest up; away from it what is being read stays where it is.
        maintainVisibleContentPosition={atEnd ? undefined : STAY}
        contentContainerStyle={styles.content}
        ListHeaderComponentStyle={styles.grow}
        ListHeaderComponent={
          <View style={styles.grow}>
            <View style={{ height: footer ? space(6) : space(6) + insets.bottom }} />
            <View
              style={styles.grow}
              onLayout={({ nativeEvent }) => setBlank(nativeEvent.layout.height)}
            />
          </View>
        }
        ListFooterComponent={<Start older={older} empty={!rows.length} />}
        onEndReached={() => {
          if (!older.failed) older.load()
        }}
        onScroll={onScroll}
        onScrollBeginDrag={() => {
          moved.current = true
          clearTimeout(landing.current)
        }}
        onScrollToIndexFailed={({ index, averageItemLength }) =>
          list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false })
        }
        initialNumToRender={Math.max(FIRST_ROWS, firstUnread + 3)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        accessibilityRole="list"
      />
      {footer ? (
        <KeyboardStickyView offset={{ opened: insets.bottom }}>
          <View style={{ paddingBottom: insets.bottom }}>{footer}</View>
        </KeyboardStickyView>
      ) : null}
    </View>
  )
}

const STAY = { minIndexForVisible: 0 }

/** Start is over the first message known: older ones on their way or, at the very beginning, what this is for. */
function Start({ older, empty }: { older: Props['older']; empty: boolean }) {
  const styles = useStyles()
  if (older.loading) {
    return (
      <View
        style={styles.start}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t('globals.terms.loading')}
      >
        <Spinner size={20} color="mutedForeground" />
      </View>
    )
  }
  if (older.has) {
    return (
      <View style={styles.start}>
        <Button size="sm" variant="ghost" label={t('aiThread.loadOlder')} onPress={older.load} />
      </View>
    )
  }
  return (
    <View style={styles.start}>
      <Chip>
        <Text size="xs" color="mutedForeground" align="center" style={styles.intro}>
          <Icon name="info-outline-rounded" size={12} color="mutedForeground" />{' '}
          {t('app.assistant.intro')}
        </Text>
      </Chip>
      {empty ? (
        <Text color="mutedForeground" align="center" style={styles.empty}>
          {t('aiThread.emptyThread')}
        </Text>
      ) : null}
    </View>
  )
}

const useStyles = createStyles(() => ({
  fill: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: space(4) },
  grow: { flexGrow: 1 },
  run: { marginTop: space(3) },
  same: { marginTop: space(0.5) },
  chip: { marginBottom: space(3) },
  start: { alignItems: 'center', paddingTop: space(3) },
  intro: { lineHeight: 20 },
  empty: { marginTop: space(6), paddingHorizontal: space(4) }
}))
