import { Stack } from 'expo-router'
import { useEffect } from 'react'

import { ScreenBoundary } from '@/navigation/ScreenBoundary'
import { order, sheet, useScreenOptions, viewer } from '@/navigation/screens'
import { startServices } from '@/session/services'

// What is opened from outside, such as a notification, still has the tabs under it to go back to.
export const unstable_settings = { anchor: '(abas)' }

/** Everything that needs someone signed in. A screen is protected by having its file in this folder. */
export default function AppLayout() {
  useEffect(() => startServices(), [])
  return (
    <Stack
      screenOptions={useScreenOptions()}
      screenLayout={({ children }) => <ScreenBoundary>{children}</ScreenBoundary>}
    >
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
      <Stack.Screen name="contatos/editar" options={sheet} />
    </Stack>
  )
}
