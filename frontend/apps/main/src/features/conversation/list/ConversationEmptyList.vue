<template>
  <div class="flex flex-col items-center justify-center h-64 px-6 text-center select-none">
    <component :is="icon" class="size-10 text-muted-foreground opacity-50" />
    <p class="mt-5 text-base leading-6 text-foreground">
      {{ title }}
    </p>
    <p v-if="message" class="mt-1 max-w-[15rem] text-sm leading-5 text-muted-foreground">
      {{ message }}
    </p>
    <slot />
  </div>
</template>

<script setup>
defineProps({
  icon: {
    type: Function,
    required: true
  },
  title: {
    type: String,
    required: true
  },
  message: {
    type: String,
    default: ''
  }
})
</script>
