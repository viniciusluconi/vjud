import { useRouter } from 'expo-router'
import type { ReactNode } from 'react'
import { View } from 'react-native'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { IconButton } from './Button'
import { useTopInset } from './Screen'
import { Text } from './Text'

interface HeaderProps {
  /** Text, or something drawn in its place, such as a conversation's name and photo. */
  title: ReactNode
  /**
   * How it leaves: `back` for a pushed screen, `close` for one presented over the others, and nothing for
   * the first screen of a tab, whose title is larger.
   */
  leave?: 'back' | 'close'
  /** Icon buttons, with `header`. */
  actions?: ReactNode
  /** The conversation list has no line under its header. */
  plain?: boolean
  /** Paints it as the conversation list, instead of as a card. */
  background?: 'card' | 'background'
  children?: ReactNode
}

/** Header is the web's page header: 56 points, under the phone's status bar. */
export function Header({
  title,
  leave,
  actions,
  plain,
  background = 'card',
  children
}: HeaderProps) {
  const styles = useStyles()
  const paddingTop = useTopInset()
  const router = useRouter()
  return (
    <View
      style={[
        background === 'card' ? styles.card : styles.background,
        { paddingTop },
        !plain && styles.line
      ]}
    >
      <View style={[styles.bar, leave && styles.barWithButton]}>
        {leave ? (
          <IconButton
            header
            icon={leave === 'back' ? 'chevron-left-rounded' : 'close-rounded'}
            label={leave === 'back' ? t('globals.messages.back') : t('globals.messages.close')}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          />
        ) : null}
        <View style={styles.title}>
          {typeof title === 'string' ? (
            <Text
              size={leave ? 'base' : 'xl'}
              weight={leave ? 'semibold' : 'bold'}
              numberOfLines={1}
              accessibilityRole="header"
            >
              {title}
            </Text>
          ) : (
            title
          )}
        </View>
        {actions}
      </View>
      {children}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  card: { backgroundColor: colors.card },
  background: { backgroundColor: colors.background },
  line: { borderBottomWidth: 1, borderBottomColor: colors.border },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingLeft: space(4),
    paddingRight: space(2)
  },
  barWithButton: { paddingLeft: space(1), gap: space(1) },
  title: { flex: 1, minWidth: 0 }
}))
