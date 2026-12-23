import { useRef, type ReactNode } from 'react'
import { Pressable, useWindowDimensions, View } from 'react-native'

import type { Message } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { fullName } from '@/lib/text'
import { useAgent } from '@/session/store'
import { isStickerMessage } from '@/shared/atendimento'
import { createStyles, space } from '@/theme'
import { fonts } from '@/theme/typography'
import { touched } from '@/ui/anchor'
import { Text } from '@/ui/Text'
import type { OutgoingMessage } from '../compositor/outbox'
import { fileKey, groupFiles, listedFiles } from './attachments'
import { bubble, Bubble, columnWidth, type BubbleTone } from './Bubble'
import { BubbleGestures, type BubbleGesturesRef } from './BubbleGestures'
import { ThreadContext, useThread } from './context'
import { DocumentCard } from './DocumentCard'
import { Envelope, hasEnvelope } from './Envelope'
import { useIsLifted } from './lifted'
import { MediaGrid, PhotoTail, Sticker, useMediaBox } from './MediaGrid'
import {
  authorName,
  canForward,
  canReply,
  groupReactions,
  hasMenu,
  isDeleted,
  reactionsOf
} from './messageActions'
import { hasText } from './messageContent'
import { findMessage } from './messages'
import { isPage, MessageText, QuietText } from './MessageText'
import { QuotedMessage } from './QuotedMessage'
import { SideCircle } from './SideCircle'
import { isSending, StatusBelow, StatusLine, statusTail } from './StatusLine'
import { Suggestion, suggestionOf } from './Suggestion'
import { Survey } from './Survey'
import { VoiceMessage } from './VoiceMessage'

const TEXT_SIZE = 17
const TRANSCRIPT_SIZE = 15
/** The widest a recording is, with the room around it. */
const VOICE_WIDTH = 302

interface Props {
  message: Message
  /** The first of a run names its author, and the last has a tail. */
  first: boolean
  last: boolean
  /** The message is still leaving the phone, or did not leave. */
  outgoing?: OutgoingMessage
}

/** MessageBubble is a message of the thread: its bubble, what is beside it, and what can be done to it. */
export function MessageBubble(props: Props) {
  const { message, outgoing } = props
  const styles = useStyles()
  const { width } = useWindowDimensions()
  const thread = useThread()
  const { conversation, actions } = thread
  const me = useAgent()
  const lifted = useIsLifted(message.uuid)
  const gestures = useRef<BubbleGesturesRef>(null)

  const sent = message.type === 'outgoing'
  const reactions = reactionsOf(message)
  const failed = message.status === 'failed'
  // What has a shortcut to forward it: photos and videos of a chat, and not a sticker.
  const files = listedFiles(message.attachments)
  const pictures =
    conversation.inbox_channel !== 'email' &&
    groupFiles(files).media.length > 0 &&
    !isStickerMessage(files, hasText(message))

  const openMenu =
    me !== null && hasMenu(message, me)
      ? () =>
          actions.openMenu(message, {
            uuid: message.uuid,
            measure: () => gestures.current!.measure(),
            // The page of an e-mail would be blank for a moment.
            copy: isPage(message, conversation) ? null : (
              <ThreadContext value={thread}>
                <MessageContent {...props} lifted />
              </ThreadContext>
            )
          })
      : undefined

  return (
    <BubbleGestures
      ref={gestures}
      canReply={me !== null && canReply(message, conversation, me)}
      onReply={() => actions.reply(message)}
      onLongPress={openMenu}
      style={[
        sent ? styles.sent : styles.received,
        reactions.length > 0 && styles.reacted,
        lifted && styles.lifted
      ]}
    >
      <View style={{ maxWidth: columnWidth(width) }}>
        <MessageContent {...props} onMenu={openMenu} />
        {failed ? (
          <Beside sent={sent}>
            <Pressable
              onPress={(event) => {
                touched(event)
                actions.openFailure(message, outgoing)
              }}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={t('app.thread.notSent')}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <Icon name="error-rounded" size={26} color="destructive" />
            </Pressable>
          </Beside>
        ) : pictures && me !== null && canForward(message, me) ? (
          <Beside sent={sent}>
            <Pressable
              onPress={() => actions.forward(message)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('conversation.message.forward')}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <SideCircle icon="redo-rounded" />
            </Pressable>
          </Beside>
        ) : null}
        {reactions.length ? (
          <Reactions message={message} onPress={() => actions.openReactions(message)} />
        ) : null}
      </View>
    </BubbleGestures>
  )
}

/** Beside puts something out of the bubble, at the side where there is room, in the middle of its height. */
function Beside({ sent, children }: { sent: boolean; children: ReactNode }) {
  const styles = useStyles()
  return (
    <View style={[styles.beside, sent ? styles.before : styles.after]} pointerEvents="box-none">
      {children}
    </View>
  )
}

