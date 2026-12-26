import { useImperativeHandle, useRef, type ComponentRef, type Ref } from 'react'
import { TextInput, type StyleProp, type TextStyle } from 'react-native'

import { useTheme } from '@/theme'
import { fonts } from '@/theme/typography'
import { MAX_FONT_SCALE } from '@/ui/Text'
import type { Selection } from './editing'

export interface FieldHandle {
  focus: () => void
  blur: () => void
  select: (selection: Selection) => void
}

export interface FieldProps {
  ref?: Ref<FieldHandle>
  value: string
  onChangeText: (text: string) => void
  onSelect: (selection: Selection) => void
  onFocus?: () => void
  onBlur?: () => void
  placeholder: string
  /** What it is, for who does not see the screen, when the placeholder does not say it. */
  label?: string
  editable?: boolean
  autoFocus?: boolean
  /** False when it is the page that scrolls, and not the field. */
  scrollEnabled?: boolean
  style?: StyleProp<TextStyle>
}

/** MessageField is where a message is written. It grows with the text up to the height in `style`. */
export function MessageField({ ref, onSelect, label, style, ...props }: FieldProps) {
  const { colors, scheme } = useTheme()
  const field = useRef<ComponentRef<typeof TextInput>>(null)
  useImperativeHandle(ref, () => ({
    focus: () => field.current?.focus(),
    blur: () => field.current?.blur(),
    select: ({ start, end }) => field.current?.setSelection(start, end)
  }))
  return (
    <TextInput
      ref={field}
      {...props}
      multiline
      onSelectionChange={({ nativeEvent }) => onSelect(nativeEvent.selection)}
      accessibilityLabel={label ?? props.placeholder}
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      placeholderTextColor={colors.mutedForeground}
      selectionColor={colors.chatAccent}
      cursorColor={colors.chatAccent}
      keyboardAppearance={scheme}
      style={[
        {
          ...fonts.normal,
          color: colors.foreground,
          textAlignVertical: 'top',
          padding: 0
        },
        style
      ]}
    />
  )
}
