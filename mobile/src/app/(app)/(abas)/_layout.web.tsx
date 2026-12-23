import { Tabs } from 'expo-router'

import { Icon, type IconName } from '@/icons/Icon'
import { useTabs } from '@/navigation/tabs'
import { useTheme } from '@/theme'
import { fonts } from '@/theme/typography'

// The tab under a screen opened from outside. Without it the router takes the one with the shortest name.
export const unstable_settings = { anchor: 'inicio' }

const ICONS: Record<ReturnType<typeof useTabs>[number]['name'], IconName> = {
  inicio: 'home-outline-rounded',
  intimacoes: 'mail-outline-rounded',
  processos: 'folder-open-outline-rounded',
  conversas: 'chat-outline-rounded',
  mais: 'more-horiz-rounded'
}

/** The browser version only serves the preview used while developing: a bar in the place of the iPhone's. */
export default function TabsLayout() {
  const { colors } = useTheme()
  const tabs = useTabs()
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarLabelStyle: fonts.medium,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border }
      }}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.label,
            href: tab.hidden ? null : undefined,
            tabBarIcon: ({ color }) => <Icon name={ICONS[tab.name]} tint={color} />
          }}
        />
      ))}
    </Tabs>
  )
}
