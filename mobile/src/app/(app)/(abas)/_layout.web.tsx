import { Tabs } from 'expo-router'
import { Image } from 'react-native'

import { tabs } from '@/navigation/tabs'
import { useCan } from '@/session/store'
import { useTheme } from '@/theme'
import { fonts } from '@/theme/typography'

// The tab under a screen opened from outside. Without it the router takes the one with the shortest name.
export const unstable_settings = { anchor: 'inicio' }

/** The browser version only serves the preview used while developing: a bar in the place of the iPhone's. */
export default function TabsLayout() {
  const { colors } = useTheme()
  const viajud = useCan('viajud:read')
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarLabelStyle: { fontFamily: fonts.medium },
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border }
      }}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.label,
            href: tab.viajud && !viajud ? null : undefined,
            tabBarIcon: ({ focused, color }) => (
              <Image
                source={focused ? tab.activeIcon : tab.icon}
                style={{ width: 24, height: 24 }}
                tintColor={color as string}
              />
            )
          }}
        />
      ))}
    </Tabs>
  )
}
