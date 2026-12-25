import { router } from 'expo-router'
import { create } from 'zustand'

import { routes } from '@/navigation/routes'
import { onSignOut } from '@/session'

/** The message the person chose somewhere else, which the conversation has yet to go to. */
export const useWanted = create<{ uuid: string | null }>(() => ({ uuid: null }))

/** showInChat goes back to the conversation, at a message. In the address, the same one could not be chosen twice. */
export function showInChat(uuid: string) {
  useWanted.setState({ uuid })
  router.dismissTo(routes.junoChat())
}

export const forgetWanted = () => useWanted.setState({ uuid: null })

onSignOut(forgetWanted)
