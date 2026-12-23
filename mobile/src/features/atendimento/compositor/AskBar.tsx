import type { ReactNode, Ref } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { type } from '@/theme/typography'
import { Glass, hasGlass } from '@/ui/Glass'
import { MAX_FONT_SCALE } from '@/ui/Text'
import { EdgeEffect } from '../../../../modules/visualizador'
import { MessageField, type FieldHandle } from './MessageField'
import { Round, ROUND } from './Round'

const TEXT = type('base')
const LINE = 22
const LINES = 6
const PADDING = (ROUND - LINE) / 2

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
  const height = Math.max(ROUND, LINE * scale + 2 * PADDING)
  return (
    <View
      pointerEvents="box-none"
      style={[styles.bar, !hasGlass && styles.ground, { paddingBottom: bottom + space(2) }]}
    >
      {hasGlass ? <EdgeEffect own soft edge="bottom" style={StyleSheet.absoluteFill} /> : null}
      <Glass style={styles.field}>
        {quote}
        <MessageField
          ref={ref}
          value={text}
          onChangeText={onChange}
          onSelect={ignore}
          placeholder={placeholder}
          style={[styles.text, { maxHeight: LINES * LINE * scale + 2 * PADDING }]}
        />
      </Glass>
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
    gap: space(2),
    paddingHorizontal: space(4),
    paddingTop: space(2)
  },
  ground: { backgroundColor: colors.chatWallpaper },
  field: { flex: 1, minHeight: ROUND, borderRadius: ROUND / 2 },
  text: { ...TEXT, paddingHorizontal: space(3.5), paddingVertical: PADDING },
  // The button stays by the last line.
  beside: { justifyContent: 'center' }
}))
