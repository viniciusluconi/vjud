import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react-native'
import type { ReactElement, ReactNode } from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context'

import { queryClient } from '@/api/queries'
import type { CurrentAgent } from '@/api/types/account'
import { useSession } from '@/session/store'
import { ThemeProvider } from '@/theme'
import { OverlayHost } from '@/ui/overlay'

/** What the app has around every screen. */
export const AppFrame = ({ children }: { children: ReactNode }) => (
  <GestureHandlerRootView>
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>{children}</ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  </GestureHandlerRootView>
)

const Providers = ({ children }: { children: ReactNode }) => (
  <AppFrame>
    {children}
    <OverlayHost />
  </AppFrame>
)

/** renderUi draws a component with what the app has around it, and a place for menus and questions. */
export const renderUi = (ui: ReactElement) => render(ui, { wrapper: Providers })

/** openOptions are the entries of the menu or the list that is open, as they are read aloud. */
export const openOptions = (): string[] =>
  within(screen.getByTestId('folha'))
    .getAllByRole('button')
    .map(({ props }) => props.accessibilityLabel)

/** signInAs puts a fictitious person in the session, with these permissions. */
export function signInAs(permissions: string[], agent: Partial<CurrentAgent> = {}) {
  useSession.setState({
    status: 'signedIn',
    credential: {
      kind: 'app',
      server: 'https://vjud.exemplo.invalid',
      token: 'vja_teste',
      expiresAt: '2027-01-21T12:00:00Z',
      userId: 7,
      email: 'helena@exemplo.invalid'
    },
    agent: {
      id: 7,
      first_name: 'Helena',
      last_name: 'Duarte',
      email: 'helena@exemplo.invalid',
      avatar_url: null,
      availability_status: 'online',
      roles: [],
      teams: [],
      permissions,
      ...agent
    }
  })
}
