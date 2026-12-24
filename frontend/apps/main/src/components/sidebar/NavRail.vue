<template>
  <!-- WhatsApp Web's rail: pages on top, then the AI; media, notifications, admin and the agent's own menu at the
       bottom. -->
  <nav
    class="flex h-full w-16 shrink-0 flex-col items-center border-r border-sidebar-border bg-sidebar pb-3 pt-2.5"
    :aria-label="t('globals.terms.menu')"
  >
    <ul class="flex flex-col items-center gap-1">
      <PrimaryNavItems variant="rail" :only="TOP_ITEMS" />
      <li class="my-1 h-px w-8 bg-sidebar-border" role="separator" />
      <PrimaryNavItems variant="rail" :only="AI_ITEMS" />
    </ul>
    <ul class="mt-auto flex flex-col items-center gap-1">
      <PrimaryNavItems variant="rail" :only="MEDIA_ITEMS" />
      <li>
        <Tooltip>
          <TooltipTrigger as-child>
            <NotificationBell variant="rail" />
          </TooltipTrigger>
          <TooltipContent side="right" :side-offset="8">
            <p>{{ t('globals.terms.notification', 2) }}</p>
          </TooltipContent>
        </Tooltip>
      </li>
      <PrimaryNavItems variant="rail" :only="BOTTOM_ITEMS" />
      <li class="pt-1">
        <SidebarNavUser variant="rail" />
      </li>
    </ul>
  </nav>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import PrimaryNavItems from './PrimaryNavItems.vue'
import NotificationBell from './NotificationBell.vue'
import SidebarNavUser from './SidebarNavUser.vue'

// Admin sits at the bottom, where WhatsApp keeps its settings.
const TOP_ITEMS = ['inboxes', 'contacts', 'viajud', 'reports']
const AI_ITEMS = ['juno']
const MEDIA_ITEMS = ['media']
const BOTTOM_ITEMS = ['admin']

const { t } = useI18n()
</script>
