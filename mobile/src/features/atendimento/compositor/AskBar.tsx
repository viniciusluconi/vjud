import type { ReactNode, Ref } from 'react'
import { useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { type } from '@/theme/typography'
import { Glass, OnGlass } from '@/ui/Glass'
import { MAX_FONT_SCALE } from '@/ui/Text'
import { ThreadFade } from '@/ui/ThreadFade'
import { MessageField, type FieldHandle } from './MessageField'
import { barPadding, EDGE, FIELD, GAP, Round } from './Round'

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
    <View style={[styles.bar, { paddingBottom: bottom + barPadding.paddingBottom }]}>
      <ThreadFade edge="bottom" />
      <Glass style={styles.field}>
        <OnGlass value>
          {quote}
          <MessageField
            ref={ref}
            value={text}
            onChangeText={onChange}
            onSelect={ignore}
            placeholder={placeholder}
            style={[styles.text, { maxHeight: LINES * LINE * scale + 2 * PADDING }]}
          />
        </OnGlass>
      </Glass>
      <View style={[styles.beside, { height }]}>
        <Round
          main
          alone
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

const useStyles = createStyles(() => ({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: GAP,
    paddingHorizontal: EDGE,
    paddingTop: barPadding.paddingTop
  },
  field: { flex: 1, minHeight: FIELD, borderRadius: FIELD / 2 },
  text: { ...TEXT, paddingHorizontal: space(3), paddingVertical: PADDING },
  // The button stays by the last line.
  beside: { justifyContent: 'center' }
}))
