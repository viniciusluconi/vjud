import type { ComponentProps } from 'react'
import { Pressable, StyleSheet, type GestureResponderEvent } from 'react-native'
import { KeyboardToolbar } from 'react-native-keyboard-controller'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, useTheme, withAlpha } from '@/theme'
import { Glass, hasGlass } from '@/ui/Glass'

interface BarButtonProps {
  disabled?: boolean
  onPress: (event: GestureResponderEvent) => void
}

/** The library's own buttons speak English to who does not see them. */
const barButton = (icon: IconName, label: string) =>
  function BarButton({ disabled, onPress }: BarButtonProps) {
    const styles = useStyles()
    return (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        style={({ pressed }) => [
          styles.button,
          pressed && styles.pressed,
          disabled && styles.disabled
        ]}
      >
        <Icon name={icon} size={22} color="primary" />
      </Pressable>
    )
  }

const Previous = barButton('expand-less-rounded', t('app.keyboard.previous'))
const Next = barButton('expand-more-rounded', t('app.keyboard.next'))
const Done = barButton('check-rounded', t('app.keyboard.done'))

/**
 * KeyboardBar goes over the keyboard of a long form: the number keyboard has no key to leave it, nor to reach the
 * next field. It is a piece of glass over the round corners of the iPhone's new keyboard.
 */
export function KeyboardBar() {
  const styles = useStyles()
  const { colors } = useTheme()
  const look = {
    primary: colors.primary,
    disabled: colors.mutedForeground,
    background: colors.popover,
    ripple: colors.muted
  }
  return (
    <KeyboardToolbar theme={{ light: look, dark: look } as Theme} opacity={hasGlass ? '00' : 'FF'}>
      {hasGlass ? (
        <KeyboardToolbar.Background>
          <Glass style={styles.glass} />
        </KeyboardToolbar.Background>
      ) : null}
      <KeyboardToolbar.Prev button={Previous} />
      <KeyboardToolbar.Next button={Next} />
      <KeyboardToolbar.Done button={Done} />
    </KeyboardToolbar>
  )
}

type Theme = ComponentProps<typeof KeyboardToolbar>['theme']

const useStyles = createStyles((colors) => ({
  // As the library cuts the bar.
  glass: { ...StyleSheet.absoluteFill, borderRadius: 20 },
  button: { width: 52, height: 42, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: withAlpha(colors.foreground, 0.06) },
  disabled: { opacity: 0.4 }
}))
