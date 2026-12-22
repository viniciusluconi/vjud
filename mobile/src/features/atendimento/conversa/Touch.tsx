import { Pressable, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native'

interface Props extends Pick<
  ViewProps,
  | 'accessibilityLabel'
  | 'accessibilityHint'
  | 'accessibilityActions'
  | 'onAccessibilityAction'
  | 'hitSlop'
  | 'style'
  | 'children'
> {
  onPress?: () => void
  pressedStyle?: StyleProp<ViewStyle>
}

/**
 * Touch is a button when there is something to do, and only what it shows when there is not. A button that is
 * off would be read as something the person cannot use.
 */
export function Touch({ onPress, style, pressedStyle, ...props }: Props) {
  if (!onPress) return <View accessible accessibilityRole="text" style={style} {...props} />
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [style, pressed && pressedStyle]}
      {...props}
    />
  )
}
