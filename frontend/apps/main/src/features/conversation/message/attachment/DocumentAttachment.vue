<template>
  <!-- WhatsApp's document: a card with the file's icon, name, and pages, type and size underneath.
       A PDF or Word file opens in the viewer, any other file downloads, as in WhatsApp. -->
  <button
    ref="buttonEl"
    type="button"
    class="block w-[330px] max-w-full rounded-[6px] text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
    :title="title"
    data-status-ignore
    @click="open"
  >
    <!-- A PDF shows the top of its first page, drawn once the card comes into view. -->
    <span
      v-if="showsStrip"
      class="chat-quote block h-[100px] w-full rounded-t-[6px] bg-cover bg-no-repeat"
      :style="strip ? { backgroundImage: `url(${strip.image})`, backgroundPosition: '0 0' } : undefined"
      aria-hidden="true"
    />
    <span
      class="chat-quote flex items-center px-[19px] py-[13px]"
      :class="showsStrip ? 'rounded-b-[6px]' : 'rounded-[6px]'"
    >
      <DocumentIcon :file="attachment" class="h-[30px] w-[26px] shrink-0" />
      <span class="mx-2.5 flex min-w-0 flex-1 flex-col">
        <span class="line-clamp-2 break-words text-[14.2px] leading-[19px]">
          {{ attachment.name }}
        </span>
        <span
          class="flex flex-wrap items-center py-[3px] text-[11px] leading-[15px] text-muted-foreground"
        >
          <template v-for="(part, index) in meta" :key="index">
            <span v-if="index > 0" class="mx-1" aria-hidden="true">•</span>
            <span>{{ part }}</span>
          </template>
        </span>
      </span>
      <SpinnerRing v-if="attachment.uploading" class="size-6 text-muted-foreground" />
    </span>
  </button>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { downloadUrl } from '@shared-ui/utils/file'
import { SpinnerRing } from '@shared-ui/components/ui/spinner'
import { pdfStrip } from '@main/features/conversation/document/pdf'
import DocumentIcon from './DocumentIcon.vue'
import { documentMeta, documentViewerKind, isPdf } from './documentKinds'

// Larger PDFs keep the plain card: drawing their first page could mean fetching all of them.
const STRIP_MAX_BYTES = 25 * 1024 * 1024

const props = defineProps({
  attachment: { type: Object, required: true }
})
const emit = defineEmits(['open'])

const { t, locale } = useI18n()

const viewable = computed(() => !!documentViewerKind(props.attachment))

// WhatsApp names what a click does: "Mostrar «file»" or "Baixar «file»".
const title = computed(() =>
  t(viewable.value ? 'conversation.document.show' : 'conversation.document.download', {
    name: props.attachment.name
  })
)

// The first page's top and the page count, once read; null when the PDF could not be read.
const buttonEl = ref(null)
const strip = ref(undefined)
const wantsStrip = computed(
  () =>
    isPdf(props.attachment) &&
    !!props.attachment.url &&
    (props.attachment.size || 0) <= STRIP_MAX_BYTES
)
const showsStrip = computed(() => wantsStrip.value && strip.value !== null)

let observer = null
onMounted(() => {
  if (!wantsStrip.value || !buttonEl.value) return
  observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      const { uuid, url } = props.attachment
      pdfStrip(uuid || url, url).then((result) => (strip.value = result))
    },
    { rootMargin: '200px 0px' }
  )
  observer.observe(buttonEl.value)
})
onBeforeUnmount(() => observer?.disconnect())

const meta = computed(() =>
  documentMeta(props.attachment, {
    pages: strip.value?.pages || 0,
    locale: locale.value,
    pageLabel: (count) => t('conversation.document.pages', { count }, count)
  })
)

const download = () => {
  const link = document.createElement('a')
  link.href = downloadUrl(props.attachment.url)
  link.download = props.attachment.name || ''
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

const open = () => {
  if (viewable.value) emit('open', props.attachment)
  else download()
}
</script>
