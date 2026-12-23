import { create } from 'zustand'

import type { AppInfo, CurrentAgent } from '@/api/types/account'
import type { Credential } from './credential'

export type SessionStatus =
  /** Reading the Keychain. */
  | 'loading'
  /** There is a session, waiting for Face ID. */
  | 'locked'
  | 'signedOut'
  | 'signedIn'

export interface SessionState {
  status: SessionStatus
  credential: Credential | null
  agent: CurrentAgent | null
  /** What the server offers to the app; null while unknown or when it offers nothing. */
  appInfo: AppInfo | null
  /** Face ID is asked to open the app. */
  lockEnabled: boolean
  /** Why the person is back at the sign-in screen. */
  notice: string
}

export const useSession = create<SessionState>(() => ({
  status: 'loading',
  credential: null,
  agent: null,
  appInfo: null,
  lockEnabled: false,
  notice: ''
}))

export const useAgent = () => useSession((state) => state.agent)

/** useCan tells whether the person has a permission, such as "viajud:write". */
export const useCan = (permission: string) =>
  useSession((state) => state.agent?.permissions.includes(permission) ?? false)

/** can is useCan outside a component. */
export const can = (permission: string) =>
  useSession.getState().agent?.permissions.includes(permission) ?? false
