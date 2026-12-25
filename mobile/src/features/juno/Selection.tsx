import { useState, type ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import Animated, { FadeIn, FadeOut, useAnimatedStyle, withTiming } from 'react-native-reanimated'

import type { JunoMessage } from '@/api/types/juno'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { createStyles } from '@/theme'
import { ActionBar, BarAction } from '@/ui/ActionBar'
import { useAnnounce } from '@/ui/announce'
import { IconButton } from '@/ui/Button'
import { Mark } from '@/ui/controls'
import { Header } from '@/ui/Header'
import { askToRemove, copyAll, starAll } from './actions'
import { authorOf, previewOf } from './messages'

/** How far the messages go aside to leave room for the circles. */
const ASIDE = 36
const MOVE_MS = 200

/** SelectionHeader says how many messages are chosen, with the way out. */
export function SelectionHeader({ count, onLeave }: { count: number; onLeave: () => void }) {
  const text = t('juno.selected', { count }, count)
  useAnnounce(text)
  return (
    <Header
      overThread
      leave="close"
      title={text}
      leading={
        <IconButton
          header
          icon="close-rounded"
          label={t('globals.messages.cancel')}
          onPress={onLeave}
        />
      }
    />
  )
}

/** Selectable is a message of the thread which, while several are being chosen, is touched as a whole. */
export function Selectable({
  message,
  selecting,
  selected,
  onToggle,
  children
}: {
  message: JunoMessage
  selecting: boolean
  selected: boolean
  onToggle: () => void
  children: ReactNode
}) {
  const styles = useStyles()
  const moved = useAnimatedStyle(() => ({
    paddingLeft: withTiming(selecting ? ASIDE : 0, { duration: MOVE_MS })
  }))
  return (
    // Always there: taking it away would begin the bubble again, with what plays in it.
    <Pressable
      onPress={() => {
        haptics.selection()
        onToggle()
      }}
      disabled={!selecting}
      accessible={selecting}
      accessibilityRole={selecting ? 'checkbox' : undefined}
      accessibilityState={selecting ? { checked: selected } : undefined}
      accessibilityLabel={selecting ? `${authorOf(message)}: ${previewOf(message)}` : undefined}
    >
      {selecting ? (
        <Animated.View
          entering={FadeIn.duration(MOVE_MS)}
          exiting={FadeOut.duration(MOVE_MS)}
          style={styles.circle}
        >
          <Mark checked={selected} />
        </Animated.View>
      ) : null}
      <Animated.View style={moved}>
        <View pointerEvents={selecting ? 'none' : 'auto'}>{children}</View>
      </Animated.View>
    </Pressable>
  )
}

/** SelectionBar takes the place of the field, with what is done to all the chosen messages. */
export function SelectionBar({
  messages,
  onDone
}: {
  messages: JunoMessage[]
  /** It was done: the selection ends. */
  onDone: () => void
}) {
  const [starring, setStarring] = useState(false)
  const disabled = !messages.length || starring
  const star = async () => {
    setStarring(true)
    const done = await starAll(messages)
    setStarring(false)
    if (done) onDone()
  }
  return (
    <ActionBar inset={false}>
      <BarAction
        icon="star-outline-rounded"
        word={t('juno.star')}
        disabled={disabled}
        busy={starring}
        onPress={() => void star()}
      />
      <BarAction
        icon="content-copy-outline-rounded"
        word={t('globals.terms.copy')}
        disabled={disabled}
        onPress={() => void copyAll(messages).then(onDone)}
      />
      <BarAction
        icon="delete-outline-rounded"
        word={t('globals.messages.delete')}
        disabled={disabled}
        onPress={() => void askToRemove(messages).then((removed) => removed && onDone())}
      />
    </ActionBar>
  )
}

const useStyles = createStyles(() => ({
  circle: { position: 'absolute', left: 0, top: 0, bottom: 0, justifyContent: 'center' }
}))
