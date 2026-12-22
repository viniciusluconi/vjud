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

/**
 * useCaseAgent is what the person may do with a case, for `caseActions`. The web's rule lets a manager take over,
 * release and cancel what is someone else's; the server also asks for `viajud:write`.
 */
export function useCaseAgent(): ViajudAgent {
  const agent = useViajudAgent()
  return { ...agent, canManage: agent.canManage && agent.canWrite }
}

export const viajudAgent = () => read(useSession.getState())
