<template>
  <a
    :href="announcement.url"
    target="_blank"
    rel="noopener noreferrer"
    class="ld-card block overflow-hidden no-underline transition-colors can-hover:hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <img
      v-if="announcement.image_url"
      :src="announcement.image_url"
      :alt="announcement.title"
      class="h-auto w-full border-b border-border"
    />
    <div class="px-5 py-4 text-sm leading-[21px]">
      <div class="font-semibold text-foreground">{{ announcement.title }}</div>
      <div v-if="announcement.description" class="mt-0.5 text-muted-foreground">
        {{ announcement.description }}
      </div>
    </div>
  </a>
</template>

<script setup>
defineProps({
  announcement: {
    type: Object,
    required: true
  }
})
</script>
