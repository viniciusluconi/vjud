// WhatsApp Web's placeholder for a missing photo: a coloured circle with a person, or a group for groups.
// WhatsApp's icons are Material Symbols' filled, rounded person and group, drawn by AvatarFallback.

// WhatsApp's eleven placeholder colours; the theme defines --avatar-<colour>-surface and -content.
export const AVATAR_COLORS = [
  'brown',
  'cobalt',
  'gray',
  'green',
  'orange',
  'pink',
  'purple',
  'red',
  'sky-blue',
  'teal',
  'yellow'
]

const normalize = (name) => (name || '').trim().replace(/\s+/g, ' ').toLowerCase()

// The same name always gets the same colour, wherever its avatar is drawn.
export function avatarColor (name) {
  const key = normalize(name)
  let hash = 0
  for (const char of key) {
    hash = (Math.imul(hash, 31) + char.codePointAt(0)) | 0
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

// The colour a person's name is written in, in a quote or over a bubble: the one of their placeholder, and blue for
// your own words, as in WhatsApp.
// On a sent bubble the theme writes every name in white, with --chat-person.
export const personColor = (name, own = false) =>
  `var(--chat-person, var(--avatar-${own ? 'cobalt' : avatarColor(name)}-content))`
