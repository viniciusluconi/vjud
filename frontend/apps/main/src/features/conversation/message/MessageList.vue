<template>
  <div class="flex flex-col relative h-full">
    <div ref="threadEl" class="flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]" @scroll="handleScroll">
      <div ref="contentEl" class="min-h-full px-4 pb-10 relative lg:pl-[62px] lg:pr-[57px]">
        <MessagesSkeleton :count="10" v-if="conversationStore.messages.loading" />

        <TransitionGroup
          v-else
          :key="conversationStore.current?.uuid"
          :enter-active-class="loadingOlder ? '' : 'animate-slide-in'"
          tag="div"
        >
          <div
            v-for="row in messageRows"
            :key="row.message.render_key || row.message.uuid"
            :data-message-uuid="row.message.uuid"
            :data-created-at="row.message.created_at"
            :data-day-start="row.showDaySeparator || null"
            :class="[row.spacingClass, { 'my-2': row.message.type === 'activity' }]"
          >
            <DaySeparator
              v-if="row.showDaySeparator"
              :date="row.message.created_at"
              variant="pill"
              class="mb-3"
            />
            <div v-if="!row.message.private && row.message.type !== 'activity'">
              <MessageBubble
                :message="row.message"
                :direction="row.message.type"
                :group-with-prev="row.groupWithPrev"
              />
            </div>
            <div v-else-if="row.message.type === 'outgoing' && row.message.private">
              <MessageBubble
                :message="row.message"
                direction="outgoing"
                :group-with-prev="row.groupWithPrev"
              />
            </div>
            <div v-else-if="row.message.type === 'activity'">
              <ActivityMessageBubble :message="row.message" />
            </div>
          </div>
        </TransitionGroup>
        <div ref="readMarkerEl" class="h-px" />
      </div>

      <!-- Typing indicator, in a received bubble -->
      <div v-if="conversationStore.conversation.isTyping" class="px-4 pb-4 lg:pl-[62px] lg:pr-[57px]">
        <TypingIndicator class="chat-bubble-in message-bubble" />
      </div>
    </div>

    <!-- As in WhatsApp, the day of the messages at the top floats over them while scrolling back. -->
    <Transition
      enter-active-class="transition-opacity duration-150"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-300"
      leave-to-class="opacity-0"
    >
      <DaySeparator
        v-if="floatingDateVisible && floatingDate && !olderSpinner"
        :date="floatingDate"
        variant="pill"
        class="pointer-events-none absolute inset-x-0 top-2 z-10"
        aria-hidden="true"
      />
    </Transition>

    <div
      v-if="olderSpinner"
      class="pointer-events-none absolute left-1/2 top-2 z-10 -translate-x-1/2 rounded-full bg-background p-2 text-muted-foreground shadow-sm"
      role="status"
    >
      <IconProgressActivity class="size-4 animate-spin" aria-hidden="true" />
      <span class="sr-only">{{ $t('globals.terms.loading') }}</span>
    </div>

    <!-- Sticky container for the scroll arrow -->
    <ScrollToBottomButton
      variant="chat"
      :is-at-bottom="!hasUserScrolled"
      :unread-count="unReadMessages"
      @scroll-to-bottom="handleScrollToBottom"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch, nextTick, provide } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useElementSize } from '@vueuse/core'
import { useConversationRead } from '@main/composables/useConversationRead'
import MessageBubble from './MessageBubble.vue'
import ActivityMessageBubble from './ActivityMessageBubble.vue'
import { useConversationStore } from '@main/stores/conversation'
import { useUserStore } from '@main/stores/user'
import IconProgressActivity from '~icons/material-symbols/progress-activity-outline'
import ScrollToBottomButton from '@shared-ui/components/ScrollToBottomButton'
import DaySeparator from '@shared-ui/components/DaySeparator'
import { isSameDay } from 'date-fns'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents'
import MessagesSkeleton from './MessagesSkeleton.vue'
import { TypingIndicator } from '@shared-ui/components/TypingIndicator'
import { useStickyScroll } from '@shared-ui/composables'
import { delayedLoading } from '@main/utils/delayed-loading'

