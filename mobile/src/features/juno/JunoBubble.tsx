import { router } from 'expo-router'
import { useRef, type ReactNode } from 'react'
import { Pressable, useWindowDimensions, View } from 'react-native'

import type { JunoMessage, JunoStep } from '@/api/types/juno'
import { openFile } from '@/features/arquivos/files'
import { openMedia } from '@/features/arquivos/media'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, space, type ColorName } from '@/theme'
import { fonts } from '@/theme/typography'
import { RichText } from '@/ui/RichText'
import { Text } from '@/ui/Text'
import { fileKey, filePath, groupFiles, isMedia } from '../atendimento/conversa/attachments'
import { bubble, Bubble, columnWidth } from '../atendimento/conversa/Bubble'
import { BubbleGestures, type BubbleGesturesRef } from '../atendimento/conversa/BubbleGestures'
import { useIsLifted } from '../atendimento/conversa/lifted'
import { PhotoTail, useMediaBox } from '../atendimento/conversa/MediaGrid'
import { withTail } from '../atendimento/conversa/messageContent'
import { MessageFiles } from '../atendimento/conversa/MessageFiles'
import { CAPSULE_ROOM, ReactionCapsule } from '../atendimento/conversa/ReactionCapsule'
import {
  StatusBelow,
  tailFor,
  TimeLine,
  WithStatus,
  type Mark,
  type Marks
} from '../atendimento/conversa/StatusLine'
import { Touch } from '../atendimento/conversa/Touch'
import { WhatsAppText } from '../atendimento/conversa/WhatsAppText'
import { openMessageMenu, putMark } from './actions'
import { Approval } from './Approval'
import { showDetails } from './DetailsSheet'
import { setReplyTo } from './draft'
import { JunoQuote } from './JunoQuote'
import { mediaItem } from './media'
import {
  actionSteps,
  authorOf,
  currentStep,
  failureOf,
  filesOf,
  isActive,
  isMine,
  quoteOf,
  stepRoute,
  toolSteps
} from './messages'
import { Thinking } from './Thinking'

const TEXT_SIZE = 17
const TRANSCRIPT_SIZE = 15

/** answerWidth is how wide an answer may be: tables and what is to be confirmed need the room. */
const answerWidth = (screen: number) =>
  Math.max(columnWidth(screen), Math.min(480, (screen - space(8)) * 0.92))

interface Props {
  message: JunoMessage
  /** The last of a run has a tail. */
  last: boolean
  /** Goes to a quoted message, however far back it is. */
  onShow: (uuid: string) => void
  /** Begins to choose several messages, with this one. */
  onSelect: (message: JunoMessage) => void
}

/** JunoBubble is a message of the conversation with Juno, and what can be done to it. */
export function JunoBubble({ message, last, onShow, onSelect }: Props) {
  const styles = useStyles()
  const { width } = useWindowDimensions()
  const lifted = useIsLifted(message.uuid)
  const gestures = useRef<BubbleGesturesRef>(null)
  const mine = isMine(message)
  const { reaction } = message
  const Content = mine ? Question : Answer
  // What is still being answered has nothing to be done to it yet.
  const active = isActive(message)
  const openMenu = () =>
    void openMessageMenu(
      message,
      {
        uuid: message.uuid,
        measure: () => gestures.current!.measure(),
        copy: <Content message={message} last={last} lifted onShow={onShow} />
      },
      onSelect
    )
  return (
    <BubbleGestures
      ref={gestures}
      canReply={!active}
      onReply={() => setReplyTo(quoteOf(message))}
      onLongPress={active ? undefined : openMenu}
      style={[
        mine ? styles.sent : styles.received,
        reaction !== '' && styles.reacted,
        lifted && styles.lifted
      ]}
    >
      <View style={{ maxWidth: mine ? columnWidth(width) : answerWidth(width) }}>
        <Content
          message={message}
          last={last}
          onShow={onShow}
          onMenu={active ? undefined : openMenu}
        />
        {reaction ? (
          <ReactionCapsule
            emojis={[reaction]}
            label={t('juno.removeReaction', { emoji: reaction })}
            onPress={() => void putMark(message, { reaction: '' })}
          />
        ) : null}
      </View>
    </BubbleGestures>
  )
}

// ---------------------------------------------------------------- the time and what was said of it

