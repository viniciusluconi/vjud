<template>
  <!-- WhatsApp Web's media viewer: the whole window, a header naming the sender and the date with
       the message's actions on the right, the photo or video in the middle between round arrows,
       its caption under it, and every photo and video of the conversation in a strip at the bottom. -->
  <!-- Teleported when it opens, so it covers the "Media" dialog it may have been opened from. -->
  <Teleport v-if="entry" to="body">
    <div
      ref="rootEl"
      class="fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      tabindex="-1"
    >
      <header class="flex h-[61px] shrink-0 items-center gap-[15px] pl-3 pr-2 sm:pl-7 sm:pr-5">
        <Avatar class="size-10 shrink-0 rounded-full">
          <AvatarImage :src="entry.avatarUrl || ''" class="object-cover" />
          <AvatarFallback :name="entry.avatarName" />
        </Avatar>
        <div class="min-w-0 flex-1">
          <p class="truncate text-base leading-[21px]">{{ title }}</p>
          <p v-if="sentAt" class="truncate text-[13px] leading-5 text-muted-foreground">{{ sentAt }}</p>
        </div>
        <div class="flex shrink-0 items-center gap-1 sm:gap-2">
          <!-- On phones the name keeps the room; pinching zooms there. -->
          <Tooltip v-if="entry.message?.uuid && entryConversation">
            <TooltipTrigger as-child>
              <button
                type="button"
                :class="[HEADER_BUTTON_CLASS, 'max-sm:hidden']"
                :aria-label="t('conversation.document.goToMessage')"
                @click="goToMessage"
              >
                <IconReplyAll aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{{ t('conversation.document.goToMessage') }}</TooltipContent>
          </Tooltip>
          <Tooltip v-if="!entry.video">
            <TooltipTrigger as-child>
              <button
                type="button"
                :class="[HEADER_BUTTON_CLASS, 'max-sm:hidden']"
                :aria-label="zoomLabel"
                :aria-pressed="zoomed"
                :disabled="failed"
                @click="toggleZoom()"
              >
                <IconZoomOut v-if="zoomed" aria-hidden="true" />
                <IconZoomIn v-else aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{{ zoomLabel }}</TooltipContent>
          </Tooltip>
          <Tooltip v-if="capabilities.reply">
            <TooltipTrigger as-child>
              <button
                type="button"
                :class="HEADER_BUTTON_CLASS"
                :aria-label="t('conversation.message.reply')"
                @click="reply"
              >
                <IconReply aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{{ t('conversation.message.reply') }}</TooltipContent>
          </Tooltip>
          <Popover v-if="capabilities.react" v-model:open="reactOpen">
            <Tooltip>
              <TooltipTrigger as-child>
                <PopoverTrigger as-child>
                  <button
                    type="button"
                    :class="HEADER_BUTTON_CLASS"
                    :aria-label="t('conversation.message.react')"
                  >
                    <IconMood aria-hidden="true" />
                  </button>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent>{{ t('conversation.message.react') }}</TooltipContent>
            </Tooltip>
            <PopoverContent
              align="end"
              :side-offset="8"
              class="w-auto overflow-visible rounded-none border-0 bg-transparent p-0 shadow-none"
              @close-auto-focus="reactPicker = false"
            >
              <ReactionEmojiPicker v-if="reactPicker" @select="react" />
              <MessageReactionBar
                v-else
                :current="currentReaction"
                @select="react"
                @more="reactPicker = true"
              />
            </PopoverContent>
          </Popover>
          <Tooltip v-if="capabilities.forward">
            <TooltipTrigger as-child>
              <button
                type="button"
                :class="HEADER_BUTTON_CLASS"
                :aria-label="t('conversation.message.forward')"
                @click="forward"
              >
                <IconForward aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{{ t('conversation.message.forward') }}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger as-child>
              <a
                :href="downloadHref"
                :download="entry.attachment.name || ''"
                :class="HEADER_BUTTON_CLASS"
                :aria-label="t('conversation.document.downloadAction')"
              >
                <IconDownload aria-hidden="true" />
              </a>
            </TooltipTrigger>
            <TooltipContent>{{ t('conversation.document.downloadAction') }}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger as-child>
              <button
                type="button"
                :class="HEADER_BUTTON_CLASS"
                :aria-label="t('globals.messages.close')"
                @click="close"
              >
                <IconClose aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{{ t('globals.messages.close') }}</TooltipContent>
          </Tooltip>
        </div>
      </header>

      <div class="relative flex min-h-0 flex-1 flex-col" v-on="besidePhoto">
        <!-- Zoomed in, the photo follows the pointer as WhatsApp's does; on touch it scrolls. -->
        <div
          ref="stageEl"
          class="flex min-h-0 flex-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          :class="zoomed ? 'overflow-auto' : 'overflow-hidden px-3 py-4 sm:px-[88px] sm:py-6'"
          @mousemove="pan"
        >
          <div
            v-if="failed"
            class="m-auto flex flex-col items-center gap-3 text-center text-sm text-muted-foreground"
          >
            <IconHideImage class="size-12" aria-hidden="true" />
            <span>{{ t('conversation.document.previewUnavailable') }}</span>
          </div>
          <video
            v-else-if="entry.video"
            :key="entry.key"
            :src="entry.attachment.url"
            class="m-auto max-h-full max-w-full bg-black"
            controls
            autoplay
            playsinline
            @error="failed = true"
          />
          <img
            v-else
            :key="entry.key"
            ref="imageEl"
            :src="entry.attachment.url"
            :alt="entry.attachment.name || ''"
            class="m-auto select-none object-contain"
            :class="zoomed ? 'max-w-none cursor-zoom-out' : 'max-h-full max-w-full cursor-zoom-in'"
            :style="zoomed ? { width: `${zoomWidth}px` } : undefined"
            draggable="false"
            @click="toggleZoom($event)"
            @error="failed = true"
          />
        </div>

        <p
          v-if="caption && !zoomed"
          class="mx-auto mb-3 line-clamp-3 max-w-[min(640px,calc(100%-24px))] shrink-0 whitespace-pre-line break-words text-center text-sm leading-5"
          v-html="formatWhatsAppText(caption)"
        />

        <!-- At the ends an arrow is unseen but keeps its place, so one press too many does not land
             beside the photo and close the viewer. -->
        <button
          v-if="items.length > 1"
          type="button"
          :class="[ARROW_CLASS, 'left-3 sm:left-6']"
          :disabled="index === 0"
          :aria-label="t('conversation.mediaViewer.previous')"
          @click="viewer.show(index - 1)"
        >
          <IconChevronLeft class="size-6" aria-hidden="true" />
        </button>
        <button
          v-if="items.length > 1"
          type="button"
          :class="[ARROW_CLASS, 'right-3 sm:right-6']"
          :disabled="index === items.length - 1"
          :aria-label="t('conversation.mediaViewer.next')"
          @click="viewer.show(index + 1)"
        >
          <IconChevronRight class="size-6" aria-hidden="true" />
        </button>
      </div>

      <!-- The conversation's photos and videos, oldest first, the one on screen framed. -->
      <!-- No scrollbar: round arrows at the ends slide the strip while there is more to see that way. -->
      <nav
        class="flex h-[88px] shrink-0 items-center gap-1 border-t border-border px-2"
        :aria-label="t('conversation.mediaViewer.allMedia')"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          class="shrink-0 text-muted-foreground"
          :class="{ invisible: !canSlideBack }"
          :aria-label="t('conversation.mediaViewer.slideBack')"
          :tabindex="canSlideBack ? undefined : -1"
          @click="slideStrip(-1)"
        >
          <IconChevronLeft aria-hidden="true" />
        </Button>
        <ol
          ref="stripEl"
          class="mx-auto flex min-w-0 max-w-full items-center gap-2 overflow-x-auto scroll-smooth px-2 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          @scroll.passive="updateStripEnds"
        >
          <li
            v-for="(item, position) in items"
            :key="item.key"
            :data-position="position"
            class="size-[60px] shrink-0 rounded-lg transition-transform duration-150"
            :class="position === index ? 'scale-90 ring-[3px] ring-primary' : ''"
            :aria-current="position === index ? 'true' : undefined"
          >
            <SharedMediaThumb :file="item" @open="viewer.show(position)" />
          </li>
        </ol>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          class="shrink-0 text-muted-foreground"
          :class="{ invisible: !canSlideForward }"
          :aria-label="t('conversation.mediaViewer.slideForward')"
          :tabindex="canSlideForward ? undefined : -1"
          @click="slideStrip(1)"
        >
          <IconChevronRight aria-hidden="true" />
        </Button>
      </nav>
    </div>
  </Teleport>