const MENTION_TOP_OFFSET_RATIO = 0.25
const SETTLE_FRAMES = 3
const SETTLE_MAX_FRAMES = 90
const HIGHLIGHT_MS = 2500
const OLDER_MESSAGES_SCROLL_DISTANCE = 48
// The floating date fades this long after the scrolling stops, as in WhatsApp.
const FLOATING_DATE_IDLE_MS = 1500
// Where the floating date sits, from the top of the view, and how tall a day chip is.
const FLOATING_DATE_ZONE_PX = 32
const DAY_CHIP_PX = 24

const route = useRoute()
const { t } = useI18n()

const conversationStore = useConversationStore()
const userStore = useUserStore()
const threadEl = ref(null)
const { height: threadHeight } = useElementSize(threadEl)
const contentEl = ref(null)
const readMarkerEl = ref(null)
const readReady = ref(false)
const emitter = useEmitter()
const unReadMessages = ref(0)
const loadingOlder = ref(false)
const olderSpinner = ref(false)

watch(
  () => loadingOlder.value && conversationStore.messages.fetching,
  (loading, _, onCleanup) => {
    if (!loading) {
      olderSpinner.value = false
      return
    }
    const guard = delayedLoading(olderSpinner, 'value', 100 /** delayMs **/, 0 /** minVisibleMs **/)
    onCleanup(guard.cancel)
  }
)
let currentConversationUUID = ''
let openScrollDone = false

useConversationRead({
  root: threadEl,
  marker: readMarkerEl,
  conversationUUID: computed(() => conversationStore.current?.uuid),
  message: computed(() => conversationStore.conversationMessages.findLast(message => message.id > 0)),
  loading: computed(() => !readReady.value || conversationStore.conversation.loading || conversationStore.messages.loading || conversationStore.messages.fetching || conversationStore.messages.fetchingLatest || conversationStore.hasPendingMessages),
  acknowledge: (uuid, messageUUID) => conversationStore.updateAssigneeLastSeen(uuid, messageUUID)
})

const { hasUserScrolled, scrollToBottom, scrollToOffset, handleScroll: handleStickyScroll, isAutoScrolling } =
  useStickyScroll(threadEl, contentEl, {
    skipAutoScroll: () => loadingOlder.value,
    onArriveBottom: () => { unReadMessages.value = 0 }
  })

const floatingDate = ref('')
const floatingDateVisible = ref(false)
let floatingDateTimer = 0
let floatingDateFrame = 0

const hideFloatingDate = () => {
  clearTimeout(floatingDateTimer)
  floatingDateVisible.value = false
}

// Shows the day of the topmost visible message while the agent scrolls the conversation,
// unless that day's own chip is in view up there already.
const updateFloatingDate = () => {
  if (floatingDateFrame) return
  floatingDateFrame = requestAnimationFrame(() => {
    floatingDateFrame = 0
    const thread = threadEl.value
    const rows = contentEl.value?.querySelectorAll('[data-created-at]')
    if (!thread || !rows?.length) return hideFloatingDate()

    // Rows are in order, so find the first one still showing under the floating date.
    const zoneBottom = thread.scrollTop + FLOATING_DATE_ZONE_PX
    let lo = 0
    let hi = rows.length - 1
    let top = null
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (rows[mid].offsetTop + rows[mid].offsetHeight > zoneBottom) {
        top = rows[mid]
        hi = mid - 1
      } else {
        lo = mid + 1
      }
    }
    if (!top) return hideFloatingDate()
    if (top.dataset.dayStart !== undefined && top.offsetTop > thread.scrollTop - DAY_CHIP_PX) {
      return hideFloatingDate()
    }

    floatingDate.value = top.dataset.createdAt
    floatingDateVisible.value = true
    clearTimeout(floatingDateTimer)
    floatingDateTimer = setTimeout(hideFloatingDate, FLOATING_DATE_IDLE_MS)
  })
}

