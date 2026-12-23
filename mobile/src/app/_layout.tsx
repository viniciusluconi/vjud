import { QueryClientProvider } from '@tanstack/react-query'
import {
  Stack,
  ThemeProvider as NavigationThemeProvider,
  type ErrorBoundaryProps
} from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'

import { queryClient, watchApp } from '@/api/queries'
import { clearFiles } from '@/features/arquivos/files'
import { Gate, LockCover } from '@/features/entrada/Gate'
import { BrokenScreen } from '@/navigation/ScreenFrame'
import { useScreenOptions } from '@/navigation/screens'
import { watchNetwork } from '@/realtime/network'
import { restoreSession } from '@/session'
// What each part of the app forgets at sign-out has to be known before any session can end.
import '@/session/services'
import { useSession } from '@/session/store'
import { loadAppearance, ThemeProvider, useNavigationTheme, useTheme } from '@/theme'
import { loadFonts } from '@/theme/fonts'
import { Toaster } from '@/ui/Toaster'

void SplashScreen.preventAutoHideAsync()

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
  const { scheme } = useTheme()
  const navigationTheme = useNavigationTheme()
  const screenOptions = useScreenOptions()
  const status = useSession((state) => state.status)
  const signedIn = status === 'signedIn'
  return (
    <NavigationThemeProvider value={navigationTheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {status === 'loading' || status === 'locked' ? (
        <Gate />
      ) : (
        <Stack screenOptions={{ ...screenOptions, animation: 'fade' }}>
          <Stack.Protected guard={signedIn} redirectTo="entrar">
            <Stack.Screen name="(app)" />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn} redirectTo="(app)">
            <Stack.Screen name="entrar" />
            <Stack.Screen name="redefinir-senha" options={{ animation: 'default' }} />
          </Stack.Protected>
        </Stack>
      )}
    </NavigationThemeProvider>
  )
}

/** ErrorBoundary takes the place of the whole app when it breaks outside a screen, instead of closing it. */
export const ErrorBoundary = ({ retry }: ErrorBoundaryProps) => (
  <ThemeProvider>
    <BrokenApp onRetry={() => void retry()} />
  </ThemeProvider>
)

function BrokenApp({ onRetry }: { onRetry: () => void }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <BrokenScreen onRetry={onRetry} />
    </View>
  )
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
