import { useKeepAwake } from 'expo-keep-awake'
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { View, type LayoutChangeEvent, type NativeScrollEvent } from 'react-native'
import {
  KeyboardAwareScrollView,
  useKeyboardState,
  type KeyboardAwareScrollViewRef
} from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { createStyles, space } from '@/theme'
import { useAnnounce } from '@/ui/announce'
import { Button, IconButton, type ButtonVariant } from '@/ui/Button'
import { NoteBox } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { useHasOverlay } from '@/ui/overlay'
import { Screen } from '@/ui/Screen'
import { Text } from '@/ui/Text'

/** The button that sends an order: the last thing of its review. */
export interface FinalButton {
  label: string
  icon?: IconName
  variant?: ButtonVariant
  /** Everything the review asks for is filled in. */
  ready: boolean
  /** What it waits for while it is not. */
  missing?: string
  onPress: () => void
}

interface Props {
  title: string
  onClose: () => void
  /** What is being read before the review can be drawn. */
  loading?: string
  /** The court is being asked about what is already drawn. */
  asking?: boolean
  /** The order is on its way: the screen cannot be left. */
  sending?: boolean
  /** How many times something was filled in. */
  changes?: number
  /** How the sending goes, when it is more than one request. */
  progress?: string
  final?: FinalButton | false
  scroll?: Ref<KeyboardAwareScrollViewRef>
  children?: ReactNode
}

// How much of the end may still be hidden for the review to count as read: less than its last note.
const END = 48
const PAUSE_MS = 1200

/**
 * CourtScreen is the frame of every act at a court: what will be done, scrolling between a fixed title and the
 * button that does it. An order cannot be undone, so its button only works with the end of the review on the
 * screen, where it says what is being authorised.
 */
export function CourtScreen({
  title,
  onClose,
  loading = '',
  asking = false,
  sending = false,
  changes = 0,
  progress,
  final,
  scroll,
  children
}: Props) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const [atEnd, measures] = useAtEnd()
  const typing = useKeyboardState((state) => state.isVisible)
  const covered = useHasOverlay()
  const free = useFree(final && final.ready && atEnd && !typing && !covered, changes)
  const bottom = Math.max(insets.bottom, space(3))
  const waiting =
    final &&
    (sending
      ? (progress ?? t('app.court.sending'))
      : !final.ready
        ? final.missing
        : !atEnd && t('app.court.readAll'))
  useAnnounce(sending && waiting)
  return (
    <Screen
      header={
        <Header
          title={
            <Text size="lg" weight="semibold" accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
          }
          actions={
            <IconButton
              header
              icon="close-rounded"
              label={t('globals.messages.close')}
              disabled={sending}
              onPress={onClose}
            />
          }
        />
      }
    >
      <KeyboardAwareScrollView
        ref={scroll}
        testID="conferencia"
        style={styles.scroll}
        contentContainerStyle={[styles.body, !final && { paddingBottom: bottom + space(1) }]}
        bottomOffset={space(6)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        scrollEventThrottle={16}
        {...measures}
      >
        {loading ? <NoteBox tone="progress">{loading}</NoteBox> : null}
        {loading || asking || sending ? <Awake /> : null}
        {children}
      </KeyboardAwareScrollView>
      {final ? (
        <View style={[styles.footer, { paddingBottom: bottom }]}>
          {waiting ? (
            <Text size="xs" color="mutedForeground" style={styles.waiting}>
              {waiting}
            </Text>
          ) : null}
          <Button
            label={final.label}
            icon={final.icon}
            variant={final.variant}
            loading={sending}
            disabled={!free}
            onPress={final.onPress}
            style={styles.final}
          />
        </View>
      ) : null}
    </Screen>
  )
}

/** Awake keeps the screen on. An iPhone that locks itself drops what is being asked, and a court takes its time. */
function Awake() {
  // It may go before the phone has answered that it stays on.
  useKeepAwake(undefined, { suppressDeactivateWarnings: true })
  return null
}

/** useAtEnd tells whether the end of a scrolling view is on the screen. */
function useAtEnd() {
  const [atEnd, setAtEnd] = useState(false)
  const sizes = useRef({ view: 0, content: 0, offset: 0 })
  const measure = (change: Partial<typeof sizes.current>) => {
    const { view, content, offset } = Object.assign(sizes.current, change)
    setAtEnd(view > 0 && content > 0 && offset + view >= content - END)
  }
  const onScroll = ({ nativeEvent }: { nativeEvent: NativeScrollEvent }) =>
    measure({ offset: nativeEvent.contentOffset.y })
  return [
    atEnd,
    {
      onLayout: ({ nativeEvent }: LayoutChangeEvent) =>
        measure({ view: nativeEvent.layout.height }),
      onContentSizeChange: (_width: number, height: number) => measure({ content: height }),
      onScroll,
      onMomentumScrollEnd: onScroll,
      onScrollEndDrag: onScroll
    }
  ] as const
}

/**
 * useFree frees the last button a moment after it could work and nothing changed. A touch meant for what was
 * there before, such as the option of a list that has just closed or a key of the keyboard, finds it still.
 */
function useFree(able = false, changes: number) {
  const [free, setFree] = useState(false)
  useEffect(() => {
    if (!able) return
    const timer = setTimeout(() => setFree(true), PAUSE_MS)
    return () => {
      clearTimeout(timer)
      setFree(false)
    }
  }, [able, changes])
  return able && free
}

const useStyles = createStyles((colors) => ({
  title: { flexShrink: 1, paddingLeft: space(1), paddingVertical: space(3) },
  scroll: { flex: 1 },
  body: { gap: space(4), paddingHorizontal: space(5), paddingVertical: space(4) },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space(2),
    paddingTop: space(3),
    paddingHorizontal: space(5),
    borderTopWidth: 1,
    borderTopColor: colors.border
  },
  waiting: { marginRight: 'auto' },
  final: { maxWidth: '100%' }
}))
