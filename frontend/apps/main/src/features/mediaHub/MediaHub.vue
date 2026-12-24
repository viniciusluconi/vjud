<template>
  <!-- WhatsApp Web's "Media": the photos, videos, documents and links of every conversation, in a
       window over the page. Its viewers open on top of it, so it is not one of the shared dialogs. -->
  <Teleport to="body">
    <div class="fixed inset-0 z-50 flex items-center justify-center">
      <div
        class="absolute inset-0 bg-background/70 backdrop-blur-sm animate-in fade-in-0"
        aria-hidden="true"
        @click="hub.close()"
      />
      <div
        ref="rootEl"
        role="dialog"
        data-state="open"
        aria-modal="true"
        aria-labelledby="media-hub-title"
        tabindex="-1"
        class="relative flex size-full flex-col overflow-hidden bg-card text-card-foreground shadow-[0_2px_18px_rgb(0_0_0/0.26),0_8px_10px_rgb(0_0_0/0.1)] outline-none duration-200 animate-in fade-in-0 zoom-in-95 sm:h-[80dvh] sm:w-[80vw] sm:rounded-[18px] max-lg:sm:h-[90dvh] max-lg:sm:w-[94vw]"
      >
        <header
          class="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center border-b border-border lg:h-16 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
        >
          <div class="min-w-0 py-2.5 pl-5">
            <h2 id="media-hub-title" class="truncate text-base font-semibold leading-6">{{ t('mediaHub.title') }}</h2>
            <p class="truncate text-sm leading-5 text-muted-foreground">{{ t(`mediaHub.subtitle.${kind}`) }}</p>
          </div>

          <div class="max-lg:order-last max-lg:col-span-2 max-lg:border-t max-lg:border-border">
            <label
              v-if="searching"
              class="flex h-10 w-[454px] max-w-full items-center rounded-full bg-card ring-2 ring-inset ring-primary max-lg:m-2 max-lg:w-auto"
            >
              <IconSearch class="ml-4 mr-3 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                ref="searchEl"
                v-model="term"
                type="text"
                class="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground max-sm:text-base"
                :placeholder="t('mediaHub.searchPlaceholder')"
                :aria-label="t('mediaHub.searchPlaceholder')"
              />
              <button
                type="button"
                class="mx-2 flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-ring"
                :aria-label="t(term ? 'globals.terms.clear' : 'mediaHub.closeSearch')"
                @click="clearSearch"
              >
                <IconClose class="size-5" aria-hidden="true" />
              </button>
            </label>
            <div v-else role="tablist" class="flex h-full max-lg:h-12" :aria-label="t('mediaHub.title')" @keydown="onTabKey">
              <button
                v-for="tab in KINDS"
                :id="`media-hub-tab-${tab}`"
                :key="tab"
                type="button"
                role="tab"
                aria-controls="media-hub-list"
                :aria-selected="tab === kind"
                :tabindex="tab === kind ? 0 : -1"
                class="flex h-12 items-center justify-center border-b-2 text-base outline-none transition-colors focus-visible:bg-[var(--chat-hover)] max-lg:flex-1 lg:h-16 lg:w-[133px]"
                :class="tab === kind ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'"
                @click="kind = tab"
              >
                {{ t(`mediaHub.tab.${tab}`) }}
              </button>
            </div>
          </div>

          <div class="flex items-center justify-end gap-2 pr-3 max-sm:gap-0.5">
            <Tooltip v-if="!searching">
              <TooltipTrigger as-child>
                <Button type="button" variant="ghost" size="icon" :aria-label="t('globals.terms.search')" @click="openSearch">
                  <IconSearch aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{{ t('globals.terms.search') }}</TooltipContent>
            </Tooltip>
            <MediaHubSortMenu v-model:sent-by="sentBy" v-model:sort="sort" :by-size="kind !== 'links'" />
            <Button v-if="selecting" type="button" variant="ghost" class="px-3 text-base font-normal text-muted-foreground" @click="stopSelecting">
              {{ t('globals.messages.cancel') }}
            </Button>
            <template v-else>
              <Tooltip>
                <TooltipTrigger as-child>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    :disabled="items.length === 0"
                    :aria-label="t('globals.terms.select')"
                    @click="selecting = true"
                  >
                    <IconCheckBox aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{{ t('globals.terms.select') }}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger as-child>
                  <Button type="button" variant="ghost" size="icon" :aria-label="t('globals.messages.close')" @click="hub.close()">
                    <IconClose aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{{ t('globals.messages.close') }}</TooltipContent>
              </Tooltip>
            </template>
          </div>
        </header>

        <div
          id="media-hub-list"
          ref="scrollerEl"
          role="tabpanel"
          :aria-labelledby="`media-hub-tab-${kind}`"
          class="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          <div v-if="failed && items.length === 0" :class="NOTICE_CLASS">
            <p class="text-sm text-muted-foreground">{{ t('mediaHub.failed') }}</p>
            <Button type="button" variant="outline" size="sm" class="mt-4" @click="loadMore">
              {{ t('globals.terms.tryAgain') }}
            </Button>
          </div>

          <div v-else-if="loading && items.length === 0" aria-hidden="true">
            <div v-if="kind === 'media'" :class="GRID_CLASS">
              <div v-for="n in 15" :key="n" class="aspect-square animate-pulse bg-foreground/[0.06]" />
            </div>
            <div v-for="n in 8" v-else :key="n" class="flex h-[72px] items-center gap-2 border-b border-border px-5">
              <div class="size-12 animate-pulse rounded-[4px] bg-foreground/[0.06]" />
              <div class="h-3 w-52 animate-pulse rounded bg-foreground/[0.06]" />
            </div>
          </div>

          <div v-else-if="items.length === 0" :class="NOTICE_CLASS">
            <MediaHubEmpty class="h-[120px] w-[180px]" />
            <p class="mt-6 text-[22px] leading-7">{{ t(searched ? 'mediaHub.noResults' : `mediaHub.empty.${kind}`) }}</p>
            <p v-if="searched || sentBy" class="mt-2 text-sm leading-5 text-muted-foreground">{{ t('mediaHub.noResultsHint') }}</p>
          </div>

          <template v-else>
            <div
              v-if="kind !== 'media'"
              class="sticky top-0 z-[1] flex h-11 items-center gap-3 border-b border-border bg-card px-5 text-sm font-semibold max-md:hidden"
              aria-hidden="true"
            >
              <span v-if="selecting" class="w-[18px]" />
              <div :class="[COLUMNS_CLASS, 'flex-1']">
                <span>{{ t(kind === 'docs' ? 'conversation.media.document' : 'mediaHub.link') }}</span>
                <span>{{ t(kind === 'docs' ? 'mediaHub.caption' : 'mediaHub.message') }}</span>
                <span>{{ t('mediaHub.sentBy') }}</span>
              </div>
              <span v-if="!selecting" class="w-[68px]" />
            </div>

            <section v-for="(group, position) in groups" :key="group.key" :aria-label="group.title || undefined">
              <div
                v-if="group.title"
                :class="kind === 'media' ? 'px-2 pb-2 pt-8' : ['px-5 pb-2', position === 0 ? 'pt-3' : 'pt-8']"
              >
                <h3 class="text-base font-semibold leading-6 first-letter:uppercase">{{ group.title }}</h3>
                <p class="text-sm leading-5 text-muted-foreground">{{ group.range }}</p>
              </div>
              <div v-if="kind === 'media'" :class="GRID_CLASS">
                <MediaHubTile
                  v-for="item in group.items"
                  :key="itemKey(item)"
                  :item="item"
                  :sender-name="senderName(item)"
                  :selecting="selecting"
                  :selected="selected.has(itemKey(item))"
                  @open="openItem(item)"
                  @toggle="toggle(item)"
                >
                  <MediaHubItemMenu :item="item" :capabilities="capabilities(item)" v-on="menuHandlers(item)">
                    <button
                      type="button"
                      :class="TILE_MENU_CLASS"
                      :aria-label="t('conversation.message.options')"
                    >
                      <IconExpandMore class="size-6" aria-hidden="true" />
                    </button>
                  </MediaHubItemMenu>
                </MediaHubTile>
              </div>
              <ul v-else>
                <MediaHubRow
                  v-for="item in group.items"
                  :key="itemKey(item)"
                  :item="item"
                  :sender-name="senderName(item)"
                  :sent-label="sentLabel(item)"
                  :selecting="selecting"
                  :selected="selected.has(itemKey(item))"
                  @open="openItem(item)"
                  @toggle="toggle(item)"
                >
                  <Button
                    v-if="item.url"
                    as="a"
                    :href="item.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    variant="ghost"
                    size="icon-sm"
                    class="max-sm:hidden"
                    :aria-label="t('mediaHub.openLink')"
                  >
                    <IconOpenInNew aria-hidden="true" />
                  </Button>
                  <Button
                    v-else
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    class="max-sm:hidden"
                    :aria-label="t('conversation.document.download', { name: item.attachment.name })"
                    @click="startDownload(item.attachment)"
                  >
                    <IconDownload aria-hidden="true" />
                  </Button>
                  <MediaHubItemMenu :item="item" :capabilities="capabilities(item)" v-on="menuHandlers(item)">
                    <Button type="button" variant="ghost" size="icon-sm" :aria-label="t('conversation.message.options')">
                      <IconExpandMore aria-hidden="true" />
                    </Button>
                  </MediaHubItemMenu>
                </MediaHubRow>
              </ul>
            </section>

            <div class="flex h-14 items-center justify-center">
              <Button v-if="failed" type="button" variant="outline" size="sm" @click="loadMore">
                {{ t('globals.terms.tryAgain') }}
              </Button>
              <Spinner v-else-if="loading" />
            </div>
          </template>
        </div>

        <footer
          v-if="selecting"
          class="grid h-16 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-t border-border bg-muted px-3"
        >
          <span class="truncate pl-2 text-base font-semibold leading-6">{{ selectedSize }}</span>
          <span class="text-[14.5px] leading-5 text-muted-foreground" aria-live="polite">
            {{ t('mediaHub.selected', selected.size) }}
          </span>
          <span class="flex justify-end gap-2">
            <Tooltip v-if="kind !== 'links'">
              <TooltipTrigger as-child>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  :disabled="selected.size === 0"
                  :aria-label="t('conversation.document.downloadAction')"
                  @click="downloadSelected"
                >
                  <IconDownload aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{{ t('conversation.document.downloadAction') }}</TooltipContent>
            </Tooltip>
            <Tooltip v-if="canWrite">
              <TooltipTrigger as-child>
                <Button
                  type="button"
                  size="icon"
                  :disabled="selected.size === 0"
                  :aria-label="t('conversation.message.forward')"
                  @click="forward([...selected.values()], stopSelecting)"
                >
                  <IconForward aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{{ t('conversation.message.forward') }}</TooltipContent>
            </Tooltip>
          </span>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useInfiniteScroll } from '@vueuse/core'
