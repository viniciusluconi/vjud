import type { ReactNode } from 'react'
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'

import type { Conversation, Message } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { clockTime } from '@/lib/dates'
import { createStyles, space, useTheme, type ColorName } from '@/theme'
import { fixedColors, shadows } from '@/theme/effects'
import { Text } from '@/ui/Text'
import { BUBBLE_COLORS, type BubbleTone } from './Bubble'

type Tick = 'sent' | 'delivered' | 'read'
type Channel = Pick<Conversation, 'inbox_channel'> & { contact_last_seen_at?: string | null }

/** tickOf says how far a message of the office got, or null when that is not known of it. */
export function tickOf(message: Message, conversation: Channel): Tick | null {
  if (message.type !== 'outgoing' || message.status !== 'sent' || message.private) return null
  if (conversation.inbox_channel === 'whatsapp') {
    const { provider_status: status } = message.meta
    if (status === 'read' || status === 'delivered') return status
  }
  const seen = conversation.inbox_channel === 'livechat' && conversation.contact_last_seen_at
  if (seen && Date.parse(message.created_at) <= Date.parse(seen)) return 'read'
  return 'sent'
}

const TICKS: Record<Tick, { icon: IconName; label: string }> = {
  sent: { icon: 'check-rounded', label: t('globals.terms.sent') },
  delivered: { icon: 'done-all-rounded', label: t('globals.terms.delivered') },
  read: { icon: 'done-all-rounded', label: t('globals.terms.read') }
}

interface Mark {
  icon: IconName
  size: number
  label?: string
  color?: ColorName
}

const GAP = 4
const TIME_WIDTH = 31

/** marksOf lists the icons beside the time: before it, and after it. */
function marksOf(message: Message, conversation: Channel, canRetry: boolean) {
  const { meta } = message
  const tick = tickOf(message, conversation)
  const failed = message.status === 'failed'
  const after: (Mark | false | undefined)[] = [
    tick !== null && { ...TICKS[tick], size: 15, color: tick === 'read' ? 'primary' : undefined },
    meta.wa_business_app && {
      icon: 'phone-android-outline-rounded',
      size: 12,
      label: t('admin.inbox.whatsapp.embeddedSignup.businessAppLabel')
    },
    meta.continuity_emailed && {
      icon: 'mail-outline-rounded',
      size: 12,
      label: t('conversation.sentViaEmail')
    },
    failed && {
      icon: 'error-outline-rounded',
      size: 12,
      color: 'destructive',
      label: t('app.thread.notSent')
    },
    failed && canRetry && { icon: 'replay-rounded', size: 12 }
  ]
  const before: Mark[] = message.private
    ? [{ icon: 'lock-outline-rounded', size: 11, label: t('globals.terms.privateNote') }]
    : []
  return { before, after: after.filter((mark) => Boolean(mark)) as Mark[] }
}

// A space of the text's font, and the least room between the last word and the time.
const SPACE_WIDTH = 0.28125
const ROOM = 8

/**
 * statusTail is what goes after a text's last word so the time fits over the last line: spaces that never
 * leave the word, so when they do not fit both go to the next line, as in WhatsApp.
 */
export function statusTail(
  message: Message,
  conversation: Channel,
  { canRetry, fontSize }: { canRetry: boolean; fontSize: number }
) {
  const { before, after } = marksOf(message, conversation, canRetry)
  const width = [...before, ...after].reduce((sum, { size }) => sum + size + GAP, TIME_WIDTH)
  return '\u00a0'.repeat(Math.ceil((width + ROOM) / (fontSize * SPACE_WIDTH)))
}

const MENU_ACTION = [{ name: 'menu', label: t('conversation.message.options') }]

interface Props {
  message: Message
  conversation: Channel
  tone: BubbleTone
  canRetry?: boolean
  /** Over a photo it is white; over a sticker it has a small bubble of its own. */
  over?: 'photo' | 'sticker'
  /** What to do about a message that was not sent. */
  onPress?: () => void
  /** Opens the message's menu for a screen reader, which has no bubble to hold. */
  onMenu?: () => void
  style?: StyleProp<ViewStyle>
}

/** StatusLine is the time of a message and how far it got. */
export function StatusLine({
  message,
  conversation,
  tone,
  canRetry = false,
  over,
  onPress,
  onMenu,
  style
}: Props) {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  const { before, after } = marksOf(message, conversation, canRetry)
  const white = over === 'photo' ? fixedColors.white : undefined
  const time = clockTime(message.created_at)

  const draw = (mark: Mark) => {
    // Over a dark picture the read ticks are lighter.
    const readOverPhoto = white && mark.color === 'primary'
    return (
      <Icon
        key={mark.icon}
        name={mark.icon}
        size={mark.size}
        color={mark.color ?? 'mutedForeground'}
        tint={readOverPhoto ? fixedColors.readOverPhoto[scheme] : white}
      />
    )
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      hitSlop={16}
      accessible
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={[...before, { label: time }, ...after]
        .map(({ label }) => label)
        .filter(Boolean)
        .join(', ')}
      accessibilityActions={onMenu && MENU_ACTION}
      onAccessibilityAction={onMenu}
      style={[
        styles.line,
        over === 'photo' && styles.photo,
        over === 'sticker' && [styles.sticker, { backgroundColor: colors[BUBBLE_COLORS[tone]] }],
        style
      ]}
    >
      {before.map(draw)}
      <Text size="11" color="mutedForeground" tabular style={white && styles.white}>
        {time}
      </Text>
      {after.map(draw)}
    </Pressable>
  )
}

/** How far the time goes below the last line of a text. */
export const STATUS_DROP = 2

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

const useStyles = createStyles(() => ({
  line: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: GAP },
  photo: { position: 'absolute', right: 9, bottom: 7 },
  sticker: {
    position: 'absolute',
    right: space(1),
    bottom: space(1),
    paddingHorizontal: space(1.5),
    paddingVertical: space(0.5),
    borderRadius: 999,
    boxShadow: shadows.small
  },
  white: {
    color: fixedColors.white,
    textShadowColor: fixedColors.photoShadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 1
  },
  withStatus: { paddingBottom: STATUS_DROP },
  overLastLine: { position: 'absolute', right: 0, bottom: 0 }
}))