</template>

<script setup>
// Viewer actions are the shared 40px icon button with its 24px icon.
const HEADER_BUTTON_CLASS = cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'text-muted-foreground')
// WhatsApp's round arrows at the sides of the photo.
const ARROW_CLASS =
  'absolute top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-popover text-muted-foreground shadow-float outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-0'

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import IconMood from '~icons/material-symbols/mood-outline-rounded'
import IconChevronLeft from '~icons/material-symbols/chevron-left-outline-rounded'
import IconChevronRight from '~icons/material-symbols/chevron-right-outline-rounded'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconForward from '~icons/material-symbols/forward-outline-rounded'
import IconHideImage from '~icons/material-symbols/hide-image-outline-rounded'
import IconReply from '~icons/material-symbols/reply-outline-rounded'
import IconReplyAll from '~icons/material-symbols/reply-all-outline-rounded'
import IconZoomIn from '~icons/material-symbols/zoom-in-outline-rounded'
import IconZoomOut from '~icons/material-symbols/zoom-out-outline-rounded'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { Button, buttonVariants } from '@shared-ui/components/ui/button'
import { useResizeObserver } from '@vueuse/core'
import { cn } from '@shared-ui/lib/utils'
import { Popover, PopoverContent, PopoverTrigger } from '@shared-ui/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { downloadUrl } from '@shared-ui/utils/file'
import { useMessageNavigation } from '@main/composables/useMessageNavigation'
import { useConversationStore } from '@main/stores/conversation'
import { useMediaViewerStore } from '@main/stores/mediaViewer'
import { useMessageActionsStore } from '@main/stores/messageActions'
import { clickBeside } from '@main/features/conversation/document/clickBeside'
import MessageReactionBar from '@main/features/conversation/message/MessageReactionBar.vue'
import ReactionEmojiPicker from '@main/features/conversation/message/ReactionEmojiPicker.vue'
import SharedMediaThumb from '@main/features/conversation/sidebar/SharedMediaThumb.vue'
import { formatWhatsAppText } from '@main/features/conversation/message/whatsappFormat.js'
import {
  agentReaction,
  messageCapabilities,
  messagePlainText
} from '@main/features/conversation/message/messageActions.js'

