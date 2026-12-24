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
        class="bg-background text-primary"
        :class="variant === 'chat' ? CHAT_BUTTON_CLASS : 'shadow-lg'"
        :aria-label="$t('globals.messages.scrollToBottom')"
        @click="$emit('scroll-to-bottom')"
      >
        <IconExpandMore aria-hidden="true" />
      </Button>
      <span
        v-if="unreadCount > 0"
        class="absolute -top-1 -right-1 min-w-[20px] h-5 px-1.5 rounded-full bg-primary text-primary-foreground text-xs font-medium flex items-center justify-center"
      >
        {{ unreadCount }}
      </span>
    </div>
  </Transition>
</template>

<script setup>
import IconExpandMore from '~icons/material-symbols/expand-more'
import { Button } from '@shared-ui/components/ui/button'

// WhatsApp Web's button: 44px, without a border, over a short shadow.
const CHAT_BUTTON_CLASS =
  'size-11 border-0 shadow-[0_1px_1px_rgb(10_10_10/0.06),0_2px_5px_rgb(10_10_10/0.2)]'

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