import IconCheckBox from '~icons/material-symbols/check-box-outline'
import IconClose from '~icons/material-symbols/close-outline'
import IconDownload from '~icons/material-symbols/download-outline'
import IconExpandMore from '~icons/material-symbols/expand-more'
import IconForward from '~icons/material-symbols/forward-outline'
import IconOpenInNew from '~icons/material-symbols/open-in-new'
import IconSearch from '~icons/material-symbols/search-outline'
import { Button } from '@shared-ui/components/ui/button'
import { Spinner } from '@shared-ui/components/ui/spinner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { startDownload } from '@shared-ui/utils/file'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { permissions as perms } from '@main/constants/permissions.js'
import { useEmitter } from '@main/composables/useEmitter'
import { useMessageNavigation } from '@main/composables/useMessageNavigation'
import { useDocumentViewerStore } from '@main/stores/documentViewer'
import { useMediaHubStore } from '@main/stores/mediaHub'
import { useMediaViewerStore } from '@main/stores/mediaViewer'
import { useMessageActionsStore } from '@main/stores/messageActions'
import { useUserStore } from '@main/stores/user'
import { mediaKey, mergeGallery } from '@main/features/conversation/media/mediaGallery'
import { formatFileSize } from '@main/features/conversation/message/attachment/attachmentKinds'
import { documentViewerKind } from '@main/features/conversation/message/attachment/documentKinds'
import MediaHubEmpty from './MediaHubEmpty.vue'
import MediaHubItemMenu from './MediaHubItemMenu.vue'
import MediaHubRow from './MediaHubRow.vue'
import MediaHubSortMenu from './MediaHubSortMenu.vue'
import MediaHubTile from './MediaHubTile.vue'
import { COLUMNS_CLASS } from './columns'
import { capabilitiesOf, copyPicture, entryOf, itemKey, messageOf } from './hubItems'
import { groupByPeriod, sentAt } from './sentDates'
import { useSharedFileList } from './useSharedFileList'

