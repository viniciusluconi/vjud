import type { ReactNode } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'

import type { Conversation, Message } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { clockTime, formatDay } from '@/lib/dates'
import { getMessageDeliveryStatus, messageSentAt, type DeliveryStatus } from '@/shared/atendimento'
import { createStyles, space, useTheme, type ColorName, withAlpha } from '@/theme'
import { fixedColors, shadows } from '@/theme/effects'
import { Text } from '@/ui/Text'
import { bubble, BUBBLE_COLORS, type BubbleTone } from './Bubble'
import { isDeleted, isEdited } from './messageActions'

type Channel = Pick<Conversation, 'inbox_channel'> & { contact_last_seen_at?: string | null }

// WhatsApp's own ticks and clock, each at the size it has beside the time.
const TICKS: Record<DeliveryStatus, { icon: IconName; size: number; label: string }> = {
  sent: { icon: 'tick-sent-rounded', size: 12, label: t('globals.terms.sent') },
  delivered: { icon: 'tick-twice-rounded', size: 16, label: t('globals.terms.delivered') },
  read: { icon: 'tick-twice-rounded', size: 16, label: t('globals.terms.read') }
}

/** An icon beside the time. */
export interface Mark {
  icon: IconName
  size: number
  label: string
  color?: ColorName
}

/** The ones before the time, and after it. */
export interface Marks {
  before: Mark[]
  after: Mark[]
  /** Right before the time. */
  word?: string
  /** Of the time, when it is not the one of the list. */
  day?: string
}

const GAP = 4
const TIME_WIDTH = 34
/** Of the widest letters, at the size of the time. */
const LETTER_WIDTH = 7

/** On its way out of the phone, or of the server. */
export const isSending = ({ type, status }: Message) => type === 'outgoing' && status === 'pending'

const DAY = 'dd/MM'

/** sentDay is the day it was sent, when it is not the one of the list. */
function sentDay(message: Message) {
  const [sent, arrived] = [messageSentAt(message), message.created_at].map((at) =>
    formatDay(at, DAY)
  )
  return sent === arrived ? undefined : sent
}

function marksOf(message: Message, conversation: Channel): Marks {
  const { meta } = message
  const tick = getMessageDeliveryStatus(message, message.type, conversation)
  const after: (Mark | false | undefined)[] = [
    isSending(message) && {
      icon: 'tick-wait-rounded',
      size: 12,
      label: t('globals.messages.sending')
    },
    tick !== null && {
      ...TICKS[tick],
      color: tick === 'read' ? 'chatTickRead' : undefined
    },
    meta.wa_business_app && {
      icon: 'phone-android-outline-rounded',
      size: 13,
      label: t('admin.inbox.whatsapp.embeddedSignup.businessAppLabel')
    },
    meta.continuity_emailed && {
      icon: 'mail-outline-rounded',
      size: 13,
      label: t('conversation.sentViaEmail')
    }
  ]
  const before: Mark[] = message.private
    ? [{ icon: 'lock-rounded', size: 12, label: t('globals.terms.privateNote') }]
    : []
  const often = meta.frequently_forwarded
  const forwarded = meta.forwarded && !isDeleted(message)
  if (forwarded) {
    // The word after it says it.
    before.push({
      icon: often ? 'keyboard-double-arrow-right-rounded' : 'forward-fill-rounded',
      size: 14,
      label: ''
    })
  }
  const words = [
    forwarded &&
      t(often ? 'conversation.message.frequentlyForwarded' : 'conversation.message.forwarded'),
    isEdited(message) && t('conversation.message.edited')
  ].filter(Boolean)
  return {
    before,
    after: after.filter((mark) => Boolean(mark)) as Mark[],
    word: words.length ? `${words.join(' · ')}${forwarded ? ' ·' : ''}` : undefined,
    day: sentDay(message)
  }
}

// A space of the text's font, and the least room between the last word and the time.
const SPACE_WIDTH = 0.28125
const ROOM = 14

/**
 * tailFor is what goes after a text's last word so the time fits over the last line: spaces that never leave each
 * other, so when they do not fit the time gets a line of its own, as in WhatsApp.
 */
export function tailFor({ before, after, word, day }: Marks, fontSize: number) {
  const written = [word, day].reduce(
    (sum, text) => sum + (text ? text.length * LETTER_WIDTH + GAP : 0),
    TIME_WIDTH + ROOM
  )
  const width = [...before, ...after].reduce((sum, { size }) => sum + size + GAP, written)
  return ` ${'\u00a0'.repeat(Math.ceil(width / (fontSize * SPACE_WIDTH)) - 1)}`
}

