import { useQuery } from '@tanstack/react-query'
import { AppState } from 'react-native'
import { create } from 'zustand'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { Conversation, Draft, DraftMeta, ReplyRef, UUID } from '@/api/types/atendimento'
import { events } from '@/realtime/events'
import { can, onSignOut } from '@/session'
import { draftsQuery } from '../queries'
import {
  contentFromHtml,
  EMPTY,
  htmlOf,
  isBlank,
  type Content,
  type Place,
  type StagedFile,
  type StagedMacro
} from './content'

// What is being written in each conversation: one content for the answer and another for the private note. It is
// also a draft on the server, where the web and the list of conversations find it.

export type Kind = Draft['type']

/** One of the two places of a conversation. */
export interface Slot extends Place {
  conversation: UUID
  kind: Kind
}

interface Drafts {
  /** What was touched on this phone. The rest is as the server has it. */
  contents: Record<string, Content>
  /** What is being written in each conversation on the screen. */
  open: Record<UUID, Kind>
  /** The kind chosen last in each conversation. */
  last: Record<UUID, Kind>
}

export const useDrafts = create<Drafts>(() => ({ contents: {}, open: {}, last: {} }))

export function slotOf(
  { uuid, inbox_channel: channel }: Pick<Conversation, 'uuid' | 'inbox_channel'>,
  kind: Kind
): Slot {
  const slot: Slot = {
    conversation: uuid,
    kind,
    rich: kind === 'private_note' || channel !== 'whatsapp',
    macros: kind === 'reply' ? 'replying' : 'adding_private_note',
    read: () => contentOf(slot),
    change: (update) => edit(slot, update)
  }
  return slot
}

const keyOf = ({ conversation, kind }: Slot) => `${conversation}::${kind}`

// ---------------------------------------------------------------- reading

const read = new WeakMap<Draft, Content>()

/** What was typed here, as it was typed: the server's HTML does not have every space nor every blank line. */
const typed = new Map<string, Pick<Content, 'text' | 'tokens'> & { html: string }>()

function fromDraft(draft: Draft, slot: Slot): Content {
  const known = read.get(draft)
  if (known) return known
  const { attachments, macro_id: id = 0, macro_actions: actions } = draft.meta ?? {}
  const usable = (actions ?? []).filter(({ type, value }) => type && Array.isArray(value))
  const here = typed.get(keyOf(slot))
  const content: Content = {
    ...contentFromHtml(draft.content ?? '', slot.rich),
    // Continued in the web, it is another one.
    ...(here?.html === draft.content ? { text: here.text, tokens: here.tokens } : {}),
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
  return saved ? fromDraft(saved, slot) : EMPTY
}

/** useContent follows what is written in a place, on this phone or in a draft from elsewhere. */
export function useContent(slot: Slot): Content {
  const local = useDrafts(({ contents }) => contents[keyOf(slot)])
  const { data } = useQuery(draftsQuery)
  const saved = data?.find(isOf(slot))
  return local ?? (saved ? fromDraft(saved, slot) : EMPTY)
}

/** startingKind picks what to open: where something was already written, and then what was used last. */
export function startingKind(conversation: Pick<Conversation, 'uuid' | 'inbox_channel'>): Kind {
  const last = useDrafts.getState().last[conversation.uuid]
  const written = (kind: Kind) => {
    const content = contentOf(slotOf(conversation, kind))
    return !isBlank(content) || content.replyTo !== undefined
  }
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

/** put changes the content without saving it. */
function put(slot: Slot, change: (content: Content) => Content) {
  const key = keyOf(slot)
  slots.set(key, slot)
  const content = change(contentOf(slot))
  useDrafts.setState(({ contents }) => ({ contents: { ...contents, [key]: content } }))
}

/** edit changes the content, and saves the draft a moment later. */
export function edit(slot: Slot, change: Partial<Content> | ((content: Content) => Content)) {
  put(slot, typeof change === 'function' ? change : (content) => ({ ...content, ...change }))
  saveIn(slot, SAVE_AFTER)
}

function saveIn(slot: Slot, wait: number) {
  const key = keyOf(slot)
  clearTimeout(timers.get(key))
  timers.set(
    key,
    setTimeout(() => save(slot), wait)
  )
}

/** take empties the place and gives what was there. What `hold` does not keep leaves the draft too. */
export function take(slot: Slot): Content {
  const content = contentOf(slot)
  put(slot, () => EMPTY)
  return content
}

/** What a draft has of a message, or of a part of it. */
interface Written {
  html: string
  files: StagedFile[]
  macro?: StagedMacro
}

/** What left each place and the server does not have. */
const held = new Map<string, Set<Written>>()

/**
 * hold keeps in the draft what left the field, until what it gives back is called: when the server has it, or when
 * the person gives up on it. Before that iOS may close the app, and the draft is the only other copy.
 */
export function hold(slot: Slot, written: Written) {
  const key = keyOf(slot)
  const all = held.get(key) ?? new Set()
  held.set(key, all.add(written))
  return () => {
    all.delete(written)
    // A message of several parts goes out of the draft at once.
    saveIn(slot, 0)
  }
}

/** giveBack returns to its place what could not be sent. False when something else was written there. */
export function giveBack(slot: Slot, content: Content): boolean {
  if (!isBlank(contentOf(slot))) return false
  put(slot, () => content)
  return true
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

/** quoteInReply leaves a message quoted in the answer of a conversation, which will open at it. */
export async function quoteInReply(
  conversation: Pick<Conversation, 'uuid' | 'inbox_channel'>,
  quote: ReplyRef
) {
  // What was being written there stays, and may only be in the server.
  await queryClient.ensureQueryData(draftsQuery).catch(() => undefined)
  edit(slotOf(conversation, 'reply'), { replyTo: quote })
  useDrafts.setState(({ last }) => ({ last: { ...last, [conversation.uuid]: 'reply' } }))
}

// ---------------------------------------------------------------- saving

/** What the server has of each place touched here. */
const signatures = new Map<string, string>()
// One request after the other: an old draft never lands after the one that deleted it.
let queue = Promise.resolve()

/** draftOf is what left a place and the server does not have, followed by what is written there now. */
function draftOf(slot: Slot, content: Content) {
  const written: Written[] = [
    ...(held.get(keyOf(slot)) ?? []),
    { ...content, html: htmlOf(content, slot.rich) }
  ]
  const attachments = written.flatMap(({ files }) => files.flatMap(({ media }) => media ?? []))
  const macro = written.flatMap((part) => part.macro ?? []).at(-1)
  const meta: DraftMeta = {
    ...(macro?.id ? { macro_id: macro.id } : {}),
    ...(macro?.actions.length ? { macro_actions: macro.actions } : {}),
    ...(attachments.length ? { attachments } : {})
  }
  return { type: slot.kind, content: written.map(({ html }) => html).join(''), meta }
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
  if (unsaved || held.get(key)?.size) return
  if (local) {
    typed.set(key, { html: htmlOf(local, slot.rich), text: local.text, tokens: local.tokens })
    const saved = savedDraft(slot)
    if (saved) read.delete(saved)
  }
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
// What was written without a connection.
events.on('reconnected', () => slots.forEach((slot) => save(slot)))

onSignOut(() => {
  timers.forEach((timer) => clearTimeout(timer))
  timers.clear()
  slots.clear()
  held.clear()
  signatures.clear()
  typed.clear()
  // The one on its way no longer answers.
  queue = Promise.resolve()
  useDrafts.setState({ contents: {}, open: {}, last: {} })
})
