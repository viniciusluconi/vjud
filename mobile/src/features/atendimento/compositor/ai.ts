import { queryOptions } from '@tanstack/react-query'

import { api } from '@/api/client'
import type { AgentRunResult, AIPrompt, ToolApproval, UUID } from '@/api/types/atendimento'
import { tAny } from '@/i18n'

// What the AI does for who is writing. It takes its time, and nothing it writes leaves without the person.

export const AI_TIMEOUT = 120_000

export const generateReply = (conversation: UUID, instruction: string, signal: AbortSignal) =>
  api.post<AgentRunResult>(
    '/api/v1/ai/generate-reply',
    { conversation_uuid: conversation, instruction },
    { timeout: AI_TIMEOUT, signal }
  )

/** answerTool lets the AI use a tool it asked for, or not. It may then ask for another one. */
export const answerTool = ({ run_id: run }: ToolApproval, approved: boolean, signal: AbortSignal) =>
  api.post<AgentRunResult>(
    `/api/v1/ai/tool-runs/${run}/${approved ? 'approve' : 'decline'}`,
    {},
    { timeout: AI_TIMEOUT, signal }
  )

/** What the office taught the AI to do with a text, such as correcting it. */
export const promptsQuery = queryOptions({
  queryKey: ['prompts'],
  queryFn: ({ signal }) => api.get<AIPrompt[]>('/api/v1/ai/prompts', { signal }),
  staleTime: 5 * 60_000
})

/** The server's own ones come named in English. */
export const promptLabel = ({ key, title }: AIPrompt) =>
  tAny(`app.composer.prompt.${key}`, undefined, undefined, title)

export const rewrite = (prompt: string, html: string, signal: AbortSignal) =>
  api.post<string>(
    '/api/v1/ai/completion',
    { prompt_key: prompt, content: html },
    { timeout: AI_TIMEOUT, signal }
  )
