import { useRouter } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Pressable, useWindowDimensions, View } from 'react-native'

import type { AIThreadMessage, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { personColor } from '@/lib/avatar'
import { useToday } from '@/lib/clock'
import { clockTime } from '@/lib/dates'
import { haptics } from '@/lib/haptics'
import { routes } from '@/navigation/routes'
import { useAgent, useCan } from '@/session/store'
import {
  threadActions,
  threadMeta,
  type ThreadAction,
  type ThreadMeta,
  type ThreadOutcome
} from '@/shared/atendimento'
import { createStyles, space, withAlpha, type TextColor } from '@/theme'
import { fonts } from '@/theme/typography'
import { showMenu, WithMenu, type MenuItem } from '@/ui/menus'
import { Text, type TextProps } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { hasNativeViews } from '../../../../modules/visualizador'
import { bubble, Bubble, columnWidth } from '../conversa/Bubble'
import { BubbleButton } from '../conversa/BubbleButton'
import { BubbleGestures } from '../conversa/BubbleGestures'
import { StatusBelow, WithStatus } from '../conversa/StatusLine'
import { WhatsAppText } from '../conversa/WhatsAppText'
import { Quote } from './Quote'
import {
  contactText,
  forTouch,
  isMainAction,
  isMine,
  kindColor,
  kindLabel,
  outcomeOf,
  whenText
} from './thread'
import { actOnThread } from './threads'

interface Props {
  message: AIThreadMessage
  /** The name of the AI. */
  assistant: string
  /** The first of a run names its author, and the last has a tail. */
  first: boolean
  last: boolean
  /** It says how to answer: only the newest one that waits for the team. */
  hinted: boolean
  /** What can be done to it, when it is held. */
  menu: MenuItem[]
  onReply: () => void
  onShow: (uuid: UUID) => void
}

/** AssistantBubble is a message of the thread: what the AI asks or tells at the left, and the team at the right. */
export function AssistantBubble({
  message,
  assistant,
  first,
  last,
  hinted,
  menu,
  onReply,
  onShow
}: Props) {
  const styles = useStyles()
  const column = columnWidth(useWindowDimensions().width)
  const me = useAgent()?.id
  const canWrite = useCan('messages:write')
  const fromAI = message.author === 'ai'
  const mine = isMine(message, me)
  const { reply_to: quote, guidance } = threadMeta(message)
  const actions = canWrite ? threadActions(message) : []
  const outcome = outcomeOf(message, useToday())
  const isHinted = hinted && actions.length > 0

  const openMenu = () => void showMenu({ items: menu })
  const time = (
    <Time
      message={message}
      // Only the side and the colour of a bubble show whose it is.
      author={mine ? t('globals.terms.you') : fromAI ? assistant : message.author_name}
      onMenu={openMenu}
    />
  )
  const text = plainText(message)
  // The time goes over the last line of a text that ends the bubble.
  const endsWithText = text !== undefined && !guidance?.length && !outcome.length && !isHinted

  return (
    <BubbleGestures
      canReply={canWrite}
      onReply={onReply}
      // The iPhone opens its own menu when the bubble is held.
      onLongPress={hasNativeViews ? undefined : openMenu}
      style={fromAI ? styles.received : styles.sent}
    >
      <View style={{ maxWidth: column }}>
        <WithMenu items={menu} radius={bubble.radius}>
          {() => (
            <Bubble
              tone={fromAI ? 'in' : 'out'}
              tail={last}
              // One with buttons is as wide as it can be.
              style={actions.length > 0 && { width: column }}
            >
              {first && !fromAI && !mine ? (
                <Text
                  weight="semibold"
                  color={personColor(message.author_name)}
                  numberOfLines={1}
                  style={styles.author}
                >
                  {message.author_name}
                </Text>
              ) : null}
              {quote ? (
                <Quote
                  quote={quote}
                  onPress={() => onShow(quote.uuid)}
                  style={[styles.quote, (fromAI || mine || !first) && styles.quoteOnTop]}
                />
              ) : null}
              <Heading message={message} />
              {endsWithText ? (
                <WithStatus status={time}>
                  <WhatsAppText text={text} tail={TIME_ROOM} />
                </WithStatus>
              ) : text !== undefined ? (
                <WhatsAppText text={text} />
              ) : (
                <Body message={message} />
              )}
              {guidance?.length ? (
                <View style={styles.guidance}>
                  <Text size="xs" weight="semibold" color="mutedForeground">
                    {t('aiThread.section.guidance')}
                  </Text>
                  {guidance.map(({ by, text: said }, index) => (
                    <Text key={index} size="xs" color="mutedForeground">
                      {by ? `${by}: ${said}` : said}
                    </Text>
                  ))}
                </View>
              ) : null}
              {outcome.length ? <Outcome lines={outcome} /> : null}
              {isHinted ? (
                <View style={styles.hint}>
                  <Mark icon="reply-rounded" color="mutedForeground" />
                  <Text size="xs" color="mutedForeground" style={styles.shrink}>
                    {t('app.assistant.hint')}
                  </Text>
                </View>
              ) : null}
              {endsWithText ? null : <StatusBelow>{time}</StatusBelow>}
              {actions.length ? <Choices message={message} actions={actions} /> : null}
            </Bubble>
          )}
        </WithMenu>
      </View>
    </BubbleGestures>
  )
}

/** The room of the time over the last line: spaces that do not leave each other, which go to a new one together. */
const TIME_ROOM = ` ${'\u00a0'.repeat(10)}`
const MENU_ACTION = [{ name: 'menu', label: t('conversation.message.options') }]

/** Time says when it was written and, for who does not see the thread, who wrote it, with the menu of the message. */
function Time({
  message,
  author,
  onMenu
}: {
  message: AIThreadMessage
  author: string
  onMenu: () => void
}) {
  const styles = useStyles()
  const time = clockTime(message.created_at)
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={`${author}, ${time}`}
      accessibilityActions={MENU_ACTION}
      onAccessibilityAction={onMenu}
      style={styles.time}
    >
      <Text size="12" color="mutedForeground" tabular>
        {time}
      </Text>
    </View>
  )
}

