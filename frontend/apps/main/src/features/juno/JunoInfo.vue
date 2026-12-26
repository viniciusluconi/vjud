<template>
  <!-- "Contact info", as Meta AI's: who it is, a warning about its answers, and what the conversation has. -->
  <div class="flex flex-col items-center px-5 pb-4 pt-6 text-center">
    <JunoAvatar size="xl" />
    <h3 class="mt-4 flex items-center gap-1.5 text-2xl leading-8">
      {{ t('juno.name') }}
      <IconVerifiedFilled class="size-[21px] text-[var(--attach-blue)]" role="img" :aria-label="t('juno.badge')" />
    </h3>
    <button type="button" class="mt-4" :class="PANEL_ACTION_CLASS" @click="emit('open', 'search')">
      <span :class="PANEL_ACTION_PILL_CLASS"><IconSearch aria-hidden="true" /></span>
      {{ t('globals.terms.search') }}
    </button>
  </div>
  <p class="flex gap-3 px-5 pb-4 text-sm leading-[22px] text-muted-foreground">
    <IconInfo class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
    {{ t('juno.about') }}
  </p>
  <div :class="PANEL_DIVIDER_CLASS" />
  <div class="p-2.5">
    <button type="button" :class="PANEL_ROW_CLASS" @click="emit('open', 'memories')">
      <IconPsychology :class="PANEL_ICON_CLASS" aria-hidden="true" />
      <span class="flex-1">{{ t('juno.memory.title') }}</span>
      <IconChevronRight class="size-5 text-muted-foreground" aria-hidden="true" />
    </button>
    <button type="button" :class="PANEL_ROW_CLASS" @click="emit('open', 'files')">
      <IconPermMedia :class="PANEL_ICON_CLASS" aria-hidden="true" />
      <span class="flex-1">{{ t('juno.files') }}</span>
      <IconChevronRight class="size-5 text-muted-foreground" aria-hidden="true" />
    </button>
    <button type="button" :class="PANEL_ROW_CLASS" @click="emit('open', 'starred')">
      <IconStar :class="PANEL_ICON_CLASS" aria-hidden="true" />
      <span class="flex-1">{{ t('juno.starredMessages') }}</span>
      <IconChevronRight class="size-5 text-muted-foreground" aria-hidden="true" />
    </button>
  </div>
  <div :class="PANEL_DIVIDER_CLASS" />
  <div class="p-2.5">
    <button type="button" :class="PANEL_ROW_CLASS" :disabled="empty" @click="emit('export')">
      <IconDownload :class="PANEL_ICON_CLASS" aria-hidden="true" />
      {{ t('juno.export') }}
    </button>
    <button
      type="button"
      :class="[PANEL_ROW_CLASS, 'text-destructive disabled:opacity-50']"
      :disabled="empty"
      @click="emit('clear')"
    >
      <IconDoNotDisturbOn class="size-6 shrink-0" aria-hidden="true" />
      {{ t('juno.clear') }}
    </button>
    <button
      type="button"
      :class="[PANEL_ROW_CLASS, 'text-destructive disabled:opacity-50']"
      :disabled="empty"
      @click="emit('delete')"
    >
      <IconDelete class="size-6 shrink-0" aria-hidden="true" />
      {{ t('conversation.deleteChat') }}
    </button>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import IconChevronRight from '~icons/material-symbols/chevron-right-rounded'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconDoNotDisturbOn from '~icons/material-symbols/do-not-disturb-on-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconInfo from '~icons/material-symbols/info-outline-rounded'
import IconPermMedia from '~icons/material-symbols/perm-media-outline-rounded'
import IconPsychology from '~icons/material-symbols/psychology-outline-rounded'
import IconSearch from '~icons/material-symbols/search-outline-rounded'
import IconStar from '~icons/material-symbols/star-outline-rounded'
import IconVerifiedFilled from '~icons/material-symbols/verified-rounded'
import {
  PANEL_ACTION_CLASS,
  PANEL_ACTION_PILL_CLASS,
  PANEL_DIVIDER_CLASS,
  PANEL_ICON_CLASS,
  PANEL_ROW_CLASS
} from '@main/features/conversation/sidebar/panelStyles'
import JunoAvatar from './JunoAvatar.vue'

defineProps({
  // Nothing to export, clear or delete yet.
  empty: { type: Boolean, default: false }
})
const emit = defineEmits(['open', 'export', 'clear', 'delete'])
const { t } = useI18n()
</script>
