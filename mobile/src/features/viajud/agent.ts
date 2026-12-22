import { useShallow } from 'zustand/react/shallow'

import { useSession, type SessionState } from '@/session/store'
import type { ViajudAgent } from '@/shared/viajud'

const read = ({ agent }: SessionState): ViajudAgent => {
  const has = (permission: string) => agent?.permissions.includes(permission) ?? false
  return {
    userId: agent?.id ?? 0,
    canWrite: has('viajud:write'),
    canFile: has('viajud:file'),
    canManage: has('viajud:manage')
  }
}

/** useViajudAgent tells what the signed-in person may do in Viajud. */
export const useViajudAgent = () => useSession(useShallow(read))

export const viajudAgent = () => read(useSession.getState())
