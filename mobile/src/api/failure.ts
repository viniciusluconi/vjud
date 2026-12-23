import type { QueryKey } from '@tanstack/react-query'

import { toast } from '@/ui/toast'
import { errorMessage, isUncertain } from './errors'
import { queryClient } from './queries'

/** failureText says why a change was not made and, when nobody knows whether it was, where to look first. */
export const failureText = (error: unknown, check: string) =>
  isUncertain(error) ? `${errorMessage(error)} ${check}` : errorMessage(error)

/**
 * tellFailure says why a change did not work. When it left the phone and no answer came, only the server knows
 * whether it was made: what it changes is read again, and the change is never sent by itself.
 */
export function tellFailure(error: unknown, ...changed: (QueryKey | (() => Promise<unknown>))[]) {
  toast.error(error)
  if (!isUncertain(error)) return
  for (const one of changed) {
    if (typeof one === 'function') void one().catch(() => undefined)
    else void queryClient.invalidateQueries({ queryKey: one })
  }
}
