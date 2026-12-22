import { NativeTabs } from 'expo-router/native-tabs'

import { tabs } from '@/navigation/tabs'
import { useCan } from '@/session/store'
import { useTheme } from '@/theme'
import { fonts } from '@/theme/typography'

// The tab under a screen opened from outside. Without it the router takes the one with the shortest name.
export const unstable_settings = { anchor: 'inicio' }

/** The iPhone's own tab bar, with the web's icons. */
export default function TabsLayout() {
  const { colors } = useTheme()
  const viajud = useCan('viajud:read')
  return (
    <NativeTabs
      // The idle colour is the iPhone's own: since iOS 26 it does not take another for the icons.
      tintColor={colors.primary}
      labelStyle={{ fontFamily: fonts.medium }}
      badgeBackgroundColor={colors.destructive}
      disableTransparentOnScrollEdge
    >
      {tabs.map((tab) => (
        <NativeTabs.Trigger
          key={tab.name}
          name={tab.name}
          hidden={tab.viajud && !viajud}
          testID={`aba-${tab.name}`}
        >
          <NativeTabs.Trigger.Label>{tab.label}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={{ default: tab.icon, selected: tab.activeIcon }}
            renderingMode="template"
          />
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  )
}
