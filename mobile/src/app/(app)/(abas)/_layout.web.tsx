import { router, Tabs } from 'expo-router'
import { Pressable } from 'react-native'
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context'

import { Icon, type IconName } from '@/icons/Icon'
import { useTabs, useTabsHidden } from '@/navigation/tabs'
import { createStyles, greyFill, space } from '@/theme'
import { Glass } from '@/ui/Glass'
import { Text } from '@/ui/Text'

// The tab under a screen opened from outside. Without it the router takes the one with the shortest name.
export const unstable_settings = { anchor: 'inicio' }

const ICONS: Record<ReturnType<typeof useTabs>[number]['name'], IconName> = {
  inicio: 'home-outline-rounded',
  intimacoes: 'mail-outline-rounded',
  processos: 'folder-open-outline-rounded',
  conversas: 'chat-outline-rounded',
  mais: 'more-horiz-rounded'
}

// What the iPhone's floating bar covers.
const COVERED = 83

/** The browser version only serves the preview used while developing: a bar in the place of the iPhone's. */
export default function TabsLayout() {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const tabs = useTabs()
  const hidden = useTabsHidden()
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      screenLayout={({ children }) => (
        <SafeAreaInsetsContext value={{ ...insets, bottom: hidden ? insets.bottom : COVERED }}>
          {children}
        </SafeAreaInsetsContext>
      )}
      tabBar={({ state }) =>
        hidden ? null : (
          <Glass style={styles.bar}>
            {tabs
              .filter((tab) => !tab.hidden)
              .map(({ name, label }) => {
                const active = state.routes[state.index]?.name === name
                return (
                  <Pressable
                    key={name}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: active }}
                    onPress={() => router.navigate(`/${name}`)}
                    style={[styles.tab, active && styles.active]}
                  >
                    <Icon name={ICONS[name]} size={24} color="foreground" />
                    <Text size="11" weight="medium" numberOfLines={1}>
                      {label}
                    </Text>
                  </Pressable>
                )
              })}
          </Glass>
        )
      }
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{ href: tab.hidden ? null : undefined }}
        />
      ))}
    </Tabs>
  )
}

const useStyles = createStyles((colors) => ({
  bar: {
    position: 'absolute',
    left: 21,
    right: 21,
    bottom: 21,
    height: 62,
    flexDirection: 'row',
    padding: space(1)
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 27 },
  active: { backgroundColor: greyFill(colors) }
}))
