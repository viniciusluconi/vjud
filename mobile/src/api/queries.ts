import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query'

import { isApiError } from './errors'

/**
 * The cache of what was read from the server. It lives in memory only: cases and conversations are never
 * written to the phone.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      gcTime: 30 * 60_000,
      retry: (failures, error) =>
        failures < 2 &&
        isApiError(error) &&
        (error.kind === 'offline' || error.kind === 'timeout' || error.kind === 'server')
    },
    mutations: {
      // By default the library holds a change made without connection and sends it by itself later. An
      // order to a court, or a message, only goes out when the person asks and sees the result.
      networkMode: 'always',
      retry: false
    }
  }
})

export { focusManager, onlineManager }