const KINDS = ['media', 'docs', 'links']
// Five tiles to a row on a common screen, as WhatsApp shows; three on a phone.
const GRID_CLASS = 'grid grid-cols-3 gap-x-0.5 gap-y-1 sm:grid-cols-[repeat(auto-fill,minmax(230px,1fr))]'
const NOTICE_CLASS = 'flex h-full flex-col items-center justify-center px-6 text-center'
const TILE_MENU_CLASS =
  'absolute right-2 top-2 flex size-8 items-center justify-center rounded-full bg-black/30 text-white opacity-0 outline-none transition-opacity focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-white group-hover/tile:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100'
const LOAD_DISTANCE_PX = 800
// Browsers drop downloads that start together.
const DOWNLOAD_GAP_MS = 400

const { t, locale } = useI18n()
const emitter = useEmitter()
const hub = useMediaHubStore()
const mediaViewer = useMediaViewerStore()
const documentViewer = useDocumentViewerStore()
const messageActions = useMessageActionsStore()
const userStore = useUserStore()
const navigation = useMessageNavigation()
const { kind, term, searched, sentBy, sort, items, loading, failed, hasMore, loadMore } = useSharedFileList()

const rootEl = ref(null)
const scrollerEl = ref(null)
const searchEl = ref(null)
const searching = ref(false)
const selecting = ref(false)
const selected = ref(new Map())

