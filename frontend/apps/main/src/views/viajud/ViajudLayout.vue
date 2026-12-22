<template>
  <div class="min-h-0">
    <router-view />
    <ViajudDialogs />
  </div>
</template>

<script setup>
import { onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useViajudStore } from '@main/stores/viajud'
import ViajudDialogs from '@main/features/viajud/components/ViajudDialogs.vue'
import { provideViajudActions } from '@main/features/viajud/composables/useViajudActions'
import { useViajudEvents } from '@main/features/viajud/composables/useViajudEvents'
import { useViajudToast } from '@main/features/viajud/composables/useViajudToast'

const store = useViajudStore()
const route = useRoute()
const toast = useViajudToast()
provideViajudActions()

// The home and the notices bring the lists with them; the other screens need the summary only for the
// sidebar's counts.
const SCREENS_WITH_LISTS = ['viajud-home', 'viajud-notices']
const refreshCounts = async () => {
  if (SCREENS_WITH_LISTS.includes(route.name)) return
  try {
    await store.fetchHome()
  } catch {
    // The counts are a convenience: the screen shows its own errors.
  }
}

onMounted(async () => {
  try {
    await store.fetchState()
  } catch (error) {
    toast.error(error)
  }
  if (!Object.keys(store.lists).length) refreshCounts()
})

useViajudEvents(({ lists, all }) => {
  if (lists.size || all) refreshCounts()
})
</script>