const { t, locale } = useI18n()
const navigation = useMessageNavigation()
const conversationStore = useConversationStore()
const messageActions = useMessageActionsStore()
const viewer = useMediaViewerStore()
const { items, index, conversationUUID } = storeToRefs(viewer)

const rootEl = ref(null)
const stageEl = ref(null)
const imageEl = ref(null)
const stripEl = ref(null)
const reactOpen = ref(false)
const reactPicker = ref(false)
const failed = ref(false)
const zoomed = ref(false)
const zoomWidth = ref(0)

const entry = computed(() => items.value[index.value] || null)
const message = computed(() => entry.value?.message || null)
const title = computed(() => entry.value?.senderName || entry.value?.attachment?.name || '')
const downloadHref = computed(() => downloadUrl(entry.value?.attachment?.url || ''))
const caption = computed(() => (message.value ? messagePlainText(message.value).trim() : ''))
const zoomLabel = computed(() =>
  zoomed.value ? t('conversation.document.zoomOut') : t('conversation.document.zoomIn')
)

// "hoje às 14:50", "ontem às 09:12" or "02/12/2026 às 14:50", as WhatsApp dates the photo.
const sentAt = computed(() => {
  const date = new Date(entry.value?.createdAt)
  if (Number.isNaN(date.getTime())) return ''
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000)
  let day = date.toLocaleDateString(locale.value, { day: '2-digit', month: '2-digit', year: 'numeric' })
  if (days <= 0) day = t('globals.terms.today').toLowerCase()
  else if (days === 1) day = t('globals.terms.yesterday').toLowerCase()
  return t('conversation.document.sentAt', {
    date: day,
    time: date.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })
  })
})

// The media of several conversations says which one each is in, and what its message takes.
const entryConversation = computed(() => entry.value?.conversationUUID || conversationUUID.value)
const capabilities = computed(() => {
  if (entry.value?.capabilities) return entry.value.capabilities
  return message.value && entryConversation.value && entryConversation.value === conversationStore.current?.uuid
    ? messageCapabilities(message.value, conversationStore.current)
    : { reply: false, react: false, forward: false }
})
const currentReaction = computed(() => agentReaction(message.value?.meta?.reactions))