/** Heading is what kind of message it is and the client it is about, whose conversation it opens. */
function Heading({ message }: { message: AIThreadMessage }) {
  const styles = useStyles()
  const router = useRouter()
  const label = kindLabel(message)
  const contact = contactText(message)
  const conversation = message.conversation_uuid
  if (!label && !contact) return null
  return (
    <View style={styles.heading}>
      {label ? (
        <Text size="xs" weight="semibold" color={kindColor(message)}>
          {label}
        </Text>
      ) : null}
      {contact ? (
        <Pressable
          disabled={!conversation}
          onPress={() => conversation && router.navigate(routes.conversation(conversation))}
          hitSlop={12}
          accessibilityRole={conversation ? 'link' : undefined}
          accessibilityLabel={
            conversation ? t('aiThread.openConversation', { name: contact }) : contact
          }
          style={({ pressed }) => [styles.contact, pressed && styles.pressed]}
        >
          <Text size="xs" weight="medium" numberOfLines={1} style={styles.shrink}>
            {contact}
          </Text>
          {conversation ? (
            <Icon name="chevron-right-rounded" size={12} color="mutedForeground" />
          ) : null}
        </Pressable>
      ) : null}
    </View>
  )
}

// ---------------------------------------------------------------- what the message says

const Line = (props: TextProps) => <Text size="base" {...props} />

/** Labelled is a line that begins with its name: "Quando: hoje às 14:05". */
const Labelled = ({ label, text }: { label: string; text: string }) => (
  <Line>
    <Line weight="semibold">{label}: </Line>
    {text}
  </Line>
)

/** plainText is a message that is only a text, as it was written. Undefined for one with parts. */
function plainText(message: AIThreadMessage): string | undefined {
  const { author, kind, content } = message
  if (author === 'ai' && ['confirm', 'schedule', 'lesson'].includes(kind)) return undefined
  const meta = threadMeta(message)
  const { quote, text, todo, suggestion } = meta
  const hasParts = detailLines(meta).length || quote || text || todo?.length || suggestion?.length
  return hasParts ? undefined : forTouch(content)
}

