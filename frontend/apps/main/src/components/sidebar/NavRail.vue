<template>
  <!-- WhatsApp Web's rail: pages on top, then the AI; media, notifications, admin and the agent's own menu at the
       bottom. -->
  <nav
    class="flex h-full w-16 shrink-0 flex-col items-center border-r bg-rail pb-2.5 pt-2.5"
    :aria-label="t('globals.terms.menu')"
  >
    <ul class="flex flex-col items-center gap-1">
      <PrimaryNavItems variant="rail" :only="TOP_ITEMS" />
      <li class="my-1 h-px w-10 bg-border" role="separator" />
      <PrimaryNavItems variant="rail" :only="AI_ITEMS" />
    </ul>
    <ul class="mt-auto flex flex-col items-center gap-1">
      <PrimaryNavItems variant="rail" :only="MEDIA_ITEMS" />
      <li>
        <NotificationBell variant="rail" />
      </li>
      <PrimaryNavItems variant="rail" :only="BOTTOM_ITEMS" />
      <li>
        <SidebarNavUser variant="rail" />
      </li>
    </ul>
  </nav>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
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
