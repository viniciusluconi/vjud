<template>
  <div class="flex flex-col items-center justify-center gap-1.5 px-4 py-10 text-center">
    <component :is="icon" class="mb-1 size-8 text-muted-foreground/50" aria-hidden="true" />
    <p class="ui-subheading">{{ title }}</p>
    <p v-if="description" class="ui-description max-w-md text-muted-foreground">
      {{ description }}
    </p>
    <div v-if="$slots.default" class="mt-2"><slot /></div>
  </div>
</template>

<script setup>
defineProps({
  icon: { type: [Object, Function], required: true },
  title: { type: String, required: true },
  description: { type: String, default: '' }
})
</script>
