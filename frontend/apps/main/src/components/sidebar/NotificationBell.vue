<template>
  <Popover v-model:open="isOpen">
    <Tooltip v-if="variant === 'rail'">
      <TooltipTrigger as-child>
        <PopoverTrigger as-child>
          <button
            type="button"
            :class="railButtonClass(isOpen)"
            :aria-label="t('globals.terms.notification', 2)"
          >
            <component :is="isOpen ? IconNotificationsFilled : IconNotifications" aria-hidden="true" />
            <span
              v-if="notificationStore.unreadCount > 0"
              :class="RAIL_BADGE_CLASS"
            >
              {{ notificationStore.unreadCount > 99 ? '99+' : notificationStore.unreadCount }}
            </span>
          </button>
        </PopoverTrigger>
      </TooltipTrigger>
      <TooltipContent side="right" :side-offset="8">
        <p>{{ t('globals.terms.notification', 2) }}</p>
      </TooltipContent>
    </Tooltip>
    <PopoverTrigger v-else as-child>
      <SidebarMenuButton
        size="default"
        class="relative"
        :aria-label="t('globals.terms.notification', 2)"
      >
        <IconNotifications aria-hidden="true" />
        <span v-if="isMobile">{{ t('globals.terms.notification', 2) }}</span>
        <span
          v-if="notificationStore.unreadCount > 0"
          :class="[COUNT_BADGE_CLASS, 'ml-auto']"
        >
          {{ notificationStore.unreadCount > 99 ? '99+' : notificationStore.unreadCount }}
        </span>
      </SidebarMenuButton>
    </PopoverTrigger>
    <PopoverContent
      :side="isMobile ? 'bottom' : 'right'"
      :side-offset="8"
      :align="isMobile ? 'start' : 'end'"
      class="w-[min(24rem,calc(100vw-2rem))] p-0"
    >
      <NotificationPanel @close="isOpen = false" />
    </PopoverContent>
  </Popover>
</template>

<script setup>
import { ref, watch, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import IconNotifications from '~icons/material-symbols/notifications-outline-rounded'
import IconNotificationsFilled from '~icons/material-symbols/notifications-rounded'
import { Popover, PopoverContent, PopoverTrigger } from '@shared-ui/components/ui/popover'
import { SidebarMenuButton } from '@shared-ui/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { useNotificationStore } from '@main/stores/notification'
import { useIsMobile } from '@shared-ui/composables'
import NotificationPanel from './NotificationPanel.vue'
import { COUNT_BADGE_CLASS, RAIL_BADGE_CLASS, railButtonClass } from './railButton'

defineProps({
  // 'rail' (desktop icon rail) or 'drawer' (mobile nav drawer).
  variant: { type: String, default: 'drawer' }
})

const notificationStore = useNotificationStore()
const isMobile = useIsMobile()
const { t } = useI18n()
const isOpen = ref(false)

onMounted(() => {
  notificationStore.fetchStats()
})

watch(isOpen, (open) => {
  if (open) {
    notificationStore.fetchNotifications()
  }
})
</script>
