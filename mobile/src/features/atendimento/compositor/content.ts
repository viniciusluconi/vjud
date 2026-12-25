import type { DraftMeta, ReplyRef, RuleAction } from '@/api/types/atendimento'
import type { MacroView } from './macros'
import { fromHtml, toHtml, type Token } from './text'

// What a message is made of while it is written, in a conversation or in a new e-mail.

export type StagedMedia = NonNullable<DraftMeta['attachments']>[number]

/** A file chosen for the message. */
export interface StagedFile {
  key: string
  name: string
  type: string
  size: number
  /** Where it is on the phone. A file of a draft made elsewhere is only on the server. */
  uri?: string
  width?: number
  height?: number
  /** What the server made of it, once it is there. */
  media?: StagedMedia
  failed?: boolean
}

/** A quick reply in use: what it does to the conversation after the message is accepted. */
export interface StagedMacro {
  id: number
  actions: RuleAction[]
}

export interface Content {
  text: string
  tokens: Token[]
  /** The HTML it came from. While nobody touches the text, it goes back as it was. */
  source?: { html: string; text: string }
  files: StagedFile[]
  macro?: StagedMacro
  /** The quote of an answer the server refused. */
  replyTo?: ReplyRef
}

export const EMPTY: Content = { text: '', tokens: [], files: [] }

/** Where the files of a message wait for it. */
export interface FilePlace {
  read: () => Content
  change: (update: (content: Content) => Content) => void
  /** What the server is told they are for, when not for a conversation. */
  linkedModel?: 'juno'
}

/** Where a message is written. */
export interface Place extends FilePlace {
  /** Lists, pictures and tables are kept: everywhere but in an answer by WhatsApp. */
  rich: boolean
  /** Which macros are for it. */
  macros: MacroView
}

/** isBlank tells whether there is nothing to send. */
export const isBlank = ({ text, files, macro }: Content) =>
  !text.trim() && !files.length && !macro?.actions.length

/** contentFromHtml is what a quick reply, a draft or the AI wrote, ready for the field. */
export function contentFromHtml(html: string, rich: boolean) {
  const { text, tokens } = fromHtml(html, { rich })
  return { text, tokens, source: { html, text } }
}

/** htmlOf is the text as the server wants it. */
export const htmlOf = ({ text, tokens, source }: Content, rich: boolean) =>
  source?.text === text ? source.html : toHtml(text, tokens, { rich })
