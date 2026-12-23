import { NativeTabs } from 'expo-router/native-tabs'

import { useTabs, useTabsHidden } from '@/navigation/tabs'
import { useTheme } from '@/theme'

// The tab under a screen opened from outside. Without it the router takes the one with the shortest name.
export const unstable_settings = { anchor: 'inicio' }

/** The iPhone's own tab bar. */
export default function TabsLayout() {
  const { colors } = useTheme()
  const tabs = useTabs()
  return (
    <NativeTabs
      hidden={useTabsHidden()}
      // As in WhatsApp, the open tab is told by its filled icon and its capsule. The iPhone colours the others.
      tintColor={colors.foreground}
      badgeBackgroundColor={colors.destructive}
      minimizeBehavior="never"
      // Before iOS 26 only.
      disableTransparentOnScrollEdge
    >
      {tabs.map((tab) => (
        <NativeTabs.Trigger
          key={tab.name}
          name={tab.name}
          hidden={tab.hidden}
          testID={`aba-${tab.name}`}
          // The lists leave the room of the bars by themselves (ui/scroll).
          disableAutomaticContentInsets
        >
          <NativeTabs.Trigger.Label>{tab.label}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon src={tab.icon} renderingMode="template" />
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  )
}
