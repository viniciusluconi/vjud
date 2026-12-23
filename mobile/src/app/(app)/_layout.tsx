import { Stack } from 'expo-router'
import { useEffect } from 'react'

import { watchStack } from '@/navigation/open'
import { ScreenFrame } from '@/navigation/ScreenFrame'
import { screens, useScreenOptions } from '@/navigation/screens'
import { startServices } from '@/session/services'

// What is opened from outside, such as a notification, still has the tabs under it to go back to.
export const unstable_settings = { anchor: '(abas)' }

/** Everything that needs someone signed in. A screen is protected by having its file in this folder. */
export default function AppLayout() {
  useEffect(() => startServices(), [])
  return (
    <Stack
      screenOptions={useScreenOptions()}
      screenLayout={({ route, children }) => (
        <ScreenFrame name={route.name}>{children}</ScreenFrame>
      )}
      screenListeners={watchStack}
    >
      <Stack.Screen name="(abas)" />
      {Object.entries(screens).map(([name, { options }]) => (
        <Stack.Screen key={name} name={name} options={options} />
      ))}
    </Stack>
  )
}
