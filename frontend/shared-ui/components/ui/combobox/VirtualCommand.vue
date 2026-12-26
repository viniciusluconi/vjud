<script setup>
import {
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxRoot,
  ComboboxViewport,
  ComboboxVirtualizer
} from 'reka-ui'
import { MENU_ROW } from '@shared-ui/lib/surfaces'

defineProps({
  items: { type: Array, required: true },
  modelValue: Object,
  placeholder: String
})
const emit = defineEmits(['select', 'blur'])
const searchTerm = defineModel('searchTerm', { type: String, default: '' })
</script>

<template>
  <ComboboxRoot
    :model-value="modelValue"
    :open="true"
    ignore-filter
    @update:model-value="emit('select', $event)"
  >
    <ComboboxInput
      v-model="searchTerm"
      :display-value="() => searchTerm"
      :placeholder="placeholder"
      :aria-label="placeholder"
      @blur="emit('blur', $event)"
      class="flex h-11 w-full border-b bg-transparent px-4 text-sm outline-none placeholder:text-muted-foreground"
    />
    <div v-if="!items.length" class="px-4 py-6 text-center text-sm text-muted-foreground">
      {{ $t('globals.messages.notFound') }}
    </div>
    <ComboboxContent>
      <ComboboxViewport class="h-[300px] overflow-y-auto overflow-x-hidden p-1">
        <ComboboxVirtualizer
          v-slot="{ option }"
          :options="items"
          :estimate-size="36"
          :text-content="(item) => item.label"
        >
          <ComboboxItem
            :key="option.value"
            :value="option"
            :class="[MENU_ROW, 'h-9 w-full cursor-pointer data-[highlighted]:bg-[var(--chat-hover)]']"
          >
            <slot :item="option">{{ option.label }}</slot>
          </ComboboxItem>
        </ComboboxVirtualizer>
      </ComboboxViewport>
    </ComboboxContent>
  </ComboboxRoot>
</template>
