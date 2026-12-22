import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query'
import { AppState } from 'react-native'

import { isOnline, useNetwork } from '@/realtime/network'
import { isOffline } from './errors'

/**
 * The cache of what was read from the server. It lives in memory only: cases and conversations are never
 * written to the phone.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      gcTime: 30 * 60_000,
      // By default a question made without connection waits in silence. Here it fails at once, so the screen
      // can say so, and is asked again when the connection comes back.
      networkMode: 'always',
      refetchOnReconnect: true,
      // Only a dropped connection is worth another try by itself. A slow court is not.
      retry: (failures, error) => failures < 1 && isOnline() && isOffline(error)
    },
    mutations: {
      // By default a change made without connection is held, and sent later by itself. An order to a court,
      // or a message, only goes out when the person asks and sees the result.
      networkMode: 'always',
      retry: false
    }
  }
})

/** watchApp tells the cache when the app is in view and when the phone has a network. */
export function watchApp() {
  const subscription = AppState.addEventListener('change', (state) =>
    focusManager.setFocused(state === 'active')
  )
  const stop = useNetwork.subscribe(({ online }) => onlineManager.setOnline(online))
  return () => {
    subscription.remove()
    stop()
  }
}
