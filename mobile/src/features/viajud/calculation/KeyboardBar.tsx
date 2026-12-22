import type { ComponentProps, ReactNode } from 'react'
import { Pressable, type GestureResponderEvent } from 'react-native'
import { KeyboardToolbar } from 'react-native-keyboard-controller'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, space, useTheme } from '@/theme'
import { Text } from '@/ui/Text'

interface BarButtonProps {
  children?: ReactNode
  disabled?: boolean
  onPress: (event: GestureResponderEvent) => void
}

/** The library's own buttons speak English to who does not see them. */
const barButton = (label: string) =>
  function BarButton({ children, disabled, onPress }: BarButtonProps) {
    const styles = useStyles()
    return (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        style={[styles.button, disabled && styles.disabled]}
      >
        {children}
      </Pressable>
    )
  }

const Previous = barButton(t('app.keyboard.previous'))
const Next = barButton(t('app.keyboard.next'))
const Done = barButton(t('app.keyboard.done'))

/**
 * KeyboardBar goes over the keyboard of a long form: the number keyboard has no key to leave it, nor to reach
 * the next field.
 */
export function KeyboardBar() {
  const { colors } = useTheme()
  const look = {
    primary: colors.primary,
    disabled: colors.mutedForeground,
    background: colors.popover,
    ripple: colors.muted
  }
  return (
    <KeyboardToolbar theme={{ light: look, dark: look } as Theme}>
      <KeyboardToolbar.Prev button={Previous}>
        <Icon name="expand-less-rounded" color="primary" />
      </KeyboardToolbar.Prev>
      <KeyboardToolbar.Next button={Next}>
        <Icon name="expand-more-rounded" color="primary" />
      </KeyboardToolbar.Next>
      <KeyboardToolbar.Done button={Done}>
        <Text size="base" weight="semibold" color="primary">
          {t('app.keyboard.done')}
        </Text>
      </KeyboardToolbar.Done>
    </KeyboardToolbar>
  )
}

type Theme = ComponentProps<typeof KeyboardToolbar>['theme']

const useStyles = createStyles(() => ({
  button: {
    minWidth: 44,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(2)
  },
  disabled: { opacity: 0.4 }
}))
