<template>
  <!-- A PDF's pages stacked on the viewer's grey, as WhatsApp's viewer shows them, with the page
       and zoom control floating at the bottom right. Pages are drawn as they come into view and
       let go far from it; their text can be selected and found with the browser's search. -->
  <div class="relative size-full" v-on="besidePages" @wheel="onWheel">
    <div
      ref="scroller"
      class="pdf-document absolute inset-0 overflow-auto outline-none"
      tabindex="0"
      :aria-label="label"
      @scroll.passive="onScroll"
    >
      <div v-if="sizes.length" class="flex w-max min-w-full flex-col items-center gap-4 px-6 py-6">
        <div
          v-for="(size, index) in sizes"
          :key="index"
          :ref="(el) => (pageEls[index] = el)"
          class="pdf-page relative shrink-0 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.08),0_1px_3px_rgba(11,20,26,0.16)]"
          :style="{
            width: `${size.width * scale}px`,
            height: `${size.height * scale}px`,
            '--total-scale-factor': scale,
            '--scale-round-x': '1px',
            '--scale-round-y': '1px'
          }"
          :data-page="index + 1"
        >
          <!-- The page's drawing goes in front of its text, put there once drawn. -->
          <div class="textLayer" />
        </div>
      </div>
    </div>

    <div v-if="!sizes.length" class="absolute inset-0 flex items-center justify-center">
      <IconProgressActivity class="size-7 animate-spin text-muted-foreground" aria-hidden="true" />
    </div>

    <div
      v-if="sizes.length"
      class="pdf-controls absolute bottom-6 right-6 z-10 flex w-11 flex-col items-center gap-0.5 rounded-full bg-card py-1.5 text-foreground shadow-[0_1px_3px_rgba(11,20,26,0.2),0_4px_12px_rgba(11,20,26,0.12)] dark:ring-1 dark:ring-white/10"
    >
      <input
        ref="pageField"
        :value="current"
        type="text"
        inputmode="numeric"
        class="h-8 w-8 rounded-md border border-border bg-background text-center text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :aria-label="t('conversation.document.pageNumber')"
        @keydown.enter.prevent="goToTyped"
        @change="goToTyped"
        @focus="$event.target.select()"
      />
      <span
        class="pb-1 pt-0.5 text-xs text-muted-foreground"
        :title="t('conversation.document.pages', { count: sizes.length }, sizes.length)"
      >
        / {{ sizes.length }}
      </span>
      <button
        v-for="control in controls"
        :key="control.label"
        type="button"
        class="flex size-8 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-[var(--chat-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
        :class="{ 'mt-1': control.gap }"
        :aria-label="control.label"
        :title="control.label"
        :disabled="control.disabled"
        @click="control.run"
      >
        <component :is="control.icon" class="size-5" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconAdd from '~icons/material-symbols/add-outline-rounded'
import IconExpandLess from '~icons/material-symbols/expand-less-rounded'
import IconExpandMore from '~icons/material-symbols/expand-more-rounded'
import IconProgressActivity from '~icons/material-symbols/progress-activity-outline-rounded'
import IconRemove from '~icons/material-symbols/remove-outline-rounded'
import { clickBeside } from './clickBeside'
import { drawPage, loadTextLayer, openPdf } from './pdf'

const props = defineProps({
  // The PDF's address.
  src: { type: String, required: true },
  label: { type: String, default: '' }
})
// outside: a click on the grey around the pages.
const emit = defineEmits(['failed', 'outside'])

const { t } = useI18n()

// WhatsApp's pages are at most about 1090px wide; the zoom steps scale that width.
const MAX_FIT_WIDTH = 1090
const SIDE_PADDING = 48
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3]
// How far the wheel turns for a zoom step: less than a notch of any mouse.
const WHEEL_STEP_PX = 40
const WHEEL_LINE_PX = 16

const scroller = ref(null)
const pageField = ref(null)
const pageEls = []
// Each page's size at scale 1, in PDF points.
const sizes = shallowRef([])
const fitWidth = ref(0)
const zoom = ref(1)
const current = ref(1)

let loadingTask = null
let closed = false
const pages = []
// What each page shows: its drawing and the scale it was made at, the drawing on its way and its
// text layer. The text layer follows the zoom by itself, through --total-scale-factor.
const drawn = new Map()
const visible = new Set()
let observer = null
let resizeObserver = null

const scale = computed(() => {
  const widest = Math.max(...sizes.value.map((size) => size.width), 1)
  return fitWidth.value > 0 ? (fitWidth.value * zoom.value) / widest : 1
})

