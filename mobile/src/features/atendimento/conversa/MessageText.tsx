import { use, useState, type ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import type { Conversation, Message } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, FixedTheme, space, useTheme, withAlpha } from '@/theme'
import { fixedColors } from '@/theme/effects'
import { fonts } from '@/theme/typography'
import { Button } from '@/ui/Button'
import { EmailBody } from '@/ui/EmailBody'
import { RichText } from '@/ui/RichText'
import { Text } from '@/ui/Text'
import { BUBBLE_COLORS, type BubbleTone } from './Bubble'
import { RowContext } from './context'
import { messageText } from './messageActions'
import { emojiSize, quotesEmail, withoutQuotedEmail, withTail } from './messageContent'
import { StatusBelow, WithStatus } from './StatusLine'
import { WhatsAppText } from './WhatsAppText'

const FOLDED_HEIGHT = 400
const FADE_HEIGHT = 96

const isPlain = ({ content_type: type, meta }: Message) => type === 'text' || Boolean(meta.is_csat)

/** isPage: an e-mail from outside is drawn as it was written, in a page of its own. */
export const isPage = (message: Message, conversation: Pick<Conversation, 'inbox_channel'>) =>
  message.type === 'incoming' && conversation.inbox_channel === 'email' && !isPlain(message)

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
  const { scheme, colors } = useTheme()
  const { unfold } = use(RowContext)
  const open = whole || expanded
  const folded = !open && height > FOLDED_HEIGHT

  const plain = isPlain(message)
  const text = message.meta.is_csat ? t('globals.messages.pleaseRateConversation') : message.content
  const page = isPage(message, conversation)
  // The sender chose the colours for white paper: a dark bubble has a sheet of it.
  const paper = page && scheme === 'dark'
  const quotes = page && quotesEmail(text)
  // The text of a picture is empty, and it would be left out.
  const emoji = page || (!plain && /<img\b/i.test(text)) ? 0 : emojiSize(messageText(message))
  const written = plain ? text : withTail(text, tail)
  const inline = !page && !emoji && !statusBelow && !folded && written !== null

  const body = page ? (
    <View style={[{ width: room }, paper && styles.page]}>
      <EmailBody html={quotes && !showQuoted ? withoutQuotedEmail(text) : text} />
    </View>
  ) : emoji ? (
    <Text style={{ fontSize: emoji, lineHeight: emoji * 1.2 }}>{messageText(message).trim()}</Text>
  ) : plain ? (
    <WhatsAppText text={text} tail={inline ? tail : undefined} />
  ) : (
    <RichText html={inline ? written : text} size="base" />
  )

  return (
    <>
      <WithStatus status={inline && status}>
        <View
          style={[
            !open && styles.foldable,
            paper && styles.paper,
            filesBelow && !quotes && styles.overFiles
          ]}
        >
          <View onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}>{body}</View>
          {folded ? (
            <FixedTheme scheme={paper ? 'light' : scheme}>
              <Fade
                paper={paper}
                color={paper ? fixedColors.paper : colors[BUBBLE_COLORS[tone]]}
                onExpand={() => {
                  unfold()
                  setExpanded(true)
                }}
              />
            </FixedTheme>
          ) : null}
        </View>
      </WithStatus>
      {quotes ? (
        <Pressable
          onPress={() => {
            unfold()
            setShowQuoted(!showQuoted)
          }}
          hitSlop={10}
          accessibilityRole="button"
          style={({ pressed }) => [styles.quoted, pressed && styles.pressed]}
        >
          <Text size="xs" weight="medium" color="link">
            {t(showQuoted ? 'conversation.hideQuotedText' : 'conversation.showQuotedText')}
          </Text>
        </Pressable>
      ) : null}
      {inline || statusBelow ? null : <StatusBelow>{status}</StatusBelow>}
    </>
  )
}

/** Fade is over the end of a folded text, in the colour of what it is written on. */
function Fade({
  color,
  paper,
  onExpand
}: {
  color: string
  /** A sheet has an edge of its own, which the button keeps away from. */
  paper: boolean
  onExpand: () => void
}) {
  const styles = useStyles()
  return (
    <View
      style={[
        styles.fade,
        paper && styles.fadeOnPaper,
        { backgroundImage: `linear-gradient(to top, ${color} 45%, ${withAlpha(color, 0)})` }
      ]}
      pointerEvents="box-none"
    >
      <Button
        size="sm"
        variant="secondary"
        icon="open-in-full-rounded"
        label={t('globals.terms.expand')}
        onPress={onExpand}
      />
    </View>
  )
}

/** QuietText stands for what cannot be shown: a deleted note, or something WhatsApp did not deliver. */
export function QuietText({
  children,
  deleted,
  status,
  tail
}: {
  children: string
  deleted?: boolean
  status: ReactNode
  tail: string
}) {
  const styles = useStyles()
  return (
    <WithStatus status={status}>
      <View style={styles.quiet}>
        {deleted ? (
          <View style={styles.sign}>
            <Icon name="block-outline-rounded" size={16} color="mutedForeground" />
          </View>
        ) : null}
        <Text size="base" color="mutedForeground" style={styles.italic}>
          {children}
          {tail}
        </Text>
      </View>
    </WithStatus>
  )
}

const useStyles = createStyles(() => ({
  foldable: { maxHeight: FOLDED_HEIGHT, overflow: 'hidden' },
  overFiles: { marginBottom: space(2) },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: FADE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'flex-end'
  },
  fadeOnPaper: { paddingBottom: space(2) },
  pressed: { opacity: 0.6 },
  page: { padding: space(2) },
  paper: {
    overflow: 'hidden',
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: fixedColors.paper
  },
  quoted: { alignSelf: 'flex-start', paddingVertical: space(1) },
  quiet: { flexDirection: 'row', gap: space(1.5) },
  sign: { height: 22, justifyContent: 'center' },
  italic: { ...fonts.italic, flexShrink: 1 }
}))
