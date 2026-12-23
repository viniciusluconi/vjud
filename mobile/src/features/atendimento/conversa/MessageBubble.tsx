import { useRef } from 'react'
import { Pressable, useWindowDimensions, View } from 'react-native'

import type { Message } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { fullName } from '@/lib/text'
import { useAgent } from '@/session/store'
import { isStickerMessage } from '@/shared/atendimento'
import { createStyles, space } from '@/theme'
import { fonts } from '@/theme/typography'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import type { OutgoingMessage } from '../compositor/outbox'
import { fileKey, groupFiles, listedFiles } from './attachments'
import { Bubble, type BubbleTone } from './Bubble'
import { BubbleGestures, type BubbleGesturesRef } from './BubbleGestures'
import { useThread } from './context'
import { DocumentCard, documentWidth } from './DocumentCard'
import { Envelope, hasEnvelope } from './Envelope'
import { MediaGrid, Sticker, useMediaBox } from './MediaGrid'
import {
  authorName,
  canReply,
  groupReactions,
  hasMenu,
  isDeleted,
  reactionsOf
} from './messageActions'
import { hasText } from './messageContent'
import { findMessage } from './messages'
import { MessageText, QuietText } from './MessageText'
import { QuotedMessage } from './QuotedMessage'
import { StatusLine, statusTail } from './StatusLine'
import { Suggestion, suggestionOf } from './Suggestion'
import { Survey } from './Survey'
import { VoiceMessage } from './VoiceMessage'

const SIDE = 16
const COLUMN = 0.85
const TEXT_SIZE = 16
const TRANSCRIPT_SIZE = 14

interface Props {
  message: Message
  /** The first of a run has a tail and names its author. */
  first: boolean
  /** The message is still leaving the phone, or did not leave. */
  outgoing?: OutgoingMessage
}

