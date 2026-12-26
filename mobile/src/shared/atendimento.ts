// The web's own rules of the service area (frontend/apps/main/src and shared-ui), with types. There is one version of
// each rule, tested in both places: change it there, never here. A file that begins to be used here also goes in
// jest.config.js, for its tests, and in .github/workflows/mobile.yml.
import type {
  AISuggestion,
  AIThreadMessage,
  Attachment,
  Conversation,
  ConversationListItem,
  ISODate,
  LinkedReady,
  MacroCompact,
  Message,
  SharedFile,
  SharedItem,
  UUID,
  WhatsAppTemplate
} from '@/api/types/atendimento'
import type { tAny, TextKey } from '@/i18n'
import * as aiThread from '@main/features/aiThread/aiThread'
import * as search from '@main/features/conversation/list/conversationSearch'
import * as suggestion from '@main/features/conversation/message/aiSuggestion'
import * as files from '@main/features/conversation/message/attachment/attachmentKinds'
import * as documents from '@main/features/conversation/message/attachment/documentKinds'
import * as transcript from '@main/features/conversation/message/attachment/transcript'
import * as delivery from '@main/features/conversation/message/messageDeliveryStatus'
import * as messageTime from '@main/features/conversation/message/messageTime'
import * as whatsappFormat from '@main/features/conversation/message/whatsappFormat'
import * as newChat from '@main/features/conversation/newChat/newChat'
import * as quickReplies from '@main/features/conversation/quickReplies'
import * as sharedMedia from '@main/features/conversation/sidebar/sharedMedia'
import * as levels from '@main/features/conversation/voice/levels'
import * as linkedBlock from '@main/features/conversation/whatsappLinkedBlock'
import * as template from '@main/features/conversation/whatsappTemplate'
import * as hub from '@main/features/mediaHub/hubItems'
import * as sentDates from '@main/features/mediaHub/sentDates'
import * as highlight from '@main/features/search/highlight'
import * as recipients from '@main/utils/email-recipients'
import * as sender from '@main/utils/email-sender'
import * as avatar from '@shared-ui/utils/avatar'

/** The only language of the app, for the rules that write something. */
type Locale = 'pt-BR'

// ---------------------------------------------------------------- lists and quick replies

/** Looks for what was typed in who a conversation is with, its subject and its number, and never in what was said. */
export const conversationMatchesSearch = search.conversationMatchesSearch as (
  // Juno's, which is no conversation of the office, only has a name.
  conversation: ConversationListItem | { contact: { first_name: string } },
  term: string
) => boolean

/** Cuts a text around every place where the term is, whatever its case and its accents. */
export const splitHighlight = highlight.splitHighlight as (
  text: string,
  term: string
) => { text: string; match: boolean }[]

/** A long text in one line that starts a few words before the term, to have it in sight. */
export const matchPreview = highlight.matchPreview as (text: string, term: string) => string

/** What was written on WhatsApp in one line, without the marks of its formatting. */
export const plainWhatsAppText = whatsappFormat.plainWhatsAppText as (text: string) => string

/** What is typed after "/": some are already named "/acordo". */
export const shortcutName = quickReplies.shortcutName as (
  reply: Pick<MacroCompact, 'name'>
) => string
/** Those whose name begins with what was typed come first. */
export const filterQuickReplies = quickReplies.filterQuickReplies as <
  T extends Pick<MacroCompact, 'name'>
>(
  replies: T[],
  query: string
) => T[]

// ---------------------------------------------------------------- e-mail

/** The address of "Nome <mail@dominio>". */
export const extractEmailAddress = sender.extractEmailAddress as (value: string) => string
/** The addresses the office may write from: the inbox's own first, then the confirmed ones. */
export const sendableAddresses = sender.sendableAddresses as (
  from: string,
  aliases: Conversation['inbox_aliases'] | null | undefined
) => string[]
/** Which of them answers a message: the one that got it or sent it, or the first. */
export const resolveEmailSender = sender.resolveEmailSender as (
  message: Pick<Message, 'type' | 'meta'> | undefined,
  owned: string[]
) => string
/** Who gets the answer to a message, without the office's own addresses. */
export const computeRecipientsFromMessage = recipients.computeRecipientsFromMessage as (
  message: Pick<Message, 'type' | 'meta'>,
  contactEmail: string,
  owned: string[]
) => { to: string[]; cc: string[]; bcc: string[] }

// ---------------------------------------------------------------- WhatsApp

type WithWindow = Pick<Conversation, 'contact_last_inbound_at'>

/** WhatsApp takes free text only for this long after the contact's last message. */
export const WHATSAPP_WINDOW_MS = template.WHATSAPP_WINDOW_MS as number
/** When the contact last wrote, or 0. */
export const whatsAppWindowInboundAt = template.whatsAppWindowInboundAt as (
  conversation: WithWindow
) => number
export const isWhatsAppWindowOpen = template.isWhatsAppWindowOpen as (
  conversation: Partial<WithWindow>,
  now?: number
) => boolean

