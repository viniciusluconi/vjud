import { NativeTabs } from 'expo-router/native-tabs'

import { tabs } from '@/navigation/tabs'
import { useCan } from '@/session/store'
import { useTheme } from '@/theme'
import { fonts } from '@/theme/typography'

/** The iPhone's own tab bar, with the web's icons. */
export default function TabsLayout() {
  const { colors } = useTheme()
  const viajud = useCan('viajud:read')
  return (
    <NativeTabs
      tintColor={colors.primary}
      iconColor={{ default: colors.mutedForeground, selected: colors.primary }}
      labelStyle={{
        default: { fontFamily: fonts.medium, color: colors.mutedForeground },
        selected: { fontFamily: fonts.medium, color: colors.primary }
      }}
      badgeBackgroundColor={colors.destructive}
    >
      {tabs.map((tab) => (
        <NativeTabs.Trigger key={tab.name} name={tab.name} hidden={tab.viajud && !viajud}>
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