/** MessageBubble draws a message with everything it can have. */
export function MessageBubble({ message, first, outgoing }: Props) {
  const styles = useStyles()
  const { width } = useWindowDimensions()
  const { conversation, actions } = useThread()
  const me = useAgent()
  const { meta } = message

  const sent = message.type === 'outgoing'
  const tone: BubbleTone = message.private ? 'private' : sent ? 'out' : 'in'
  const deleted = isDeleted(message)
  const failed = message.status === 'failed'
  const pending = sent && message.status === 'pending'
  const mine = message.sender_id === me?.id
  // The header already names the contact.
  const fromContact =
    !sent &&
    (conversation.contact_id === undefined || message.author.id === conversation.contact_id)

  const email = conversation.inbox_channel === 'email'
  const files = deleted ? [] : listedFiles(message.attachments)
  const { media, audio, documents } = groupFiles(files)
  const withText = !deleted && hasText(message)
  const sticker = !email && isStickerMessage(files, withText)
  const framed = !email && !sticker && media.length + documents.length > 0
  const overPhoto = framed && !withText && !audio.length && !documents.length

  const column = Math.floor((width - 2 * SIDE) * COLUMN)
  const room = column - (framed ? 6 : 20)
  const { box, onRatio } = useMediaBox(media, room)
  // A caption is as wide as its picture or its document, and never makes the bubble wider.
  const framedWidth = Math.max(
    media.length ? box.width : 0,
    documents.length ? documentWidth(room) : 0
  )

  const withTail = first && !failed && !sticker
  const gestures = useRef<BubbleGesturesRef>(null)
  const measure = async () => ({ ...(await gestures.current!.measure()), tail: withTail })
  const openMenu =
    me !== null && hasMenu(message, me) ? () => actions.openMenu(message, measure) : undefined

  const suggestion = suggestionOf(message)
  const canRetry = failed && mine
  const statusProps = {
    message,
    conversation,
    tone,
    canRetry,
    onMenu: openMenu
  }
  const status = (
    <StatusLine
      {...statusProps}
      onPress={failed ? () => actions.openFailure(message, outgoing) : undefined}
    />
  )
  const tail = (fontSize: number) => statusTail(message, conversation, { canRetry, fontSize })
  const filesBelow = email && files.length > 0
  const statusBelowText = filesBelow || suggestion !== null || Boolean(meta.is_csat)
  const statusOnVoice =
    !withText && audio.length > 0 && !documents.length && !suggestion && !meta.is_csat
  const statusAlone = !overPhoto && !sticker && !statusOnVoice && (!withText || statusBelowText)

  const sender = {
    name: fullName(message.author),
    avatar: message.author.avatar_url ?? (sent ? null : conversation.contact.avatar_url)
  }
  const reactions = reactionsOf(message)
  const openFile = (file: (typeof files)[number]) => actions.openFile(message, file)

  const attachments = files.length ? (
    <View style={styles.files}>
      {media.length && !sticker ? (
        <MediaGrid
          files={media}
          box={box}
          onRatio={onRatio}
          shade={overPhoto}
          onOpen={(file) => openFile(file as (typeof files)[number])}
        />
      ) : null}
      {sticker ? (
        <Sticker file={media[0]!} onOpen={(file) => openFile(file as (typeof files)[number])} />
      ) : null}
      {audio.map((file, index) => (
        <VoiceMessage
          key={fileKey(file)}
          file={file}
          message={message}
          outgoing={sent}
          sender={sender}
          room={room}
          status={statusOnVoice && index === audio.length - 1 ? status : undefined}
          tail={tail(TRANSCRIPT_SIZE)}
        />
      ))}
      {documents.map((file) => (
        <DocumentCard
          key={fileKey(file)}
          file={file}
          room={room}
          onOpen={(chosen) => openFile(chosen as (typeof files)[number])}
        />
      ))}
    </View>
  ) : null

  return (
    <BubbleGestures
      ref={gestures}
      canReply={me !== null && canReply(message, conversation, me)}
      onReply={() => actions.reply(message)}
      onLongPress={openMenu}
      style={[sent ? styles.sent : styles.received, reactions.length > 0 && styles.reacted]}
    >
      <View style={{ maxWidth: column }}>
        <Bubble
          tone={tone}
          tail={withTail}
          layout={sticker ? 'bare' : framed ? 'media' : 'text'}
          failed={failed}
          style={pending && styles.pending}
        >
          {first && !fromContact ? (
            <Text
              size="13"
              weight="medium"
              color="primary"
              numberOfLines={1}
              style={[styles.label, framed && [styles.framedLabel, { maxWidth: framedWidth }]]}
            >
              {authorName(message)}
            </Text>
          ) : null}
          {meta.forwarded && !deleted ? (
            <View style={[styles.forwarded, framed && styles.framedLabel]}>
              <Icon
                name={
                  meta.frequently_forwarded
                    ? 'keyboard-double-arrow-right-rounded'
                    : 'forward-rounded'
                }
                size={16}
                color="mutedForeground"
              />
              <Text size="13" color="mutedForeground" style={styles.italic}>
                {t(
                  meta.frequently_forwarded
                    ? 'conversation.message.frequentlyForwarded'
                    : 'conversation.message.forwarded'
                )}
              </Text>
            </View>
          ) : null}
          {meta.reply_to && !deleted ? (
            <Quote message={message} framedWidth={framed ? framedWidth : undefined} />
          ) : null}

          {deleted ? (
            <QuietText>{message.content}</QuietText>
          ) : (
            <>
              {hasEnvelope(message) ? <Envelope message={message} /> : null}
              {email ? null : attachments}
              {meta.wa_unsupported ? (
                <QuietText>{t('conversation.whatsapp.unsupportedMessage')}</QuietText>
              ) : withText ? (
                <View style={framed && [styles.caption, { width: framedWidth }]}>
                  <MessageText
                    message={message}
                    conversation={conversation}
                    tone={tone}
                    status={status}
                    tail={tail(TEXT_SIZE)}
                    statusBelow={statusBelowText}
                    filesBelow={filesBelow}
                    whole={suggestion !== null}
                    room={room}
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
            <View style={[styles.statusAlone, framed && styles.framedStatus]}>{status}</View>
          ) : null}
        </Bubble>
        {pending ? (
          <View style={styles.spinner} pointerEvents="none">
            <Spinner size={16} />
          </View>
        ) : null}
        {reactions.length ? (
          <Reactions message={message} sent={sent} onPress={() => actions.openReactions(message)} />
        ) : null}
      </View>
    </BubbleGestures>
  )
}

function Quote({ message, framedWidth }: { message: Message; framedWidth?: number }) {
  const styles = useStyles()
  const { conversation, actions } = useThread()
  const quote = message.meta.reply_to!
  const labelled = Boolean(message.meta.forwarded)
  return (
    <QuotedMessage
      quote={quote}
      conversation={conversation}
      original={quote.uuid ? findMessage(conversation.uuid, quote.uuid) : undefined}
      onPress={quote.uuid ? () => actions.showQuoted(quote.uuid!) : undefined}
      style={
        framedWidth
          ? [styles.framedQuote, { width: framedWidth }]
          : [styles.quote, !labelled && styles.quoteOnTop]
      }
    />
  )
}

/** Reactions hang from the bottom of the bubble: each emoji once, and how many they are. */
function Reactions({
  message,
  sent,
  onPress
}: {
  message: Message
  sent: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  const groups = groupReactions(reactionsOf(message))
  const total = groups.reduce((sum, { count }) => sum + count, 0)
  return (
    <Pressable
      onPress={onPress}
      hitSlop={9}
      accessibilityRole="button"
      accessibilityLabel={`${t('conversation.reactions.title', { count: total }, total)}: ${groups
        .map(({ emoji }) => emoji)
        .join(' ')}`}
      style={[styles.reactions, sent ? styles.reactionsRight : styles.reactionsLeft]}
    >
      {groups.slice(0, 3).map(({ emoji }) => (
        <Text key={emoji} allowFontScaling={false} style={styles.emoji}>
          {emoji}
        </Text>
      ))}
      {total > 1 ? (
        <Text size="13" color="mutedForeground" tabular style={styles.total}>
          {total}
        </Text>
      ) : null}
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  sent: { alignItems: 'flex-end' },
  received: { alignItems: 'flex-start' },
  reacted: { marginBottom: space(5) },
  pending: { opacity: 0.5 },
  spinner: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center'
  },
  label: { lineHeight: 20, marginBottom: space(0.5) },
  framedLabel: { paddingHorizontal: space(1), paddingTop: space(0.5) },
  forwarded: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1),
    marginBottom: space(0.5)
  },
  italic: { ...fonts.italic, flexShrink: 1 },
  quote: { marginHorizontal: -7, marginBottom: space(1.5) },
  quoteOnTop: { marginTop: -3 },
  framedQuote: { marginBottom: 3 },
  files: { gap: space(1) },
  caption: { paddingHorizontal: space(1), paddingTop: space(1) },
  statusAlone: { marginTop: space(1) },
  framedStatus: { marginRight: space(1), marginBottom: space(0.5) },
  reactions: {
    position: 'absolute',
    top: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(0.5),
    minHeight: 26,
    marginTop: -5,
    paddingHorizontal: space(1),
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.chatWallpaper,
    backgroundColor: colors.card,
    boxShadow: '0 1px 0 rgba(0, 0, 0, 0.07), 0 0 3px rgba(0, 0, 0, 0.04)'
  },
  reactionsRight: { right: space(1.5) },
  reactionsLeft: { left: space(1.5) },
  emoji: { fontSize: 17, lineHeight: 22 },
  total: { paddingHorizontal: space(0.5) }
}))
