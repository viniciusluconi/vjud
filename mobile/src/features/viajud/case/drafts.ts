import { create } from 'zustand'

import { onSignOut } from '@/session'

/**
 * What the person is writing about a case. It stays while the page updates itself, while another case is open and
 * after leaving the page, only in memory, and ends when it is sent.
 */
export interface CaseDraft {
  adjustment: string
  fetchAgain: boolean
  saveRule: boolean
  /** Null until the person changes the saved text. */
  orientation: string | null
  rule: string | null
  /** The AI is writing the rule, which takes minutes. */
  writingRule: boolean
  /** What the AI made of the last rule, and the text it came from, so it is not sent twice by mistake. */
  createdRule: { from: string; summary: string } | null
}

/** The server cuts a longer text without saying so. */
export const MAX_TEXT = 4000

const EMPTY: CaseDraft = {
  adjustment: '',
  fetchAgain: false,
  saveRule: false,
  orientation: null,
  rule: null,
  writingRule: false,
  createdRule: null
}

const useDrafts = create<Record<number, CaseDraft>>(() => ({}))

export const useCaseDraft = (id: number) => useDrafts((drafts) => drafts[id] ?? EMPTY)

export const caseDraft = (id: number) => useDrafts.getState()[id] ?? EMPTY

export const changeDraft = (id: number, change: Partial<CaseDraft>) =>
  useDrafts.setState({ [id]: { ...caseDraft(id), ...change } })

export const clearAdjustment = (id: number) =>
  changeDraft(id, { adjustment: '', fetchAgain: false, saveRule: false })

// They may tell of a case, so the next person to sign in does not find them.
onSignOut(() => useDrafts.setState({}, true))
