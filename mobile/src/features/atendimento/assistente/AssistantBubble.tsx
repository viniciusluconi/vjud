import { useRouter } from 'expo-router'
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { Pressable, useWindowDimensions, View } from 'react-native'

import type { AIThreadMessage, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { clockTime } from '@/lib/dates'
import { haptics } from '@/lib/haptics'
import { routes } from '@/navigation/routes'
import { useAgent, useCan } from '@/session/store'
import {
  isAwaitingTeam,
  kindTone,
  threadActions,
  threadMeta,
  type ThreadAction,
  type ThreadMeta,
  type ThreadOutcome
} from '@/shared/atendimento'
import { bubble, createStyles, space, withAlpha, type ColorName } from '@/theme'
import { shadows } from '@/theme/effects'
import { fonts } from '@/theme/typography'
import { Button } from '@/ui/Button'
import { Text, type TextProps } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { Bubble } from '../conversa/Bubble'
import { BubbleGestures } from '../conversa/BubbleGestures'
import { WhatsAppText } from '../conversa/WhatsAppText'
import { Quote } from './Quote'
import {
  contactText,
  forTouch,
  isMainAction,
  isMine,
  kindLabel,
  outcomeOf,
  whenText
} from './thread'
import { actOnThread } from './threads'

const SIDE = 16
const COLUMN = 0.92
/** How long a message that was looked for stays marked. */
const HIGHLIGHT_MS = 1600

interface Props {
  message: AIThreadMessage
  /** The name of the AI. */
  assistant: string
  /** The first of a run has a tail. */
  first: boolean
  /** It was just looked for. */
  highlighted: boolean
  onHighlighted: () => void
  /** It says how to answer: only the newest one that waits for the team. */
  hinted: boolean
  onReply: () => void
  onMenu: () => void
  onShow: (uuid: UUID) => void
}

/** AssistantBubble is a message of the thread: what the AI asks or tells at the left, and the team at the right. */
export function AssistantBubble({
  message,
  assistant,
  first,
  highlighted,
  onHighlighted,
  hinted,
  onReply,
  onMenu,
  onShow
}: Props) {
  const styles = useStyles()
  const router = useRouter()
  const { width } = useWindowDimensions()
  const me = useAgent()?.id
  const canWrite = useCan('messages:write')
  const fromAI = message.author === 'ai'
  const { reply_to: quote, guidance } = threadMeta(message)
  const mine = isMine(message, me)
  const author = fromAI || mine ? '' : message.author_name
  const label = kindLabel(message)
  const contact = contactText(message)
  const conversation = message.conversation_uuid
  const headed = Boolean(label || contact)
  const time = clockTime(message.created_at)

  // Counted here: one that is far back is only drawn when the thread gets there.
  const unmark = useEffectEvent(onHighlighted)
  useEffect(() => {
    if (!highlighted) return
    const timer = setTimeout(unmark, HIGHLIGHT_MS)
    return () => clearTimeout(timer)
  }, [highlighted])

  return (
    <BubbleGestures
      canReply={canWrite}
      onReply={onReply}
      onLongPress={onMenu}
      style={fromAI ? styles.received : styles.sent}
    >
      <View style={{ maxWidth: Math.floor((width - 2 * SIDE) * COLUMN) }}>
        <Bubble
          tone={fromAI ? 'in' : 'out'}
          tail={first}
          style={[highlighted && styles.highlighted, message.status === 'forgotten' && styles.old]}
        >
          {author ? (
            <Text size="13" weight="medium" color="primary" numberOfLines={1} style={styles.author}>
              {author}
            </Text>
          ) : null}
          {quote ? (
            <Quote
              quote={quote}
              onPress={() => onShow(quote.uuid)}
              style={[styles.quote, !author && styles.quoteOnTop]}
            />
          ) : null}
          {headed ? (
            <View style={styles.heading}>
              {label ? (
                <Text
                  size="xs"
                  weight="semibold"
                  uppercase
                  color={kindTone(message)}
                  style={styles.label}
                >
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
                  {conversation ? (
                    <Icon name="chat-bubble-outline-rounded" size={14} color="mutedForeground" />
                  ) : null}
                  <Text size="xs" weight="medium" numberOfLines={1} style={styles.contactText}>
                    {contact}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          <View style={!headed && !author && !quote && styles.besideOptions}>
            <Body message={message} />
          </View>
          {guidance?.length ? (
            <View style={styles.guidance}>
              <Text size="xs" weight="medium" color="mutedForeground">
                {t('aiThread.section.guidance')}
              </Text>
              {guidance.map(({ by, text }, index) => (
                <Text key={index} size="xs" color="mutedForeground">
                  {by ? `${by}: ${text}` : text}
                </Text>
              ))}
            </View>
          ) : null}
          <Decision
            message={message}
            actions={canWrite ? threadActions(message) : []}
            hinted={hinted && canWrite && isAwaitingTeam(message)}
          />
          <Text
            size="11"
            color="mutedForeground"
            align="right"
            tabular
            // Only the side and the colour of a bubble show whose it is.
            accessibilityLabel={`${mine ? t('globals.terms.you') : author || assistant}, ${time}`}
            style={styles.time}
          >
            {time}
          </Text>
          <Pressable
            onPress={onMenu}
            accessibilityRole="button"
            accessibilityLabel={t('conversation.message.options')}
            style={styles.options}
          >
            <Icon name="expand-more-rounded" size={20} color="mutedForeground" />
          </Pressable>
        </Bubble>
      </View>
    </BubbleGestures>
  )
}

// ---------------------------------------------------------------- what the message says

const Line = (props: TextProps) => <Text size="base" {...props} />

/** Labelled is a line that begins with its name: "Quando: hoje às 14:05". */
const Labelled = ({ label, text }: { label: string; text: string }) => (
  <Line>
    <Line weight="medium">{label}: </Line>
    {text}
  </Line>
)

function Body({ message }: { message: AIThreadMessage }) {
  const styles = useStyles()
  const meta = threadMeta(message)
  if (message.author === 'ai') {
    if (message.kind === 'confirm') return <Confirmation meta={meta} />
    if (message.kind === 'schedule') return <Schedule message={message} meta={meta} />
    if (message.kind === 'lesson') {
      return (
        <View style={styles.lesson}>
          <Icon name="lightbulb-outline-rounded" size={16} color="success" style={styles.bulb} />
          <Line style={[styles.shrink, message.status === 'forgotten' && styles.struck]}>
            {message.content}
          </Line>
        </View>
      )
    }
  }
  return <Request message={message} meta={meta} />
}

/** A message the AI wants to send: why, and what the client will get. */
function Confirmation({ meta }: { meta: ThreadMeta }) {
  const styles = useStyles()
  // One that answers its schedule quotes it, and the quote already says why.
  const reason = meta.reply_to ? '' : [meta.reason, meta.subject].filter(Boolean).join(': ')
  return (
    <View style={styles.sections}>
      {reason ? <Line color="mutedForeground">{reason}</Line> : null}
      <Line weight="medium">{t('aiThread.section.message')}</Line>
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
  // While it is ahead, the line under the message already says when.
  const ahead = message.status === 'scheduled' || message.status === 'preparing'
  return (
    <View style={styles.sections}>
      {ahead ? null : (
        <Labelled label={t('aiThread.section.when')} text={whenText(message.due_at)} />
      )}
      {meta.subject ? <Labelled label={t('aiThread.section.subject')} text={meta.subject} /> : null}
      {meta.draft ? (
        <View style={styles.lines}>
          <Line weight="medium">{t('aiThread.section.draft')}:</Line>
          <Line style={styles.excerpt}>{meta.draft}</Line>
        </View>
      ) : null}
    </View>
  )
}

/** A request or a note, with its parts when it has them, or a message as it was written. */
function Request({ message, meta }: { message: AIThreadMessage; meta: ThreadMeta }) {
  const styles = useStyles()
  const lines = detailLines(meta)
  const { quote, text, todo, suggestion } = meta
  if (!lines.length && !quote && !text && !todo?.length && !suggestion?.length) {
    return <WhatsAppText text={forTouch(message.content)} />
  }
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
    <View style={styles.steps}>
      <Line weight="medium">{title}</Line>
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

// ---------------------------------------------------------------- what became of it

const TONES: Record<ThreadOutcome['tone'], { icon: IconName; color: ColorName }> = {
  done: { icon: 'check-circle-outline-rounded', color: 'primary' },
  waiting: { icon: 'schedule-outline-rounded', color: 'foreground' },
  muted: { icon: 'info-outline-rounded', color: 'mutedForeground' },
  warning: { icon: 'warning-outline-rounded', color: 'warning600' }
}

/** Decision says what became of the message and, while it waits, has the buttons that decide it. */
function Decision({
  message,
  actions,
  hinted
}: {
  message: AIThreadMessage
  actions: ThreadAction[]
  hinted: boolean
}) {
  const styles = useStyles()
  const [busy, setBusy] = useState<ThreadAction | null>(null)
  const outcome = outcomeOf(message)
  if (!outcome.length && !actions.length) return null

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
    <View style={styles.decision}>
      {outcome.length ? (
        <View>
          {outcome.map(({ text, tone }, index) => (
            <View key={index} style={styles.outcome}>
              <View style={styles.outcomeIcon}>
                {index === 0 ? (
                  <Icon name={TONES[tone].icon} size={14} color={TONES[tone].color} />
                ) : null}
              </View>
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
      ) : null}
      {actions.length ? (
        <View style={styles.buttons}>
          {actions.map((action) => (
            <Button
              key={action}
              size="sm"
              variant={isMainAction(action) ? 'default' : 'outline'}
              label={t(`aiThread.action.${action}`)}
              loading={busy === action}
              disabled={busy !== null}
              onPress={() => void act(action)}
            />
          ))}
        </View>
      ) : null}
      {hinted ? (
        <View style={styles.outcome}>
          <View style={styles.outcomeIcon}>
            <Icon name="reply-rounded" size={14} color="mutedForeground" />
          </View>
          <Text size="xs" color="mutedForeground" style={styles.shrink}>
            {t('app.assistant.hint')}
          </Text>
        </View>
      ) : null}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  received: { alignItems: 'flex-start' },
  sent: { alignItems: 'flex-end' },
  highlighted: {
    borderRadius: bubble.radius,
    outlineWidth: 2,
    outlineStyle: 'solid',
    outlineColor: colors.primary
  },
  old: { opacity: 0.7 },
  author: { lineHeight: 20, marginBottom: space(0.5), paddingRight: space(6) },
  quote: { marginHorizontal: -7, marginBottom: space(1.5) },
  quoteOnTop: { marginTop: -3 },
  heading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space(2),
    rowGap: space(0.5),
    marginBottom: space(1),
    paddingRight: space(6)
  },
  // A plain message has its first line beside the button for its menu.
  besideOptions: { paddingRight: space(5) },
  label: { lineHeight: 20, letterSpacing: 0.3 },
  contact: { flexDirection: 'row', alignItems: 'center', gap: space(1), maxWidth: '100%' },
  contactText: { lineHeight: 20, flexShrink: 1 },
  pressed: { opacity: 0.6 },
  sections: { gap: space(1) },
  lines: { gap: space(0.5) },
  part: {
    alignSelf: 'flex-start',
    paddingHorizontal: bubble.paddingHorizontal,
    paddingVertical: bubble.paddingVertical,
    borderRadius: bubble.radius,
    backgroundColor: colors.chatBubbleOut,
    boxShadow: shadows.bubble
  },
  excerpt: {
    paddingLeft: space(2),
    borderLeftWidth: 3,
    borderLeftColor: withAlpha(colors.mutedForeground, 0.45),
    color: withAlpha(colors.foreground, 0.8)
  },
  italic: fonts.italic,
  lesson: { flexDirection: 'row', gap: space(1.5) },
  bulb: { marginTop: space(1), flexShrink: 0 },
  struck: { textDecorationLine: 'line-through' },
  shrink: { flexShrink: 1 },
  steps: { marginTop: space(1), gap: space(0.5) },
  marked: { flexDirection: 'row' },
  mark: { minWidth: space(5) },
  guidance: { marginTop: space(2) },
  decision: {
    marginTop: space(2),
    paddingTop: space(2),
    gap: space(2),
    borderTopWidth: 1,
    borderTopColor: withAlpha(colors.foreground, 0.1)
  },
  outcome: { flexDirection: 'row', gap: space(1) },
  outcomeIcon: { width: 14, paddingTop: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  time: { marginTop: space(0.5) },
  options: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 44,
    height: 44,
    alignItems: 'flex-end',
    paddingTop: space(1),
    paddingRight: space(1.5)
  }
}))
