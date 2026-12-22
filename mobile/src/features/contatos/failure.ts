import type { QueryKey } from '@tanstack/react-query'

import { isUncertain } from '@/api/errors'
import { queryClient } from '@/api/queries'
import { toast } from '@/ui/toast'

/**
 * tellFailure says why a change did not work. When it left the phone and no answer came, only the server knows
 * whether it was made: what it changes is read again, and the change is never sent by itself.
 */
export function tellFailure(error: unknown, ...changed: QueryKey[]) {
  toast.error(error)
  if (isUncertain(error))
    changed.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }))
}
