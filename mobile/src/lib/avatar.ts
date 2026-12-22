import type { ColorName } from '@/theme'

// WhatsApp's eleven placeholder colours. The web picks the same one for the same name.
const COLORS = [
  'Brown',
  'Cobalt',
  'Gray',
  'Green',
  'Orange',
  'Pink',
  'Purple',
  'Red',
  'SkyBlue',
  'Teal',
  'Yellow'
] as const

/** avatarColor gives the surface and the icon colour of a name's placeholder. */
export function avatarColor(name: string | null | undefined): {
  surface: ColorName
  content: ColorName
} {
  const key = (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
  let hash = 0
  // By code point, so a name with an emoji keeps its colour.
  for (const char of key) hash = (Math.imul(hash, 31) + char.codePointAt(0)!) | 0
  const color = COLORS[Math.abs(hash) % COLORS.length]!
  return { surface: `avatar${color}Surface`, content: `avatar${color}Content` }
}
