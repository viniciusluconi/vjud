<template>
  <router-link
    :to="target"
    class="flex gap-[15px] rounded-lg px-[13px] py-3 outline-none transition-colors can-hover:hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
  >
    <Avatar class="size-12 shrink-0">
      <AvatarImage :src="item.contact.avatar_url || ''" class="object-cover" />
      <AvatarFallback :name="`${item.contact.first_name || ''} ${item.contact.last_name || ''}`" />
    </Avatar>

    <div class="min-w-0 flex-1">
      <div class="flex items-baseline justify-between gap-4">
        <div class="flex min-w-0 items-baseline gap-2">
          <span class="truncate text-base leading-[21px] text-foreground">
            <HighlightedText :text="contactName" :term="term" />
          </span>
          <span v-if="item.contact.email" class="hidden truncate text-sm text-muted-foreground sm:inline">
            <HighlightedText :text="item.contact.email" :term="term" />
          </span>
        </div>
        <time
          :datetime="timestamp"
          :title="formatFullTimestamp(new Date(timestamp))"
          class="text-xs text-muted-foreground whitespace-nowrap tabular-nums shrink-0"
        >
          {{ getRelativeTime(timestamp) }}
        </time>
      </div>

      <p v-if="subject" class="mt-0.5 truncate text-sm leading-5 text-foreground">
        <HighlightedText :text="subject" :term="term" />
      </p>

      <p
        v-if="snippet"
        class="mt-0.5 break-words text-sm leading-5 text-muted-foreground"
        :class="isConversation ? 'truncate' : 'line-clamp-2'"
      >
        <template v-if="!isConversation">
          <span class="text-foreground">{{ senderName }}</span>
          <span>: </span>
        </template>
        <HighlightedText :text="snippet" :term="term" />
      </p>

      <div
        class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground"
      >
        <span v-if="item.priority" class="inline-flex items-center gap-1">
          <PriorityMarker :priority="item.priority" />
          {{ priorityLabel(item.priority) }}
        </span>
        <span class="tabular-nums">#{{ referenceNumber }}</span>
        <span v-if="item.inbox_name" class="inline-flex items-center gap-1.5 min-w-0">
          <component
            :is="channelIcon"
            :class="METADATA_ICON_CLASS"
            aria-hidden="true"
          />
          <span class="truncate">{{ item.inbox_name }}</span>
        </span>
        <span class="inline-flex items-center gap-1.5 min-w-0">
          <IconPerson :class="METADATA_ICON_CLASS" aria-hidden="true" />
          <span class="truncate">{{ assigneeName || t('globals.terms.unassigned') }}</span>
        </span>
        <span v-if="item.team_name" class="inline-flex items-center gap-1.5 min-w-0">
          <IconGroup :class="METADATA_ICON_CLASS" aria-hidden="true" />
          <span class="truncate">{{ item.team_name }}</span>
        </span>
        <span v-if="item.tags?.length" class="inline-flex items-center gap-1.5 flex-wrap">
          <span
            v-for="tag in item.tags"
            :key="tag"
            class="inline-flex items-center gap-1 rounded-full bg-[var(--chat-hover-strong)] px-2 py-0.5"
          >
            <TagIcon v-bind="tagStore.lookOfName(tag)" class="size-3.5 shrink-0" />
            {{ tag }}
          </span>
        </span>
      </div>
    </div>
  </router-link>
</template>

<script setup>
import { computed } from 'vue'
import { priorityLabel } from '@main/utils/conversation-labels'
import IconGroup from '~icons/material-symbols/group-outline-rounded'
import IconPerson from '~icons/material-symbols/person-outline-rounded'
import { useI18n } from 'vue-i18n'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { formatFullTimestamp, getRelativeTime } from '@shared-ui/utils/datetime.js'
import PriorityMarker from '@main/features/conversation/PriorityMarker.vue'
import { plainWhatsAppText } from '@main/features/conversation/message/whatsappFormat'
import { CHANNEL_ICONS } from '@main/constants/channelIcons.js'
import TagIcon from '@main/components/tag/TagIcon.vue'
import { useTagStore } from '@main/stores/tag'
import HighlightedText from './HighlightedText.vue'

const METADATA_ICON_CLASS = 'size-4 shrink-0'

const props = defineProps({
  item: { type: Object, required: true },
  type: { type: String, required: true },
  term: { type: String, default: '' }
})

const { t } = useI18n()
const tagStore = useTagStore()

const fullName = (person) => [person?.first_name, person?.last_name].filter(Boolean).join(' ')

const isConversation = computed(() => props.type === 'conversations')
const conversationUUID = computed(() =>
  isConversation.value ? props.item.uuid : props.item.conversation_uuid
)
// A message opens where it is in the conversation.
const target = computed(() => ({
  name: 'inbox-conversation',
  params: { type: 'all', uuid: conversationUUID.value },
  query: isConversation.value ? {} : { scrollTo: props.item.uuid }
}))
const referenceNumber = computed(() =>
  isConversation.value ? props.item.reference_number : props.item.conversation_reference_number
)
const subject = computed(
  () => (isConversation.value ? props.item.subject : props.item.conversation_subject) || ''
)
const snippet = computed(() => {
  const text = (isConversation.value ? props.item.last_message : props.item.snippet) || ''
  return props.item.inbox_channel === 'whatsapp' ? plainWhatsAppText(text) : text
})
const timestamp = computed(() =>
  isConversation.value ? props.item.last_message_at || props.item.created_at : props.item.created_at
)
const channelIcon = computed(() => CHANNEL_ICONS[props.item.inbox_channel] || CHANNEL_ICONS.email)
const contactName = computed(() => fullName(props.item.contact))
const senderName = computed(() => fullName(props.item.sender) || contactName.value)
const assigneeName = computed(() => fullName(props.item.assignee))
</script>
