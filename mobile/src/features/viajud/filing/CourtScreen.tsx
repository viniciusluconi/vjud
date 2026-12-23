import { useKeepAwake } from 'expo-keep-awake'
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { View, type LayoutChangeEvent, type NativeScrollEvent } from 'react-native'
import { useKeyboardState, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller'

import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { createStyles, space } from '@/theme'
import { useAnnounce } from '@/ui/announce'
import { Button, IconButton, type ButtonVariant } from '@/ui/Button'
import { Glass } from '@/ui/Glass'
import { Header } from '@/ui/Header'
import { useHasOverlay } from '@/ui/overlay'
import { Footer, Screen } from '@/ui/Screen'
import { KeyboardAwareScrollView } from '@/ui/scroll'
import { Spinner } from '@/ui/Spinner'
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
  const [atEnd, measures] = useAtEnd()
  const typing = useKeyboardState((state) => state.isVisible)
  const covered = useHasOverlay()
  const free = useFree(final && final.ready && atEnd && !typing && !covered, changes)
  const waiting =
    final &&
    (sending
      ? (progress ?? t('app.court.sending'))
      : !final.ready
        ? final.missing
        : !atEnd && t('app.court.readAll'))
  useAnnounce(loading || (sending && waiting))
  return (
    <Screen
      header={
        <Header
          title={title}
          leave="close"
          leading={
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
      footer={
        final ? (
          <Footer>
            <Waiting text={waiting || ''} />
            <Button
              block
              size="lg"
              label={final.label}
              icon={final.icon}
              variant={final.variant}
              loading={sending}
              disabled={!free}
              onPress={final.onPress}
            />
          </Footer>
        ) : null
      }
    >
      <KeyboardAwareScrollView
        ref={scroll}
        testID="conferencia"
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        scrollEventThrottle={16}
        {...measures}
      >
        {loading ? <Reading text={loading} /> : null}
        {loading || asking || sending ? <Awake /> : null}
        {children}
      </KeyboardAwareScrollView>
    </Screen>
  )
}

/** Waiting says over the last button what it waits for. Its place is kept, or the end of the review would move. */
function Waiting({ text }: { text: string }) {
  const styles = useStyles()
  if (!text) {
    return (
      <View style={styles.waiting}>
        <Text size="xs" accessible={false}>
          {' '}
        </Text>
      </View>
    )
  }
  return (
    <Glass style={styles.waiting}>
      <Text size="xs" weight="medium" align="center">
        {text}
      </Text>
    </Glass>
  )
}

/** Reading takes the place of the review while what goes in it is read. */
function Reading({ text }: { text: string }) {
  const styles = useStyles()
  return (
    <View
      style={styles.reading}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={text}
    >
      <Spinner size={20} color="mutedForeground" />
      <Text color="mutedForeground" align="center">
        {text}
      </Text>
    </View>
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

const useStyles = createStyles(() => ({
  body: {
    flexGrow: 1,
    gap: space(6),
    paddingHorizontal: space(4),
    paddingTop: space(2),
    paddingBottom: space(4)
  },
  reading: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: space(3) },
  waiting: {
    alignSelf: 'center',
    paddingHorizontal: space(3),
    paddingVertical: space(1.5),
    borderRadius: 15
  }
}))
