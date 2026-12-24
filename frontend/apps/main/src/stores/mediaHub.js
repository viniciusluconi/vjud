import { defineStore } from 'pinia'
import { ref } from 'vue'

// WhatsApp Web's "Media" dialog, opened from the rail over whatever page is on screen.
export const useMediaHubStore = defineStore('mediaHub', () => {
  const isOpen = ref(false)

  function open () {
    isOpen.value = true
  }

  function close () {
    isOpen.value = false
  }

  return { isOpen, open, close }
})
