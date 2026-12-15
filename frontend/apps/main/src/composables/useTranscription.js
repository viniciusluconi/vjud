import { ref } from 'vue'
import api from '@/api'

// Whether voice messages can be transcribed, asked once per page load and shared by every player.
const enabled = ref(false)
let request = null

export function useTranscription () {
  if (!request) {
    request = api
      .getTranscriptionStatus()
      .then((resp) => {
        enabled.value = !!resp.data?.data?.enabled
      })
      .catch(() => {
        // Ask again on the next player, e.g. after a dropped connection.
        request = null
      })
  }
  return { enabled }
}
