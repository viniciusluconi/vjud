import { useEffect, useRef, useState } from 'react'

import { isApiError } from '@/api/errors'
import type { AgentRunResult, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { useAnnounce } from '@/ui/announce'
import { present } from '@/ui/overlay'
import { toast } from '@/ui/toast'
import { answerTool, generateReply, rewrite } from './ai'
import { contentFromHtml, htmlOf, type Place } from './content'
import { ToolApprovalBox } from './ToolApprovalBox'

/** useAI has the AI write in the field, where the person reads it before anything is sent. */
export function useAI(place: Place) {
  const [generating, setGenerating] = useState(false)
  useAnnounce(generating && t('copilot.thinking'))
  const work = useRef<AbortController>(null)
  // What it was writing for this message is of no use in another one.
  useEffect(() => () => work.current?.abort(), [])

  /** Asks for a text, which takes the place of the one in the field. */
  const run = async (ask: (signal: AbortSignal) => Promise<string>) => {
    if (generating) return
    const controller = new AbortController()
    work.current = controller
    setGenerating(true)
    try {
      const html = await ask(controller.signal)
      if (controller.signal.aborted) return
      place.change((content) => ({ ...content, ...contentFromHtml(html, place.rich) }))
    } catch (error) {
      toast.error(error)
    } finally {
      setGenerating(false)
    }
  }

  return {
    generating,
    /** Writes an answer, following what is in the field when there is something there. */
    generate: (conversation: UUID) =>
      run(async (signal) => {
        let result = await generateReply(conversation, place.read().text, signal)
        while (result.status === 'approval_required' && result.approval) {
          result = await askApproval(result, signal)
        }
        return result.content ?? ''
      }),
    /** Writes the message in another way: all of it, as in the web, whatever is selected. */
    rewrite: (prompt: string) =>
      run((signal) => rewrite(prompt, htmlOf(place.read(), place.rich), signal))
  }
}

/** askApproval asks the person about a tool, and gives the server's answer. */
async function askApproval(result: AgentRunResult, signal: AbortSignal): Promise<AgentRunResult> {
  const approval = result.approval!
  const approved = await present<boolean>((overlay) => (
    <ToolApprovalBox {...overlay} approval={approval} />
  ))
  try {
    return await answerTool(approval, approved === true, signal)
  } catch (error) {
    // While the tool can still be answered, it is asked again: the server waits for it.
    if (signal.aborted || isGone(error)) throw error
    toast.error(error)
    return result
  }
}

/** The server answers with one of these when the tool can no longer be answered. */
const isGone = (error: unknown) => isApiError(error) && [403, 404, 409].includes(error.status ?? 0)