const handleScroll = () => {
  // Opening the conversation or a new message scrolls it too; only the agent's own scrolling shows the date.
  if (!isAutoScrolling()) updateFloatingDate()
  handleStickyScroll()
  if (
    openScrollDone &&
    readReady.value &&
    threadEl.value?.scrollTop <= OLDER_MESSAGES_SCROLL_DISTANCE
  ) {
    loadMore()
  }
}

const handleScrollToBottom = () => {
  hasUserScrolled.value = false
  scrollToBottom()
}

// How many times a click on a quote may load older pages, or wait for a load under way, to find the quoted message.
const QUOTE_MAX_ATTEMPTS = 40
const QUOTE_WAIT_MS = 100

const findMessageRow = (uuid) =>
  threadEl.value?.querySelector(`[data-message-uuid="${CSS.escape(uuid)}"]`) || null

// jumpToMessage scrolls to a quoted message and flashes it, as WhatsApp does when a quote is clicked.
const jumpToMessage = async (uuid) => {
  const conversationUUID = conversationStore.current?.uuid
  let row = findMessageRow(uuid)
  for (let attempt = 0; !row && attempt < QUOTE_MAX_ATTEMPTS; attempt++) {
    if (!conversationStore.currentConversationHasMoreMessages) break
    if (loadingOlder.value || conversationStore.messages.fetching) {
      await new Promise((resolve) => setTimeout(resolve, QUOTE_WAIT_MS))
    } else {
      await loadMore()
      await nextTick()
    }
    if (conversationUUID !== conversationStore.current?.uuid) return
    row = findMessageRow(uuid)
  }
  if (!row) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { description: t('conversation.reply.notFoundInChat') })
    return
  }
  hasUserScrolled.value = true
  scrollToOffset(Math.max(0, row.offsetTop - threadEl.value.clientHeight * MENTION_TOP_OFFSET_RATIO))
  keepInPlace(row)
  row.classList.remove('highlight-quoted')
  // Restart the flash when the same message is opened twice.
  void row.offsetWidth
  row.classList.add('highlight-quoted')
  setTimeout(() => row.classList.remove('highlight-quoted'), HIGHLIGHT_MS)
}
provide('jumpToMessage', jumpToMessage)
// The quote above the composer opens its message the same way.
const scrollToMessageHandler = ({ uuid } = {}) => uuid && jumpToMessage(uuid)

const applyOpenScroll = () => {
  const thread = threadEl.value
  if (!thread) return
  const targetUUID = route.query.scrollTo
  const targetEl = targetUUID ? thread.querySelector(`[data-message-uuid="${targetUUID}"]`) : null
  if (targetEl) {
    hasUserScrolled.value = true
    // Messages above the target collapse to max-h after mount, so re-pin until offsetTop stops moving.
    const anchorConversation = currentConversationUUID
    let lastOffset = -1
    let stableFrames = 0
    let frames = 0
    const anchorToTarget = () => {
      if (!threadEl.value || !targetEl.isConnected || anchorConversation !== currentConversationUUID) return
      const offset = targetEl.offsetTop
      scrollToOffset(Math.max(0, offset - threadEl.value.clientHeight * MENTION_TOP_OFFSET_RATIO))
      stableFrames = offset === lastOffset ? stableFrames + 1 : 0
      lastOffset = offset
      if (stableFrames < SETTLE_FRAMES && ++frames < SETTLE_MAX_FRAMES) requestAnimationFrame(anchorToTarget)
      else readReady.value = true
    }
    anchorToTarget()
    targetEl.classList.add('highlight-mention')
    setTimeout(() => targetEl.classList.remove('highlight-mention'), HIGHLIGHT_MS)
  } else {
    hasUserScrolled.value = false
    scrollToBottom()
    readReady.value = true
    // An older message is not on the first page: find it as a click on its quote does.
    if (targetUUID) jumpToMessage(String(targetUUID))
  }
}

