<template>
  <Transition
    enter-active-class="transition ease-out duration-200"
    enter-from-class="opacity-0 translate-y-1"
    enter-to-class="opacity-100 translate-y-0"
    leave-active-class="transition ease-out duration-150"
    leave-from-class="opacity-100 translate-y-0"
    leave-to-class="opacity-0 translate-y-1"
  >
    <div
      v-show="!isAtBottom"
      class="absolute z-10"
      :class="variant === 'chat' ? 'bottom-[17px] right-[15px]' : 'bottom-5 right-6'"
      :style="bottomOffset ? { bottom: `calc(1.25rem + ${bottomOffset}px)` } : null"
    >
      <Button
        type="button"
        variant="outline"
        size="icon"
        class="bg-[var(--chat-composer)] text-muted-foreground"
        :class="variant === 'chat' ? CHAT_BUTTON_CLASS : 'shadow-float'"
        :aria-label="$t('globals.messages.scrollToBottom')"
        @click="$emit('scroll-to-bottom')"
      >
        <IconExpandMore aria-hidden="true" />
      </Button>
      <span
        v-if="unreadCount > 0"
        class="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold tabular-nums text-primary-foreground"
      >
        {{ unreadCount }}
      </span>
    </div>
  </Transition>
</template>

<script setup>
import IconExpandMore from '~icons/material-symbols/expand-more-rounded'
import { Button } from '@shared-ui/components/ui/button'

// WhatsApp Web's button: 44px, without a border, over a short shadow.
const CHAT_BUTTON_CLASS =
  'size-11 border-0 shadow-float'

defineProps({
  // 'chat' is the agent's conversation, measured from WhatsApp Web.
  variant: { type: String, default: 'default' },
  isAtBottom: {
    type: Boolean,
    required: true
  },
  unreadCount: {
    type: Number,
    default: 0
  },
  // Extra space to keep above content that floats over the bottom of the list (e.g. quick replies).
  bottomOffset: {
    type: Number,
    default: 0
  }
})

defineEmits(['scroll-to-bottom'])
</script>
