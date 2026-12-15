<script setup>
import { computed, useSlots } from 'vue'
import { AvatarFallback } from 'radix-vue'
import {
  AVATAR_GROUP_PATH,
  AVATAR_PERSON_PATH,
  avatarColor,
  avatarLetter
} from '../../../utils/avatar'

const props = defineProps({
  delayMs: { type: Number, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  // The name the colour and letter come from. Without it, the slot's text stands in.
  name: { type: String, required: false, default: undefined },
  // A team or group shows WhatsApp's group icon instead of a letter.
  group: { type: Boolean, required: false, default: false }
})

const slots = useSlots()

const slotText = () => {
  const collect = (nodes) =>
    (nodes || [])
      .map((node) => {
        if (typeof node === 'string') return node
        if (typeof node?.children === 'string') return node.children
        if (Array.isArray(node?.children)) return collect(node.children)
        return ''
      })
      .join('')
  return collect(slots.default?.()).trim()
}

const label = computed(() => (props.name !== undefined ? props.name : slotText()))
const letter = computed(() => (props.group ? '' : avatarLetter(label.value)))
const colorStyle = computed(() => {
  const color = avatarColor(label.value)
  return {
    '--avatar-surface': `var(--avatar-${color}-surface)`,
    '--avatar-content': `var(--avatar-${color}-content)`
  }
})
const forwarded = computed(() => ({ delayMs: props.delayMs, asChild: props.asChild, as: props.as }))
</script>

<template>
  <!-- WhatsApp Web's placeholder: the colour's surface with its letter, or a person or group. -->
  <AvatarFallback
    v-bind="forwarded"
    class="avatar-placeholder flex size-full items-center justify-center rounded-[inherit]"
    :style="colorStyle"
  >
    <span v-if="letter" class="avatar-placeholder-letter" aria-hidden="true">{{ letter }}</span>
    <svg v-else class="avatar-placeholder-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path :d="group ? AVATAR_GROUP_PATH : AVATAR_PERSON_PATH" fill="currentColor" />
    </svg>
  </AvatarFallback>
</template>

<style scoped>
.avatar-placeholder {
  container-type: size;
  background-color: var(--avatar-surface);
  color: var(--avatar-content);
  box-shadow: inset 0 0 0 1px var(--avatar-outline);
}

/* WhatsApp's 48px avatar holds a 20px letter and a 22px icon. */
.avatar-placeholder-letter {
  font-size: 41.6cqw;
  font-weight: 500;
  line-height: 1;
}

.avatar-placeholder-icon {
  width: 45.8cqw;
  height: 45.8cqw;
}
</style>
