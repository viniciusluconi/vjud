import { QueryClientProvider } from '@tanstack/react-query'
import {
  Stack,
  ThemeProvider as NavigationThemeProvider,
  type ErrorBoundaryProps
} from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect, type ComponentProps } from 'react'
import { StyleSheet } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'

import { queryClient, watchApp } from '@/api/queries'
import { clearFiles } from '@/features/arquivos/files'
import { Gate, LockCover } from '@/features/entrada/Gate'
import { t } from '@/i18n'
import { watchNetwork } from '@/realtime/network'
import { restoreSession } from '@/session'
import { startServices } from '@/session/services'
import { useSession } from '@/session/store'
import { loadAppearance, ThemeProvider, useNavigationTheme, useTheme } from '@/theme'
import { loadFonts } from '@/theme/fonts'
import { Button } from '@/ui/Button'
import { Centered, EmptyState } from '@/ui/states'
import { Toaster } from '@/ui/Toaster'

// What is opened from outside, such as a notification, still has the tabs under it to go back to.
export const unstable_settings = { anchor: '(abas)' }

void SplashScreen.preventAutoHideAsync()

type ScreenOptions = ComponentProps<typeof Stack.Screen>['options']

// A form or a file, over the screen that opened it.
const sheet: ScreenOptions = { presentation: 'modal' }
// The review of an order to a court: no gesture closes it by accident, and none sends it.
const order: ScreenOptions = { presentation: 'fullScreenModal', gestureEnabled: false }
const viewer: ScreenOptions = { presentation: 'fullScreenModal', gestureEnabled: false }

export default function RootLayout() {
  useEffect(() => {
    // What was opened the last time does not stay on the phone.
    clearFiles()
    const stops = [watchNetwork(), watchApp()]
    void Promise.all([loadAppearance(), loadFonts()]).finally(() => {
      // The first screen repeats the opening image, and tells how the saved session is going.
      void SplashScreen.hideAsync()
      void restoreSession()
    })
    return () => stops.forEach((stop) => stop())
  }, [])

  return (
    <GestureHandlerRootView style={styles.fill}>
      <KeyboardProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <Screens />
            <LockCover />
            <Toaster />
          </ThemeProvider>
        </QueryClientProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  )
}

function Screens() {
  const { scheme, colors } = useTheme()
  const navigationTheme = useNavigationTheme()
  const status = useSession((state) => state.status)
  const signedIn = status === 'signedIn'

  useEffect(() => (signedIn ? startServices() : undefined), [signedIn])

  return (
    <NavigationThemeProvider value={navigationTheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {status === 'loading' || status === 'locked' ? (
        <Gate />
      ) : (
        <Stack
          screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.card } }}
        >
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="(abas)" />
            <Stack.Screen name="cadastrar-processo" options={sheet} />
            <Stack.Screen name="protocolo/projudi" options={order} />
            <Stack.Screen name="protocolo/eproc" options={order} />
            <Stack.Screen name="renuncia/projudi" options={order} />
            <Stack.Screen name="renuncia/eproc" options={order} />
            <Stack.Screen name="arquivo" options={viewer} />
            <Stack.Screen name="midia" options={{ ...viewer, animation: 'fade' }} />
            <Stack.Screen name="nova-conversa" options={sheet} />
            <Stack.Screen name="visualizacao" options={sheet} />
            <Stack.Screen name="contatos/novo" options={sheet} />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="entrar" options={{ animation: 'fade' }} />
            <Stack.Screen name="redefinir-senha" />
          </Stack.Protected>
        </Stack>
      )}
    </NavigationThemeProvider>
  )
}

/** ErrorBoundary takes the place of a screen that broke, instead of closing the app. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <ThemeProvider>
      <Centered>
        <EmptyState
          icon="error-outline-rounded"
          title={t('globals.messages.somethingWentWrong')}
          description={t('app.error.crash')}
          action={
            <Button
              size="sm"
              variant="outline"
              label={t('viajud.action.tryAgain')}
              onPress={retry}
            />
          }
        />
      </Centered>
    </ThemeProvider>
  )
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
