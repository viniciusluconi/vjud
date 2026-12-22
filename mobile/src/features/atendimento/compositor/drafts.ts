import { useQuery } from '@tanstack/react-query'
import { AppState } from 'react-native'
import { create } from 'zustand'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type {
  Conversation,
  Draft,
  DraftMeta,
  ReplyRef,
  RuleAction,
  UUID
} from '@/api/types/atendimento'
import { can, onSignOut } from '@/session'
import { draftsQuery } from '../queries'
import { fromHtml, toHtml, type Token } from './text'

// What is being written in each conversation: one content for the answer and another for the private note. It is
// also a draft on the server, where the web and the list of conversations find it.

export type Kind = Draft['type']

/** Where something is written. */
export interface Slot {
  conversation: UUID
  kind: Kind
  /** Lists, pictures and tables are kept: everywhere but in an answer by WhatsApp. */
  rich: boolean
}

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
  /** How much of it went up, from 0 to 1. */
  progress?: number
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

const EMPTY: Content = { text: '', tokens: [], files: [] }

interface Drafts {
  /** What was touched on this phone. The rest is as the server has it. */
  contents: Record<string, Content>
  /** What is being written in each conversation on the screen. */
  open: Record<UUID, Kind>
  /** The kind chosen last in each conversation. */
  last: Record<UUID, Kind>
}

export const useDrafts = create<Drafts>(() => ({ contents: {}, open: {}, last: {} }))

export const slotOf = (
  { uuid, inbox_channel: channel }: Pick<Conversation, 'uuid' | 'inbox_channel'>,
  kind: Kind
): Slot => ({
  conversation: uuid,
  kind,
  rich: kind === 'private_note' || channel !== 'whatsapp'
})

const keyOf = ({ conversation, kind }: Slot) => `${conversation}::${kind}`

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

// ---------------------------------------------------------------- reading

const read = new WeakMap<Draft, Content>()

function fromDraft(draft: Draft, rich: boolean): Content {
  const known = read.get(draft)
  if (known) return known
  const { attachments, macro_id: id = 0, macro_actions: actions } = draft.meta ?? {}
  const usable = (actions ?? []).filter(({ type, value }) => type && Array.isArray(value))
  const content: Content = {
    ...contentFromHtml(draft.content ?? '', rich),
    files: (attachments ?? []).map((media) => ({
      key: media.uuid,
      name: media.filename,
      type: media.content_type,
      size: media.size,
      media
    })),
    macro: id || usable.length ? { id, actions: usable } : undefined
  }
  read.set(draft, content)
  return content
}

const isOf =
  ({ conversation, kind }: Slot) =>
  (draft: Draft) =>
    draft.conversation_uuid === conversation && draft.type === kind

const savedDraft = (slot: Slot) => queryClient.getQueryData(draftsQuery.queryKey)?.find(isOf(slot))

/** contentOf is what is written in a place right now. */
export function contentOf(slot: Slot): Content {
  const local = useDrafts.getState().contents[keyOf(slot)]
  if (local) return local
  const saved = savedDraft(slot)
  return saved ? fromDraft(saved, slot.rich) : EMPTY
}

/** useContent follows what is written in a place, on this phone or in a draft from elsewhere. */
export function useContent(slot: Slot): Content {
  const local = useDrafts(({ contents }) => contents[keyOf(slot)])
  const { data } = useQuery(draftsQuery)
  const saved = data?.find(isOf(slot))
  return local ?? (saved ? fromDraft(saved, slot.rich) : EMPTY)
}

/** startingKind picks what to open: where something was already written, and then what was used last. */
export function startingKind(conversation: Pick<Conversation, 'uuid' | 'inbox_channel'>): Kind {
  const last = useDrafts.getState().last[conversation.uuid]
  const written = (kind: Kind) => !isBlank(contentOf(slotOf(conversation, kind)))
  const kind = [last, 'reply' as const, 'private_note' as const].find(
    (option) => option && written(option)
  )
  return allowedKind(kind ?? last ?? 'reply')
}

const allowedKind = (kind: Kind): Kind => {
  if (!can('messages:write')) return 'private_note'
  return can('messages:write_private') ? kind : 'reply'
}

// ---------------------------------------------------------------- writing

const SAVE_AFTER = 500

/** The places touched on this phone. */
const slots = new Map<string, Slot>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()

/** patch changes the content without saving it, for what is not part of the draft. */
export function patch(slot: Slot, change: (content: Content) => Content) {
  const key = keyOf(slot)
  slots.set(key, slot)
  const content = change(contentOf(slot))
  useDrafts.setState(({ contents }) => ({ contents: { ...contents, [key]: content } }))
}

/** edit changes the content, and saves the draft a moment later. */
export function edit(slot: Slot, change: Partial<Content> | ((content: Content) => Content)) {
  patch(slot, typeof change === 'function' ? change : (content) => ({ ...content, ...change }))
  const key = keyOf(slot)
  clearTimeout(timers.get(key))
  timers.set(
    key,
    setTimeout(() => save(slot), SAVE_AFTER)
  )
}

/** take empties the place and gives what was there. The server keeps the draft until `settle`. */
export function take(slot: Slot): Content {
  const content = contentOf(slot)
  held.add(keyOf(slot))
  patch(slot, () => EMPTY)
  return content
}

