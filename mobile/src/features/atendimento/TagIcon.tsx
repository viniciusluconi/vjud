import { Icon } from '@/icons/Icon'
import { useTheme } from '@/theme'
import { iconOf, shownOver, type TagLook } from './tagLook'

/** TagIcon is the icon chosen for a tag, in its colour. */
export function TagIcon({ look, size = 20 }: { look?: TagLook; size?: number }) {
  const { scheme } = useTheme()
  return (
    <Icon
      name={iconOf(look?.icon)}
      size={size}
      color="primaryText"
      tint={look?.color ? shownOver(look.color, scheme === 'dark') : undefined}
    />
  )
}
