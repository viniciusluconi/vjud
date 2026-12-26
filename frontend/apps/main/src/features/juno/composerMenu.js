// The lists that open over the box where the agent writes to Juno: "/" has commands and "@" has conversations.

const LONGEST_MENTION = 40

export const fold = (text) => (text || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** What the cursor is on: the command that begins the text, a mention being typed, or null. */
export function findTrigger (text, caret, mentions = []) {
  const before = text.slice(0, caret)
  const command = before.match(/^\s*\/(\S*)$/)
  if (command) return { kind: 'command', query: command[1], from: before.indexOf('/'), to: caret }

  // A name has spaces, so everything after the last "@" of the line may be one.
  const mention = before.match(/(?:^|[\s(])@([^@\n]*)$/)
  if (!mention) return null
  const [, query] = mention
  const from = caret - query.length - 1
  if (query.length > LONGEST_MENTION || /^\s/.test(query)) return null
  if (mentions.some(({ name }) => text.startsWith(name, from + 1))) return null
  return { kind: 'mention', query, from, to: caret }
}

/** The commands a word leads to: by the start of the name or, when there is none, by what they do. */
export function matchCommands (commands, query) {
  const word = fold(query)
  const byName = commands.filter(({ name }) => fold(name).startsWith(word))
  return byName.length ? byName : commands.filter(({ description }) => fold(description).includes(word))
}

/** The command a text begins with, and whether anything was written after it. */
export function commandOf (commands, text) {
  const [, word, rest] = text.match(/^\s*\/(\S+)([\s\S]*)$/) || []
  const command = word && commands.find(({ name, key }) => [fold(name), key].includes(fold(word)))
  return command ? { command, alone: !rest.trim() } : null
}

/** The text with a command in the place of the word being typed, and where the cursor goes. */
export function withCommand (text, trigger, command) {
  const start = `/${command.name} ${command.needs === 'conversation' ? '@' : ''}`
  // What is left of the word the cursor was in goes with it.
  return { text: start + text.slice(trigger.to).replace(/^\S*\s*/, ''), caret: start.length }
}

/** What a conversation is called in the text. Two contacts of the same name are told apart by the number. */
export function mentionName (conversation, mentions) {
  const name = conversation.name.replace(/\s+/g, ' ').trim().slice(0, 60).trim()
  const taken = mentions.some((mention) => mention.name === name && mention.uuid !== conversation.uuid)
  return taken ? `${name} #${conversation.number}` : name
}

export function withMention (text, trigger, name) {
  const rest = text.slice(trigger.to)
  const start = `${text.slice(0, trigger.from)}@${name}${/^\s/.test(rest) ? '' : ' '}`
  return { text: start + rest, caret: start.length + (/^\s/.test(rest) ? 1 : 0) }
}

/** The mentions that are still in the text. */
export const mentionsIn = (text, mentions) => mentions.filter(({ name }) => text.includes(`@${name}`))

/** The HTML of a message with each mention leading to its conversation. */
export function linkMentions (html, mentions) {
  if (!mentions?.length) return html
  const template = document.createElement('template')
  template.innerHTML = html
  // The longest first: a name can be the start of another.
  const names = mentions.toSorted((a, b) => b.name.length - a.name.length)
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT)
  const nodes = []
  while (walker.nextNode()) if (!walker.currentNode.parentElement?.closest('a, code')) nodes.push(walker.currentNode)
  for (const node of nodes) {
    const parts = []
    let rest = node.data
    let plain = ''
    while (rest) {
      const mention = rest[0] === '@' && names.find(({ name }) => rest.startsWith(name, 1))
      if (!mention) {
        plain += rest[0]
        rest = rest.slice(1)
        continue
      }
      const link = document.createElement('a')
      link.href = `/inboxes/all/conversation/${mention.uuid}`
      link.dataset.conversation = mention.uuid
      link.textContent = `@${mention.name}`
      parts.push(plain, link)
      plain = ''
      rest = rest.slice(mention.name.length + 1)
    }
    if (parts.length) node.replaceWith(...parts, plain)
  }
  return template.innerHTML
}

/** The conversation of the mention a click was on, to open it here; '' lets the browser do what it does. */
export function mentionOf (event) {
  const link = event.target.closest('a[data-conversation]')
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return ''
  event.preventDefault()
  return link.dataset.conversation
}
