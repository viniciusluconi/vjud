<script setup>
import { computed, useSlots } from 'vue'
import { AvatarFallback } from 'radix-vue'
import IconGroupFilled from '~icons/material-symbols/group-rounded'
import IconPersonFilled from '~icons/material-symbols/person-rounded'
import { avatarColor } from '../../../utils/avatar'

const props = defineProps({
  delayMs: { type: Number, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  // The name the colour comes from. Without it, the slot's text stands in.
  name: { type: String, required: false, default: undefined },
  // A team or group shows WhatsApp's group icon instead of the person.
  group: { type: Boolean, required: false, default: false },
  // Letters shown in place of the icon.
  text: { type: String, required: false, default: '' }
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
  <!-- WhatsApp Web's placeholder: the colour's surface with a person, or a group for teams. -->
  <AvatarFallback
    v-bind="forwarded"
    class="avatar-placeholder flex size-full items-center justify-center rounded-[inherit]"
    :style="colorStyle"
  >
    <span v-if="text" class="avatar-placeholder-text" aria-hidden="true">{{ text }}</span>
    <component
      v-else
      :is="group ? IconGroupFilled : IconPersonFilled"
      class="avatar-placeholder-icon"
      aria-hidden="true"
    />
  </AvatarFallback>
</template>

<style scoped>
.avatar-placeholder {
  container-type: size;
  background-color: var(--avatar-surface);
  color: var(--avatar-content);
  box-shadow: inset 0 0 0 1px var(--avatar-outline);
}

/* As in WhatsApp Web: 18px on a 40px avatar, 22px on 48px and 54px on 120px. */
.avatar-placeholder-icon {
  width: round(45cqw, 1px);
  height: round(45cqw, 1px);
}

.avatar-placeholder-text {
  font-size: 40cqw;
  font-weight: 600;
  line-height: 1;
}
</style>