const OPINIONS = {
  good: { icon: 'thumb-up-rounded', size: 12, label: t('juno.goodAnswer') },
  bad: { icon: 'thumb-down-rounded', size: 12, label: t('juno.badAnswer') }
} satisfies Record<string, Mark>
const STAR: Mark = { icon: 'star-rounded', size: 12, label: t('juno.starred') }
const READ: Mark = {
  icon: 'tick-twice-rounded',
  size: 16,
  label: t('globals.terms.read'),
  color: 'chatTickRead'
}

const marksOf = (message: JunoMessage): Marks => ({
  before: [
    ...(message.feedback ? [OPINIONS[message.feedback]] : []),
    ...(message.starred ? [STAR] : [])
  ],
  after: isMine(message) ? [READ] : []
})

interface ContentProps extends Pick<Props, 'message' | 'last' | 'onShow'> {
  /** It is the one that comes forward with the menu, and does nothing by itself. */
  lifted?: boolean
  onMenu?: () => void
}

function Quote({ message, onShow, style }: Pick<Props, 'message' | 'onShow'> & { style: object }) {
  const quote = message.reply_to
  if (!quote) return null
  return (
    <View style={style}>
      <JunoQuote quote={quote} onPress={() => onShow(quote.uuid)} />
    </View>
  )
}

// ---------------------------------------------------------------- what the person asked

function Question({ message, last, lifted, onShow, onMenu }: ContentProps) {
  const styles = useStyles()
  const column = columnWidth(useWindowDimensions().width)
  const files = groupFiles(filesOf(message))
  const { media, audio, documents } = files
  const text = message.content.trim()
  const framed = media.length + documents.length > 0
  const overPhoto = framed && !text && !audio.length && !documents.length
  const onVoice = !text && audio.length > 0 && !documents.length
  const { box, onRatio } = useMediaBox(media, column)

  const marks = marksOf(message)
  const time = (over?: 'photo') => (
    <TimeLine
      date={message.created_at}
      marks={marks}
      tone="out"
      author={authorOf(message)}
      over={over}
      onMenu={onMenu}
    />
  )
  return (
    <View>
      {overPhoto && last && !lifted ? <PhotoTail files={media} box={box} received={false} /> : null}
      <Bubble
        tone="out"
        tail={last && !overPhoto}
        layout={framed ? 'media' : 'text'}
        style={framed ? { width: column } : undefined}
      >
        <Quote
          message={message}
          onShow={onShow}
          style={framed ? styles.inset : [styles.quote, styles.quoteOnTop]}
        />
        {media.length + audio.length + documents.length ? (
          <MessageFiles
            files={files}
            framed={framed}
            column={column}
            box={box}
            onRatio={onRatio}
            shade={overPhoto}
            outgoing
            sender={{ name: authorOf(message), avatar: null }}
            status={onVoice ? time() : undefined}
            tail={tailFor(marks, TRANSCRIPT_SIZE)}
            onOpen={(file) => {
              if (!isMedia(file)) return openFile({ name: file.name, path: filePath(file) })
              const open = media.findIndex((other) => fileKey(other) === fileKey(file))
              openMedia(
                media.map((item) => mediaItem(item, message)),
                open
              )
            }}
          />
        ) : null}
        {text ? (
          <View style={framed ? styles.caption : audio.length > 0 && styles.underRecording}>
            <WithStatus status={time()}>
              <WhatsAppText text={text} tail={tailFor(marks, TEXT_SIZE)} />
            </WithStatus>
          </View>
        ) : overPhoto ? (
          time('photo')
        ) : onVoice ? null : (
          <StatusBelow style={framed && styles.framedTime}>{time()}</StatusBelow>
        )}
      </Bubble>
    </View>
  )
}

// ---------------------------------------------------------------- what Juno answered

