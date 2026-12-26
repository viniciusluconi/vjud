import { avatarColor as webColor } from '@/shared/atendimento'
import type { TextColor } from '@/theme'

/** avatarColor gives the surface and the icon colour of a name's placeholder, as the theme calls them. */
export function avatarColor(
  name: string | null | undefined
): Record<'surface' | 'content', TextColor> {
  // "sky-blue" is "SkyBlue" in the theme.
  const color = webColor(name).replace(/(^|-)[a-z]/g, (start) => start.slice(-1).toUpperCase())
  return {
    surface: `avatar${color}Surface` as TextColor,
    content: `avatar${color}Content` as TextColor
  }
}

/** personColor is what a name is written in: the colour of its placeholder and, for one's `own`, WhatsApp's blue. */
export const personColor = (name: string | null | undefined, own = false): TextColor =>
  own ? 'avatarCobaltContent' : avatarColor(name).content
