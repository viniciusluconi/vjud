import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useColorMode } from '@vueuse/core'
import IconCheckCircle from '~icons/material-symbols/check-circle-outline-rounded'
import IconDarkMode from '~icons/material-symbols/dark-mode-outline-rounded'
import IconDesktopWindows from '~icons/material-symbols/desktop-windows-outline-rounded'
import IconKeyboard from '~icons/material-symbols/keyboard-outline-rounded'
import IconLightMode from '~icons/material-symbols/light-mode-outline-rounded'
import IconLogout from '~icons/material-symbols/logout-outline-rounded'
import IconManageAccounts from '~icons/material-symbols/manage-accounts-outline-rounded'
import IconSchedule from '~icons/material-symbols/schedule-outline-rounded'
import { useUserStore } from '@main/stores/user'
import { useKeyboardShortcutsDialog } from '@main/composables/useKeyboardShortcutsDialog'
import { useLogout } from '@main/composables/useLogout'
import { SECTIONS } from '@main/features/command/sections'

const AWAY_STATUSES = ['away_manual', 'away_and_reassigning']

const THEME_COMMANDS = [
  { value: 'auto', label: 'command.switchToSystemTheme', icon: IconDesktopWindows },
  { value: 'light', label: 'command.switchToLightMode', icon: IconLightMode },
  { value: 'dark', label: 'command.switchToDarkMode', icon: IconDarkMode }
]

export function useAccountCommands() {
  const { t } = useI18n()
  const { store: themePreference } = useColorMode()
  const userStore = useUserStore()
  const shortcutsDialog = useKeyboardShortcutsDialog()
  const logout = useLogout()

  return computed(() => {
    const status = userStore.user.availability_status
    const isAway = AWAY_STATUSES.includes(status)
    const isReassigning = status === 'away_and_reassigning'

    const themeCommands = THEME_COMMANDS.filter(
      (option) => option.value !== themePreference.value
    ).map((option) => ({
      id: `account.theme.${option.value}`,
      label: t(option.label),
      keywords: [t('globals.terms.theme'), 'theme'],
      section: SECTIONS.ACCOUNT,
      icon: option.icon,
      run: () => {
        themePreference.value = option.value
      }
    }))

    return [
      ...themeCommands,
      {
        id: 'account.availability',
        label: t(isAway ? 'command.setOnline' : 'command.setAway'),
        keywords: [t('navigation.away'), t('globals.terms.online'), t('globals.terms.status')],
        section: SECTIONS.ACCOUNT,
        icon: isAway ? IconCheckCircle : IconSchedule,
        run: () => userStore.updateUserAvailability(isAway ? 'online' : 'away_manual')
      },
      {
        id: 'account.reassign',
        label: t(isReassigning ? 'command.disableReassignReplies' : 'command.enableReassignReplies'),
        keywords: [t('navigation.reassignReplies'), t('navigation.away')],
        section: SECTIONS.ACCOUNT,
        icon: IconManageAccounts,
        run: () =>
          userStore.updateUserAvailability(isReassigning ? 'away_manual' : 'away_and_reassigning')
      },
      {
        id: 'account.shortcuts',
        label: t('navigation.keyboardShortcuts'),
        section: SECTIONS.ACCOUNT,
        icon: IconKeyboard,
        shortcut: ['Ctrl', '/'],
        run: shortcutsDialog.show
      },
      {
        id: 'account.logout',
        label: t('navigation.logout'),
        keywords: ['sign out'],
        section: SECTIONS.ACCOUNT,
        icon: IconLogout,
        run: logout
      }
    ]
  })
}
