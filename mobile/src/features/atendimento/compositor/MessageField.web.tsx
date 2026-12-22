import { useImperativeHandle, useLayoutEffect, useRef } from 'react'
import { TextInput } from 'react-native'

import { useTheme } from '@/theme'
import { fonts } from '@/theme/typography'
import type { FieldProps } from './MessageField'

export type { FieldHandle, FieldProps } from './MessageField'

/** The browser version only serves the preview used while developing, where a field does not grow by itself. */
export function MessageField({ ref, onSelect, label, fill, style, ...props }: FieldProps) {
  const { colors } = useTheme()
  const field = useRef<HTMLTextAreaElement>(null)
  useImperativeHandle(ref, () => ({
    focus: () => field.current?.focus(),
    blur: () => field.current?.blur(),
    select: ({ start, end }) => field.current?.setSelectionRange(start, end)
  }))
  useLayoutEffect(() => {
    const node = field.current
    if (!node || fill) return
    node.style.height = 'auto'
    node.style.height = `${node.scrollHeight}px`
  }, [props.value, fill])
  return (
    <TextInput
      ref={field as never}
      {...props}
      multiline
      rows={1}
      onSelectionChange={({ nativeEvent }) => onSelect(nativeEvent.selection)}
      accessibilityLabel={label ?? props.placeholder}
      placeholderTextColor={colors.mutedForeground}
      style={[
        { fontFamily: fonts.normal, color: colors.foreground, padding: 0 },
        fill && { flex: 1 },
        style
      ]}
    />
  )
}
