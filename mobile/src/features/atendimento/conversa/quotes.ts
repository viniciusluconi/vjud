import { create } from 'zustand'

import type { Message } from '@/api/types/atendimento'
import { onSignOut } from '@/session'

// The message each conversation is answering. It waits while the person looks at another conversation.
const useQuotes = create<Record<string, Message | undefined>>(() => ({}))

export const useQuoted = (conversation: string) =>
  useQuotes((quotes) => quotes[conversation] ?? null)

export const setQuoted = (conversation: string, message: Message | null) =>
  useQuotes.setState({ [conversation]: message ?? undefined })

onSignOut(() => useQuotes.setState({}, true))
