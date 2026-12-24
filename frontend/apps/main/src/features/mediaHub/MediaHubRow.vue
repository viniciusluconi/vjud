<template>
  <!-- A document or link of "Media": what it is, the message it came with and who sent it. -->
  <li
    class="relative flex h-[72px] items-center gap-3 border-b border-border px-5 py-3 transition-colors can-hover:hover:bg-[var(--chat-hover)]"
    :class="{ 'bg-[var(--chat-selected)]': selected }"
  >
    <span
      v-if="selecting"
      class="flex size-[18px] shrink-0 items-center justify-center rounded-[4px] border-2"
      :class="selected ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/60'"
      aria-hidden="true"
    >
      <IconCheck v-if="selected" class="size-3.5" />
    </span>
    <div :class="[COLUMNS_CLASS, 'min-w-0 flex-1 items-center']">
      <div class="flex min-w-0 items-center gap-2">
        <span
          class="flex size-12 shrink-0 items-center justify-center rounded-[4px] border border-black/10 dark:border-white/10"
          :class="item.url ? 'bg-foreground/[0.05] text-muted-foreground' : tileColor(item.attachment)"
          aria-hidden="true"
        >
          <IconLink v-if="item.url" class="size-5" />
          <DocumentIcon v-else :file="item.attachment" class="h-6 w-[21px]" />
        </span>
        <span class="flex min-w-0 flex-col gap-0.5">
          <!-- The whole row opens it, except where it has buttons of its own. -->
          <component
            :is="item.url && !selecting ? 'a' : 'button'"
            v-bind="mainAttrs"
            class="max-w-full truncate text-left text-sm leading-5 outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
            :class="item.url ? 'font-bold' : 'font-semibold'"
            @click="onMain"
          >
            {{ title }}
          </component>
          <span class="truncate text-xs text-muted-foreground">
            {{ subtitle }}<span class="md:hidden"> • {{ senderName }} • {{ sentLabel }}</span>
          </span>
        </span>
      </div>
      <p
        class="line-clamp-2 break-words text-xs max-md:hidden"
        :class="caption ? 'text-muted-foreground' : 'text-muted-foreground/60'"
        :title="caption || undefined"
      >
        {{ caption ? `“${caption}”` : t('mediaHub.noCaption') }}
      </p>
      <div class="flex min-w-0 items-center gap-2 max-md:hidden">
        <Avatar class="size-7 shrink-0">
          <AvatarImage :src="item.sender_avatar_url || ''" alt="" class="object-cover" />
          <AvatarFallback :name="item.sender_name" />
        </Avatar>
        <span class="flex min-w-0 flex-col">
          <span class="truncate text-sm leading-5">{{ senderName }}</span>
          <span class="truncate text-xs text-muted-foreground">{{ sentLabel }}</span>
        </span>
      </div>
    </div>
    <div v-if="!selecting" class="relative flex shrink-0 items-center gap-1">
      <slot />
    </div>
  </li>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCheck from '~icons/material-symbols/check-outline'
import IconLink from '~icons/material-symbols/link-outline'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import DocumentIcon from '@main/features/conversation/message/attachment/DocumentIcon.vue'
import { documentLabel, documentViewerKind } from '@main/features/conversation/message/attachment/documentKinds'
import { formatFileSize } from '@main/features/conversation/message/attachment/attachmentKinds'
import { linkHost } from '@main/features/conversation/sidebar/sharedMedia'
import { COLUMNS_CLASS } from './columns'
import { linkTitle, tileColor } from './hubItems'

const props = defineProps({
  item: { type: Object, required: true },
  senderName: { type: String, default: '' },
  sentLabel: { type: String, default: '' },
  selecting: { type: Boolean, default: false },
  selected: { type: Boolean, default: false }
})
const emit = defineEmits(['open', 'toggle'])
const { t, locale } = useI18n()

const title = computed(() => (props.item.url ? linkTitle(props.item.url) : props.item.attachment.name))
const subtitle = computed(() =>
  props.item.url
    ? linkHost(props.item.url)
    : [formatFileSize(props.item.attachment.size, locale.value), documentLabel(props.item.attachment)]
        .filter(Boolean)
        .join(' • ')
)
// A link's message often is only the link.
const caption = computed(() => {
  const text = (props.item.text || '').trim()
  return text === props.item.url ? '' : text
})

const mainAttrs = computed(() => {
  if (props.selecting) return { type: 'button', role: 'checkbox', 'aria-checked': props.selected }
  if (props.item.url) return { href: props.item.url, target: '_blank', rel: 'noopener noreferrer' }
  const name = props.item.attachment.name
  return {
    type: 'button',
    title: t(documentViewerKind(props.item.attachment) ? 'conversation.document.show' : 'conversation.document.download', { name })
  }
})

const onMain = () => {
  if (props.selecting) emit('toggle')
  else if (!props.item.url) emit('open')
}
</script>