/** giveBack returns to its place what could not be sent. False when something else was written there. */
export function giveBack(slot: Slot, content: Content): boolean {
  if (!isBlank(contentOf(slot))) return false
  patch(slot, () => content)
  return true
}

/** settle ends what `take` began: the server's draft becomes what is written now. */
export function settle(slot: Slot) {
  held.delete(keyOf(slot))
  save(slot)
}

const setOpen = (conversation: UUID, kind: Kind | undefined) =>
  useDrafts.setState(({ open: { [conversation]: _, ...open } }) => ({
    open: kind ? { ...open, [conversation]: kind } : open
  }))

/** openDrafts says that a conversation is on the screen. It gives back what to do when it leaves. */
export function openDrafts(conversation: UUID, kind: Kind) {
  setOpen(conversation, kind)
  return () => {
    setOpen(conversation, undefined)
    slots.forEach((slot) => {
      if (slot.conversation === conversation) save(slot)
    })
  }
}

/** switchKind changes between the answer and the private note. Only the person asks for it. */
export function switchKind(conversation: UUID, kind: Kind) {
  setOpen(conversation, kind)
  useDrafts.setState(({ last }) => ({ last: { ...last, [conversation]: kind } }))
}

/** insertIntoReply puts a text in the answer, in the place of what was there, and shows it. */
export function insertIntoReply(
  conversation: Pick<Conversation, 'uuid' | 'inbox_channel'>,
  html: string
) {
  const slot = slotOf(conversation, 'reply')
  edit(slot, contentFromHtml(html, slot.rich))
  switchKind(conversation.uuid, 'reply')
}

// ---------------------------------------------------------------- saving

/** Being sent. Until the server answers, its draft is the only copy. */
const held = new Set<string>()
/** What the server has of each place touched here. */
const signatures = new Map<string, string>()
// One request after the other: an old draft never lands after the one that deleted it.
let queue = Promise.resolve()

function draftOf({ kind, rich }: Slot, content: Content) {
  const { files, macro } = content
  const attachments = files.flatMap(({ media }) => (media ? [media] : []))
  const meta: DraftMeta = {
    ...(macro?.id ? { macro_id: macro.id } : {}),
    ...(macro?.actions.length ? { macro_actions: macro.actions } : {}),
    ...(attachments.length ? { attachments } : {})
  }
  return { type: kind, content: htmlOf(content, rich), meta }
}

/** Two drafts with the same signature are the same. An empty one has none. */
function sign(draft?: Pick<Draft, 'content' | 'meta'>) {
  const { macro_id: id = 0, macro_actions: actions = [], attachments = [] } = draft?.meta ?? {}
  if (!draft?.content && !actions.length && !attachments.length) return ''
  return JSON.stringify([draft?.content, id, actions, attachments.map(({ uuid }) => uuid)])
}

/** save sends the draft when it is not what the server has. A failure says nothing: the next change tries again. */
function save(slot: Slot, away = !useDrafts.getState().open[slot.conversation]) {
  const key = keyOf(slot)
  clearTimeout(timers.get(key))
  timers.delete(key)
  if (held.has(key)) return

  const draft = draftOf(slot, contentOf(slot))
  const signature = sign(draft)
  const known = signatures.get(key) ?? sign(savedDraft(slot))
  if (signature === known) {
    if (away) forget(slot, signature)
    return
  }
  signatures.set(key, signature)
  publish(slot, signature ? draft : null)
  const path = `/api/v1/conversations/${slot.conversation}/draft`
  queue = queue.then(async () => {
    try {
      if (signature) await api.post(path, draft)
      else await api.delete(path, undefined, { query: { type: slot.kind } })
      if (away) forget(slot, signature)
    } catch {
      if (signatures.get(key) === signature) signatures.set(key, known)
    }
  })
}

/** forget lets the server's draft count again, because it may be continued in the web. */
function forget(slot: Slot, signature: string) {
  const key = keyOf(slot)
  const local = useDrafts.getState().contents[key]
  // What the server does not have stays here.
  const unsaved =
    local &&
    (local.replyTo ||
      local.files.some(({ media }) => !media) ||
      sign(draftOf(slot, local)) !== signature)
  if (unsaved || held.has(key)) return
  slots.delete(key)
  signatures.delete(key)
  useDrafts.setState(({ contents: { [key]: _, ...contents } }) => ({ contents }))
}

/** publish puts the draft where the lists of conversations read it. */
const publish = (slot: Slot, draft: ReturnType<typeof draftOf> | null) =>
  queryClient.setQueryData(draftsQuery.queryKey, (drafts) => {
    if (!drafts) return drafts
    const others = drafts.filter((item) => !isOf(slot)(item))
    if (!draft) return others
    const updated_at = new Date().toISOString()
    const before = drafts.find(isOf(slot))
    const row = before ?? { id: 0, conversation_id: 0, user_id: 0, created_at: updated_at }
    return [...others, { ...row, ...draft, conversation_uuid: slot.conversation, updated_at }]
  })

// iOS may close an app that is out of sight, and meanwhile the draft may be continued in the web.
AppState.addEventListener('change', (state) => {
  if (state === 'background') slots.forEach((slot) => save(slot, true))
})

onSignOut(() => {
  timers.forEach((timer) => clearTimeout(timer))
  timers.clear()
  slots.clear()
  held.clear()
  signatures.clear()
  useDrafts.setState({ contents: {}, open: {}, last: {} })
})
