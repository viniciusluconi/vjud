<template>
  <!-- An answer's text. The server escapes it, so it is safe to insert. -->
  <div
    class="juno-answer min-w-0 break-words [overflow-wrap:anywhere]"
    :class="{ 'juno-answer-meta': roomForMeta }"
    @click="onClick"
    v-html="dressed"
  />
</template>

<script setup>
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { copyText } from '@main/features/viajud/lib/clipboard'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useEmitter } from '@main/composables/useEmitter'
import { dressAnswer } from './answerHTML'

const props = defineProps({
  html: { type: String, default: '' },
  // Still being written: the words that arrive from now on fade in.
  live: { type: Boolean, default: false },
  // The time sits at the end of the last line.
  roomForMeta: { type: Boolean, default: false }
})

const { t } = useI18n()
const router = useRouter()
const emitter = useEmitter()

const dressed = ref('')
const seen = props.live ? [] : null
let opened = false
watch(
  () => props.html,
  (html) => {
    // What was already written when the conversation opened does not fade.
    const now = performance.now()
    dressed.value = dressAnswer(html, { copyLabel: t('globals.terms.copy'), seen, now: opened ? now : now - 1e6 })
    opened = true
  },
  { immediate: true }
)

const onClick = async (event) => {
  const copy = event.target.closest('[data-copy-code]')
  if (copy) {
    const copied = await copyText(copy.closest('.juno-code').querySelector('pre').textContent)
    if (copied) emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { description: t('globals.messages.copied') })
    return
  }
  const link = event.target.closest('a.juno-chip')
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return
  event.preventDefault()
  router.push(link.getAttribute('href'))
}
</script>

<style lang="scss">
// The answer is inserted HTML, which scoped styles would not reach.
.juno-answer {
  > * + * {
    margin-top: 8px;
  }

  > :is(ul, ol, blockquote, h1, h2, h3, h4, h5, h6, .juno-code, .juno-table),
  > :is(ul, ol, blockquote, .juno-code, .juno-table) + * {
    margin-top: 16px;
  }

  > :first-child {
    margin-top: 0;
  }

  :is(h1, h2, h3, h4, h5, h6) {
    font-weight: 600;
  }

  :is(h1, h2) {
    font-size: 1rem;
    line-height: 1.5rem;
  }

  :is(ul, ol) {
    padding-left: 20px;
  }

  ul {
    list-style: disc;
  }

  ol {
    list-style: decimal;
  }

  li {
    margin: 8px 0;
  }

  blockquote {
    padding-left: 0.5rem;
    border-left: 3px solid hsl(var(--muted-foreground) / 0.45);
  }

  hr {
    border-color: hsl(var(--border));
  }

  a {
    color: hsl(var(--primary));
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  // WhatsApp's source chip.
  a.juno-chip {
    margin: 0 2px;
    padding: 0 4px;
    border-radius: 4px;
    background-color: hsl(var(--foreground) / 0.06);
    color: hsl(var(--muted-foreground));
    font-size: 12px;
    font-weight: 600;
    line-height: 16px;
    text-decoration: none;
    white-space: nowrap;

    &:hover {
      background-color: hsl(var(--foreground) / 0.1);
      color: hsl(var(--foreground));
    }
  }

  code {
    padding: 0 4px;
    border-radius: 4px;
    background-color: hsl(var(--foreground) / 0.06);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13px;
  }

  .juno-code {
    overflow: hidden;
    border: 1px solid hsl(var(--border));
    border-radius: 8px;
    background-color: hsl(var(--card));

    pre {
      overflow-x: auto;
      padding: 0 16px 16px;
      font-size: 13px;
      line-height: 19.5px;
      white-space: pre;
    }

    code {
      padding: 0;
      background: none;
      white-space: pre;
    }
  }

  .juno-code-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
    padding: 8px 12px;
    color: hsl(var(--muted-foreground));
    font-size: 13px;
    letter-spacing: 0.5px;
    line-height: 16px;
    text-transform: uppercase;

    button {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border: 1px solid hsl(var(--border));
      border-radius: 9999px;

      &:hover {
        background-color: var(--chat-hover);
      }
    }

    svg {
      width: 16px;
      height: 16px;
    }
  }

  .juno-table {
    overflow-x: auto;
    border: 1px solid hsl(var(--border));
    border-radius: 8px;

    // The bubble squeezes the tables of e-mails; these scroll instead.
    table {
      width: 100%;
      max-width: none !important;
      border-collapse: collapse;
      table-layout: auto !important;
    }

    :is(th, td) {
      min-width: 88px;
      padding: 8px;
      border: 0 solid hsl(var(--border));
      overflow-wrap: normal;
      text-align: left;
      vertical-align: top;

      &:not(:last-child) {
        border-right-width: 1px;
      }
    }

    th {
      padding: 12px 8px;
      background-color: hsl(var(--foreground) / 0.04);
      font-weight: 600;
    }

    td {
      border-top-width: 1px;
    }
  }

  .juno-word {
    animation: juno-word 250ms ease-in both;
  }
}

// Keeps the end of the last line free for the time drawn over it, or a line of its own after a block.
.juno-answer-meta {
  > p:last-child::after {
    content: '';
    display: inline-block;
    width: var(--juno-meta, 52px);
    height: 1px;
  }

  &:has(> :last-child:not(p)) {
    padding-bottom: 18px;
  }

  &:empty {
    height: 18px;
  }
}

@keyframes juno-word {
  from {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .juno-answer .juno-word {
    animation: none;
  }
}
</style>
