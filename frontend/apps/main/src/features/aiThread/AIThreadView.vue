<template>
  <div class="flex h-full min-h-0 flex-col bg-card" data-testid="ai-thread-view">
    <!-- Header, as a conversation's: the assistant's photo, name and what waits. -->
    <div class="relative z-10 flex h-16 shrink-0 items-center justify-between gap-2 px-4 shadow-header">
      <div class="flex min-w-0 items-center gap-1">
        <Button
          v-if="isMobile"
          variant="ghost"
          size="icon"
          class="-ml-2 shrink-0 max-lg:size-11 lg:-ml-1"
          :aria-label="t('globals.messages.back')"
          @click="goBackToList"
        >
          <IconArrowBack />
        </Button>
        <div class="flex min-w-0 items-center gap-[15px] py-1 pr-2">
          <AIThreadAvatar :url="thread?.avatar_url || ''" :name="thread?.name || ''" size="md" />
          <span class="flex min-w-0 flex-col">
            <h2 class="truncate text-base font-normal leading-[21px]">{{ thread?.name || t('aiThread.pageTitle') }}</h2>
            <span class="truncate text-[13px] leading-5 text-muted-foreground">{{ subtitle }}</span>
          </span>
        </div>
      </div>
      <AIThreadOpenItems v-if="thread" :assistant-id="id" @jump="jumpTo" />
    </div>

    <div class="chat-wallpaper relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div
        ref="scrollEl"
        class="min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]"
        @scroll="onScroll"
      >
        <div ref="contentEl" class="relative min-h-full px-4 pb-6 pt-3 lg:pl-[62px] lg:pr-[57px]">
          <div v-if="page.loading" class="flex justify-center py-16">
            <Spinner />
          </div>

          <EmptyList
            v-else-if="unavailable"
            class="py-16"
            :title="t('aiThread.unavailable')"
            :message="t('aiThread.unavailableHint')"
            :icon="IconSmartToy"
          />

          <template v-else>
            <div v-if="page.hasMore" class="flex justify-center pb-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                class="text-muted-foreground"
                :disabled="page.loadingOlder"
                @click="loadOlder"
              >
                <SpinnerRing v-if="page.loadingOlder" />
                {{ page.loadingOlder ? t('globals.terms.loading') : t('aiThread.loadOlder') }}
              </Button>
            </div>
            <!-- The start of the thread says what it is for, as WhatsApp's notices do. -->
            <div v-else class="flex justify-center pb-3">
              <p class="chat-chip max-w-md rounded-[7.5px] px-3 py-1.5 text-center text-xs leading-5 text-muted-foreground">
                <IconInfo class="mr-1 inline size-3 align-[-1px]" aria-hidden="true" />{{ t('aiThread.intro') }}
              </p>
            </div>

            <div
              v-for="row in rows"
              :key="row.message.uuid"
              :data-created-at="row.message.created_at"
              :data-day-start="row.day || null"
              :class="row.spacing"
            >
              <DaySeparator v-if="row.day" :date="row.message.created_at" variant="pill" class="mb-3" />
              <div v-if="row.unread" class="mb-3 flex justify-center" data-testid="ai-thread-unread">
                <span class="chat-chip rounded-full px-3 py-1 text-xs font-medium text-muted-foreground">
                  {{ t('aiThread.unreadDivider', unreadAtOpen) }}
                </span>
              </div>
              <AIThreadBubble
                :message="row.message"
                :show-tail="row.tail"
                :highlighted="highlighted === row.message.uuid"
                :can-write="canWrite"
                :show-reply-hint="row.message.uuid === newestAwaitingUUID"
                @reply="startReply"
                @jump="jumpTo"
              />
            </div>

            <p
              v-if="page.loaded && !rows.length"
              class="mx-auto mt-6 max-w-sm text-center text-sm text-muted-foreground"
            >
              {{ t('aiThread.emptyThread') }}
            </p>
          </template>
        </div>
      </div>

      <FloatingDate :date="floatingDate" />

      <AIThreadComposer
        v-if="canWrite && !unavailable && !page.loading"
        :assistant-id="id"
        :assistant-name="thread?.name || ''"
        v-model:reply-to="replyTo"
        @sent="onSent"
        @jump="jumpTo"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useDocumentVisibility } from '@vueuse/core'
import IconArrowBack from '~icons/material-symbols/arrow-back-outline-rounded'
import IconInfo from '~icons/material-symbols/info-outline-rounded'
import IconSmartToy from '~icons/material-symbols/smart-toy-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Spinner, SpinnerRing } from '@shared-ui/components/ui/spinner'
import DaySeparator from '@shared-ui/components/DaySeparator'
import { useIsMobile } from '@shared-ui/composables'
import { useEmitter } from '@main/composables/useEmitter'
import { useFloatingDate } from '@main/composables/useFloatingDate'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { permissions as perms } from '@main/constants/permissions.js'
import { useAIThreadStore } from '@main/stores/aiThread'
import { useUserStore } from '@main/stores/user'
import EmptyList from '@/features/conversation/list/ConversationEmptyList.vue'
import FloatingDate from '@main/features/conversation/message/FloatingDate.vue'
import AIThreadAvatar from './AIThreadAvatar.vue'
import AIThreadBubble from './AIThreadBubble.vue'
import AIThreadComposer from './AIThreadComposer.vue'
import AIThreadOpenItems from './AIThreadOpenItems.vue'
import { AUTHOR_AI, isAwaitingTeam } from './aiThread.js'

const props = defineProps({
  assistantID: { type: String, required: true }
})

