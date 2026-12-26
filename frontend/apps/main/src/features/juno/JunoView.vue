<template>
  <div ref="rootEl" class="relative h-full min-h-0 bg-card" data-testid="juno-view">
    <ConversationWithPanel v-model:open="panelBeside">
      <section class="flex h-full flex-col">
        <header class="relative z-10 flex h-16 shrink-0 items-center gap-1 px-4 shadow-header">
          <Button
            v-if="isMobile"
            variant="ghost"
            size="icon"
            class="-ml-2 shrink-0 max-lg:size-11"
            :aria-label="t('globals.messages.back')"
            @click="closeConversation"
          >
            <IconArrowBack aria-hidden="true" />
          </Button>
          <button
            type="button"
            class="flex min-w-0 flex-1 items-center gap-[15px] rounded-lg py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :aria-label="t('juno.info')"
            @click="openPanel('info')"
          >
            <JunoAvatar />
            <span class="flex min-w-0 items-center gap-1">
              <h1 class="truncate text-base font-normal leading-[21px]">{{ t('juno.name') }}</h1>
              <IconVerifiedFilled class="size-3.5 shrink-0 text-[var(--attach-blue)]" role="img" :aria-label="t('juno.badge')" />
            </span>
          </button>
          <Tooltip>
            <TooltipTrigger as-child>
              <Button variant="ghost" size="icon" class="shrink-0" :aria-label="t('globals.terms.search')" @click="openPanel('search')">
                <IconSearch aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{{ t('globals.terms.search') }}</TooltipContent>
          </Tooltip>
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <Button variant="ghost" size="icon" class="ml-4 shrink-0 max-md:ml-0" :aria-label="t('globals.terms.more')">
                <IconMoreVert aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem @select="openPanel('info')">
                <IconInfo aria-hidden="true" />
                {{ t('juno.info') }}
              </DropdownMenuItem>
              <DropdownMenuItem @select="openPanel('search')">
                <IconSearch aria-hidden="true" />
                {{ t('globals.terms.search') }}
              </DropdownMenuItem>
              <DropdownMenuItem :disabled="empty" @select="startSelecting()">
                <IconCheckBox aria-hidden="true" />
                {{ t('juno.selectMessages') }}
              </DropdownMenuItem>
              <DropdownMenuItem :disabled="empty" @select="exportConversation">
                <IconDownload aria-hidden="true" />
                {{ t('juno.export') }}
              </DropdownMenuItem>
              <DropdownMenuItem @select="closeConversation">
                <IconCancel aria-hidden="true" />
                {{ t('juno.close') }}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem :disabled="empty" @select="clearing = true">
                <IconDoNotDisturbOn aria-hidden="true" />
                {{ t('juno.clear') }}
              </DropdownMenuItem>
              <DropdownMenuItem :disabled="empty" @select="deletingChat = true">
                <IconDelete aria-hidden="true" />
                {{ t('conversation.deleteChat') }}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <div class="chat-wallpaper relative flex min-h-0 flex-1 flex-col overflow-hidden" v-on="fileDrop.handlers">
          <div class="relative min-h-0 flex-1">
            <div
              ref="scrollEl"
              class="h-full overflow-y-auto overscroll-contain [overflow-anchor:none]"
              @scroll.passive="onScroll"
            >
              <div ref="contentEl" class="relative flex min-h-full flex-col px-4 pb-6 pt-3 lg:pl-[62px] lg:pr-[57px]">
                <Spinner v-if="!store.loaded && store.loading" class="py-16" />
                <div v-else-if="!store.loaded && store.failed" class="flex flex-col items-center gap-3 py-16 text-sm text-muted-foreground">
                  <p>{{ t('globals.messages.somethingWentWrong') }}</p>
                  <Button variant="outline" size="sm" @click="store.load">{{ t('globals.terms.tryAgain') }}</Button>
                </div>
                <template v-else>
                  <div v-if="store.hasMore" class="flex h-10 items-center justify-center">
                    <Spinner v-if="store.loadingOlder" />
                  </div>
                  <!-- A new conversation begins with today's date and the notice, as Meta AI's. -->
                  <DaySeparator v-if="empty" :date="new Date()" variant="pill" class="mb-3" />
                  <p v-if="!store.hasMore && empty" :class="NOTICE_CLASS">{{ t('juno.notice') }}</p>

                  <!-- One block, so the space between two messages is the larger of their margins. -->
                  <div>
                    <div
                      v-for="(row, index) in rows"
                      :key="row.message.uuid"
                      :data-created-at="row.message.created_at"
                      :data-day-start="row.day || null"
                      :class="row.day ? 'pt-3 first:pt-0' : row.spacing"
                    >
                      <DaySeparator v-if="row.day" :date="row.message.created_at" variant="pill" class="mb-3" />
                      <p v-if="index === 0 && !store.hasMore" :class="[NOTICE_CLASS, 'mb-3']">{{ t('juno.notice') }}</p>
                      <JunoMessage
                        :message="row.message"
                        :tail="row.tail"
                        :highlighted="highlighted === row.message.uuid"
                        :selecting="selecting"
                        :selected="selected.has(row.message.uuid)"
                        @reply="replyTo = row.message"
                        @jump="jumpTo"
                        @details="openDetails(row.message)"
                        @select="startSelecting(row.message)"
                        @toggle="toggle(row.message)"
                        @delete="askToDelete([row.message.uuid])"
                      />
                    </div>
                  </div>
                </template>
              </div>
            </div>
            <FloatingDate :date="floatingDate" />
            <ScrollToBottomButton variant="chat" :is-at-bottom="!hasUserScrolled" @scroll-to-bottom="backToEnd" />
          </div>

          <JunoSuggestions v-if="empty && !selecting" @pick="ask" />

          <div v-if="selecting" class="flex h-[62px] shrink-0 items-center gap-2 border-t border-border bg-secondary px-4">
            <Button variant="ghost" size="icon" :aria-label="t('globals.messages.cancel')" @click="stopSelecting">
              <IconClose aria-hidden="true" />
            </Button>
            <span class="flex-1 text-base" aria-live="polite">{{ t('juno.selected', selected.size) }}</span>
            <Button variant="ghost" size="icon" :disabled="!selected.size" :aria-label="t('juno.star')" @click="starSelected">
              <IconStar aria-hidden="true" />
            </Button>
            <Button variant="ghost" size="icon" :disabled="!selected.size" :aria-label="t('globals.terms.copy')" @click="copySelected">
              <IconContentCopy aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              :disabled="!selected.size"
              :aria-label="t('globals.messages.delete')"
              @click="askToDelete([...selected])"
            >
              <IconDelete aria-hidden="true" />
            </Button>
          </div>
          <JunoComposer
            v-show="!selecting"
            ref="composerEl"
            v-model:reply-to="replyTo"
            @sent="onSent"
            @jump="jumpTo"
          />
          <FileDropMask v-if="fileDrop.isDragging.value" />
        </div>
      </section>

      <template #panel>
        <JunoPanel v-if="panel" :key="panel" :title="t(PANELS[panel].title)" :back="fromInfo" :over="narrow" @close="closePanel" @back="openPanel('info')">
          <JunoFoundMessages v-if="panel === 'search' || panel === 'starred'" :search="panel === 'search'" @open="openFound" />
          <div v-else class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <JunoInfo v-if="panel === 'info'" :empty="empty" @open="(name) => openPanel(name, true)" @export="exportConversation" @clear="clearing = true" @delete="deletingChat = true" />
            <JunoFiles v-else-if="panel === 'files'" />
            <JunoMemories v-else-if="panel === 'memories'" @teach="teach" />
            <JunoDetails v-else :message="detailed" />
          </div>
        </JunoPanel>
      </template>
    </ConversationWithPanel>

    <AlertDialog v-model:open="confirmingDelete">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t('juno.deleteTitle', deleting.length) }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t('juno.deleteDescription') }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t('globals.messages.cancel') }}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" @click="removeMessages">
            {{ t('globals.messages.delete') }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <AlertDialog v-model:open="clearing">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t('juno.clearTitle') }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t('juno.clearDescription') }}</AlertDialogDescription>
        </AlertDialogHeader>
        <label class="flex items-center gap-3 text-sm">
          <Checkbox v-model:checked="keepStarred" />
          {{ t('juno.keepStarred') }}
        </label>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t('globals.messages.cancel') }}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" @click="clearConversation">
            {{ t('juno.clear') }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <JunoDeleteDialog v-model:open="deletingChat" />
  </div>
</template>

<script setup>
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useElementSize } from '@vueuse/core'
import IconCancel from '~icons/material-symbols/cancel-outline-rounded'
import IconCheckBox from '~icons/material-symbols/check-box-outline-rounded'
import IconArrowBack from '~icons/material-symbols/arrow-back-outline-rounded'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconContentCopy from '~icons/material-symbols/content-copy-outline-rounded'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconDoNotDisturbOn from '~icons/material-symbols/do-not-disturb-on-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconInfo from '~icons/material-symbols/info-outline-rounded'
import IconMoreVert from '~icons/material-symbols/more-vert-rounded'
import IconSearch from '~icons/material-symbols/search-outline-rounded'
import IconStar from '~icons/material-symbols/star-outline-rounded'
import IconVerifiedFilled from '~icons/material-symbols/verified-rounded'
import DaySeparator from '@shared-ui/components/DaySeparator'
import ScrollToBottomButton from '@shared-ui/components/ScrollToBottomButton'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@shared-ui/components/ui/alert-dialog'
import { Button } from '@shared-ui/components/ui/button'
import { Checkbox } from '@shared-ui/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { Spinner } from '@shared-ui/components/ui/spinner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { useIsMobile, useStickyScroll } from '@shared-ui/composables'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { useEmitter } from '@main/composables/useEmitter'
import { useFloatingDate } from '@main/composables/useFloatingDate'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import ConversationWithPanel, { PANEL_BESIDE_MIN_PX } from '@main/features/conversation/ConversationWithPanel.vue'
import FileDropMask from '@main/features/conversation/FileDropMask.vue'
import FloatingDate from '@main/features/conversation/message/FloatingDate.vue'
import { useFileDrop } from '@main/features/conversation/useFileDrop'
import { copyText } from '@main/features/viajud/lib/clipboard'
import { useJunoStore } from '@main/stores/juno'
import JunoAvatar from './JunoAvatar.vue'
import JunoComposer from './JunoComposer.vue'
import JunoDeleteDialog from './JunoDeleteDialog.vue'
import JunoDetails from './JunoDetails.vue'
import JunoFiles from './JunoFiles.vue'
import JunoFoundMessages from './JunoFoundMessages.vue'
import JunoInfo from './JunoInfo.vue'
import JunoMemories from './JunoMemories.vue'
import JunoMessage from './JunoMessage.vue'
import JunoPanel from './JunoPanel.vue'
import JunoSuggestions from './JunoSuggestions.vue'
import { copiedText, exportText, messageRows } from './junoMessages'