const newMessageHandler = (data) => {
  if (data.conversation_uuid !== conversationStore.current.uuid) return
  const message = data.message
  if (message?.sender_id === userStore.userID) {
    hasUserScrolled.value = false
    return
  }
  if (hasUserScrolled.value) unReadMessages.value++
}

onMounted(() => {
  emitter.on(EMITTER_EVENTS.NEW_MESSAGE, newMessageHandler)
  emitter.on(EMITTER_EVENTS.SCROLL_TO_MESSAGE, scrollToMessageHandler)
})

onUnmounted(() => {
  emitter.off(EMITTER_EVENTS.NEW_MESSAGE, newMessageHandler)
  emitter.off(EMITTER_EVENTS.SCROLL_TO_MESSAGE, scrollToMessageHandler)
  clearTimeout(floatingDateTimer)
  cancelAnimationFrame(floatingDateFrame)
})

watch(
  () => conversationStore.current?.uuid,
  (newUUID) => {
    if (!newUUID || newUUID === currentConversationUUID) return
    currentConversationUUID = newUUID
    unReadMessages.value = 0
    openScrollDone = false
    readReady.value = false
    hideFloatingDate()
  }
)

watch(
  () => [conversationStore.conversationMessages.length, conversationStore.messages.loading],
  ([len, loading]) => {
    if (openScrollDone || loading || !len) return
    openScrollDone = true
    hasUserScrolled.value = !!route.query.scrollTo
    nextTick(applyOpenScroll)
  },
  { immediate: true }
)

// Watch for typing indicator and auto-scroll if user is at bottom
watch(
  () => conversationStore.conversation.isTyping,
  (isTyping) => {
    if (isTyping && !hasUserScrolled.value) nextTick(scrollToBottom)
  }
)

// Consecutive messages from one sender on one day form a run, as in WhatsApp: only the
// first bubble of a run has a tail and names its author.
const canGroup = (a, b) => {
  if (!a || !b) return false
  if (a.type === 'activity' || b.type === 'activity') return false
  if (a.type !== b.type) return false
  if (Boolean(a.private) !== Boolean(b.private)) return false
  // Sent from the phone, without a name: a reply from here starts its own run to show one.
  if (Boolean(a.meta?.wa_business_app) !== Boolean(b.meta?.wa_business_app)) return false
  if (a.status === 'failed' || b.status === 'failed') return false

  const aSenderId = a.author?.id ?? a.sender_id
  const bSenderId = b.author?.id ?? b.sender_id
  if (!aSenderId || aSenderId !== bSenderId) return false

  return isSameDay(new Date(a.created_at), new Date(b.created_at))
}

// WhatsApp spacing: bubbles of one run nearly touch, a new run starts a little further down.
const getSpacingClass = (index, groupWithPrev) => {
  if (index === 0) return 'pt-4'
  return groupWithPrev ? 'mt-0.5' : 'mt-3'
}

// A bubble moves its time onto the last line of text right after it is mounted, which makes it shorter.
// keepInPlace takes that change out of the scroll position until the rows stop moving, so element stays
// where the agent sees it. Only the element's place in the thread counts: scrolling meanwhile is kept.
let settleToken = 0
const keepInPlace = (element) => {
  const token = ++settleToken
  const thread = threadEl.value
  if (!thread || !element) return
  const conversationUUID = conversationStore.current?.uuid
  const placeInThread = () =>
    element.getBoundingClientRect().top - thread.getBoundingClientRect().top + thread.scrollTop
  let lastPlace = placeInThread()
  let lastTop = thread.scrollTop
  let stableFrames = 0
  let frames = 0
  const settle = () => {
    if (
      token !== settleToken ||
      !element.isConnected ||
      thread !== threadEl.value ||
      !hasUserScrolled.value ||
      conversationUUID !== conversationStore.current?.uuid
    ) return
    const place = placeInThread()
    const moved = place - lastPlace
    lastPlace = place
    if (Math.abs(moved) >= 1) {
      // Rows that shrink can leave the thread shorter than the scroll position, and the browser
      // then cuts it to the new end: that cut is not the agent scrolling.
      const atEnd = thread.scrollHeight - thread.clientHeight - thread.scrollTop <= 1
      scrollToOffset((atEnd ? Math.max(thread.scrollTop, lastTop) : thread.scrollTop) + moved)
      stableFrames = 0
    } else {
      stableFrames++
    }
    lastTop = thread.scrollTop
    if (stableFrames < SETTLE_FRAMES && ++frames < SETTLE_MAX_FRAMES) requestAnimationFrame(settle)
  }
  requestAnimationFrame(settle)
}

