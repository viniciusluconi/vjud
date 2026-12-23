import type { ReactNode, Ref } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { type } from '@/theme/typography'
import { MAX_FONT_SCALE } from '@/ui/Text'
import { MessageField, type FieldHandle } from './MessageField'
import { FIELD, Round } from './Round'

const TEXT = type('base')
const LINE = 22
const LINES = 6
const PADDING = (FIELD - LINE) / 2

interface Props {
  ref?: Ref<FieldHandle>
  text: string
  onChange: (text: string) => void
  placeholder: string
  /** Over what is written, in the same glass: the message being answered. */
  quote?: ReactNode
  /** Something else is on its way: what is written waits. */
  busy?: boolean
  sending?: boolean
  onSend: () => void
}

/** AskBar is where an AI is written to: the field of a conversation, with only what sends beside it. */
export function AskBar({ ref, text, onChange, placeholder, quote, busy, sending, onSend }: Props) {
  const styles = useStyles()
  const { bottom } = useSafeAreaInsets()
  const { fontScale } = useWindowDimensions()
  // A field with one line, whose middle is also the button's, whatever the size of the iPhone's letters.
  const scale = Math.min(fontScale, MAX_FONT_SCALE)
  const height = Math.max(FIELD, LINE * scale + 2 * PADDING)
  return (
    <View style={[styles.bar, { paddingBottom: bottom + space(2) }]}>
      <View style={styles.field}>
        {quote}
        <MessageField
          ref={ref}
          value={text}
          onChangeText={onChange}
          onSelect={ignore}
          placeholder={placeholder}
          style={[styles.text, { maxHeight: LINES * LINE * scale + 2 * PADDING }]}
        />
      </View>
      <View style={[styles.beside, { height }]}>
        <Round
          main
          icon="send-rounded"
          label={t('globals.messages.send')}
          disabled={!text.trim() || busy}
          loading={sending}
          onPress={onSend}
        />
      </View>
    </View>
  )
}

const ignore = () => undefined

const useStyles = createStyles((colors) => ({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingLeft: space(4),
    paddingRight: 3,
    paddingTop: 10,
    backgroundColor: colors.chatWallpaper
  },
  field: {
    flex: 1,
    minHeight: FIELD,
    marginRight: 6,
    borderRadius: FIELD / 2,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.input,
    backgroundColor: colors.chatBubbleIn
  },
  text: { ...TEXT, paddingHorizontal: space(3), paddingVertical: PADDING },
  // The button stays by the last line.
  beside: { justifyContent: 'center' }
}))
