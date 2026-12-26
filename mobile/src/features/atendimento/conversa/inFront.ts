let inFront: string | null = null

/** setInFront says which conversation the person has before their eyes, and null when they no longer have it. */
export function setInFront(uuid: string | null) {
  inFront = uuid
}

/** leaveFront takes it away, unless another one is already in its place. */
export function leaveFront(uuid: string) {
  if (inFront === uuid) inFront = null
}

/**
 * conversationInFront is the conversation the person really sees, if any. One that is open under another screen, or
 * behind the lock, still follows the server but shows nothing.
 */
export const conversationInFront = () => inFront