// Clicking the photo zooms in where it was clicked: to its own size, or twice what fits on screen
// when it is small.
const toggleZoom = async (event) => {
  if (failed.value || entry.value?.video) return
  if (zoomed.value) {
    zoomed.value = false
    return
  }
  const img = imageEl.value
  if (!img) return
  const shown = img.clientWidth || img.naturalWidth
  zoomWidth.value = Math.round(Math.max(img.naturalWidth, shown * 2))
  const rect = img.getBoundingClientRect()
  const x = event ? (event.clientX - rect.left) / rect.width : 0.5
  const y = event ? (event.clientY - rect.top) / rect.height : 0.5
  zoomed.value = true
  await nextTick()
  scrollTo(x, y)
}

const scrollTo = (x, y) => {
  const stage = stageEl.value
  if (!stage) return
  stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) * Math.min(Math.max(x, 0), 1)
  stage.scrollTop = (stage.scrollHeight - stage.clientHeight) * Math.min(Math.max(y, 0), 1)
}

const pan = (event) => {
  if (!zoomed.value || !stageEl.value) return
  const rect = stageEl.value.getBoundingClientRect()
  scrollTo((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)
}

let returnFocus = null

const close = () => {
  reactOpen.value = false
  viewer.close()
}

// A click beside the photo closes the viewer. With the reactions open it only closes them, as Escape does.
const besidePhoto = clickBeside(
  close,
  ({ target, currentTarget }) => !reactOpen.value && [currentTarget, stageEl.value].includes(target)
)

const goToMessage = () => {
  const conversation = entryConversation.value
  const uuid = message.value?.uuid
  close()
  navigation.goToMessage(conversation, uuid)
}

const reply = () => {
  const conversation = entryConversation.value
  const quoted = message.value
  close()
  navigation.replyTo(conversation, quoted)
}

const react = (emoji) => {
  reactOpen.value = false
  if (!capabilities.value.react || !message.value) return
  messageActions.react(entryConversation.value, message.value, emoji)
}

// The forward dialog opens over the thread, so the viewer closes first, as WhatsApp's does.
const forward = () => {
  if (!capabilities.value.forward || !message.value) return
  const uuid = entryConversation.value
  const forwarded = message.value
  close()
  setTimeout(() => messageActions.startForward(uuid, forwarded), 0)
}

// Capture phase, so the conversation's own shortcuts never see these keys. An open reaction
// popover takes them first.
const KEY_ACTIONS = {
  ArrowLeft: () => viewer.show(index.value - 1),
  ArrowRight: () => viewer.show(index.value + 1),
  Escape: close
}
const onKeydown = (event) => {
  const action = KEY_ACTIONS[event.key]
  if (!action || reactOpen.value) return
  // Arrows inside a playing video's controls seek it instead.
  if (event.key !== 'Escape' && event.target?.tagName === 'VIDEO') return
  event.preventDefault()
  event.stopPropagation()
  action()
}

const centerThumb = async () => {
  await nextTick()
  const thumb = stripEl.value?.querySelector(`[data-position="${index.value}"]`)
  thumb?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  updateStripEnds()
}

// The strip's arrows show only while it can slide further that way.
const canSlideBack = ref(false)
const canSlideForward = ref(false)
const updateStripEnds = () => {
  const el = stripEl.value
  if (!el) return
  canSlideBack.value = el.scrollLeft > 1
  canSlideForward.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
}
// Each press slides most of a strip's width, leaving a tile of overlap.
const slideStrip = (direction) => {
  const el = stripEl.value
  if (!el) return
  el.scrollBy({ left: direction * Math.max(el.clientWidth - 68, 68), behavior: 'smooth' })
}
useResizeObserver(stripEl, updateStripEnds)
watch(() => items.value.length, () => nextTick(updateStripEnds))

watch(
  () => entry.value?.key,
  () => {
    failed.value = false
    zoomed.value = false
    reactOpen.value = false
    if (entry.value) centerThumb()
  },
  { immediate: true }
)

watch(
  () => !!entry.value,
  async (open) => {
    if (open) {
      returnFocus = document.activeElement
      document.addEventListener('keydown', onKeydown, true)
      // The viewer itself takes the focus: on a button it would open that button's tooltip.
      await nextTick()
      rootEl.value?.focus()
    } else {
      document.removeEventListener('keydown', onKeydown, true)
      reactPicker.value = false
      if (returnFocus?.isConnected) returnFocus.focus()
      returnFocus = null
    }
  },
  { immediate: true }
)

// Another conversation's media has no place over this one.
watch(
  () => conversationStore.current?.uuid,
  (uuid) => {
    if (entry.value && conversationUUID.value && conversationUUID.value !== uuid) close()
  }
)

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown, true)
  viewer.close()
})
</script>
