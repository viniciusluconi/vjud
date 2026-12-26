<template>
  <!-- What the server found, laid out as WhatsApp's results: a conversation with its picture and its name marked, or a
       message without the picture and with the text marked. -->
  <router-link
    :to="target"
    :aria-current="isCurrent ? 'page' : undefined"
    class="relative flex h-[72px] items-center gap-[15px] rounded-lg pr-[15px] transition-colors duration-150 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    :class="[
      isMessage ? 'pl-[15px]' : 'pl-[13px]',
      isCurrent ? 'bg-[var(--chat-selected)]' : 'can-hover:hover:bg-[var(--chat-hover)]'
    ]"
    @click="goAgain"
  >
    <Avatar v-if="!isMessage" class="size-12 shrink-0 rounded-full">
      <AvatarImage :src="item.contact.avatar_url || ''" class="object-cover" />
      <AvatarFallback :name="name" />
    </Avatar>
    <div class="min-w-0 flex-1">
      <div class="flex items-baseline justify-between gap-2">
        <h3 class="min-w-0 truncate text-base font-normal leading-[21px] text-foreground" :title="name">
          <HighlightedText :text="name" :term="isMessage ? '' : term" />
        </h3>
        <span class="shrink-0 whitespace-nowrap text-xs leading-4 tabular-nums text-muted-foreground">
          {{ listTime(at, { now, locale, t }) }}
        </span>
      </div>
      <div class="mt-0.5 flex h-5 items-center text-sm leading-5 text-muted-foreground">
        <MessageSigns :signs="line.signs" />
        <HighlightedText
          class="truncate"
          :text="isMessage ? matchPreview(line.text, term) : line.text"
          :term="isMessage ? term : ''"
        />
      </div>
    </div>
  </router-link>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { useMessageNavigation } from '@main/composables/useMessageNavigation'
import { listTime } from '@main/features/aiThread/aiThread.js'
import { plainWhatsAppText } from '@main/features/conversation/message/whatsappFormat'
import HighlightedText from '@main/features/search/HighlightedText.vue'
import { matchPreview } from '@main/features/search/highlight'
import MessageSigns from './MessageSigns.vue'
import { foundLine } from './lastLine'

const props = defineProps({
  // A result of the conversation search, or of the message search.
  item: { type: Object, required: true },
  isMessage: { type: Boolean, default: false },
  // The term that found it.
  term: { type: String, default: '' },
  now: { type: Date, required: true }
})

const { t, locale } = useI18n()
const route = useRoute()
const { goToMessage } = useMessageNavigation()

const name = computed(() => [props.item.contact.first_name, props.item.contact.last_name].filter(Boolean).join(' '))
const at = computed(() => (props.isMessage ? props.item.created_at : props.item.last_message_at))
const line = computed(() =>
  props.isMessage ? foundLine(props.item, t) : { signs: [], text: plainWhatsAppText(props.item.last_message) }
)

const uuid = computed(() => (props.isMessage ? props.item.conversation_uuid : props.item.uuid))
const isCurrent = computed(
  () => route.params.uuid === uuid.value && (!props.isMessage || route.query.scrollTo === props.item.uuid)
)
const target = computed(() => ({
  name: 'inbox-conversation',
  params: { type: 'all', uuid: uuid.value },
  query: props.isMessage ? { scrollTo: props.item.uuid } : {}
}))
// The link goes nowhere when the message is already open: show it again.
const goAgain = () => {
  if (props.isMessage && isCurrent.value) goToMessage(uuid.value, props.item.uuid)
}
</script>
