import { create } from 'zustand'

import type { JunoQuote } from '@/api/types/juno'
import { onSignOut } from '@/session'
import { EMPTY, type Content, type FilePlace } from '../atendimento/compositor/content'
import { discardFiles } from '../atendimento/compositor/files'

interface Draft {
  content: Content
  /** The message being answered. */
  replyTo: JunoQuote | null
}

const NOTHING: Draft = { content: EMPTY, replyTo: null }

/** What is being written to Juno. It stays while the person looks at other screens. */
export const useDraft = create<Draft>(() => NOTHING)

/** Where the files for Juno wait for what goes with them. */
export const junoPlace: FilePlace = {
  read: () => useDraft.getState().content,
  change: (update) => useDraft.setState(({ content }) => ({ content: update(content) })),
  linkedModel: 'juno'
}

export const setReplyTo = (replyTo: JunoQuote | null) => useDraft.setState({ replyTo })

/** discardDraft forgets what was being written, with its files. */
export function discardDraft() {
  discardFiles(junoPlace)
  useDraft.setState(NOTHING)
}

onSignOut(discardDraft)
