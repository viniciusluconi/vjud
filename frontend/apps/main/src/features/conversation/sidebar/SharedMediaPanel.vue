<template>
  <!-- WhatsApp's "Media, links and docs" list: three tabs, newest first, grouped by month. -->
  <Tabs v-model="tab" class="flex min-h-0 flex-1 flex-col">
    <TabsList class="grid h-12 w-full shrink-0 grid-cols-3 rounded-none border-b border-border bg-transparent p-0">
      <TabsTrigger v-for="item in TABS" :key="item.value" :value="item.value" :class="TAB_CLASS">
        {{ t(item.label) }}
      </TabsTrigger>
    </TabsList>

    <div
      v-if="sharedMedia.failed && empty"
      class="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-sm text-muted-foreground"
    >
      <p>{{ t('conversation.sidebar.sharedMediaFailed') }}</p>
      <Button type="button" variant="outline" size="sm" @click="emit('retry')">
        {{ t('globals.terms.tryAgain') }}
      </Button>
    </div>

    <template v-else>
      <TabsContent value="media" class="mt-0 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
        <div v-if="loadingFirst" class="grid grid-cols-3 gap-1 px-4 pt-4" aria-hidden="true">
          <div v-for="n in 9" :key="n" class="aspect-square animate-pulse rounded-lg bg-foreground/[0.06]" />
        </div>
        <section v-for="group in mediaGroups" :key="group.key">
          <h3 :class="LIST_HEADING_CLASS">{{ group.label }}</h3>
          <div class="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-1 px-4">
            <SharedMediaThumb
              v-for="file in group.items"
              :key="file.attachment.uuid"
              :file="file"
              @open="openSharedFile"
            />
          </div>
        </section>
        <p v-if="!loadingFirst && mediaGroups.length === 0" :class="EMPTY_CLASS">
          {{ t('conversation.sidebar.noMedia') }}
        </p>
      </TabsContent>

      <TabsContent value="docs" class="mt-0 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
        <div v-if="loadingFirst" class="space-y-3 px-4 pt-4" aria-hidden="true">
          <div v-for="n in 3" :key="n" class="h-[60px] animate-pulse rounded-lg bg-foreground/[0.06]" />
        </div>
        <section v-for="group in docGroups" :key="group.key">
          <h3 :class="LIST_HEADING_CLASS">{{ group.label }}</h3>
          <ul class="space-y-1 px-2">
            <li
              v-for="file in group.items"
              :key="file.attachment.uuid"
              class="group/shared relative rounded-xl px-2 py-2 can-hover:hover:bg-[var(--chat-hover)]"
            >
              <div class="mb-1 flex items-center gap-2 pr-9">
                <span class="min-w-0 truncate text-[13px] font-medium leading-5 text-primary">
                  {{ senderName(file) }}
                </span>
              </div>
              <DocumentAttachment :attachment="file.attachment" class="!w-full" @open="openSharedFile(file)" />
              <p class="mt-1 text-right text-[11px] leading-4 text-muted-foreground">
                {{ shortDate(file.created_at, locale) }}
              </p>
              <GoToMessageButton @click="goToMessage(file.message_uuid)" />
            </li>
          </ul>
        </section>
        <p v-if="!loadingFirst && docGroups.length === 0" :class="EMPTY_CLASS">
          {{ t('conversation.sidebar.noDocs') }}
        </p>
      </TabsContent>

      <TabsContent value="links" class="mt-0 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
        <div v-if="loadingFirst" class="space-y-3 px-4 pt-4" aria-hidden="true">
          <div v-for="n in 3" :key="n" class="h-[72px] animate-pulse rounded-lg bg-foreground/[0.06]" />
        </div>
        <section v-for="group in linkGroups" :key="group.key">
          <h3 :class="LIST_HEADING_CLASS">{{ group.label }}</h3>
          <ul class="space-y-1 px-2">
            <li
              v-for="(link, index) in group.items"
              :key="`${link.message_uuid}-${index}`"
              class="group/shared relative rounded-xl px-2 py-2 can-hover:hover:bg-[var(--chat-hover)]"
            >
              <div class="mb-1 flex items-center gap-2 pr-9">
                <span class="min-w-0 truncate text-[13px] font-medium leading-5 text-primary">
                  {{ senderName(link) }}
                </span>
              </div>
              <!-- WhatsApp's link card: the site and address over the message's text. -->
              <a
                :href="link.url"
                target="_blank"
                rel="noopener noreferrer"
                class="flex items-center gap-3 rounded-[6px] bg-black/[0.04] p-2 outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-white/[0.06]"
              >
                <span class="flex size-12 shrink-0 items-center justify-center rounded-[4px] bg-foreground/[0.06] text-muted-foreground">
                  <IconLink class="size-5" aria-hidden="true" />
                </span>
                <span class="flex min-w-0 flex-col">
                  <span class="truncate text-sm font-medium leading-5">{{ linkHost(link.url) }}</span>
                  <span class="truncate text-[13px] leading-[18px] text-muted-foreground">{{ link.url }}</span>
                </span>
              </a>
              <!-- The message as WhatsApp formats it; the formatter escapes the text first. -->
              <p
                v-if="link.text && link.text !== link.url"
                class="shared-link-text mt-1.5 line-clamp-3 whitespace-pre-line break-words px-1 text-sm leading-5 [&_a]:text-primary [&_a]:underline-offset-2 can-hover:[&_a:hover]:underline"
                v-html="formatWhatsAppText(link.text)"
              />
              <p class="mt-1 text-right text-[11px] leading-4 text-muted-foreground">
                {{ shortDate(link.created_at, locale) }}
              </p>
              <GoToMessageButton @click="goToMessage(link.message_uuid)" />
            </li>
          </ul>
        </section>
        <p v-if="!loadingFirst && linkGroups.length === 0" :class="EMPTY_CLASS">
          {{ t('conversation.sidebar.noLinks') }}
        </p>
      </TabsContent>
    </template>
  </Tabs>
