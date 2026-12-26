<template>
  <div class="mt-2 border-t border-foreground/10 pt-2 text-xs">
    <div v-if="suggestion.status === 'pending'" class="flex flex-wrap gap-2">
      <Button size="sm" class="h-7 px-3 text-xs font-semibold" :disabled="!!busy" @click="decide(true)">
        <Spinner v-if="busy === 'accept'" size="sm" class="mr-1" />
        {{ t('conversation.aiSuggestion.accept') }}
      </Button>
      <Button
        size="sm"
        variant="outline"
        class="h-7 px-3 text-xs font-semibold"
        :disabled="!!busy"
        @click="decide(false)"
      >
        <Spinner v-if="busy === 'reject'" size="sm" class="mr-1" />
        {{ t('conversation.aiSuggestion.reject') }}
      </Button>
    </div>
    <template v-else>
      <p class="flex items-center gap-1 font-medium" :class="accepted ? 'text-primary' : 'text-muted-foreground'">
        <component :is="accepted ? IconCheckCircle : IconCancel" class="size-3.5 shrink-0" aria-hidden="true" />
        {{ decisionText }}
      </p>
      <p v-if="resultText" class="mt-0.5 text-muted-foreground">{{ resultText }}</p>
    </template>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCancel from '~icons/material-symbols/cancel-outline-rounded'
import IconCheckCircle from '~icons/material-symbols/check-circle-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Spinner } from '@shared-ui/components/ui/spinner'
import { useConversationStore } from '@main/stores/conversation'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import api from '@main/api'
import { suggestionResultKey } from './aiSuggestion.js'

const props = defineProps({
  message: { type: Object, required: true },
  conversationUuid: { type: String, required: true }
})

const { t, locale } = useI18n()
const convStore = useConversationStore()
const emitter = useEmitter()
const busy = ref('')

const suggestion = computed(() => props.message.meta?.ai_suggestion || {})
const accepted = computed(() => suggestion.value.status === 'accepted')

const decidedTime = computed(() => {
  const at = suggestion.value.decided_at
  if (!at) return ''
  return new Date(at).toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })
})

const decisionText = computed(() =>
  t(accepted.value ? 'conversation.aiSuggestion.accepted' : 'conversation.aiSuggestion.rejected', {
    name: suggestion.value.decided_by || '—',
    time: decidedTime.value
  })
)

const resultText = computed(() => {
  const key = suggestionResultKey(suggestion.value)
  return key ? t(key) : ''
})

async function decide (accept) {
  if (busy.value) return
  busy.value = accept ? 'accept' : 'reject'
  try {
    const resp = await api.decideAISuggestion(props.conversationUuid, props.message.uuid, accept)
    const meta = resp.data?.data?.meta
    if (meta) {
      convStore.mergeMessageUpdate({ conversation_uuid: props.conversationUuid, uuid: props.message.uuid, meta })
    }
  } catch (err) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description: handleHTTPError(err).message })
  } finally {
    busy.value = ''
  }
}
</script>
