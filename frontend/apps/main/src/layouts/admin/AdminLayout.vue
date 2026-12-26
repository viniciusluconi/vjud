<template>
  <div class="overflow-y-auto overscroll-contain min-h-0 flex-1">
    <div class="admin-content p-4 sm:p-6 min-h-full flex flex-col">
      <div
        class="flex flex-col items-center justify-center flex-grow"
        v-if="$route.name === 'admin'"
      >
        <div>{{ $t('admin.empty') }}</div>
      </div>
      <div class="flex-grow flex flex-col">
        <router-view :key="pageKey" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
// The same page serves the new record and each saved one: a page of its own for each, so that no form opens
// with what another one had.
const pageKey = computed(() =>
  [route.name, route.params.id, route.params.system].filter(Boolean).join('/')
)
</script>

<style scoped>
.admin-content {
  container-type: inline-size;
}
</style>
