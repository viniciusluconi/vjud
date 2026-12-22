import AsyncStorage from '@react-native-async-storage/async-storage'
import { queryOptions } from '@tanstack/react-query'
import { create } from 'zustand'

import { api } from '@/api/client'
import { isApiError } from '@/api/errors'
import { queryClient } from '@/api/queries'
import type {
  AgentRunResult,
  CopilotMessage,
  Message,
  ToolApproval,
  UUID
} from '@/api/types/atendimento'
import { onSignOut } from '@/session'
import { toast } from '@/ui/toast'
import { answerTool } from '../../compositor/ai'
import { conversationKeys } from '../../queries'

// Juno answers who is taking care of a conversation about it. The chat is private: neither the contact nor the
// rest of the team sees it. What she writes only leaves it when the person uses it.

export const JUNO = 'Juno'

const PATH = '/api/v1/ai/copilot'
const TIMEOUT = 120_000
const KEPT = 5 * 60_000
const STORAGE_KEY = 'vjud.juno'

interface JunoState {
  /** The conversations with an answer on its way. */
  thinking: UUID[]
  /** The office's assistant whose way of speaking she borrows, or 0 for her own. */
  persona: number
}

export const useJuno = create<JunoState>(() => ({ thinking: [], persona: 0 }))

/** The chat about a conversation, the same one the person has on the computer. */
export const chatQuery = (uuid: UUID) =>
  queryOptions({
    queryKey: [...conversationKeys.one(uuid), 'juno'],
    queryFn: async ({ signal }) =>
      (await api.get<CopilotMessage[] | null>(`${PATH}/messages`, {
        query: { conversation_uuid: uuid },
        signal
      })) ?? []
  })

export interface Persona {
  id: number
  name: string
}

export const personasQuery = queryOptions({
  queryKey: ['ia', 'assistentes'],
  queryFn: async ({ signal }) =>
    (await api.get<Persona[] | null>('/api/v1/ai/assistants/compact', { signal })) ?? [],
  staleTime: KEPT
})

/** loadPersona restores the one chosen last on this phone. */
export async function loadPersona() {
  const saved = Number(await AsyncStorage.getItem(STORAGE_KEY).catch(() => null))
  if (saved) useJuno.setState({ persona: saved })
}

export function setPersona(persona: number) {
  useJuno.setState({ persona })
  void AsyncStorage.setItem(STORAGE_KEY, String(persona))
}

onSignOut(() => {
  useJuno.setState({ thinking: [], persona: 0 })
  return AsyncStorage.removeItem(STORAGE_KEY)
})

const change = (uuid: UUID, update: (messages: CopilotMessage[]) => CopilotMessage[]) =>
  queryClient.setQueryData(chatQuery(uuid).queryKey, (messages) => update(messages ?? []))

const lineOf = ({ approval, content = '' }: AgentRunResult): CopilotMessage =>
  approval ? { role: 'approval', content: '', approval } : { role: 'assistant', content }

/** think waits for the AI, also after the person leaves the screen. It tells whether it worked. */
async function think(uuid: UUID, work: () => Promise<void>) {
  const { queryKey } = chatQuery(uuid)
  // A reading on its way would take the new question off the screen.
  await queryClient.cancelQueries({ queryKey })
  useJuno.setState(({ thinking }) => ({ thinking: [...thinking, uuid] }))
  try {
    await work()
    return true
  } catch (error) {
    toast.error(error)
    // Only the server knows what was kept, and whether a tool still waits for an answer.
    void queryClient.invalidateQueries({ queryKey })
    return false
  } finally {
    useJuno.setState(({ thinking }) => ({ thinking: thinking.filter((other) => other !== uuid) }))
  }
}

/** ask sends a question. False when it was not answered: the server keeps only what it answers. */
export const ask = (uuid: UUID, question: string) =>
  think(uuid, async () => {
    const { persona } = useJuno.getState()
    const asked: CopilotMessage = { role: 'user', content: question }
    // Asking something else gives up on what was waiting for a permission.
    change(uuid, (messages) => [...messages.filter(({ role }) => role !== 'approval'), asked])
    try {
      const result = await api.post<AgentRunResult>(
        PATH,
        {
          conversation_uuid: uuid,
          message: question,
          ...(persona ? { assistant_id: persona } : {})
        },
        { timeout: TIMEOUT }
      )
      change(uuid, (messages) => [...messages, lineOf(result)])
    } catch (error) {
      change(uuid, (messages) => messages.filter((message) => message !== asked))
      // The assistant may have been turned off since it was chosen.
      if (persona && isApiError(error) && error.kind === 'input') setPersona(0)
      throw error
    }
  })

/** decide lets her use a tool she asked for, or not. Her answer takes the place of the question. */
export const decide = (uuid: UUID, approval: ToolApproval, approved: boolean) =>
  think(uuid, async () => {
    const answer = lineOf(await answerTool(approval, approved, new AbortController().signal))
    change(uuid, (messages) =>
      messages.map((message) => (message.approval?.run_id === approval.run_id ? answer : message))
    )
  })

export async function clearChat(uuid: UUID) {
  await api.delete(`${PATH}/messages`, undefined, { query: { conversation_uuid: uuid } })
  change(uuid, () => [])
}

/** addAsNote puts an answer in the conversation, where only the team sees it. */
export const addAsNote = (uuid: UUID, html: string) =>
  api.post<Message>(`/api/v1/conversations/${uuid}/messages`, {
    sender_type: 'agent',
    private: true,
    message: html,
    attachments: [],
    mentions: [],
    to: [],
    cc: [],
    bcc: [],
    echo_id: ''
  })