/** Why the linked phone does not send, a sentence a line. Empty when there is none, or when it sends. */
export const linkedBlockLines = linkedBlock.linkedBlockLines as (
  status: LinkedReady | undefined,
  t: typeof tAny,
  formatTime: (date: Date) => string
) => string[]

/** Whether the phone linked to an inbox is stopped for now. Without one there is nothing to say of it. */
export const isLinkedBlocked = linkedBlock.isLinkedBlocked as (
  status: LinkedReady | undefined
) => boolean

/** What was typed, international and with its country, when it is a whole phone number. */
export const parseTypedNumber = newChat.parseTypedNumber as (
  text: string,
  defaultCountry: string
) => { country: string; number: string } | null
/** Lists people by the first letter of their names, with "#" at the end for what is not a letter. */
export const groupByInitial = newChat.groupByInitial as <
  T extends { first_name: string; last_name: string }
>(
  contacts: T[]
) => { letter: string; items: T[] }[]

/** Whether the server can fill everything a template has. */
export const supportsWhatsAppTemplateContent = template.supportsWhatsAppTemplateContent as (
  template: WhatsAppTemplate
) => boolean
/** Whether each message of it carries a PDF, over the text. */
export const hasDocumentHeader = template.hasDocumentHeader as (
  template: WhatsAppTemplate
) => boolean
export const PLACEHOLDER_PATTERN = template.PLACEHOLDER_PATTERN as RegExp
/** The names of the blanks in these texts, each once. */
export const extractPlaceholders = template.extractPlaceholders as (
  sources: (string | null | undefined)[]
) => string[]
export const placeholderLabel = template.placeholderLabel as (name: string) => string

// ---------------------------------------------------------------- messages

export type DeliveryStatus = 'sent' | 'delivered' | 'read'

/** When a message was sent: one that took long to get here is listed by its arrival, and says the time it has on WhatsApp. */
export const messageSentAt = messageTime.messageSentAt as (
  message: Pick<Message, 'created_at' | 'meta'>
) => ISODate

/** How far a message of the office got, or null when that is not known of it. */
export const getMessageDeliveryStatus = delivery.getMessageDeliveryStatus as (
  message: Message,
  direction: Message['type'],
  conversation: Pick<Conversation, 'inbox_channel'> &
    Partial<Pick<Conversation, 'contact_last_seen_at'>>
) => DeliveryStatus | null

/** What is under a recording: how its transcription is going, or a way to ask for it. */
export type TranscriptState = 'pending' | 'done' | 'empty' | 'failed' | 'unsupported' | 'available'

export const transcriptState = transcript.transcriptState as (options: {
  message: Message
  requesting: boolean
  enabled: boolean
  conversationUUID: UUID
}) => TranscriptState | null
export const transcriptText = transcript.transcriptText as (message: Message) => string

/** Whether a note carries something the team can accept or refuse. */
export const hasAISuggestion = suggestion.hasAISuggestion as (message: Message) => boolean
/** What the AI did after its suggestion was accepted. */
export const suggestionResultKey = suggestion.suggestionResultKey as (
  suggestion: AISuggestion
) => TextKey | ''

// ---------------------------------------------------------------- files

type WithType = Pick<Attachment, 'content_type'>

/** The iPhone's own photos (HEIC) are pictures here. The web shows them as documents: browsers do not draw them. */
export const isPicture = (file: WithType) =>
  files.isPicture(file) || /^image\/hei[cf]\b/i.test(file.content_type)
export const isVideo = files.isVideo as (file: WithType) => boolean
export const isAudio = files.isAudio as (file: WithType) => boolean
/** A recording, and not an audio file somebody shared. */
export const isVoiceMessage = files.isVoiceMessage as (file: WithType) => boolean
/** A sticker is a WebP picture on its own, without a caption. */
export const isStickerMessage = files.isStickerMessage as (
  files: WithType[],
  hasText: boolean
) => boolean

export const fileExtension = files.fileExtension as (name: string) => string
/** As WhatsApp writes a size: "175 kB", "8,4 MB". */
export const formatFileSize = files.formatFileSize as (bytes: number, locale: Locale) => string
/** As WhatsApp writes a length: "0:07", "1:05", "1:02:09". */
export const formatDuration = files.formatDuration as (seconds: number) => string
/** The short type printed on a document's icon: PDF, DOCX, XLSX. */
export const documentLabel = documents.documentLabel as (file: Pick<Attachment, 'name'>) => string
/** What goes under a document's name: its pages, when they are known, its type and its size. */
export const documentMeta = documents.documentMeta as (
  file: Pick<Attachment, 'name' | 'size'>,
  options: { locale: Locale; pages?: number; pageLabel?: (count: number) => string }
) => string[]

/** Neither stickers nor recordings are listed with what was shared. */
export const isListedFile = sharedMedia.isListedFile as (file: SharedFile) => boolean
/** Groups what comes with the newest first by month: "Este mês", "Mês passado", "Outubro de 2026". */
export const groupByMonth = sharedMedia.groupByMonth as <T extends { created_at: ISODate }>(
  items: T[],
  labels: { now?: Date; locale: Locale; thisMonth: string; lastMonth: string }
) => { key: string; label: string; items: T[] }[]
/** The site a link goes to, without "www.". */
export const linkHost = sharedMedia.linkHost as (url: string) => string

