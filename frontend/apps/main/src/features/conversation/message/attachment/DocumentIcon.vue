<template>
  <!-- WhatsApp's document icon: a page in the colour of its kind, with the type written on it. -->
  <svg viewBox="0 0 26 30" :class="iconColor" aria-hidden="true">
    <path fill="currentColor" d="M3 0h14.5L26 8.5V27a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3V3a3 3 0 0 1 3-3Z" />
    <path fill="white" fill-opacity="0.45" d="M17.5 0v6a2.5 2.5 0 0 0 2.5 2.5h6Z" />
    <text
      v-if="label"
      x="13"
      y="24"
      text-anchor="middle"
      fill="white"
      font-size="8"
      font-weight="600"
    >
      {{ label }}
    </text>
  </svg>
</template>

<script setup>
import { computed } from 'vue'
import { fileExtension } from './attachmentKinds'
import { documentLabel } from './documentKinds'

const props = defineProps({
  // An attachment, an upload or a picked file: only its name is read.
  file: { type: Object, required: true }
})

const extension = computed(() => fileExtension(props.file.name || props.file.filename || ''))
const label = computed(() => documentLabel(props.file))

// The colours WhatsApp gives each kind of document.
const ICON_COLORS = [
  [['pdf'], 'text-[#D10335]'],
  [['doc', 'docx', 'odt', 'rtf', 'txt'], 'text-[#007BFC]'],
  [['xls', 'xlsx', 'ods', 'csv'], 'text-[#1DAA61]'],
  [['ppt', 'pptx', 'odp', 'key'], 'text-[#FA6533]'],
  [['zip', 'rar', '7z', 'tar', 'gz'], 'text-[#7F66FF]']
]
const iconColor = computed(
  () =>
    ICON_COLORS.find(([extensions]) => extensions.includes(extension.value))?.[1] ||
    'text-muted-foreground'
)
</script>
