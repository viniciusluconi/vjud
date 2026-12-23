import { avatarColor as webColor } from '@/shared/atendimento'
import type { ColorName } from '@/theme'

/** avatarColor gives the surface and the icon colour of a name's placeholder, as the theme calls them. */
export function avatarColor(
  name: string | null | undefined
): Record<'surface' | 'content', ColorName> {
  // "sky-blue" is "SkyBlue" in the theme.
  const color = webColor(name).replace(/(^|-)[a-z]/g, (start) => start.slice(-1).toUpperCase())
  return {
    surface: `avatar${color}Surface` as ColorName,
    content: `avatar${color}Content` as ColorName
  }
}
