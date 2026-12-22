<template>
  <div class="flex min-w-0 items-center gap-1.5">
    <Button
      v-if="lock"
      variant="ghost"
      size="icon-xs"
      class="shrink-0 text-muted-foreground"
      :title="t(lock.label)"
      :aria-label="`${t(lock.label)} · ${item.numero}`"
      @click="$emit('run', lock)"
    >
      <component :is="ACTION_ICONS[lock.action]" aria-hidden="true" />
    </Button>
    <template v-if="item.bloqueado_por">
      <Avatar class="size-6 shrink-0">
        <AvatarImage :src="avatarUrl" />
        <AvatarFallback :name="item.bloqueado_nome || ''" />
      </Avatar>
      <span class="min-w-0 truncate" :title="item.bloqueado_nome || ''">
        {{ mine ? t('globals.terms.you') : item.bloqueado_nome || t('viajud.owner.other') }}
      </span>
    </template>
    <span v-else class="text-muted-foreground">{{ free || '—' }}</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { Button } from '@shared-ui/components/ui/button'
import { useUsersStore } from '@main/stores/users'
import { useViajudStore } from '@main/stores/viajud'
import { ACTION_ICONS } from './actionIcons'

const props = defineProps({
  item: { type: Object, required: true },
  lock: { type: Object, default: null },
  // What to say of a case nobody holds.
  free: { type: String, default: '' }
})
defineEmits(['run'])

const { t } = useI18n()
const store = useViajudStore()
const usersStore = useUsersStore()
const mine = computed(() => props.item.bloqueado_por === store.agent.userId)
const avatarUrl = computed(
  () => usersStore.users.find((user) => user.id === props.item.bloqueado_por)?.avatar_url || ''
)
</script>
