<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <button
        v-if="variant === 'rail'"
        type="button"
        :class="railButtonClass(false)"
        :aria-label="userStore.getFullName"
      >
        <span class="relative flex shrink-0">
          <Avatar class="size-7">
            <AvatarImage :src="userStore.avatar" alt="" />
            <AvatarFallback :name="userStore.getFullName" />
          </Avatar>
          <StatusDot
            :status="userStore.user.availability_status"
            size="sm"
            class="absolute bottom-0 right-0"
          />
        </span>
      </button>
      <SidebarMenuButton v-else>
        <div class="relative flex shrink-0">
          <Avatar class="size-10">
            <AvatarImage :src="userStore.avatar" alt="U" />
            <AvatarFallback :name="userStore.getFullName" />
          </Avatar>
          <StatusDot
            :status="userStore.user.availability_status"
            size="sm"
            class="absolute bottom-0 right-0"
          />
        </div>
        <div class="grid min-w-0 flex-1 text-left">
          <span class="truncate leading-[21px]">{{ userStore.getFullName }}</span>
          <span class="truncate text-xs text-muted-foreground">{{ userStore.email }}</span>
        </div>
        <IconUnfoldMore class="ml-auto !size-5" aria-hidden="true" />
      </SidebarMenuButton>
    </DropdownMenuTrigger>
    <DropdownMenuContent
      class="min-w-56"
      :side="isMobile ? 'bottom' : 'right'"
      :align="isMobile ? 'start' : 'end'"
      :side-offset="8"
      :align-offset="isMobile ? 0 : 40"
    >
      <DropdownMenuLabel class="space-y-2 font-normal text-foreground">
        <!-- User header -->
        <div class="flex items-center gap-2 py-1.5 text-left text-sm">
          <Avatar class="size-10">
            <AvatarImage :src="userStore.avatar" alt="U" />
            <AvatarFallback :name="userStore.getFullName" />
          </Avatar>
          <div class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-base leading-[21px]">{{ userStore.getFullName }}</span>
            <span class="truncate text-xs leading-4 text-muted-foreground">{{ userStore.email }}</span>
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between text-sm">
            <span class="text-muted-foreground">{{ t('globals.terms.theme') }}</span>
            <Tabs v-model="themePreference">
              <TabsList variant="track" class="h-8 p-0.5">
                <Tooltip v-for="option in THEME_OPTIONS" :key="option.value">
                  <TooltipTrigger as-child>
                    <TabsTrigger
                      :value="option.value"
                      class="px-2 py-1"
                      :aria-label="t(option.label)"
                    >
                      <component :is="option.icon" class="size-3.5" />
                    </TabsTrigger>
                  </TooltipTrigger>
                  <TooltipContent>{{ t(option.label) }}</TooltipContent>
                </Tooltip>
              </TabsList>
            </Tabs>
          </div>

          <div class="space-y-3 pb-1 pt-1">
            <!-- Away toggle -->
            <div class="flex items-center justify-between text-sm">
              <span class="text-muted-foreground">{{ t('navigation.away') }}</span>
              <Switch
                :checked="
                  ['away_manual', 'away_and_reassigning'].includes(
                    userStore.user.availability_status
                  )
                "
                @update:checked="
                  (val) => userStore.updateUserAvailability(val ? 'away_manual' : 'online')
                "
              />
            </div>
            <!-- Reassign toggle -->
            <div class="flex items-center justify-between text-sm">
              <span class="text-muted-foreground">{{ t('navigation.reassignReplies') }}</span>
              <Switch
                :checked="userStore.user.availability_status === 'away_and_reassigning'"
                @update:checked="
                  (val) =>
                    userStore.updateUserAvailability(val ? 'away_and_reassigning' : 'away_manual')
                "
              />
            </div>
          </div>
        </div>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem @click.prevent="router.push({ name: 'account' })">
          <IconAccountCircle aria-hidden="true" />
          {{ t('globals.terms.account') }}
        </DropdownMenuItem>
        <DropdownMenuItem @click="shortcutsDialog.show">
          <IconKeyboard aria-hidden="true" />
          {{ t('navigation.keyboardShortcuts') }}
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem @click="logout">
        <IconLogout aria-hidden="true" />
        {{ t('navigation.logout') }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { SidebarMenuButton } from '@shared-ui/components/ui/sidebar'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import StatusDot from '@shared-ui/components/StatusDot.vue'
import { Switch } from '@shared-ui/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@shared-ui/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import IconAccountCircle from '~icons/material-symbols/account-circle-outline-rounded'
import IconDarkMode from '~icons/material-symbols/dark-mode-outline-rounded'
import IconDesktopWindows from '~icons/material-symbols/desktop-windows-outline-rounded'
import IconKeyboard from '~icons/material-symbols/keyboard-outline-rounded'
import IconLightMode from '~icons/material-symbols/light-mode-outline-rounded'
import IconLogout from '~icons/material-symbols/logout-outline-rounded'
import IconUnfoldMore from '~icons/material-symbols/unfold-more-outline-rounded'
import { useUserStore } from '@main/stores/user'
import { railButtonClass } from './railButton'
import { useIsMobile } from '@shared-ui/composables'
import { useRouter } from 'vue-router'
import { useKeyboardShortcutsDialog } from '@main/composables/useKeyboardShortcutsDialog'
import { useLogout } from '@main/composables/useLogout'

import { useColorMode } from '@vueuse/core'

// 'auto' follows the OS color scheme.
const THEME_OPTIONS = [
  { value: 'auto', label: 'globals.terms.system', icon: IconDesktopWindows },
  { value: 'light', label: 'globals.terms.light', icon: IconLightMode },
  { value: 'dark', label: 'globals.terms.dark', icon: IconDarkMode }
]

defineProps({
  // 'rail' shows only the avatar, as the last button of the desktop rail.
  variant: { type: String, default: 'drawer' }
})

const isMobile = useIsMobile()
const { store: themePreference } = useColorMode()
const userStore = useUserStore()
const router = useRouter()
const { t } = useI18n()
const shortcutsDialog = useKeyboardShortcutsDialog()
const logout = useLogout()
</script>
