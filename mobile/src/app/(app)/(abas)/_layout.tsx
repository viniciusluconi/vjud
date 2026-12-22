import { NativeTabs } from 'expo-router/native-tabs'

import { useTabs } from '@/navigation/tabs'
import { useTheme } from '@/theme'
import { fonts } from '@/theme/typography'

// The tab under a screen opened from outside. Without it the router takes the one with the shortest name.
export const unstable_settings = { anchor: 'inicio' }

/** The iPhone's own tab bar, with the web's icons. */
export default function TabsLayout() {
  const { colors } = useTheme()
  const tabs = useTabs()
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
          hidden={tab.hidden}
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
