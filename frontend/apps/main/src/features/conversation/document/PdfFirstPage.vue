<template>
  <!-- A PDF's first page, as WhatsApp's send screen shows the PDF about to go. -->
  <!-- Shown at most at the width it was drawn at, whatever the screen's density, and smaller to fit. -->
  <canvas
    v-show="ready"
    ref="canvasEl"
    v-bind="$attrs"
    :style="{ maxWidth: `min(${width}px, 100%)` }"
    :aria-label="label"
    role="img"
  />
  <IconProgressActivity
    v-if="!ready"
    class="size-6 animate-spin text-muted-foreground"
    :aria-label="label"
    role="img"
  />
</template>

<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import IconProgressActivity from '~icons/material-symbols/progress-activity-outline-rounded'
import { drawPage, openPdf, scaleForWidth } from './pdf'

// The classes size the canvas, not the spinner.
defineOptions({ inheritAttrs: false })

const props = defineProps({
  // A picked file or an address.
  source: { type: [Object, String], required: true },
  // The width the page is drawn at, in CSS pixels; the canvas is then fitted by its classes.
  width: { type: Number, default: 800 },
  label: { type: String, default: '' }
})
const emit = defineEmits(['loaded', 'failed'])

const canvasEl = ref(null)
const ready = ref(false)
let loadingTask = null
let renderTask = null
// Each drawing has its number; one that a newer drawing replaced stops where it is.
let generation = 0

const stop = () => {
  generation++
  renderTask?.cancel()
  renderTask = null
  loadingTask?.destroy()
  loadingTask = null
}

const draw = async (source) => {
  stop()
  const mine = generation
  ready.value = false
  try {
    const task = await openPdf(source)
    if (mine !== generation) return task.destroy()
    loadingTask = task
    const pdf = await task.promise
    const page = await pdf.getPage(1)
    if (mine !== generation || !canvasEl.value) return
    const drawing = drawPage(page, canvasEl.value, scaleForWidth(page, props.width))
    renderTask = drawing.task
    await drawing.task.promise
    if (mine !== generation) return
    ready.value = true
    emit('loaded', { pages: pdf.numPages })
  } catch (error) {
    if (mine !== generation || error?.name === 'RenderingCancelledException') return
    emit('failed', error)
  }
}

watch(() => props.source, draw, { immediate: true, flush: 'post' })
onBeforeUnmount(stop)
</script>