/** MessageContent is the bubble with everything a message can have. */
function MessageContent({
  message,
  first,
  last,
  lifted,
  onMenu
}: Props & {
  /** It is the one that comes forward with the menu, and does nothing by itself. */
  lifted?: boolean
  onMenu?: () => void
}) {
  const styles = useStyles()
  const column = columnWidth(useWindowDimensions().width)
  const { conversation, actions } = useThread()
  const me = useAgent()
  const { meta } = message

  const sent = message.type === 'outgoing'
  const tone: BubbleTone = message.private ? 'private' : sent ? 'out' : 'in'
  const deleted = isDeleted(message)
  const sending = isSending(message)
  const mine = sent && message.sender_id === me?.id
  // The header already names the contact.
  const fromContact =
    !sent &&
    (conversation.contact_id === undefined || message.author.id === conversation.contact_id)

  const email = conversation.inbox_channel === 'email'
  const files = deleted ? [] : listedFiles(message.attachments)
  const { media, audio, documents } = groupFiles(files)
  const withText = !deleted && hasText(message)
  const sticker = !email && isStickerMessage(files, withText)
  // Pictures and documents go to the edges of the bubble, which is then as wide as it can be.
  const framed = !email && !sticker && media.length + documents.length > 0
  const overPhoto = framed && !withText && !audio.length && !documents.length

  const inside = column - 2 * bubble.paddingHorizontal
  const { box, onRatio } = useMediaBox(media, framed ? column : inside)

  const suggestion = suggestionOf(message)
  const statusProps = {
    message,
    conversation,
    tone,
    author: mine ? t('globals.terms.you') : undefined,
    onMenu
  }
  const status = <StatusLine {...statusProps} />
  const tail = (fontSize: number) => statusTail(message, conversation, fontSize)
  const filesBelow = email && files.length > 0
  const statusBelowText = filesBelow || Boolean(meta.is_csat)
  const statusOnVoice =
    !withText && audio.length > 0 && !documents.length && !suggestion && !meta.is_csat
  const quiet = deleted || Boolean(meta.wa_unsupported)
  const statusAlone =
    !quiet && !overPhoto && !sticker && !statusOnVoice && (!withText || statusBelowText)

  const name = first && !mine && !fromContact ? authorName(message) : ''
  const forwarded = meta.forwarded && !deleted
  const sender = {
    name: fullName(message.author),
    avatar: message.author.avatar_url ?? (sent ? null : conversation.contact.avatar_url)
  }
  const openFile = (file: { uuid: string; url: string }) =>
    actions.openFile(message, file as (typeof files)[number])

  const attachments = files.length ? (
    <View style={!framed && styles.files}>
      {sticker ? (
        <Sticker file={media[0]!} onOpen={openFile} />
      ) : media.length ? (
        <View style={!framed && styles.card}>
          <MediaGrid
            files={media}
            box={box}
            onRatio={onRatio}
            shade={overPhoto}
            sending={sending}
            onOpen={openFile}
          />
        </View>
      ) : null}
      {audio.map((file, index) => (
        <View
          key={fileKey(file)}
          style={framed ? styles.padded : documents.length > 0 && styles.overDocument}
        >
          <VoiceMessage
            file={file}
            message={message}
            outgoing={sent}
            sender={sender}
            room={Math.min(VOICE_WIDTH - 2 * bubble.paddingHorizontal, inside)}
            status={statusOnVoice && index === audio.length - 1 ? status : undefined}
            tail={tail(TRANSCRIPT_SIZE)}
          />
        </View>
      ))}
      {documents.map((file) => (
        <View key={fileKey(file)} style={framed && styles.inset}>
          <DocumentCard
            file={file}
            room={framed ? column - 2 * bubble.inset : inside}
            onOpen={openFile}
          />
        </View>
      ))}
    </View>
  ) : null

  return (
    <View>
      {overPhoto && last && !lifted ? <PhotoTail files={media} box={box} received={!sent} /> : null}
      <Bubble
        tone={tone}
        tail={last && !sticker && !overPhoto}
        layout={sticker ? 'bare' : framed ? 'media' : 'text'}
        style={framed || suggestion?.status === 'pending' ? { width: column } : undefined}
      >
        {name || forwarded ? (
          <View style={[styles.heading, framed && styles.headingOver]}>
            {name ? (
              <Text weight="semibold" color="primary" numberOfLines={1}>
                {name}
              </Text>
            ) : null}
            {forwarded ? (
              <View style={styles.forwarded}>
                <Icon
                  name={
                    meta.frequently_forwarded
                      ? 'keyboard-double-arrow-right-rounded'
                      : 'forward-rounded'
                  }
                  size={14}
                  color="mutedForeground"
                />
                <Text size="xs" color="mutedForeground" style={styles.italic}>
                  {t(
                    meta.frequently_forwarded
                      ? 'conversation.message.frequentlyForwarded'
                      : 'conversation.message.forwarded'
                  )}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
        {meta.reply_to && !deleted ? (
          <View
            style={[
              framed ? styles.inset : styles.quote,
              !framed && !name && !forwarded && styles.quoteOnTop
            ]}
          >
            <Quote message={message} />
          </View>
        ) : null}

        {quiet ? (
          <QuietText deleted={deleted} status={status} tail={tail(TEXT_SIZE)}>
            {deleted ? message.content : t('conversation.whatsapp.unsupportedMessage')}
          </QuietText>
        ) : (
          <>
            {hasEnvelope(message) ? <Envelope message={message} /> : null}
            {email ? null : attachments}
            {withText ? (
              <View
                style={
                  framed ? styles.caption : !email && audio.length > 0 && styles.underRecording
                }
              >
                <MessageText
                  message={message}
                  conversation={conversation}
                  tone={tone}
                  status={status}
                  tail={tail(TEXT_SIZE)}
                  statusBelow={statusBelowText}
                  filesBelow={filesBelow}
                  whole={suggestion !== null}
                  room={inside}
                />
              </View>
            ) : null}
            {email ? attachments : null}
            {suggestion ? <Suggestion message={message} suggestion={suggestion} /> : null}
            {meta.is_csat ? <Survey meta={meta} /> : null}
          </>
        )}

        {overPhoto || sticker ? (
          <StatusLine {...statusProps} over={sticker ? 'sticker' : 'photo'} />
        ) : null}
        {statusAlone ? (
          <StatusBelow style={framed ? styles.framedStatus : styles.statusAlone}>
            {status}
          </StatusBelow>
        ) : null}
      </Bubble>
    </View>
  )
}

function Quote({ message }: { message: Message }) {
  const { conversation, actions } = useThread()
  const quote = message.meta.reply_to!
  return (
    <QuotedMessage
      quote={quote}
      conversation={conversation}
      original={quote.uuid ? findMessage(conversation.uuid, quote.uuid) : undefined}
      onPress={quote.uuid ? () => actions.showQuoted(quote.uuid!) : undefined}
    />
  )
}

/** Reactions hang from the bottom of the bubble: each emoji once, and how many they are. */
function Reactions({ message, onPress }: { message: Message; onPress: () => void }) {
  const styles = useStyles()
  const groups = groupReactions(reactionsOf(message))
  const total = groups.reduce((sum, { count }) => sum + count, 0)
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={`${t('conversation.reactions.title', { count: total }, total)}: ${groups
        .map(({ emoji }) => emoji)
        .join(' ')}`}
      style={({ pressed }) => [styles.reactions, pressed && styles.pressed]}
    >
      {groups.slice(0, 3).map(({ emoji }) => (
        <Text key={emoji} allowFontScaling={false} style={styles.emoji}>
          {emoji}
        </Text>
      ))}
      {total > 1 ? (
        <Text size="xs" color="mutedForeground" tabular style={styles.total}>
          {total}
        </Text>
      ) : null}
    </Pressable>
  )
}

const { inset, paddingHorizontal, paddingVertical } = bubble
/** How much of the capsule of reactions is over the bubble: no more than what is free under the time. */
const OVER = 6
const CAPSULE = 25

const useStyles = createStyles((colors) => ({
  sent: { alignItems: 'flex-end' },
  received: { alignItems: 'flex-start' },
  reacted: { marginBottom: CAPSULE - OVER },
  // Its copy is over the thread, with the menu.
  lifted: { opacity: 0 },
  pressed: { opacity: 0.6 },
  beside: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center' },
  before: { right: '100%', marginRight: 9 },
  after: { left: '100%', marginLeft: 9 },
  heading: { marginBottom: 2 },
  headingOver: { paddingTop: paddingVertical, paddingBottom: 3, paddingHorizontal },
  forwarded: { flexDirection: 'row', alignItems: 'center', gap: space(1) },
  italic: { ...fonts.italic, flexShrink: 1 },
  quote: { marginHorizontal: inset - paddingHorizontal, marginBottom: 6 },
  quoteOnTop: { marginTop: inset - paddingVertical },
  inset: { margin: inset, marginBottom: 0 },
  files: { gap: space(1) },
  // The length of a recording goes below its own place.
  overDocument: { marginBottom: space(1) },
  underRecording: { marginTop: space(2) },
  card: { overflow: 'hidden', borderRadius: bubble.cardRadius },
  padded: { paddingHorizontal, paddingTop: paddingVertical },
  caption: { paddingHorizontal, paddingTop: 5, paddingBottom: paddingVertical },
  statusAlone: { marginTop: space(1) },
  framedStatus: { paddingHorizontal, paddingBottom: paddingVertical },
  reactions: {
    position: 'absolute',
    left: 10,
    bottom: OVER - CAPSULE,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: CAPSULE,
    paddingHorizontal: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.chatWallpaper,
    backgroundColor: colors.chatBubbleIn
  },
  emoji: { fontSize: 15, lineHeight: 20 },
  total: { paddingHorizontal: 2 }
}))