export const statusTail = (message: Message, conversation: Channel, fontSize: number) =>
  tailFor(marksOf(message, conversation), fontSize)

const MENU_ACTION = [{ name: 'menu', label: t('conversation.message.options') }]

interface LineProps {
  /** When it was sent. */
  date: string
  marks: Marks
  tone: BubbleTone
  /** Whose it is, for who does not see the side and the colour of the bubble. */
  author?: string
  /** Over a photo it is white; under a sticker it has a small bubble of its own. */
  over?: 'photo' | 'sticker'
  /** Opens the message's menu for a screen reader, which has no bubble to hold. */
  onMenu?: () => void
  style?: StyleProp<ViewStyle>
}

interface Props extends Omit<LineProps, 'date' | 'marks'> {
  message: Message
  conversation: Channel
}

/** StatusLine is the time of a message and how far it got. */
export const StatusLine = ({ message, conversation, ...line }: Props) => (
  <TimeLine date={messageSentAt(message)} marks={marksOf(message, conversation)} {...line} />
)

/** TimeLine is the time of a message, between what is said of it. */
export function TimeLine({ date, marks, tone, author, over, onMenu, style }: LineProps) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { before, after, word, day } = marks
  // On the green of one's own the grey of the others could not be read in dark.
  const tint =
    over === 'photo'
      ? fixedColors.white
      : tone === 'out'
        ? withAlpha(colors.foreground, 0.6)
        : undefined
  const time = [day, clockTime(date)].filter(Boolean).join(', ')

  const draw = (mark: Mark) => {
    // Over a dark picture the read ticks are lighter.
    const readOverPhoto = over === 'photo' && mark.color === 'chatTickRead'
    return (
      <Icon
        key={mark.icon}
        name={mark.icon}
        size={mark.size}
        color={mark.color ?? 'mutedForeground'}
        tint={readOverPhoto ? fixedColors.readOverPhoto : over || !mark.color ? tint : undefined}
      />
    )
  }

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={[
        author,
        ...before.map(({ label }) => label),
        word,
        time,
        ...after.map(({ label }) => label)
      ]
        .filter(Boolean)
        .join(', ')}
      accessibilityActions={onMenu && MENU_ACTION}
      onAccessibilityAction={onMenu}
      style={[
        styles.line,
        after.length > 0 && styles.ticked,
        over === 'photo' && styles.photo,
        over === 'sticker' && [styles.sticker, { backgroundColor: colors[BUBBLE_COLORS[tone]] }],
        style
      ]}
    >
      {before.map(draw)}
      {[word, time].map((text) =>
        text ? (
          <Text
            key={text}
            size="12"
            color="mutedForeground"
            tabular
            style={[tint !== undefined && { color: tint }, over === 'photo' && styles.white]}
          >
            {text}
          </Text>
        ) : null
      )}
      {after.map(draw)}
    </View>
  )
}

/** The letters of the time are 7 over the end of the bubble, and the line they are in goes on under them. */
const DROP = -4
// One line of text with these around it is 39 high, so that the corners close.
const LEAST = 25

/** WithStatus draws a text with the time over the end of its last line, for which the text left room. */
export function WithStatus({ status, children }: { status: ReactNode; children: ReactNode }) {
  const styles = useStyles()
  return (
    <View style={styles.withStatus}>
      {children}
      <View style={styles.overLastLine}>{status}</View>
    </View>
  )
}

/** StatusBelow gives the time a line of its own, at the end of the bubble. */
export function StatusBelow({
  children,
  style
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const styles = useStyles()
  return <View style={[styles.below, style]}>{children}</View>
}

const useStyles = createStyles(() => ({
  line: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: GAP },
  ticked: { marginRight: 2 },
  photo: { position: 'absolute', right: bubble.paddingHorizontal, bottom: 7, marginRight: 0 },
  sticker: {
    marginTop: space(1),
    marginRight: 0,
    minHeight: 21,
    paddingHorizontal: space(2),
    borderRadius: 10,
    boxShadow: shadows.bubble
  },
  white: {
    color: fixedColors.white,
    textShadowColor: fixedColors.photoShadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 1
  },
  withStatus: { minHeight: LEAST },
  overLastLine: { position: 'absolute', right: 0, bottom: DROP },
  below: { marginTop: 1, marginBottom: DROP }
}))
