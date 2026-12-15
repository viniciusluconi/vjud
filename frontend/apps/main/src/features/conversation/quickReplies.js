// Quick replies are the macros that carry a message; "/" and the macro's name pick one in the composer,
// the way WhatsApp Business shortcuts work.

const fold = (text) =>
  (text || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

// The shortcut without the "/" that opens the list: macros are often named "/acordo" already.
export const shortcutName = (reply) => (reply?.name || '').trim().replace(/^\/+/, '')

// Shortcuts that start with what was typed come first, then those that only contain it.
export const filterQuickReplies = (replies, query) => {
  const typed = fold(query).trim().replace(/^\/+/, '')
  if (!typed) return replies
  const starting = []
  const containing = []
  for (const reply of replies) {
    const name = fold(shortcutName(reply))
    if (name.startsWith(typed)) starting.push(reply)
    else if (name.includes(typed)) containing.push(reply)
  }
  return [...starting, ...containing]
}

// search(query, view) resolves to { replies, complete }. While one request brings every reply the agent
// may use, typing narrows that list without asking the server again. Past the server's limit each query
// is searched there, and an answer that arrives late never replaces a newer one.
export const createQuickReplySource = (search, { ttl = 30000, now = () => Date.now() } = {}) => {
  let cached = null
  let latest = null

  const listAll = (view) => {
    if (!cached || cached.view !== view || now() - cached.at > ttl) {
      const request = search('', view)
      const entry = { view, at: now(), request }
      cached = entry
      request.catch(() => {
        if (cached === entry) cached = null
      })
    }
    return cached.request
  }

  return async (query, view) => {
    const all = await listAll(view)
    if (all.complete || !query.trim()) return filterQuickReplies(all.replies, query)
    const request = search(query, view).then((found) => found.replies)
    latest = request
    const replies = await request
    return request === latest ? replies : latest
  }
}
