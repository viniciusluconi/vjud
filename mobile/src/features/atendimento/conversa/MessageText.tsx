import { use, useState, type ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import type { Conversation, Message } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, space, useTheme, withAlpha } from '@/theme'
import { fixedColors } from '@/theme/effects'
import { fonts } from '@/theme/typography'
import { EmailBody } from '@/ui/EmailBody'
import { RichText } from '@/ui/RichText'
import { Text } from '@/ui/Text'
import { BUBBLE_COLORS, type BubbleTone } from './Bubble'
import { RowContext } from './context'
import { quotesEmail, withoutQuotedEmail, withTail } from './messageContent'
import { WithStatus } from './StatusLine'
import { WhatsAppText } from './WhatsAppText'

const FOLDED_HEIGHT = 400
const FADE_HEIGHT = 96

interface Props {
  message: Message
  conversation: Pick<Conversation, 'inbox_channel'>
  tone: BubbleTone
  /** The time, and the room it takes at the end of the last line. */
  status: ReactNode
  tail: string
  /** Something goes under the text, so the time does too. */
  statusBelow?: boolean
  /** Files go under the text. */
  filesBelow?: boolean
  /** Never folded, however long it is. */
  whole?: boolean
  /** How wide it can be: an e-mail from outside takes it all, for its own layout. */
  room: number
}

/** MessageText is what a message says, with the time at the end of its last line when it fits. */
export function MessageText({
  message,
  conversation,
  tone,
  status,
  tail,
  statusBelow,
  filesBelow,
  whole,
  room
}: Props) {
  const styles = useStyles()
  const [height, setHeight] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [showQuoted, setShowQuoted] = useState(false)
  const { scheme } = useTheme()
  const { unfold } = use(RowContext)
  const open = whole || expanded
  const folded = !open && height > FOLDED_HEIGHT

  const { content, content_type: type, meta } = message
  const plain = type === 'text' || meta.is_csat
  const text = meta.is_csat ? t('globals.messages.pleaseRateConversation') : content
  const fromOutside = tone === 'in' && conversation.inbox_channel === 'email' && !plain
  const quotes = fromOutside && quotesEmail(text)
  const written = plain ? text : withTail(text, tail)
  const inline = !fromOutside && !statusBelow && !folded && written !== null

  const body = fromOutside ? (
    <View style={[{ width: room }, scheme === 'dark' && styles.paper]}>
      <EmailBody html={quotes && !showQuoted ? withoutQuotedEmail(text) : text} />
    </View>
  ) : plain ? (
    <WhatsAppText text={text} tail={inline ? tail : undefined} />
  ) : (
    <RichText html={inline ? written : text} size="base" />
  )

  return (
    <>
      <View style={!open && styles.foldable}>
        <View
          onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
          style={filesBelow && styles.overFiles}
        >
          {inline ? <WithStatus status={status}>{body}</WithStatus> : body}
        </View>
        {folded ? (
          <Fade
            tone={tone}
            onExpand={() => {
              unfold()
              setExpanded(true)
            }}
          />
        ) : null}
      </View>
      {quotes ? (
        <Pressable
          onPress={() => {
            unfold()
            setShowQuoted(!showQuoted)
          }}
          hitSlop={10}
          accessibilityRole="button"
          style={styles.quoted}
        >
          <Text size="xs" color="mutedForeground">
            {t(showQuoted ? 'conversation.hideQuotedText' : 'conversation.showQuotedText')}
          </Text>
        </Pressable>
      ) : null}
      {inline || statusBelow ? null : <View style={styles.below}>{status}</View>}
    </>
  )
}

function Fade({ tone, onExpand }: { tone: BubbleTone; onExpand: () => void }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const color = colors[BUBBLE_COLORS[tone]]
  return (
    <View
      style={[
        styles.fade,
        { backgroundImage: `linear-gradient(to top, ${color} 30%, ${withAlpha(color, 0)})` }
      ]}
      pointerEvents="box-none"
    >
      <Pressable
        onPress={onExpand}
        hitSlop={10}
        accessibilityRole="button"
        style={({ pressed }) => [styles.expand, pressed && styles.pressed]}
      >
        <Icon name="open-in-full-rounded" size={12} />
        <Text size="xs" weight="medium">
          {t('globals.terms.expand')}
        </Text>
      </Pressable>
    </View>
  )
}

/** QuietText stands for what cannot be shown: a deleted note, or something WhatsApp did not deliver. */
export const QuietText = ({ children }: { children: string }) => {
  const styles = useStyles()
  return (
    <Text color="mutedForeground" style={styles.italic}>
      {children}
    </Text>
  )
}

const useStyles = createStyles((colors) => ({
  foldable: { maxHeight: FOLDED_HEIGHT, overflow: 'hidden' },
  overFiles: { paddingBottom: space(3) },
  below: { marginTop: space(1) },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: FADE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'flex-end'
  },
  expand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    marginBottom: space(1),
    paddingHorizontal: space(3),
    paddingVertical: space(1),
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.accent
  },
  pressed: { opacity: 0.7 },
  // The sender's colours were chosen for white paper.
  paper: {
    padding: space(2),
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: fixedColors.paper
  },
  quoted: { alignSelf: 'flex-start', paddingHorizontal: space(2), paddingVertical: space(1) },
  italic: fonts.italic
}))