const canWrite = computed(() => userStore.can(perms.MESSAGES_WRITE))
const capabilities = (item) => capabilitiesOf(item, canWrite.value)

const groups = computed(() =>
  sort.value === 'largest' && kind.value !== 'links'
    ? [{ key: 'all', title: '', range: '', items: items.value }]
    : groupByPeriod(items.value, {
        locale: locale.value,
        yesterday: t('globals.terms.yesterday'),
        lastWeek: t('mediaHub.lastWeek')
      })
)

// The agent's own messages are "You", as WhatsApp names them.
const senderName = (item) =>
  item.type === 'outgoing' && String(item.sender_id) === String(userStore.userID) ? t('globals.terms.you') : item.sender_name

const sentLabel = (item) => {
  const at = sentAt(item.created_at, {
    locale: locale.value,
    today: t('globals.terms.today'),
    yesterday: t('globals.terms.yesterday')
  })
  return at ? t('conversation.document.sentAt', at) : ''
}

const openItem = (item) => {
  const { attachment } = item
  const options = { senderName: senderName(item), canWrite: canWrite.value }
  if (kind.value === 'media') {
    const entries = mergeGallery(items.value.map((other) => entryOf(other, { ...options, senderName: senderName(other) })))
    mediaViewer.open(entries, entries.findIndex((entry) => entry.key === mediaKey(attachment)))
  } else if (documentViewerKind(attachment)) {
    documentViewer.open(entryOf(item, options))
  } else {
    startDownload(attachment)
  }
}

