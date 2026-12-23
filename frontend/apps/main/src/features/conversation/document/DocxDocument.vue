<template>
  <!-- A Word file's pages, drawn by docx-preview inside a frame of their own. The frame runs no
       script and loads nothing from outside, so a file sent by anyone cannot act on the app. -->
  <div ref="rootEl" class="relative size-full" v-on="besidePages">
    <iframe
      ref="frameEl"
      class="size-full border-0"
      :class="{ invisible: state !== 'ready' }"
      :title="label"
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
    />
    <div v-if="state === 'loading'" class="absolute inset-0 flex items-center justify-center">
      <IconProgressActivity class="size-7 animate-spin text-muted-foreground" aria-hidden="true" />
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import IconProgressActivity from '~icons/material-symbols/progress-activity-outline-rounded'
import { clickBeside } from './clickBeside'

const props = defineProps({
  // The Word file's address.
  src: { type: String, required: true },
  label: { type: String, default: '' }
})
// outside: a click on the grey around the pages.
const emit = defineEmits(['failed', 'escape', 'outside'])

const rootEl = ref(null)
const frameEl = ref(null)
const state = ref('loading')
let closed = false
let started = false

// Images and fonts come from the file itself, as data addresses; nothing else may load.
const POLICY =
  "default-src 'none'; img-src data: blob:; font-src data: blob:; style-src 'unsafe-inline'"

// The pages sit on the viewer's grey, white with a hairline and a soft shadow, like the PDF pages.
// The frame's scrollbar follows the app's theme; the pages stay light.
const shell = (background, dark) => `<!doctype html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${POLICY}">
<style>
html { color-scheme: ${dark ? 'dark' : 'light'}; }
html, body { margin: 0; background: ${background}; }
body { padding: 24px 24px 8px; color: #000; }
section.docx { color-scheme: light; }
.docx-wrapper { background: transparent !important; padding: 0 !important; }
.docx-wrapper > section.docx {
  margin: 0 auto 16px !important;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.08), 0 1px 3px rgba(11, 20, 26, 0.16) !important;
}
</style></head>
<body><div id="docx-styles"></div><div id="docx-body"></div></body></html>`

// Web, mail and phone links open outside the app; any other link from the file loses its address.
const SAFE_LINK = /^(https?:|mailto:|tel:)/i
const cleanLinks = (root) => {
  for (const link of root.querySelectorAll('a[href]')) {
    const href = (link.getAttribute('href') || '').trim()
    if (SAFE_LINK.test(href)) {
      link.setAttribute('target', '_blank')
      link.setAttribute('rel', 'noopener noreferrer')
    } else if (!href.startsWith('#')) {
      link.removeAttribute('href')
    }
  }
  root.querySelectorAll('iframe, object, embed, script').forEach((el) => el.remove())
}

// Word files name fonts many computers lack, such as Calibri or Aptos, with nothing after them, so
// the browser would fall back to a serif font. Each list of fonts gets the generic family of its kind.
const GENERIC_FAMILY = /(^|,)\s*(serif|sans-serif|monospace|cursive|fantasy|system-ui)\s*$/i
const SERIF_FONTS = /times|cambria|georgia|garamond|book antiqua|palatino/i
const MONO_FONTS = /courier|consolas|mono/i
const withFallback = (family) => {
  if (!family || GENERIC_FAMILY.test(family)) return family
  const generic = MONO_FONTS.test(family) ? 'monospace' : SERIF_FONTS.test(family) ? 'serif' : 'sans-serif'
  return `${family}, ${generic}`
}
const addFontFallbacks = (doc, root) => {
  for (const sheet of doc.styleSheets) {
    for (const rule of sheet.cssRules) {
      // Style rules only: a font the file carries is declared under its own name.
      if (rule.selectorText && rule.style.fontFamily) {
        rule.style.fontFamily = withFallback(rule.style.fontFamily)
      }
    }
  }
  for (const el of root.querySelectorAll('[style*="font-family"]')) {
    el.style.fontFamily = withFallback(el.style.fontFamily)
  }
}

// Escape inside the frame closes the viewer too.
const onFrameKeydown = (event) => {
  if (event.key === 'Escape') emit('escape')
}

const besidePages = clickBeside(
  () => emit('outside'),
  (event) => !event.target.closest('section.docx')
)

// Keys and clicks inside the frame never reach the page around it, so its own document listens for them.
const frameListeners = Object.entries({ keydown: onFrameKeydown, ...besidePages })

// The empty frame's own load can come first in some browsers; drawing waits for the shell.
const render = async () => {
  const doc = frameEl.value?.contentDocument
  const body = doc?.getElementById('docx-body')
  if (!body || started) return
  started = true
  for (const [type, listener] of frameListeners) doc.addEventListener(type, listener)
  try {
    const [response, { renderAsync }] = await Promise.all([
      fetch(props.src, { credentials: 'same-origin' }),
      import('docx-preview')
    ])
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const file = await response.blob()
    if (closed) return
    await renderAsync(file, body, doc.getElementById('docx-styles'), {
      className: 'docx',
      inWrapper: true,
      breakPages: true,
      ignoreLastRenderedPageBreak: true,
      // Embedded HTML would run as a page of its own; comments and tracked changes stay out.
      renderAltChunks: false,
      renderComments: false,
      renderChanges: false,
      useBase64URL: true
    })
    if (closed) return
    cleanLinks(body)
    addFontFallbacks(doc, body)
    state.value = 'ready'
  } catch (error) {
    if (closed) return
    state.value = 'failed'
    emit('failed', error)
  }
}

onMounted(() => {
  const frame = frameEl.value
  frame.addEventListener('load', render)
  const background = getComputedStyle(rootEl.value.parentElement || rootEl.value).backgroundColor
  const dark = document.documentElement.classList.contains('dark')
  frame.srcdoc = shell(background && background !== 'rgba(0, 0, 0, 0)' ? background : '#fff', dark)
})

onBeforeUnmount(() => {
  closed = true
  frameEl.value?.removeEventListener('load', render)
  const doc = frameEl.value?.contentDocument
  for (const [type, listener] of frameListeners) doc?.removeEventListener(type, listener)
})
</script>
