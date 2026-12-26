<template>
  <!-- WhatsApp Web's send screen: it covers the conversation under its header with the selected
       file, the caption, the files as thumbnails and a round send button. -->
  <div
    class="absolute inset-0 z-30 flex flex-col bg-background text-foreground"
    role="region"
    :aria-label="t('conversation.media.sendPreview')"
    data-testid="media-send-preview"
    @keydown.escape.exact="onEscape"
  >
    <div class="relative flex h-16 shrink-0 items-center justify-center px-16">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="absolute left-2.5 top-3"
        :aria-label="t('globals.messages.close')"
        @click="askDiscard"
      >
        <IconClose aria-hidden="true" />
      </Button>
      <div v-if="selected && showsName" class="min-w-0 text-center">
        <p class="truncate text-sm leading-[14px] text-foreground">{{ selected.name }}</p>
        <p v-if="selectedPages" class="mt-1.5 text-xs leading-3 text-muted-foreground">
          {{ t('conversation.document.pages', { count: selectedPages }, selectedPages) }}
        </p>
      </div>
    </div>

    <div class="flex min-h-0 flex-1 items-center justify-center p-5">
      <template v-if="selected">
        <img
          v-if="selectedKind === 'image' && selectedSrc"
          :key="selected.key"
          :src="selectedSrc"
          :alt="selected.name"
          class="max-h-full max-w-full bg-white object-contain shadow-[0_3px_12px_rgba(11,20,26,0.16)]"
        />
        <video
          v-else-if="selectedKind === 'video' && selectedSrc"
          :key="selected.key"
          :src="selectedSrc"
          controls
          class="max-h-full max-w-full bg-black shadow-[0_3px_12px_rgba(11,20,26,0.16)]"
        />
        <!-- A PDF shows its first page; one that cannot be read falls to the card below. -->
        <PdfFirstPage
          v-else-if="selectedKind === 'pdf' && selectedSrc && !pdfFailed.has(selected.key)"
          :key="selected.key"
          :source="selected.file || selectedSrc"
          :label="selected.name"
          class="max-h-full max-w-full rounded-lg border border-black/20 bg-white shadow-[0_0_6px_rgba(0,0,0,0.15)] dark:border-white/20"
          @loaded="({ pages }) => pageCounts.set(selected.key, pages)"
          @failed="pdfFailed.add(selected.key)"
        />
        <div
          v-else-if="selectedKind === 'audio' && selectedSrc"
          :key="selected.key"
          class="flex flex-col items-center gap-6 rounded-2xl bg-muted px-[100px] py-[50px] text-muted-foreground max-sm:px-6"
        >
          <IconHeadphones class="size-[88px]" aria-hidden="true" />
          <audio :src="selectedSrc" controls class="w-72" />
        </div>
        <div
          v-else-if="selected.uploading && !selectedSrc"
          class="flex items-center gap-2 text-sm text-muted-foreground"
        >
          <SpinnerRing class="size-5" />
          {{ t('conversation.media.uploading') }}
        </div>
        <DocumentUnavailable v-else :key="selected.key" :file="selected" />
      </template>
    </div>

    <div class="shrink-0 px-4 pb-4 pt-2">
      <div class="mx-auto w-full max-w-[650px]">
        <slot name="quote" />
        <!-- Lists such as the "/" quick replies open right above this box. -->
        <div
          class="relative flex min-h-[52px] items-center gap-2 rounded-[26px] bg-[var(--chat-hover)] py-1 pl-5 pr-1.5"
          :class="{ '!bg-private': privateNote }"
          data-suggestion-anchor
        >
          <!-- The composer's own editor moves in here, with its text and draft. -->
          <div :id="captionTarget" class="media-caption min-w-0 flex-1 self-center py-1.5" />
          <EmojiButton v-model:open="emojiOpen" @select="(emoji) => emit('emojiSelect', emoji)">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="mb-0.5 shrink-0 self-end"
              :aria-label="t('globals.messages.addEmoji')"
            >
              <IconMood aria-hidden="true" />
            </Button>
          </EmojiButton>
        </div>
      </div>
    </div>

    <div
      class="relative flex h-[99px] shrink-0 items-center justify-center border-t border-border px-4 py-2"
    >
      <div class="flex max-w-[calc(100%-184px)] items-center overflow-x-auto">
        <div
          v-for="item in items"
          :key="item.key"
          class="group relative flex h-[72px] w-16 shrink-0 items-center justify-center"
        >
          <button
            type="button"
            class="relative flex items-center justify-center overflow-hidden rounded-lg bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="
              item.key === selected?.key
                ? 'size-[58px] border-[3px] border-chat-accent'
                : 'size-[54px] border'
            "
            :aria-label="
              t(
                previewKind(item) === 'image'
                  ? 'conversation.media.openPhoto'
                  : 'conversation.media.openDocument',
                { name: item.name }
              )
            "
            :aria-current="item.key === selected?.key"
            @click="selectedKey = item.key"
          >
            <span class="flex size-[52px] shrink-0 items-center justify-center overflow-hidden">
              <img
                v-if="previewKind(item) === 'image' && srcOf(item)"
                :src="srcOf(item)"
                alt=""
                class="size-full object-cover"
              />
              <video
                v-else-if="previewKind(item) === 'video' && srcOf(item)"
                :src="srcOf(item)"
                muted
                preload="metadata"
                class="size-full object-cover"
              />
              <DocumentIcon v-else :file="item" class="h-[31px] w-[26px]" />
            </span>
            <span
              class="pointer-events-none absolute inset-0 bg-black/[0.32] opacity-0 transition-opacity group-hover:opacity-100"
              aria-hidden="true"
            />
            <span
              v-if="item.uploading"
              class="absolute inset-0 flex items-center justify-center bg-black/30"
              :title="t('conversation.media.uploading')"
            >
              <SpinnerRing class="size-5 text-white" />
            </span>
          </button>
          <button
            type="button"
            class="absolute flex size-6 items-center justify-center text-white opacity-0 outline-none transition-opacity focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100"
            :class="item.key === selected?.key ? 'right-[3px] top-[7px]' : 'right-[5px] top-[9px]'"
            :aria-label="`${t('globals.messages.removeAttachment')}: ${item.name}`"
            @click="emit('remove', item)"
          >
            <IconClose class="size-[19px] drop-shadow" aria-hidden="true" />
          </button>
        </div>
        <div class="flex h-[72px] w-16 shrink-0 items-center justify-center">
          <button
            type="button"
            class="flex size-[52px] items-center justify-center rounded-lg border border-input text-muted-foreground outline-none transition-colors can-hover:hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-ring"
            :aria-label="t('conversation.media.addFile')"
            :title="t('conversation.media.addFile')"
            @click="pickFiles"
          >
            <IconAdd class="size-6" aria-hidden="true" />
          </button>
          <input
            ref="fileInput"
            type="file"
            class="hidden"
            multiple
            :accept="accept"
            @change="onPicked"
          />
        </div>
      </div>

      <Button
        type="button"
        variant="send"
        class="absolute right-4 top-1/2 size-[60px] -translate-y-1/2 [&_svg]:size-6"
        :aria-label="t('conversation.media.sendItems', { count: items.length }, items.length)"
        data-testid="media-send"
        @click="emit('send')"
      >
        <IconSendFilled aria-hidden="true" />
        <span
          v-if="items.length > 1"
          class="absolute -right-1 -top-0.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-inverse px-1 text-xs font-semibold leading-none text-inverse-foreground ring-2 ring-background"
          aria-hidden="true"
        >
          {{ items.length }}
        </span>
      </Button>
    </div>

    <AlertDialog v-model:open="discardOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t('conversation.media.discardTitle') }}</AlertDialogTitle>
          <AlertDialogDescription class="sr-only">{{ t('conversation.media.sendPreview') }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t('globals.messages.cancel') }}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" @click="discard">
            {{ t('conversation.media.discard') }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconAdd from '~icons/material-symbols/add-outline-rounded'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconHeadphones from '~icons/material-symbols/headphones-outline-rounded'
import IconMood from '~icons/material-symbols/mood-outline-rounded'
import IconSendFilled from '~icons/material-symbols/send-rounded'
import { SpinnerRing } from '@shared-ui/components/ui/spinner'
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
import { closedSuggestionList } from '@main/components/editor/suggestionRenderer'
import EmojiButton from '@main/features/emoji/EmojiButton.vue'
import DocumentIcon from './message/attachment/DocumentIcon.vue'
import DocumentUnavailable from './document/DocumentUnavailable.vue'
import PdfFirstPage from './document/PdfFirstPage.vue'
import { previewKind } from './mediaItems'

const props = defineProps({
  // The screen stays mounted while hidden, so it only answers keys while open.
  open: { type: Boolean, default: true },
  // The staged files, from buildMediaItems.
  items: { type: Array, required: true },
  // The id of the caption box the composer's editor moves into.
  captionTarget: { type: String, required: true },
  privateNote: { type: Boolean, default: false },
  // The message is on its way, or waits for its files to finish uploading.
  // The file types the add button offers.
  accept: { type: String, default: undefined }
})

const emit = defineEmits(['send', 'remove', 'discard', 'addFiles', 'emojiSelect'])

const { t } = useI18n()

const selectedKey = ref(null)
const discardOpen = ref(false)
const emojiOpen = ref(false)
const fileInput = ref(null)

// A new file comes up selected, as in WhatsApp; taking the selected one out selects its neighbour.
watch(
  () => props.items.map((item) => item.key),
  (keys, previous = []) => {
    const added = keys.filter((key) => !previous.includes(key))
    if (added.length > 0) {
      selectedKey.value = added[0]
      return
    }
    if (keys.includes(selectedKey.value)) return
    const index = Math.max(previous.indexOf(selectedKey.value), 0)
    selectedKey.value = keys[Math.min(index, keys.length - 1)] ?? null
  },
  { immediate: true }
)

const selected = computed(
  () => props.items.find((item) => item.key === selectedKey.value) || props.items[0] || null
)
const selectedKind = computed(() => (selected.value ? previewKind(selected.value) : ''))
// The page count of each PDF once drawn, and the PDFs that could not be read, by file.
const pageCounts = reactive(new Map())
const pdfFailed = reactive(new Set())
const selectedPages = computed(() => (selected.value ? pageCounts.get(selected.value.key) || 0 : 0))

// Pictures and videos fill the screen; WhatsApp names only the files it shows as documents.
const showsName = computed(() => !['image', 'video'].includes(selectedKind.value))

// A picked file is shown from the computer, through an address revoked once it leaves the screen.
// A file restored from a draft has only its upload.
const objectUrls = new Map()
const srcOf = (item) => {
  if (!item.file) return item.url
  let url = objectUrls.get(item.file)
  if (!url) {
    url = URL.createObjectURL(item.file)
    objectUrls.set(item.file, url)
  }
  return url
}
const selectedSrc = computed(() => (selected.value ? srcOf(selected.value) : ''))

const revokeObjectUrls = (keep = []) => {
  for (const [file, url] of objectUrls) {
    if (keep.includes(file)) continue
    URL.revokeObjectURL(url)
    objectUrls.delete(file)
  }
}
watch(
  () => props.items.map((item) => item.file),
  (files) => revokeObjectUrls(files)
)

watch(
  () => props.open,
  (open) => {
    if (open) return
    emojiOpen.value = false
    discardOpen.value = false
  }
)

const askDiscard = () => {
  emojiOpen.value = false
  discardOpen.value = true
}

const discard = () => {
  discardOpen.value = false
  emit('discard')
}

// Escape asks before throwing the files away, unless it only closed a list.
const onEscape = (event) => {
  if (closedSuggestionList(event)) return
  event.preventDefault()
  event.stopPropagation()
  askDiscard()
}

// With nothing focused, Escape reaches only the page.
const onPageEscape = (event) => {
  if (!props.open || event.key !== 'Escape' || event.defaultPrevented || discardOpen.value) return
  if (event.target !== document.body) return
  onEscape(event)
}
onMounted(() => document.addEventListener('keydown', onPageEscape))
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onPageEscape)
  revokeObjectUrls()
})

const pickFiles = () => {
  if (!fileInput.value) return
  fileInput.value.value = ''
  fileInput.value.click()
}

const onPicked = (event) => {
  const files = Array.from(event.target.files || [])
  if (files.length > 0) emit('addFiles', files)
}
</script>
