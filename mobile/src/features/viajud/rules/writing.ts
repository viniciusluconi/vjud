import { queryOptions } from '@tanstack/react-query'
import { create } from 'zustand'

import { isUncertain } from '@/api/errors'
import { queryClient } from '@/api/queries'
import { viajudApi } from '@/api/viajud'
import { t, tAny } from '@/i18n'
import { onSignOut } from '@/session'
import { generatedRulesSummary } from '@/shared/viajud'
import { toast } from '@/ui/toast'
import { viajudKeys } from '../courts'

export const rulesQuery = queryOptions({
  queryKey: viajudKeys.rules,
  queryFn: async ({ signal }) => (await viajudApi.getRules({ signal })).regras
})

export const reloadRules = () => queryClient.invalidateQueries({ queryKey: viajudKeys.rules })

interface Writing {
  /** What the person asks for. */
  text: string
  /** When the AI began to write, in milliseconds. Null while it is not writing. */
  since: number | null
  /** The rules the last request made, and what the AI said of them. */
  created: number[]
  summary: string
}

const IDLE: Writing = { text: '', since: null, created: [], summary: '' }

/** The rule being written. The AI takes minutes, so it goes on while the person is on another screen. */
export const useWriting = create<Writing>(() => IDLE)

onSignOut(() => useWriting.setState(IDLE))

/** The server refuses a shorter text. */
export const MIN_LENGTH = 5

/** writeRule asks the AI for a rule. Only what it writes is registered. */
export async function writeRule() {
  const { text, since } = useWriting.getState()
  if (since || text.trim().length < MIN_LENGTH) return
  const start = Date.now()
  useWriting.setState({ since: start, created: [], summary: '' })
  // The person may sign out while the AI writes: the answer is of nobody then.
  const isOver = () => useWriting.getState().since !== start
  try {
    const answer = await viajudApi.createRule(text)
    if (isOver()) return
    useWriting.setState({
      text: '',
      created: answer.regras.map(({ id }) => id),
      summary: answer.resumo
    })
    // The AI's own words are too long for a notice: they stay on the screen.
    toast.success(generatedRulesSummary(tAny, { ...answer, resumo: '' }))
  } catch (error) {
    if (isOver()) return
    // Without an answer the rule may be registered all the same, so it is not asked for again by itself.
    toast.error(isUncertain(error) ? t('app.rules.uncertain') : error)
  }
  await reloadRules()
  useWriting.setState({ since: null })
}

/** forgetCreated takes the highlight off the new rules, once the person has seen them. */
export const forgetCreated = () => useWriting.setState({ created: [], summary: '' })
