<template>
  <!-- WhatsApp's document: the file in a darker box, its type and size underneath. -->
  <div class="w-[330px] max-w-full">
    <!-- One even box, as in WhatsApp: a neutral shade of the bubble that keeps its colour under the pointer. -->
    <div class="flex items-center gap-1 rounded-[6px] bg-black/[0.04] p-1 pr-2 dark:bg-white/[0.06]">
      <a
        :href="attachment.url"
        target="_blank"
        rel="noopener noreferrer"
        class="flex min-w-0 flex-1 items-center gap-3 rounded-[5px] px-2 py-2"
        :title="attachment.name"
      >
        <svg
          viewBox="0 0 26 32"
          class="h-8 w-[26px] shrink-0"
          :class="iconColor"
          aria-hidden="true"
        >
          <path
            fill="currentColor"
            d="M3 0h14.5L26 8.5V29a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3V3a3 3 0 0 1 3-3Z"
          />
          <path fill="white" fill-opacity="0.45" d="M17.5 0v6a2.5 2.5 0 0 0 2.5 2.5h6Z" />
          <text
            v-if="label"
            x="13"
            y="25"
            text-anchor="middle"
            fill="white"
            font-size="7"
            font-weight="700"
          >
            {{ label }}
          </text>
        </svg>
        <span class="min-w-0 flex-1 truncate text-sm leading-5">{{ attachment.name }}</span>
      </a>
      <a
        :href="downloadUrl(attachment.url)"
        class="flex size-8 shrink-0 items-center justify-center rounded-full border border-muted-foreground/40 text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/10"
        :title="t('globals.terms.download')"
        :aria-label="t('globals.terms.download')"
      >
        <ArrowDown class="size-4" />
      </a>
    </div>
    <!-- Last text of the file, so the bubble's time and ticks sit on this line. -->
    <p class="mt-1 truncate px-1 text-[11px] leading-4 text-muted-foreground">{{ meta }}</p>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowDown } from 'lucide-vue-next'
import { downloadUrl } from '@shared-ui/utils/file'
import { fileExtension, formatFileSize } from './attachmentKinds'

const props = defineProps({
  attachment: { type: Object, required: true }
})

const { t, locale } = useI18n()

const extension = computed(() => fileExtension(props.attachment.name))
const label = computed(() => extension.value.slice(0, 4).toUpperCase())

// The colours WhatsApp gives each kind of document.
const ICON_COLORS = [
  [['pdf'], 'text-red-500'],
  [['doc', 'docx', 'odt', 'rtf', 'txt'], 'text-blue-500'],
  [['xls', 'xlsx', 'ods', 'csv'], 'text-green-600'],
  [['ppt', 'pptx', 'odp', 'key'], 'text-orange-500'],
  [['zip', 'rar', '7z', 'tar', 'gz'], 'text-amber-600']
]
const iconColor = computed(
  () =>
    ICON_COLORS.find(([extensions]) => extensions.includes(extension.value))?.[1] ||
    'text-muted-foreground'
)

const meta = computed(() =>
  [label.value, formatFileSize(props.attachment.size, locale.value)].filter(Boolean).join(' • ')
)
</script>