const NOTICE_CLASS =
  'chat-chip mx-auto w-fit max-w-[480px] rounded-[7.5px] px-3 pb-1.5 pt-[5px] text-center text-[12.5px] leading-[21px] text-muted-foreground'
const PANELS = {
  info: { title: 'juno.info' },
  search: { title: 'conversation.messageSearch.title' },
  starred: { title: 'juno.starredMessages' },
  files: { title: 'juno.files' },
  memories: { title: 'juno.memory.title' },
  details: { title: 'juno.details' }
}
const LOAD_OLDER_PX = 200
const HIGHLIGHT_MS = 1600

const { t, locale } = useI18n()
const router = useRouter()
const emitter = useEmitter()
const isMobile = useIsMobile()
const store = useJunoStore()

const rootEl = ref(null)
const scrollEl = ref(null)
const contentEl = ref(null)
const composerEl = ref(null)
const replyTo = ref(null)
const highlighted = ref('')

const toast = (description, variant) => emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { description, variant })
// Runs an action of the page; when it fails, says why.
const attempt = async (action) => {
  try {
    await action()
    return true
  } catch (error) {
    toast(handleHTTPError(error).message, 'destructive')
    return false
  }
}

const empty = computed(() => store.loaded && store.messages.length === 0)
const rows = computed(() => messageRows(store.messages))

