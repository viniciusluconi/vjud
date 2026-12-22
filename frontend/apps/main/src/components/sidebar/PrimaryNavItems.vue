<template>
  <template v-if="variant === 'rail'">
    <li v-for="item in shownItems" :key="item.key">
      <Tooltip>
        <TooltipTrigger as-child>
          <router-link
            :to="item.to"
            :aria-label="item.label"
            :aria-current="item.isActive ? 'page' : undefined"
            :class="railButtonClass(item.isActive)"
          >
            <component :is="item.isActive ? item.activeIcon : item.icon" aria-hidden="true" />
          </router-link>
        </TooltipTrigger>
        <TooltipContent side="right" :side-offset="8">
          <p>{{ item.label }}</p>
        </TooltipContent>
      </Tooltip>
    </li>
  </template>
  <template v-else>
    <SidebarMenuItem v-for="item in shownItems" :key="item.key">
      <SidebarMenuButton asChild :isActive="item.isActive">
        <router-link :to="item.to" :aria-current="item.isActive ? 'page' : undefined">
          <!-- Filled, like the rail and the other side menus. -->
          <component :is="item.activeIcon || item.icon" aria-hidden="true" />
          <span>{{ item.label }}</span>
        </router-link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  </template>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useStorage } from '@vueuse/core'
import IconBarChart from '~icons/material-symbols/bar-chart-rounded'
import IconChat from '~icons/material-symbols/chat-outline-rounded'
import IconChatFilled from '~icons/material-symbols/chat-rounded'
import IconGavel from '~icons/material-symbols/gavel-outline-rounded'
import IconGavelFilled from '~icons/material-symbols/gavel-rounded'
import IconGroup from '~icons/material-symbols/group-outline-rounded'
import IconGroupFilled from '~icons/material-symbols/group-rounded'
import IconSettings from '~icons/material-symbols/settings-outline-rounded'
import IconSettingsFilled from '~icons/material-symbols/settings-rounded'
import { SidebarMenuButton, SidebarMenuItem } from '@shared-ui/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { useIsMobile } from '@shared-ui/composables'
import { useUserStore } from '@main/stores/user'
import { railButtonClass } from './railButton'

const props = defineProps({
  // 'rail' (desktop icon rail) or 'drawer' (mobile nav drawer).
  variant: { type: String, default: 'rail' },
  // Item keys to show, in their usual order. All of them when not given.
  only: { type: Array, default: null }
})

const route = useRoute()
const { t } = useI18n()
const userStore = useUserStore()
const isMobile = useIsMobile()

const lastInboxPath = useStorage('lastInboxPath', '')

const inboxTarget = computed(() => {
  if (!lastInboxPath.value) return { name: 'inboxes' }
  if (!isMobile.value) return lastInboxPath.value
  return lastInboxPath.value.replace(/\/conversation\/[^/]+$/, '') || { name: 'inboxes' }
})

const items = computed(() =>
  [
    {
      key: 'inboxes',
      icon: IconChat,
      activeIcon: IconChatFilled,
      label: t('globals.terms.inbox', 2),
      to: inboxTarget.value,
      isActive: route.path.startsWith('/inboxes'),
      show: true
    },
    {
      key: 'contacts',
      icon: IconGroup,
      activeIcon: IconGroupFilled,
      label: t('globals.terms.contact', 2),
      to: { name: 'contacts' },
      isActive: route.path.startsWith('/contacts'),
      show: userStore.can('contacts:read_all')
    },
    {
      key: 'viajud',
      icon: IconGavel,
      activeIcon: IconGavelFilled,
      label: t('viajud.title'),
      to: { name: 'viajud' },
      isActive: route.path.startsWith('/viajud'),
      show: userStore.can('viajud:read')
    },
    {
      key: 'reports',
      icon: IconBarChart,
      activeIcon: IconBarChart,
      label: t('globals.terms.report', 2),
      to: { name: 'reports' },
      isActive: route.path.startsWith('/reports'),
      show: userStore.hasReportTabPermissions
    },
    {
      key: 'admin',
      icon: IconSettings,
      activeIcon: IconSettingsFilled,
      label: t('globals.terms.admin'),
      to: { name: userStore.can('general_settings:manage') ? 'general' : 'admin' },
      isActive: route.path.startsWith('/admin'),
      show: userStore.hasAdminTabPermissions
    }
  ].filter((item) => item.show)
)

const shownItems = computed(() =>
  props.only ? items.value.filter((item) => props.only.includes(item.key)) : items.value
)
</script>
