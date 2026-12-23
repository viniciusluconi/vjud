import { sendTyping } from '@/realtime/socket'

// The visitor of the site's chat sees that somebody is writing. The other channels have nobody to show it to.

const STOP_AFTER = 2000
const REPEAT = 3000

let current: string | null = null
let stop: ReturnType<typeof setTimeout> | undefined
let repeat: ReturnType<typeof setInterval> | undefined

/** startTyping says that an answer is being written. It stops by itself a little after the last letter. */
export function startTyping(conversation: string) {
  if (current !== conversation) {
    stopTyping()
    current = conversation
    sendTyping(conversation, true, false)
    repeat = setInterval(() => sendTyping(conversation, true, false), REPEAT)
  }
  clearTimeout(stop)
  stop = setTimeout(stopTyping, STOP_AFTER)
}

export function stopTyping() {
  if (!current) return
  clearTimeout(stop)
  clearInterval(repeat)
  sendTyping(current, false, false)
  current = null
}
