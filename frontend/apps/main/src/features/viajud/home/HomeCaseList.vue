<template>
  <ul class="-mx-2">
    <li v-for="row in rows" :key="row.key">
      <router-link
        :to="{ name: 'viajud-case', params: { id: row.id } }"
        class="flex items-center gap-3 rounded-lg px-2 py-2 text-sm outline-none transition-colors hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span class="min-w-0 flex-1">
          <span class="block truncate font-semibold tabular-nums">{{ row.number }}</span>
          <span class="line-clamp-2 text-xs text-muted-foreground" :title="row.text">{{
            row.text
          }}</span>
        </span>
        <span class="shrink-0 text-right">
          <slot :row="row" />
        </span>
      </router-link>
    </li>
  </ul>
</template>

<script setup>
defineProps({
  // [{ key, id, number, text, … }]
  rows: { type: Array, required: true }
})
</script>
