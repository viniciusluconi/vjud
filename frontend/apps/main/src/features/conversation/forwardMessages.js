const key = (message, chat) => `${message.uuid} ${chat}`

/**
 * Forwards each message to each chat, one message after the other, so that every chat gets them in order.
 * @param {{ conversationUUID: string, message: object }[]} messages
 * @param {string[]} chats - The conversations that get them.
 * @param {Set<string>} delivered - What already arrived, which this call adds to: calling again after a failure sends
 *   only what is missing.
 * @param {(conversationUUID: string, messageUUID: string, chats: string[]) => Promise<object[]>} forward
 * @returns {Promise<{ sent: number, error?: string }>} How many chats got everything, and why the first other did not.
 */
export async function forwardMessages (messages, chats, delivered, forward) {
  const errors = new Map()
  for (const { conversationUUID, message } of messages) {
    const missing = chats.filter((chat) => !errors.has(chat) && !delivered.has(key(message, chat)))
    if (!missing.length) continue
    for (const { conversation_uuid: chat, ok, error } of await forward(conversationUUID, message.uuid, missing)) {
      if (ok) delivered.add(key(message, chat))
      else errors.set(chat, error)
    }
  }
  const sent = chats.filter((chat) => messages.every(({ message }) => delivered.has(key(message, chat)))).length
  return { sent, error: errors.values().next().value }
}