function Body({ message }: { message: AIThreadMessage }) {
  const styles = useStyles()
  const meta = threadMeta(message)
  if (message.author === 'ai') {
    if (message.kind === 'confirm') return <Confirmation meta={meta} />
    if (message.kind === 'schedule') return <Schedule message={message} meta={meta} />
    if (message.kind === 'lesson') {
      const forgotten = message.status === 'forgotten'
      return (
        <View style={styles.lesson}>
          <View style={styles.bulb}>
            <Icon
              name="lightbulb-outline-rounded"
              size={18}
              color={forgotten ? 'mutedForeground' : 'success'}
            />
          </View>
          <Line
            color={forgotten ? 'mutedForeground' : 'foreground'}
            style={[styles.shrink, forgotten && styles.struck]}
          >
            {message.content}
          </Line>
        </View>
      )
    }
  }
  return <Request meta={meta} />
}

/** A message the AI wants to send: why, and what the client will get. */
function Confirmation({ meta }: { meta: ThreadMeta }) {
  const styles = useStyles()
  // One that answers its schedule quotes it, and the quote already says why.
  const reason = meta.reply_to ? '' : [meta.reason, meta.subject].filter(Boolean).join(': ')
  return (
    <View style={styles.sections}>
      {reason ? <Line color="mutedForeground">{reason}</Line> : null}
      <Line weight="semibold">{t('aiThread.section.message')}</Line>
      {meta.parts?.map((part, index) => (
        <View key={index} style={styles.part}>
          <WhatsAppText text={part} />
        </View>
      ))}
    </View>
  )
}

function Schedule({ message, meta }: { message: AIThreadMessage; meta: ThreadMeta }) {
  const styles = useStyles()
  const today = useToday()
  // While it is ahead, the line under the message already says when.
  const ahead = message.status === 'scheduled' || message.status === 'preparing'
  return (
    <View style={styles.sections}>
      {ahead ? null : (
        <Labelled label={t('aiThread.section.when')} text={whenText(message.due_at, today)} />
      )}
      {meta.subject ? <Labelled label={t('aiThread.section.subject')} text={meta.subject} /> : null}
      {meta.draft ? (
        <View style={styles.lines}>
          <Line weight="semibold">{t('aiThread.section.draft')}:</Line>
          <Line style={styles.excerpt}>{meta.draft}</Line>
        </View>
      ) : null}
    </View>
  )
}

/** The parts of a request or of a note. */
function Request({ meta }: { meta: ThreadMeta }) {
  const styles = useStyles()
  const lines = detailLines(meta)
  const { quote, text, todo, suggestion } = meta
  return (
    <View style={styles.sections}>
      {lines.length ? (
        <View style={styles.lines}>
          {lines.map(({ label, text: value }, index) => (
            <Labelled key={index} label={label} text={value} />
          ))}
        </View>
      ) : null}
      {quote ? <Line style={[styles.excerpt, styles.italic]}>{quote}</Line> : null}
      {text ? <WhatsAppText text={forTouch(text)} /> : null}
      {todo?.length ? (
        <Steps title={t('aiThread.section.todo')} items={todo.map((item) => ({ texto: item }))} />
      ) : null}
      {suggestion?.length ? (
        <Steps title={t('aiThread.section.suggestion')} items={suggestion} />
      ) : null}
    </View>
  )
}

/** The client's name is already over the message: its line would only repeat it. */
function detailLines({ lines = [], contact }: ThreadMeta) {
  const name = (contact?.name ?? '').trim().toLowerCase()
  return lines.filter(
    ({ label, text }) =>
      text?.trim() && !(/^devedor$/i.test(label.trim()) && text.trim().toLowerCase() === name)
  )
}

function Steps({ title, items }: { title: string; items: NonNullable<ThreadMeta['suggestion']> }) {
  const styles = useStyles()
  return (
    <View style={styles.lines}>
      <Line weight="semibold">{title}</Line>
      {items.map(({ texto, detalhes }, index) => (
        <Marked key={index} mark={`${index + 1}.`}>
          <Line>{texto}</Line>
          {detalhes?.map((detail, place) => (
            <Marked key={place} mark="•">
              <Line color="mutedForeground">{detail}</Line>
            </Marked>
          ))}
        </Marked>
      ))}
    </View>
  )
}

function Marked({ mark, children }: { mark: string; children: ReactNode }) {
  const styles = useStyles()
  return (
    <View style={styles.marked}>
      <Line tabular color={mark === '•' ? 'mutedForeground' : 'foreground'} style={styles.mark}>
        {mark}
      </Line>
      <View style={styles.shrink}>{children}</View>
    </View>
  )
}

// ---------------------------------------------------------------- what became of it, and what decides it