const { hasUserScrolled, scrollToBottom, handleScroll, isAutoScrolling } = useStickyScroll(scrollEl, contentEl)
const { floatingDate, showFloatingDate } = useFloatingDate(scrollEl, contentEl)
const backToEnd = () => {
  hasUserScrolled.value = false
  scrollToBottom()
}

// Older messages go above without moving what is on screen.
const loadOlder = async () => {
  const before = scrollEl.value.scrollHeight - scrollEl.value.scrollTop
  if (!(await store.fetchOlder())) return
  await nextTick()
  scrollEl.value.scrollTop = scrollEl.value.scrollHeight - before
}
let lastTop = 0
const onScroll = () => {
  lastTop = scrollEl.value.scrollTop
  // Opening the conversation or a new message scrolls it too; only someone's own scrolling shows the date.
  if (!isAutoScrolling()) showFloatingDate()
  handleScroll()
  if (hasUserScrolled.value && scrollEl.value.scrollTop < LOAD_OLDER_PX) loadOlder()
}

const enter = () => {
  store.setViewing(true)
  store.load()
}
const leave = () => store.setViewing(false)
onMounted(enter)
onActivated(() => {
  // A hidden page loses its place.
  if (hasUserScrolled.value) scrollEl.value.scrollTop = lastTop
  else scrollToBottom()
  enter()
})
onDeactivated(leave)
onBeforeUnmount(leave)