const loadMore = async () => {
  if (
    loadingOlder.value ||
    conversationStore.messages.loading ||
    conversationStore.messages.fetching ||
    !conversationStore.currentConversationHasMoreMessages
  ) return
  const thread = threadEl.value
  if (!thread) return
  const conversationUUID = conversationStore.current?.uuid
  const previousPage = conversationStore.messages.data.getLastFetchedPage(conversationUUID)
  const threadTop = thread.getBoundingClientRect().top
  const anchor = [...thread.querySelectorAll('[data-message-uuid]')].find(
    element => element.getBoundingClientRect().bottom > threadTop
  )
  const anchorTop = anchor?.getBoundingClientRect().top
  const prevHeight = thread.scrollHeight
  const prevTop = thread.scrollTop
  hasUserScrolled.value = true
  loadingOlder.value = true
  try {
    await conversationStore.fetchNextMessages()
    await nextTick()
    if (conversationUUID !== conversationStore.current?.uuid || thread !== threadEl.value) return
    if (anchor?.isConnected) {
      scrollToOffset(thread.scrollTop + anchor.getBoundingClientRect().top - anchorTop)
      keepInPlace(anchor)
    } else {
      scrollToOffset(thread.scrollHeight - prevHeight + prevTop)
    }
    if (thread.scrollHeight <= thread.clientHeight) hasUserScrolled.value = false
  } finally {
    loadingOlder.value = false
    if (
      conversationUUID !== conversationStore.current?.uuid ||
      conversationStore.messages.data.getLastFetchedPage(conversationUUID) > previousPage
    ) fillShortThread()
  }
}

const fillShortThread = () => {
  const thread = threadEl.value
  if (
    readReady.value &&
    thread?.clientHeight > 0 &&
    thread.scrollHeight <= thread.clientHeight
  ) loadMore()
}

watch([threadHeight, readReady], fillShortThread, { flush: 'post' })

const messageRows = computed(() => {
  const messages = conversationStore.conversationMessages
  return messages.map((message, index) => {
    const groupWithPrev = canGroup(messages[index - 1], message)
    return {
      message,
      groupWithPrev,
      spacingClass: getSpacingClass(index, groupWithPrev),
      showDaySeparator:
        index === 0 ||
        !isSameDay(new Date(messages[index - 1].created_at), new Date(message.created_at))
    }
  })
})
</script>

<style scoped>
/* Highlight via an opacity-faded overlay, not the element's own background, to avoid a text repaint flicker when it ends. */
.highlight-mention {
  position: relative;
}

.highlight-mention::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 0.5rem;
  background-color: rgb(251 191 36 / 0.35);
  pointer-events: none;
  animation: highlightFade 2.5s ease-out forwards;
}

:global(.dark .highlight-mention::after) {
  background-color: rgb(250 204 21 / 0.2);
}

/* A quoted message flashes in the palette's selection colour when its quote is clicked. */
.highlight-quoted {
  position: relative;
}

.highlight-quoted::after {
  content: '';
  position: absolute;
  inset: -2px -16px;
  background-color: hsl(var(--primary) / 0.14);
  pointer-events: none;
  animation: highlightFade 2.5s ease-out forwards;
}

@keyframes highlightFade {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}
</style>