function Answer({ message, last, onShow, onMenu }: ContentProps) {
  const styles = useStyles()
  const width = answerWidth(useWindowDimensions().width)
  const { status, html, approval } = message
  const active = isActive(message)
  const asked = status === 'waiting' ? approval : null
  const steps = actionSteps(message)
  const hasDetails = !active && toolSteps(message).length > 0
  const marks = marksOf(message)
  // The time shares the last line of the text when nothing comes under it.
  const ending = status === 'done' && !hasDetails ? withTail(html, tailFor(marks, TEXT_SIZE)) : null
  const time = (
    <TimeLine
      date={message.created_at}
      marks={marks}
      tone="in"
      author={authorOf(message)}
      onMenu={onMenu}
    />
  )
  return (
    <Bubble tone="in" tail={last} style={asked ? { width } : undefined}>
      <Quote message={message} onShow={onShow} style={[styles.quote, styles.quoteOnTop]} />
      <View style={styles.parts}>
        {steps.length ? (
          <View>
            {steps.map((step) => (
              <Step key={step.id} step={step} />
            ))}
          </View>
        ) : null}
        {ending !== null ? (
          <WithStatus status={time}>
            <RichText answer html={ending} size="base" />
          </WithStatus>
        ) : html ? (
          <RichText answer html={html} size="base" />
        ) : null}
        {asked ? (
          <Approval key={asked.id} approval={asked} />
        ) : active ? (
          // Under a text that is still growing only the dots go on.
          <Thinking label={currentStep(message) || (html ? '' : t('juno.thinking'))} />
        ) : null}
        {status === 'failed' ? (
          <Text size="base" color="destructive">
            {failureOf(message)}
          </Text>
        ) : status === 'stopped' ? (
          <Text size="base" color="mutedForeground" style={styles.italic}>
            {t('juno.stopped')}
          </Text>
        ) : null}
      </View>
      {active || ending !== null ? null : (
        <Foot
          details={
            hasDetails ? (
              <Pressable
                onPress={() => void showDetails(message)}
                hitSlop={12}
                accessibilityRole="button"
                style={({ pressed }) => pressed && styles.pressed}
              >
                <Text weight="semibold" color="link">
                  {t('juno.showDetails')}
                </Text>
              </Pressable>
            ) : null
          }
        >
          {time}
        </Foot>
      )}
    </Bubble>
  )
}

/** Foot is the last line of an answer: at one side the way to what was done for it, at the other the time. */
function Foot({ details, children }: { details: ReactNode; children: ReactNode }) {
  const styles = useStyles()
  if (!details) return <StatusBelow>{children}</StatusBelow>
  return (
    <View style={styles.foot}>
      {details}
      {children}
    </View>
  )
}

const OUTCOMES: Record<JunoStep['status'], { icon: IconName; color: ColorName }> = {
  running: { icon: 'schedule-outline-rounded', color: 'mutedForeground' },
  done: { icon: 'check-circle-outline-rounded', color: 'success' },
  failed: { icon: 'error-outline-rounded', color: 'destructive' },
  declined: { icon: 'block-outline-rounded', color: 'mutedForeground' }
}

/** Step is something Juno changed or sent, which leads to where that can be seen. */
function Step({ step }: { step: JunoStep }) {
  const styles = useStyles()
  const route = stepRoute(step)
  const { icon, color } = OUTCOMES[step.status]
  return (
    <Touch
      onPress={route ? () => router.navigate(route) : undefined}
      accessibilityLabel={[
        step.label,
        step.status === 'failed' && t('juno.stepFailed'),
        step.status === 'declined' && t('juno.stepDeclined')
      ]
        .filter(Boolean)
        .join(', ')}
      style={styles.step}
      pressedStyle={styles.pressed}
    >
      <Icon name={icon} size={18} color={color} style={styles.outcome} />
      <Text color={step.status === 'done' ? 'foreground' : 'mutedForeground'} style={styles.shrink}>
        {step.label}
      </Text>
    </Touch>
  )
}

const { inset, paddingHorizontal, paddingVertical } = bubble

const useStyles = createStyles(() => ({
  sent: { alignItems: 'flex-end' },
  received: { alignItems: 'flex-start' },
  reacted: { marginBottom: CAPSULE_ROOM },
  // Its copy is over the thread, with the menu.
  lifted: { opacity: 0 },
  pressed: { opacity: 0.6 },
  shrink: { flexShrink: 1 },
  italic: fonts.italic,
  quote: { marginHorizontal: inset - paddingHorizontal, marginBottom: 6 },
  quoteOnTop: { marginTop: inset - paddingVertical },
  inset: { margin: inset, marginBottom: 0 },
  underRecording: { marginTop: space(2) },
  caption: { paddingHorizontal, paddingTop: 5, paddingBottom: paddingVertical },
  framedTime: { paddingHorizontal, paddingBottom: paddingVertical },
  parts: { gap: space(2) },
  step: { flexDirection: 'row', gap: space(1.5), minHeight: 28, paddingVertical: space(1) },
  outcome: { marginTop: 1 },
  foot: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: space(4),
    marginTop: space(1.5)
  }
}))