</template>

<script setup>
import { computed, h, inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconLink from '~icons/material-symbols/link-outline-rounded'
import IconReplyAll from '~icons/material-symbols/reply-all-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared-ui/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import DocumentAttachment from '@main/features/conversation/message/attachment/DocumentAttachment.vue'
import { formatWhatsAppText } from '@main/features/conversation/message/whatsappFormat.js'
import { useSharedMediaStore } from '@main/stores/sharedMedia'
import SharedMediaThumb from './SharedMediaThumb.vue'
import { groupByMonth, linkHost, shortDate } from './sharedMedia'

const emit = defineEmits(['retry'])

const TABS = [
  { value: 'media', label: 'conversation.sidebar.mediaTab' },
  { value: 'docs', label: 'conversation.sidebar.docsTab' },
  { value: 'links', label: 'conversation.sidebar.linksTab' }
]
// WhatsApp's tabs: the open one in the accent colour, underlined across its whole width.
const TAB_CLASS =
  'h-full rounded-none border-b-[3px] border-transparent text-sm font-normal text-muted-foreground focus-visible:ring-inset focus-visible:ring-offset-0 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:font-medium data-[state=active]:text-primary data-[state=active]:shadow-none'
// Month headings line up with the tiles and cards below them.
const LIST_HEADING_CLASS = 'px-4 pb-1.5 pt-4 text-sm text-muted-foreground'
const EMPTY_CLASS = 'px-6 py-12 text-center text-sm text-muted-foreground'

const { t, locale } = useI18n()
const sharedMedia = useSharedMediaStore()
const openSharedFile = inject('openSharedFile')
const goToMessage = inject('goToSharedMessage')
const senderName = inject('sharedSenderName')

const tab = ref('media')

const empty = computed(() => sharedMedia.files.length === 0 && sharedMedia.links.length === 0)
const loadingFirst = computed(() => sharedMedia.loading && empty.value)

const labels = computed(() => ({
  locale: locale.value,
  thisMonth: t('conversation.sidebar.thisMonth'),
  lastMonth: t('conversation.sidebar.lastMonth')
}))
const mediaGroups = computed(() => groupByMonth(sharedMedia.media, labels.value))
const docGroups = computed(() => groupByMonth(sharedMedia.docs, labels.value))
const linkGroups = computed(() => groupByMonth(sharedMedia.links, labels.value))

// "Go to message", shown over an item while the pointer or the focus is on it.
const GoToMessageButton = (props, { attrs }) =>
  h(Tooltip, null, {
    default: () => [
      h(TooltipTrigger, { asChild: true }, () =>
        h(
          'button',
          {
            ...attrs,
            type: 'button',
            class:
              'absolute right-2 top-1.5 flex size-8 items-center justify-center rounded-full text-muted-foreground opacity-0 transition-opacity hover:bg-foreground/[0.08] hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover/shared:opacity-100 group-focus-within/shared:opacity-100 [@media(hover:none)]:opacity-100',
            'aria-label': t('conversation.document.goToMessage')
          },
          [h(IconReplyAll, { class: 'size-[18px]', 'aria-hidden': 'true' })]
        )
      ),
      h(TooltipContent, null, () => t('conversation.document.goToMessage'))
    ]
  })
</script>