const TONES: Record<ThreadOutcome['tone'], { icon: IconName; color: TextColor }> = {
  done: { icon: 'check-circle-outline-rounded', color: 'primaryText' },
  waiting: { icon: 'schedule-outline-rounded', color: 'foreground' },
  muted: { icon: 'info-outline-rounded', color: 'mutedForeground' },
  warning: { icon: 'warning-outline-rounded', color: 'warningText' }
}

/** Mark goes before the lines of a small text. Without an icon it only keeps its place. */
function Mark({ icon, color }: { icon?: IconName; color?: TextColor }) {
  const styles = useStyles()
  return (
    <View style={styles.icon}>{icon ? <Icon name={icon} size={16} color={color} /> : null}</View>
  )
}

/** Outcome says what became of the message, under a line. */
function Outcome({ lines }: { lines: ReturnType<typeof outcomeOf> }) {
  const styles = useStyles()
  return (
    <View style={styles.outcome}>
      {lines.map(({ text, tone }, index) => (
        <View key={index} style={styles.marked}>
          <Mark {...(index === 0 ? TONES[tone] : undefined)} />
          <Text
            size="xs"
            weight={tone === 'muted' ? 'normal' : 'medium'}
            color={TONES[tone].color}
            style={styles.shrink}
          >
            {text}
          </Text>
        </View>
      ))}
    </View>
  )
}

/** Choices are the buttons that decide the message, as the ones of a business in WhatsApp. */
function Choices({ message, actions }: { message: AIThreadMessage; actions: ThreadAction[] }) {
  const styles = useStyles()
  const [busy, setBusy] = useState<ThreadAction | null>(null)
  const act = async (action: ThreadAction) => {
    setBusy(action)
    try {
      await actOnThread(message.assistant_id, message.uuid, action)
      haptics.success()
    } catch (error) {
      toast.error(error)
    } finally {
      setBusy(null)
    }
  }
  return (
    <View style={styles.choices}>
      {actions.map((action, index) => (
        <BubbleButton
          key={action}
          strong={isMainAction(action)}
          last={index === actions.length - 1}
          label={t(`aiThread.action.${action}`)}
          loading={busy === action}
          disabled={busy !== null}
          onPress={() => void act(action)}
        />
      ))}
    </View>
  )
}

const { inset, paddingHorizontal, paddingVertical } = bubble

const useStyles = createStyles((colors) => ({
  received: { alignItems: 'flex-start' },
  sent: { alignItems: 'flex-end' },
  author: { marginBottom: 2 },
  quote: { marginHorizontal: inset - paddingHorizontal, marginBottom: 6 },
  quoteOnTop: { marginTop: inset - paddingVertical },
  heading: { marginBottom: space(1) },
  contact: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space(1),
    maxWidth: '100%'
  },
  pressed: { opacity: 0.6 },
  sections: { gap: space(2) },
  lines: { gap: space(0.5) },
  // What the client will get has the look of what is sent, inside the bubble.
  part: {
    alignSelf: 'flex-start',
    paddingHorizontal,
    paddingVertical,
    borderRadius: bubble.cardRadius,
    backgroundColor: colors.chatBubbleOut
  },
  excerpt: {
    paddingLeft: space(2),
    borderLeftWidth: 3,
    borderLeftColor: withAlpha(colors.mutedForeground, 0.45),
    color: withAlpha(colors.foreground, 0.8)
  },
  italic: fonts.italic,
  lesson: { flexDirection: 'row', gap: space(1.5) },
  bulb: { marginTop: 2 },
  struck: { textDecorationLine: 'line-through' },
  shrink: { flexShrink: 1 },
  marked: { flexDirection: 'row' },
  mark: { minWidth: space(5) },
  guidance: { marginTop: space(2) },
  // From side to side.
  outcome: {
    gap: 2,
    marginTop: space(2),
    marginHorizontal: -paddingHorizontal,
    paddingHorizontal,
    paddingTop: space(2),
    borderTopWidth: 0.5,
    borderTopColor: withAlpha(colors.foreground, 0.15)
  },
  hint: { flexDirection: 'row', marginTop: space(2) },
  icon: { width: 16 + space(1.5), paddingTop: 1 },
  time: { alignSelf: 'flex-end' },
  // Down to the end of the bubble too.
  choices: {
    marginTop: space(2),
    marginHorizontal: -paddingHorizontal,
    marginBottom: -paddingVertical
  }
}))
