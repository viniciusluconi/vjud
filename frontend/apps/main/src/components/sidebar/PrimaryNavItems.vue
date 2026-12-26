<template>
  <template v-if="variant === 'rail'">
    <li v-for="item in shownItems" :key="item.key">
      <Tooltip>
        <TooltipTrigger as-child>
          <component
            :is="item.to ? RouterLink : 'button'"
            v-bind="targetOf(item)"
            :aria-label="item.news || item.label"
            :class="railButtonClass(item.isActive)"
          >
            <component :is="item.isActive ? item.activeIcon : item.icon" aria-hidden="true" />
            <span v-if="item.count" :class="RAIL_BADGE_CLASS" aria-hidden="true">{{ item.count }}</span>
            <span
              v-else-if="item.news"
              class="absolute right-0.5 top-0.5 size-2 rounded-full bg-primary ring-2 ring-rail"
              aria-hidden="true"
            />
          </component>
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
        <component :is="item.to ? RouterLink : 'button'" v-bind="targetOf(item)">
          <component :is="item.isActive ? item.activeIcon : item.icon" aria-hidden="true" />
          <span>{{ item.label }}</span>
          <span v-if="item.count" :class="[COUNT_BADGE_CLASS, 'ml-auto']" role="img" :aria-label="item.news">
            {{ item.count }}
          </span>
          <span v-else-if="item.news" class="ml-auto size-2 rounded-full bg-primary" role="img" :aria-label="item.news" />
        </component>
      </SidebarMenuButton>
    </SidebarMenuItem>
  </template>
</template>

<script setup>
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useStorage } from '@vueuse/core'
import IconBarChart from '~icons/material-symbols/bar-chart-rounded'
import IconChat from '~icons/material-symbols/chat-outline-rounded'
import IconChatFilled from '~icons/material-symbols/chat-rounded'
import IconGavel from '~icons/material-symbols/gavel-outline-rounded'
import IconGavelFilled from '~icons/material-symbols/gavel-rounded'
import IconGroup from '~icons/material-symbols/group-outline-rounded'
import IconGroupFilled from '~icons/material-symbols/group-rounded'
import IconPhotoLibrary from '~icons/material-symbols/photo-library-outline-rounded'
import IconPhotoLibraryFilled from '~icons/material-symbols/photo-library-rounded'
import IconSettings from '~icons/material-symbols/settings-outline-rounded'
import IconSettingsFilled from '~icons/material-symbols/settings-rounded'
import { SidebarMenuButton, SidebarMenuItem } from '@shared-ui/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { useIsMobile } from '@shared-ui/composables'
import { permissions as perms } from '@main/constants/permissions.js'
import JunoIcon from '@main/features/conversation/sidebar/JunoIcon.vue'
import { useConversationStore } from '@main/stores/conversation'
import { useJunoStore } from '@main/stores/juno'
import { useMediaHubStore } from '@main/stores/mediaHub'
import { useUserStore } from '@main/stores/user'
import { COUNT_BADGE_CLASS, RAIL_BADGE_CLASS, railButtonClass } from './railButton'

const props = defineProps({
  // 'rail' (desktop icon rail) or 'drawer' (mobile nav drawer).
  variant: { type: String, default: 'rail' },
  // Item keys to show, in their usual order. All of them when not given.
  only: { type: Array, default: null }
})

const route = useRoute()
const { t } = useI18n()
const userStore = useUserStore()
const mediaHub = useMediaHubStore()
const junoStore = useJunoStore()
const conversationStore = useConversationStore()
const isMobile = useIsMobile()

const lastInboxPath = useStorage('lastInboxPath', '')

const inboxTarget = computed(() => {
  if (!lastInboxPath.value) return { name: 'inboxes' }
  if (!isMobile.value) return lastInboxPath.value
  return lastInboxPath.value.replace(/\/conversation\/[^/]+$/, '') || { name: 'inboxes' }
})

const conversationsLabel = t('globals.terms.conversation', 2)
const unreadCount = computed(() => conversationStore.sidebarCounts.unread)
const onJuno = computed(() => route.name === 'inbox-juno-conversation')
const items = computed(() =>
  [
    {
      key: 'inboxes',
      icon: IconChat,
      activeIcon: IconChatFilled,
      label: conversationsLabel,
      news: unreadCount.value
        ? `${conversationsLabel}: ${t('conversation.unreadConversations', unreadCount.value)}`
        : '',
      count: unreadCount.value > 99 ? '99+' : unreadCount.value,
      to: inboxTarget.value,
      isActive: route.path.startsWith('/inboxes') && !onJuno.value,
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
      key: 'juno',
      icon: JunoIcon,
      activeIcon: JunoIcon,
      label: t('juno.name'),
      to: { name: 'inbox-juno-conversation', params: { type: 'all' } },
      isActive: onJuno.value,
      // Answered, or waiting for a yes, while another page was open.
      news: junoStore.unread.size ? t('juno.newAnswer') : '',
      show: true
    },
    {
      key: 'media',
      icon: IconPhotoLibrary,
      activeIcon: IconPhotoLibraryFilled,
      label: t('mediaHub.title'),
      open: mediaHub.open,
      isActive: mediaHub.isOpen,
      show: userStore.can(perms.MESSAGES_READ)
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

// "Media" opens over the page; the others are pages.
const targetOf = (item) =>
  item.to
    ? { to: item.to, 'aria-current': item.isActive ? 'page' : undefined }
    : { type: 'button', 'aria-haspopup': 'dialog', onClick: item.open }

const shownItems = computed(() =>
  props.only ? items.value.filter((item) => props.only.includes(item.key)) : items.value
)
</script>
