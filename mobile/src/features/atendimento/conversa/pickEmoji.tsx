import { useEffect, useRef, type ComponentRef } from 'react'
import { Pressable, StyleSheet, TextInput } from 'react-native'

import { t } from '@/i18n'
import { useEmojiKeyboard } from '@/lib/useEmojiKeyboard'
import { createStyles } from '@/theme'
import { present, type OverlayProps } from '@/ui/overlay'

/** pickEmoji opens the iPhone's keyboard on its emoji, for one of them. Undefined when the person closes it. */
export const pickEmoji = () => present<string>((overlay) => <EmojiPicker {...overlay} />)

const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u

/** EmojiPicker is a field that is not seen: the first emoji written in it is the one chosen. */
function EmojiPicker({ visible, close, onClosed }: OverlayProps<string>) {
  const styles = useStyles()
  const field = useRef<ComponentRef<typeof TextInput>>(null)
  const keyboard = useEmojiKeyboard()
  const { open } = keyboard
  useEffect(() => {
    void open().then((shown) => (shown ? field.current?.focus() : close()))
    // Once, as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!visible) onClosed()
  }, [visible, onClosed])
  return (
    <Pressable
      style={StyleSheet.absoluteFill}
      onPress={() => close()}
      accessibilityRole="button"
      accessibilityLabel={t('globals.messages.close')}
    >
      <TextInput
        ref={field}
        value=""
        onChangeText={(text) => {
          if (EMOJI.test(text)) close(text)
        }}
        onBlur={() => close()}
        accessibilityLabel={t('globals.messages.addEmoji')}
        caretHidden
        style={styles.field}
      />
    </Pressable>
  )
}

const useStyles = createStyles(() => ({
  field: { position: 'absolute', bottom: 0, width: 1, height: 1, opacity: 0 }
}))
