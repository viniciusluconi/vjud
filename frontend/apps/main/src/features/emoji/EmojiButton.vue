<template>
  <!-- A composer's emoji button. Its panel opens centred on it and stays open while emoji are picked. -->
  <Popover v-model:open="open">
    <Tooltip>
      <TooltipTrigger as-child>
        <PopoverTrigger
          as-child
          @pointerdown="pointer = $event.pointerType"
          @mousedown="pointer === 'mouse' && $event.preventDefault()"
          @keydown="pointer = ''"
        >
          <slot :open="open">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="shrink-0 hover:bg-[var(--chat-hover)] hover:text-foreground"
              :class="open ? 'text-primary' : 'text-foreground'"
              :aria-label="t('globals.messages.addEmoji')"
            >
              <IconMood aria-hidden="true" />
            </Button>
          </slot>
        </PopoverTrigger>
      </TooltipTrigger>
      <TooltipContent>{{ t('globals.messages.addEmoji') }}</TooltipContent>
    </Tooltip>
    <PopoverContent
      side="top"
      :side-offset="13"
      :collision-padding="8"
      class="w-auto max-w-none overflow-visible rounded-none border-0 bg-transparent p-0 shadow-none"
      :aria-label="t('globals.messages.addEmoji')"
      @open-auto-focus.prevent="pointer || panelEl?.focus()"
      @close-auto-focus="(event) => pointer && event.preventDefault()"
      @focus-outside.prevent
    >
      <EmojiPanel ref="panelEl" @select="(emoji) => emit('select', emoji)" />
    </PopoverContent>
  </Popover>
</template>

<script setup>
import { ref } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import IconMood from '~icons/material-symbols/mood-outline'
import { Button } from '@shared-ui/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@shared-ui/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import EmojiPanel from './EmojiPanel.vue'

const emit = defineEmits(['select'])
const { t } = useI18n()

const open = defineModel('open', { type: Boolean, default: false })
const panelEl = ref(null)
// What opened it. With the mouse the cursor stays in the message; on a touch screen it leaves, so that the
// keyboard makes room for the panel; with the keyboard it goes to the search.
const pointer = ref('')

// Escape closes what is open here and nothing else: the composers use it too.
useEventListener(document, 'keydown', (event) => {
  if (!open.value || event.key !== 'Escape') return
  event.stopPropagation()
  if (!panelEl.value?.closeTones()) open.value = false
}, { capture: true })
</script>