const elementOf = (uuid) => scrollEl.value?.querySelector(`[data-juno-uuid="${uuid}"]`)
const jumpTo = async (uuid) => {
  if (!elementOf(uuid)) {
    if (!(await store.reach(uuid))) {
      toast(t('juno.messageGone'))
      return
    }
    await nextTick()
  }
  hasUserScrolled.value = true
  elementOf(uuid)?.scrollIntoView({ block: 'center' })
  highlighted.value = uuid
  setTimeout(() => {
    if (highlighted.value === uuid) highlighted.value = ''
  }, HIGHLIGHT_MS)
}

const onSent = () => nextTick(backToEnd)
const ask = (content) => attempt(() => store.send({ content })).then((sent) => sent && onSent())

const closeConversation = () => router.push({ name: 'inbox', params: { type: 'all' } })

// Files dropped on the conversation go to the composer, for the next message.
const fileDrop = useFileDrop({
  enabled: () => !selecting.value,
  onDrop: (files) => composerEl.value?.uploadFiles(files)
})

// The drawer goes beside the conversation, or over it when the conversation list leaves too little room.
const { width } = useElementSize(rootEl)
const narrow = computed(() => width.value > 0 && width.value < PANEL_BESIDE_MIN_PX)
const panel = ref('')
const fromInfo = ref(false)
const detailedUUID = ref('')
const detailed = computed(() => store.messages.find((message) => message.uuid === detailedUUID.value))
const openPanel = (name, back = false) => {
  panel.value = name
  fromInfo.value = back
}
const closePanel = () => openPanel('')
// Closed by dragging its border, the drawer comes back with the same page while the mouse is held.
let draggedShut = ''
const panelBeside = computed({
  get: () => !!panel.value && !narrow.value,
  set: (open) => {
    if (!open) draggedShut = panel.value
    panel.value = open ? draggedShut : ''
  }
})
const openDetails = (message) => {
  detailedUUID.value = message.uuid
  openPanel('details')
}
// Its answer was deleted.
watch(detailed, (message) => {
  if (!message && panel.value === 'details') closePanel()
})
const openFound = async (uuid) => {
  if (narrow.value) closePanel()
  await nextTick()
  jumpTo(uuid)
}

const teach = () => {
  stopSelecting()
  if (narrow.value) closePanel()
  composerEl.value?.startCommand('learn')
}

// Choosing several messages.
const selecting = ref(false)
const selected = ref(new Set())
const toggle = ({ uuid }) => {
  if (!selected.value.delete(uuid)) selected.value.add(uuid)
}
const startSelecting = (message) => {
  selecting.value = true
  if (message) toggle(message)
}
const stopSelecting = () => {
  selecting.value = false
  selected.value = new Set()
}
const chosen = () => store.messages.filter((message) => selected.value.has(message.uuid))
const starSelected = async () => {
  if (await attempt(() => Promise.all(chosen().map((message) => store.mark(message, { starred: true }))))) stopSelecting()
}
const asText = (messages) => exportText(messages, { locale: locale.value, t })
const copySelected = async () => {
  const messages = chosen()
  if (await copyText((messages.length === 1 && copiedText(messages[0])) || asText(messages))) toast(t('globals.messages.copied'))
  stopSelecting()
}

const deleting = ref([])
const confirmingDelete = ref(false)
const askToDelete = (uuids) => {
  deleting.value = uuids
  confirmingDelete.value = true
}
const removeMessages = async () => {
  if (await attempt(() => store.remove(deleting.value))) stopSelecting()
}

const clearing = ref(false)
const keepStarred = ref(true)
const deletingChat = ref(false)
const clearConversation = () => attempt(() => store.clear(keepStarred.value))

const exportConversation = () =>
  attempt(async () => {
    const blob = new Blob([asText(await store.everything())], { type: 'text/plain;charset=utf-8' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `${t('juno.exportName')}.txt`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  })
</script>