// Resizing and zooming keep the reader at the same place on the same page. With a point of the
// window, as in zooming with the wheel, what is under it stays under it.
const keepPlace = async (change, point) => {
  const view = scroller.value
  if (point) {
    const els = pageEls.filter(Boolean)
    const under = els.find((el) => el.getBoundingClientRect().bottom >= point.y) ?? els.at(-1)
    const before = under.getBoundingClientRect()
    const across = (point.x - before.left) / before.width
    const down = (point.y - before.top) / before.height
    change()
    await nextTick()
    const after = under.getBoundingClientRect()
    view.scrollLeft += after.left + across * after.width - point.x
    view.scrollTop += after.top + down * after.height - point.y
    return
  }
  const el = pageEls[current.value - 1]
  const within = el ? (view.scrollTop - el.offsetTop) / el.offsetHeight : 0
  change()
  await nextTick()
  if (el) view.scrollTop = el.offsetTop + within * el.offsetHeight
}

const measure = () => {
  const width = scroller.value?.clientWidth
  // Without a width it is in a tab that was left, and comes back as it was.
  if (!width) return
  const fit = Math.max(Math.min(width - SIDE_PADDING, MAX_FIT_WIDTH), 120)
  if (fit !== fitWidth.value) keepPlace(() => (fitWidth.value = fit))
}

// A zero-sized canvas hands its memory back.
const release = (canvas) => {
  if (!canvas) return
  canvas.width = 0
  canvas.height = 0
  canvas.remove()
}

const clearPage = (index) => {
  const state = drawn.get(index)
  if (!state) return
  drawn.delete(index)
  state.render?.cancel()
  state.text?.cancel()
  release(state.pending)
  release(state.canvas)
  pageEls[index]?.querySelector('.textLayer')?.replaceChildren()
}

// A page keeps its last drawing, stretched, until the drawing at the new scale is done.
const renderPage = async (index) => {
  const el = pageEls[index]
  const page = pages[index]
  if (!el || !page) return
  const at = scale.value
  let state = drawn.get(index)
  if (state?.scale === at) return
  if (!state) {
    state = { scale: 0, canvas: null, pending: null, render: null, text: null }
    drawn.set(index, state)
  }
  state.render?.cancel()
  release(state.pending)
  state.scale = at
  const canvas = document.createElement('canvas')
  canvas.className = 'absolute inset-0 size-full'
  state.pending = canvas
  const { task, viewport } = drawPage(page, canvas, at)
  state.render = task
  try {
    await task.promise
  } catch {
    // A newer drawing took its place, or the page left; a page that cannot be drawn stays white.
    if (state.pending === canvas) state.pending = null
    release(canvas)
    return
  }
  if (drawn.get(index) !== state || state.pending !== canvas) return release(canvas)
  state.pending = null
  state.render = null
  release(state.canvas)
  state.canvas = canvas
  el.prepend(canvas)
  if (state.text) return
  try {
    const TextLayer = await loadTextLayer()
    if (drawn.get(index) !== state) return
    const container = el.querySelector('.textLayer')
    state.text = new TextLayer({ textContentSource: page.streamTextContent(), container, viewport })
    await state.text.render()
  } catch {
    // Without its text layer the page still shows; its text just cannot be selected.
  }
}

// Visible pages are drawn again at the new scale; the rest are drawn when they come into view.
const renderVisible = () => {
  for (const index of visible) renderPage(index)
}

const observePages = () => {
  observer?.disconnect()
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const index = Number(entry.target.dataset.page) - 1
        if (entry.isIntersecting) {
          visible.add(index)
          renderPage(index)
        } else {
          visible.delete(index)
          clearPage(index)
        }
      }
    },
    // Pages a screen above and below are ready before the scroll reaches them.
    { root: scroller.value, rootMargin: '100% 0px' }
  )
  pageEls.forEach((el) => el && observer.observe(el))
}

// The current page is the one across the top third of the view.
let scrollFrame = 0
const onScroll = () => {
  if (scrollFrame) return
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0
    const view = scroller.value
    if (!view) return
    const line = view.scrollTop + view.clientHeight / 3
    const index = pageEls.findIndex((el) => el && el.offsetTop + el.offsetHeight >= line)
    current.value = index < 0 ? sizes.value.length : index + 1
  })
}

const goToPage = (number) => {
  if (!sizes.value.length) return
  const index = Math.min(Math.max(Math.round(number) || 1, 1), sizes.value.length) - 1
  const el = pageEls[index]
  if (el) scroller.value?.scrollTo({ top: el.offsetTop - 16 })
  current.value = index + 1
}

const goToTyped = (event) => {
  goToPage(Number(event.target.value))
  event.target.value = current.value
}

// Leaving the page field with another number typed takes the reader there and does nothing else.
const besidePages = clickBeside(
  () => emit('outside'),
  (event) =>
    !event.target.closest('.pdf-page, .pdf-controls') &&
    (!pageField.value || pageField.value.value === String(current.value))
)

const setZoom = async (next, point) => {
  await keepPlace(() => (zoom.value = next), point)
  renderVisible()
}
const zoomIn = (point) => {
  const next = ZOOM_STEPS.find((step) => step > zoom.value)
  if (next) setZoom(next, point)
}
const zoomOut = (point) => {
  const next = [...ZOOM_STEPS].reverse().find((step) => step < zoom.value)
  if (next) setZoom(next, point)
}

