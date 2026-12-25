import { Pressable, ScrollView } from 'react-native'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { useAgent } from '@/session/store'
import { createStyles, space, withAlpha } from '@/theme'
import { Text } from '@/ui/Text'

const SUGGESTIONS = [
  { key: 'waiting', icon: 'mark-chat-unread-outline-rounded', needs: 'messages:read' },
  { key: 'template', icon: 'description-outline-rounded', needs: 'messages:write' },
  { key: 'cases', icon: 'gavel-rounded', needs: 'viajud:read' },
  { key: 'week', icon: 'bar-chart-rounded', needs: 'reports:manage' },
  { key: 'abilities', icon: 'help-outline-rounded', needs: null }
] as const satisfies { key: string; icon: IconName; needs: string | null }[]

/** Suggestions are things to ask Juno, in a line over the bar while nothing was said. A touch asks at once. */
export function Suggestions({ onAsk }: { onAsk: (question: string) => void }) {
  const styles = useStyles()
  const permissions = useAgent()?.permissions ?? []
  return (
    <ScrollView
      horizontal
      scrollsToTop={false}
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      accessibilityLabel={t('juno.suggestions')}
      style={styles.line}
      contentContainerStyle={styles.chips}
    >
      {SUGGESTIONS.filter(({ needs }) => !needs || permissions.includes(needs)).map(
        ({ key, icon }) => (
          <Pressable
            key={key}
            onPress={() => onAsk(t(`juno.suggestion.${key}.ask`))}
            accessibilityRole="button"
            style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
          >
            <Icon name={icon} size={20} color="primary" />
            <Text weight="medium">{t(`juno.suggestion.${key}.label`)}</Text>
          </Pressable>
        )
      )}
    </ScrollView>
  )
}

const useStyles = createStyles((colors) => ({
  line: { flexGrow: 0 },
  chips: { gap: space(2), paddingHorizontal: space(3.5) },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    minHeight: 37,
    paddingHorizontal: space(3),
    borderRadius: 14,
    borderCurve: 'continuous',
    backgroundColor: withAlpha(colors.card, 0.6)
  },
  pressed: { backgroundColor: colors.card }
}))
