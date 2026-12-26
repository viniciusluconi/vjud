<template>
  <!-- WhatsApp's quote: a bar in the author's colour, the author, then up to three lines. -->
  <component
    :is="interactive ? 'button' : 'div'"
    :type="interactive ? 'button' : undefined"
    class="chat-quote flex min-w-0 overflow-hidden rounded-[7.5px] text-left"
    :class="{ 'cursor-pointer transition-[filter] hover:brightness-[0.97] dark:hover:brightness-110': interactive }"
    :aria-label="interactive ? `${name}: ${quote.text}` : undefined"
    @click="interactive && emit('open', quote.uuid)"
  >
    <span class="w-1 shrink-0" :style="{ backgroundColor: color }" aria-hidden="true" />
    <span class="flex min-w-0 flex-1 flex-col justify-center pb-2 pl-2 pr-3 pt-1" :class="{ 'min-h-[52px]': compact }">
      <span
        class="truncate text-[12.8px] font-medium leading-[22px]"
        :style="{ color }"
      >
        {{ name }}
      </span>
      <span
        class="min-w-0 whitespace-pre-line break-words text-[13.2px] leading-5 text-muted-foreground [overflow-wrap:anywhere]"
        :class="compact ? 'line-clamp-2' : 'line-clamp-3'"
      >
        {{ quote.text }}
      </span>
    </span>
  </component>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { personColor } from '@shared-ui/utils/avatar'
import { useUserStore } from '@main/stores/user'

const props = defineProps({
  // { uuid, from: 'ai' | 'agent', author, user_id, text }
  quote: { type: Object, required: true },
  interactive: { type: Boolean, default: true },
  // Above the composer: two lines, as in WhatsApp.
  compact: { type: Boolean, default: false }
})
const emit = defineEmits(['open'])

const { t } = useI18n()
const userStore = useUserStore()

const fromTeam = computed(() => props.quote.from === 'agent')
const mine = computed(
  () => fromTeam.value && Number(props.quote.user_id) > 0 && Number(props.quote.user_id) === Number(userStore.userID)
)
const name = computed(() => (mine.value ? t('globals.terms.you') : props.quote.author || ''))
const color = computed(() => personColor(name.value, mine.value))
</script>