// Ctrl and the mouse wheel zoom the PDF, not the whole app, one step per notch. Pinching on a
// touchpad arrives the same way in many small moves, which add up to a step.
let wheelDelta = 0
const onWheel = (event) => {
  if (!event.ctrlKey) {
    wheelDelta = 0
    return
  }
  event.preventDefault()
  if (!sizes.value.length || !event.deltaY) return
  // Firefox can report lines instead of pixels.
  const delta = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : event.deltaY * WHEEL_LINE_PX
  if (Math.sign(delta) !== Math.sign(wheelDelta)) wheelDelta = 0
  wheelDelta += delta
  if (Math.abs(wheelDelta) < WHEEL_STEP_PX) return
  const zoomStep = wheelDelta < 0 ? zoomIn : zoomOut
  wheelDelta = 0
  zoomStep({ x: event.clientX, y: event.clientY })
}

const controls = computed(() => [
  {
    label: t('conversation.document.previousPage'),
    icon: IconExpandLess,
    disabled: current.value <= 1,
    run: () => goToPage(current.value - 1)
  },
  {
    label: t('conversation.document.nextPage'),
    icon: IconExpandMore,
    disabled: current.value >= sizes.value.length,
    run: () => goToPage(current.value + 1)
  },
  {
    label: t('conversation.document.zoomIn'),
    icon: IconAdd,
    disabled: zoom.value >= ZOOM_STEPS[ZOOM_STEPS.length - 1],
    run: () => zoomIn(),
    gap: true
  },
  {
    label: t('conversation.document.zoomOut'),
    icon: IconRemove,
    disabled: zoom.value <= ZOOM_STEPS[0],
    run: () => zoomOut()
  }
])

let resizeTimer = 0
watch(fitWidth, () => {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(renderVisible, 150)
})

const load = async () => {
  try {
    const task = await openPdf(props.src)
    // Closed while the library loaded.
    if (closed) return task.destroy()
    loadingTask = task
    const pdf = await task.promise
    const numbers = Array.from({ length: pdf.numPages }, (_, index) => index + 1)
    pages.push(...(await Promise.all(numbers.map((number) => pdf.getPage(number)))))
    if (closed) return
    measure()
    sizes.value = pages.map((page) => {
      const { width, height } = page.getViewport({ scale: 1 })
      return { width, height }
    })
    await nextTick()
    observePages()
    scroller.value?.focus({ preventScroll: true })
  } catch (error) {
    if (!closed) emit('failed', error)
  }
}

onMounted(() => {
  resizeObserver = new ResizeObserver(measure)
  resizeObserver.observe(scroller.value)
  load()
})

onBeforeUnmount(() => {
  closed = true
  observer?.disconnect()
  resizeObserver?.disconnect()
  cancelAnimationFrame(scrollFrame)
  clearTimeout(resizeTimer)
  for (const index of [...drawn.keys()]) clearPage(index)
  loadingTask?.destroy()
})
</script>

<style lang="scss">
// The text layer PDF.js lays over each page, after its pdf_viewer.css: transparent text where the
// page's text is drawn, for selecting, copying and finding it.
.pdf-page .textLayer {
  position: absolute;
  inset: 0;
  overflow: clip;
  opacity: 1;
  line-height: 1;
  text-align: initial;
  letter-spacing: normal;
  word-spacing: normal;
  text-size-adjust: none;
  forced-color-adjust: none;
  transform-origin: 0 0;
  caret-color: CanvasText;
  z-index: 0;

  --min-font-size: 1;
  --text-scale-factor: calc(var(--total-scale-factor) * var(--min-font-size));
  --min-font-size-inv: calc(1 / var(--min-font-size));

  :is(span, br) {
    color: transparent;
    position: absolute;
    white-space: pre;
    cursor: text;
    transform-origin: 0% 0%;
    user-select: text;
  }

  > :not(.markedContent),
  .markedContent span:not(.markedContent) {
    z-index: 1;
    --font-height: 0;
    font-size: calc(var(--text-scale-factor) * var(--font-height));
    --scale-x: 1;
    --rotate: 0deg;
    transform: rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv));
  }

  .markedContent {
    display: contents;
  }

  span[role='img'] {
    user-select: none;
    cursor: default;
  }

  ::selection {
    background: rgba(0, 0, 255, 0.25);
    background: color-mix(in srgb, AccentColor, transparent 50%);
    color: transparent;
  }

  br::selection {
    background: transparent;
  }

  .endOfContent {
    display: block;
    position: absolute;
    inset: 100% 0 0;
    z-index: 0;
    cursor: default;
    user-select: none;
  }

  &.selecting .endOfContent {
    top: 0;
  }
}
</style>