/** What a file or a link of the list of all conversations is known by. */
export const sharedItemKey = hub.itemKey as (item: SharedItem) => string
/** The message it came in, with what the list knows of it. */
export const messageOfItem = hub.messageOf as (item: SharedItem) => Message
/** What the message takes now from somebody who may, or may not, write. */
export const capabilitiesOf = hub.capabilitiesOf as (
  item: SharedItem,
  canWrite: boolean
) => { reply: boolean; react: boolean; forward: boolean }
/** An address as a title: without the protocol and the last slash. */
export const linkTitle = hub.linkTitle as (url: string) => string
/** Groups by period: today without a title, yesterday, last week and each month, with the days of each one. */
export const groupByPeriod = sentDates.groupByPeriod as <T extends { created_at: ISODate }>(
  items: T[],
  labels: { now?: Date; locale: Locale; yesterday: string; lastWeek: string }
) => { key: string; title: string; range: string; items: T[] }[]
/** The day and the time of a message: "Hoje" and "15:05". */
export const sentAt = sentDates.sentAt as (
  value: ISODate,
  labels: { now?: Date; locale: Locale; today: string; yesterday: string }
) => { date: string; time: string } | null

/** How often a recording is measured, as WhatsApp's waveform moves. */
export const LEVEL_INTERVAL_MS = levels.LEVEL_INTERVAL_MS as number
/** How loud a piece of sound is, from 0 to 1, with speech well over the noise of the room. */
export const levelOf = levels.levelOf as (samples: Float32Array) => number
/** Draws a whole recording in so many bars, each the loudest moment of its part. */
export const barsFor = levels.barsFor as (levels: number[], count: number) => number[]

// ---------------------------------------------------------------- the AI assistants and the team

export interface ThreadQuote {
  uuid: UUID
  from: 'ai' | 'agent'
  author?: string
  user_id?: number | null
  text: string
}

/** What the server keeps about a message, by its kind. */
export interface ThreadMeta {
  preview?: string
  /** registro, execucao, decisao, urgente or nao_receber_mensagens. */
  note_kind?: string
  contact?: { name?: string; phone?: string }
  lines?: { label: string; text: string }[]
  quote?: string
  text?: string
  todo?: string[]
  suggestion?: { texto: string; detalhes?: string[] }[]
  subject?: string
  draft?: string
  parts?: string[]
  reason?: string
  guidance?: { by?: string; text: string }[]
  window_note?: 'closed' | 'linked'
  reply_to?: ThreadQuote
  decided_by?: string
  decided_at?: ISODate
  applied_at?: ISODate
  result?: string
  result_text?: string
}

export type ThreadAction =
  'accept' | 'reject' | 'resolve' | 'send' | 'skip' | 'cancel' | 'forget' | 'restore'

/** A line that says what became of a message: a text's key with its parameters, or the server's own words. */
export type ThreadOutcome = { tone: 'done' | 'waiting' | 'muted' | 'warning' } & (
  { key: TextKey; params?: { name?: string; at: ISODate | '' } } | { key?: undefined; text: string }
)

export const threadMeta = aiThread.threadMeta as (message: AIThreadMessage) => ThreadMeta
/** What waits for the team now: a request to decide or a message to confirm. */
export const isAwaitingTeam = aiThread.isAwaitingTeam as (message: AIThreadMessage) => boolean
/** Names an assistant's message; empty when it only talks. */
export const kindLabelKey = aiThread.kindLabelKey as (message: AIThreadMessage) => TextKey | ''
export const kindTone = aiThread.kindTone as (
  message: AIThreadMessage
) => 'destructive' | 'success' | 'primary'
/** The buttons under a message, the main one first. */
export const threadActions = aiThread.threadActions as (message: AIThreadMessage) => ThreadAction[]
export const threadOutcome = aiThread.threadOutcome as (message: AIThreadMessage) => ThreadOutcome[]
/** A message on one line: in the list of conversations, in a quote and in what is pending. */
export const quoteText = aiThread.quoteText as (message: AIThreadMessage) => string
/** Joins messages in order, without repeating one and without going back to an older copy. */
export const mergeMessages = aiThread.mergeMessages as (
  known: AIThreadMessage[],
  news: AIThreadMessage[]
) => AIThreadMessage[]
/** "hoje às 14:05", "amanhã às 10:00" or "qui., 24/12 às 10:00"; empty without a date. */
export const formatWhen = aiThread.formatWhen as (
  value: ISODate | null | undefined,
  options: { now?: Date; locale: Locale; t: typeof tAny }
) => string

// ---------------------------------------------------------------- photos of people

/** The colours of the placeholder of a missing photo, as the theme names them. */
export const AVATAR_COLORS = avatar.AVATAR_COLORS as readonly string[]
/** The same name always has the same one. */
export const avatarColor = avatar.avatarColor as (name: string | null | undefined) => string