// Within this distance of the bottom, new messages keep the thread scrolled down.
const NEAR_BOTTOM = 120
// Pages loaded at most to reach a message the list of open items points to.
const MAX_JUMP_PAGES = 25

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const emitter = useEmitter()
const isMobile = useIsMobile()
const visibility = useDocumentVisibility()
const store = useAIThreadStore()
const userStore = useUserStore()

const id = computed(() => Number(props.assistantID))
const thread = computed(() => store.threadOf(id.value))
const page = computed(() => store.pageOf(id.value))
const canWrite = computed(() => userStore.can(perms.MESSAGES_WRITE))
// Not an enabled WhatsApp assistant, or not for this agent.
const unavailable = computed(
  () => !store.canSee || (store.loaded && !thread.value) || (!!page.value.error && !page.value.list.length)
)

const subtitle = computed(() => {
  const pending = thread.value?.pending || 0
  return pending ? t('aiThread.subtitlePending', pending) : t('aiThread.subtitle')
})

const scrollEl = ref(null)
const contentEl = ref(null)
const { floatingDate, showFloatingDate, hideFloatingDate } = useFloatingDate(scrollEl, contentEl)
const replyTo = ref(null)
const highlighted = ref('')
const nearBottom = ref(true)
// The first message the agent had not read when the thread opened, and how many there were.
const unreadFromID = ref(0)
const unreadAtOpen = ref(0)

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString()
const sameAuthor = (a, b) => a.author === b.author && Number(a.author_id || 0) === Number(b.author_id || 0)

const rows = computed(() => {
  const list = page.value.list
  let unreadShown = false
  return list.map((message, index) => {
    const prev = list[index - 1]
    const day = !prev || !sameDay(prev.created_at, message.created_at)
    const unread = !unreadShown && unreadFromID.value > 0 && message.id >= unreadFromID.value
    if (unread) unreadShown = true
    const tail = !prev || day || unread || !sameAuthor(prev, message)
    return { message, day, unread, tail, spacing: index === 0 ? '' : tail ? 'mt-3' : 'mt-0.5' }
  })
})

// Only the newest message waiting for the team repeats how to answer, to keep the thread light.
const newestAwaitingUUID = computed(() => page.value.list.findLast(isAwaitingTeam)?.uuid || '')

const isOwn = (msg) => msg.author !== AUTHOR_AI && Number(msg.author_id) === Number(userStore.userID)

function scrollToBottom (smooth = false) {
  const el = scrollEl.value
  if (!el) return
  el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
}

function elementOf (uuid) {
  return scrollEl.value?.querySelector(`[data-thread-uuid="${CSS.escape(uuid)}"]`) || null
}

function onScroll () {
  const el = scrollEl.value
  if (!el) return
  nearBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM
  if (!nearBottom.value) showFloatingDate()
  if (el.scrollTop < 80 && page.value.hasMore && !page.value.loadingOlder) loadOlder()
}

// Older messages go above without moving what is on screen.
async function loadOlder () {
  const el = scrollEl.value
  const before = el ? el.scrollHeight - el.scrollTop : 0
  const loaded = await store.fetchOlder(id.value)
  if (!loaded || !el) return
  await nextTick()
  el.scrollTop = el.scrollHeight - before
}

async function open (assistantID) {
  hideFloatingDate()
  replyTo.value = null
  highlighted.value = ''
  // Not marked as viewed until the unread messages are found: reading would clear them first.
  store.setViewing(0)
  await store.ensureLoaded()
  const current = store.threadOf(assistantID)
  const lastRead = current?.last_read_id || 0
  unreadAtOpen.value = current?.unread || 0
  await store.fetchMessages(assistantID)
  if (assistantID !== id.value) return
  const first = unreadAtOpen.value
    ? page.value.list.find((m) => m.id > lastRead && !isOwn(m))
    : null
  unreadFromID.value = first?.id || 0
  store.setViewing(assistantID)
  await nextTick()
  // As in WhatsApp, the thread opens at the first unread message, else at the bottom.
  const anchor = first ? elementOf(first.uuid) : null
  if (anchor) anchor.scrollIntoView({ block: 'start' })
  else scrollToBottom()
  onScroll()
  if (visibility.value === 'visible') store.markRead(assistantID)
}

watch(id, (value) => value && open(value), { immediate: true })

onUnmounted(() => store.setViewing(0))

watch(visibility, (v) => {
  if (v === 'visible' && id.value) store.markRead(id.value)
})

// A new message keeps the thread at the bottom when it was there, or when the agent wrote it.
watch(
  () => page.value.list.at(-1)?.uuid,
  async (uuid, previous) => {
    if (!uuid || !previous || uuid === previous) return
    const last = page.value.list.at(-1)
    if (!nearBottom.value && !isOwn(last)) return
    await nextTick()
    scrollToBottom(true)
  }
)

function startReply (message) {
  replyTo.value = message
}

function onSent () {
  unreadFromID.value = 0
  nextTick(() => scrollToBottom(true))
}

// Scrolls to a message, loading older pages until it is there, and flashes it.
async function jumpTo (uuid) {
  if (!uuid) return
  let el = elementOf(uuid)
  for (let i = 0; !el && page.value.hasMore && i < MAX_JUMP_PAGES; i++) {
    if (!(await store.fetchOlder(id.value))) break
    await nextTick()
    el = elementOf(uuid)
  }
  if (!el) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { description: t('aiThread.messageNotFound') })
    return
  }
  el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  highlighted.value = uuid
  setTimeout(() => {
    if (highlighted.value === uuid) highlighted.value = ''
  }, 1600)
}

const goBackToList = () => {
  const target = router.resolve({ name: 'inbox', params: { type: route.params.type || 'all' } })
  if (window.history.state?.back?.split('?')[0] === target.path) router.back()
  else router.push(target)
}
</script>
