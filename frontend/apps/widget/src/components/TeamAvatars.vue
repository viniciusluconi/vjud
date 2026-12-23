<template>
  <div v-if="members.length" class="flex items-center -space-x-0.5" :aria-label="label">
    <Avatar
      v-for="member in members"
      :key="member.id"
      class="size-10 ring-2 ring-transparent"
      :title="member.first_name"
    >
      <AvatarImage :src="member.avatar_url" :alt="member.first_name" />
      <AvatarFallback :text="member.avatar_text">{{ member.first_name?.charAt(0)?.toUpperCase() }}</AvatarFallback>
    </Avatar>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { useWidgetStore } from '@widget/store/widget.js'

const widgetStore = useWidgetStore()
const { t } = useI18n()

// Up to three teammates, sent by the server only when "show team avatars" is on.
const members = computed(() =>
  widgetStore.config?.messenger?.show_team_avatars ? (widgetStore.config.team_members || []).slice(0, 3) : []
)
const label = computed(() => members.value.map((member) => member.first_name).join(', ') || t('globals.terms.team', 1))
</script>
