<template>
  <section class="box min-w-0 bg-card">
    <header
      v-if="title || $slots.actions"
      class="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pt-3 sm:px-5"
    >
      <component :is="level" class="ui-heading flex items-center gap-2">
        {{ title }}
        <span v-if="count !== null" class="text-sm font-normal tabular-nums text-muted-foreground">
          {{ count }}
        </span>
      </component>
      <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2">
        <slot name="actions" />
      </div>
    </header>
    <div :class="flush ? 'pt-2' : 'px-4 pb-4 pt-2 sm:px-5 sm:pb-5'"><slot /></div>
  </section>
</template>

<script setup>
defineProps({
  title: { type: String, default: '' },
  count: { type: [Number, String], default: null },
  level: { type: String, default: 'h2' },
  // The content reaches the edges, such as a table.
  flush: { type: Boolean, default: false }
})
</script>
