<template>
  <AIThreadQuote :quote="shown" :compact="compact" :interactive="interactive" @open="(uuid) => emit('open', uuid)" />
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AIThreadQuote from '@main/features/aiThread/AIThreadQuote.vue'
import { useUserStore } from '@main/stores/user'
import { plainAnswer } from './junoMessages'

const props = defineProps({
  // { uuid, role: 'user' | 'assistant', text }
  quote: { type: Object, required: true },
  compact: { type: Boolean, default: false },
  interactive: { type: Boolean, default: true }
})
const emit = defineEmits(['open'])

const { t } = useI18n()
const userStore = useUserStore()

const shown = computed(() => {
  const mine = props.quote.role === 'user'
  return {
    uuid: props.quote.uuid,
    from: mine ? 'agent' : 'ai',
    user_id: mine ? userStore.userID : 0,
    author: t('juno.name'),
    text: (mine ? props.quote.text : plainAnswer(props.quote.text)) || t('conversation.attach.document')
  }
})
</script>
