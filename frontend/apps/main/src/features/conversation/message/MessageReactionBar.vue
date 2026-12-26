<template>
  <!-- WhatsApp's quick reactions: six emoji and a plus for the rest, on a white pill. -->
  <div
    class="flex items-center gap-0.5 rounded-full border bg-popover p-1 shadow-menu"
    role="group"
    :aria-label="$t('conversation.message.react')"
  >
    <component
      :is="itemComponent"
      v-for="emoji in QUICK_REACTIONS"
      :key="emoji"
      v-bind="itemProps"
      class="flex size-8 items-center justify-center rounded-full text-[22px] leading-none outline-none transition-[background-color,transform] hover:scale-110 hover:bg-[var(--chat-hover)] focus-visible:bg-[var(--chat-hover)] data-[highlighted]:bg-[var(--chat-hover)] motion-reduce:hover:scale-100"
      :class="{ 'bg-[var(--chat-selected)]': emoji === current }"
      :aria-label="emoji"
      :aria-pressed="emoji === current"
      @click="!menuItem && pick(emoji)"
      @select="pick(emoji)"
    >
      {{ emoji }}
    </component>
    <component
      :is="itemComponent"
      v-bind="itemProps"
      class="flex size-8 items-center justify-center rounded-full text-foreground outline-none transition-colors hover:bg-[var(--chat-hover)] focus-visible:bg-[var(--chat-hover)] data-[highlighted]:bg-[var(--chat-hover)]"
      :aria-label="$t('conversation.reactions.more')"
      @click="!menuItem && emit('more')"
      @select="emit('more')"
    >
      <IconAdd class="size-5" aria-hidden="true" />
    </component>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import IconAdd from '~icons/material-symbols/add-outline-rounded'
import { QUICK_REACTIONS } from './messageActions.js'

const props = defineProps({
  // The business's current reaction, picked again to take it back.
  current: { type: String, default: '' },
  // Inside the message menu the emoji are that menu's items, so the arrow keys reach them.
  menuItem: { type: [Object, Function], default: null }
})
const emit = defineEmits(['select', 'more'])

// A menu item reports a pick through select, a plain button through click.
const itemComponent = computed(() => props.menuItem || 'button')
const itemProps = computed(() => (props.menuItem ? { as: 'button' } : { type: 'button' }))

// Picking the current reaction again takes it back, as in WhatsApp.
const pick = (emoji) => emit('select', emoji === props.current ? '' : emoji)
</script>
