import { useEffect, useRef, useState } from 'react'

import { isApiError } from '@/api/errors'
import type { AgentRunResult, UUID } from '@/api/types/atendimento'
import { present } from '@/ui/overlay'
import { toast } from '@/ui/toast'
import { answerTool, generateReply, rewrite } from './ai'
import { contentFromHtml, contentOf, edit, htmlOf, type Content, type Slot } from './drafts'
import { insert, type Edit, type Selection } from './editing'
import { toHtml } from './text'
import { ToolApprovalBox } from './ToolApprovalBox'

interface Options {
  conversation: UUID
  slot: Slot
  selection: Selection
  /** Changes the text and leaves the cursor in its place. */
  apply: (edit: Edit, more?: Partial<Content>) => void
}

/** useAI has the AI write in the field, where the person reads it before anything is sent. */
export function useAI({ conversation, slot, selection, apply }: Options) {
  const [generating, setGenerating] = useState(false)
  const work = useRef<AbortController>(null)
  // What it was writing for this conversation is of no use in another one.
  useEffect(() => () => work.current?.abort(), [])

  /** Asks for a text, and `place` puts it where it goes. */
  const run = async (
    ask: (signal: AbortSignal) => Promise<string>,
    place: (html: string) => void
  ) => {
    if (generating) return
    const controller = new AbortController()
    work.current = controller
    setGenerating(true)
    try {
      const html = await ask(controller.signal)
      if (!controller.signal.aborted) place(html)
    } catch (error) {
      toast.error(error)
    } finally {
      setGenerating(false)
    }
  }

  const replaceAll = (html: string) => edit(slot, contentFromHtml(html, slot.rich))

  return {
    generating,
    /** Writes an answer, following what is in the field when there is something there. */
    generate: () =>
      run(async (signal) => {
        let result = await generateReply(conversation, contentOf(slot).text, signal)
        while (result.status === 'approval_required' && result.approval) {
          result = await askApproval(result, signal)
        }
        return result.content ?? ''
      }, replaceAll),
    /** Writes in another way what is selected, or everything when nothing is. */
    rewrite: (prompt: string) => {
      const content = contentOf(slot)
      const { text, tokens } = content
      const selected = text.slice(selection.start, selection.end)
      if (!selected.trim() || selected === text) {
        return run((signal) => rewrite(prompt, htmlOf(content, slot.rich), signal), replaceAll)
      }
      return run(
        (signal) => rewrite(prompt, toHtml(selected, tokens, slot), signal),
        (html) => {
          const now = contentOf(slot)
          const written = contentFromHtml(html, slot.rich)
          apply(insert(now.text, find(now.text, selected, selection.start), written.text), {
            tokens: [...now.tokens, ...written.tokens]
          })
        }
      )
    }
  }
}

/** find is where a part is after the text changed: in its place, somewhere else or, without it, at the end. */
function find(text: string, part: string, before: number): Selection {
  const start = text.startsWith(part, before) ? before : text.indexOf(part)
  return start < 0 ? { start: text.length, end: text.length } : { start, end: start + part.length }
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