const toast = (description, variant) => emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { description, variant })

const copy = async (item) => {
  try {
    if (item.url) await navigator.clipboard.writeText(item.url)
    else await copyPicture(item.attachment.url)
    toast(t('globals.messages.copied'))
  } catch {
    toast(t('mediaHub.copyFailed'), 'destructive')
  }
}

const forward = (list, onSent) =>
  messageActions.startForwardMany(
    list.map((item) => ({ conversationUUID: item.conversation_uuid, message: messageOf(item) })),
    onSent
  )

const menuHandlers = (item) => ({
  select: () => {
    selecting.value = true
    toggle(item)
  },
  goToMessage: () => navigation.goToMessage(item.conversation_uuid, item.message_uuid),
  reply: () => navigation.replyTo(item.conversation_uuid, messageOf(item)),
  download: () => startDownload(item.attachment),
  copy: () => copy(item),
  forward: () => forward([item])
})

const toggle = (item) => {
  const key = itemKey(item)
  if (!selected.value.delete(key)) selected.value.set(key, item)
}
const stopSelecting = () => {
  selecting.value = false
  selected.value = new Map()
}
const selectedSize = computed(() => {
  const bytes = [...selected.value.values()].reduce((sum, item) => sum + (item.attachment?.size || 0), 0)
  return formatFileSize(bytes, locale.value)
})
const downloadSelected = async () => {
  const files = [...selected.value.values()].map((item) => item.attachment)
  stopSelecting()
  for (const file of files) {
    startDownload(file)
    await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_GAP_MS))
  }
}
// Another tab lists other things.
watch(kind, stopSelecting)

const openSearch = async () => {
  searching.value = true
  await nextTick()
  searchEl.value?.focus()
}
// The first press clears what was typed; with nothing typed it brings the tabs back.
const clearSearch = async () => {
  if (term.value) {
    term.value = ''
    searchEl.value?.focus()
    return
  }
  searching.value = false
  await nextTick()
  rootEl.value?.focus()
}

const onTabKey = async (event) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
  if (!step) return
  event.preventDefault()
  kind.value = KINDS[(KINDS.indexOf(kind.value) + step + KINDS.length) % KINDS.length]
  await nextTick()
  document.getElementById(`media-hub-tab-${kind.value}`)?.focus()
}

useInfiniteScroll(scrollerEl, loadMore, {
  distance: LOAD_DISTANCE_PX,
  canLoadMore: () => hasMore.value && !failed.value && items.value.length > 0
})
// Another list starts at its top.
watch([kind, searched, sentBy, sort], () => scrollerEl.value?.scrollTo?.({ top: 0 }))

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex="0"]'
const keepFocusInside = (event) => {
  const stops = [...rootEl.value.querySelectorAll(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && el.offsetParent)
  if (!stops.length) return
  const edge = event.shiftKey ? stops[0] : stops[stops.length - 1]
  if (document.activeElement !== edge && !(event.shiftKey && document.activeElement === rootEl.value)) return
  event.preventDefault()
  ;(event.shiftKey ? stops[stops.length - 1] : stops[0]).focus()
}

// The viewers, the menus and the forward dialog open over this one and take their own keys.
const onKeydown = (event) => {
  const covered = mediaViewer.items.length > 0 || documentViewer.current || messageActions.forwarding
  if (covered || event.defaultPrevented) return
  if (event.target !== document.body && !rootEl.value?.contains(event.target)) return
  if (event.key === 'Tab') keepFocusInside(event)
  if (event.key !== 'Escape') return
  event.preventDefault()
  if (selecting.value) stopSelecting()
  else hub.close()
}

let returnFocus = null
onMounted(() => {
  returnFocus = document.activeElement
  document.addEventListener('keydown', onKeydown)
  // The dialog itself takes the focus: on a button it would open that button's tooltip.
  rootEl.value?.focus()
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  if (returnFocus?.isConnected) returnFocus.focus()
})
</script>
