import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { routes } from '@/navigation/routes'
import { createStyles, radius, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { SearchField } from '@/ui/Input'
import { Text } from '@/ui/Text'

interface Props {
  term: string
  onChange: (term: string) => void
}

/** ListSearch looks for something among the conversations already loaded, or opens the search with filters. */
export function ListSearch({ term, onChange }: Props) {
  const styles = useStyles()
  return (
    <View style={styles.search}>
      <SearchField
        pill
        value={term}
        onChangeText={onChange}
        placeholder={t('conversation.search')}
      />
      {term ? null : (
        <IconButton
          icon="tune-rounded"
          label={t('search.advancedSearch')}
          color="mutedForeground"
          style={styles.advanced}
          onPress={() => router.navigate(routes.search())}
        />
      )}
    </View>
  )
}

/** SearchEverywhere takes the term to the search that also finds what is not in the list. */
export function SearchEverywhere({ term }: { term: string }) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={() => router.navigate(routes.search(term))}
      accessibilityRole="button"
      style={({ pressed }) => [styles.everywhere, pressed && styles.pressed]}
    >
      <View style={styles.circle}>
        <Icon name="search-rounded" size={20} color="primary" />
      </View>
      <View style={styles.fill}>
        <Text weight="medium" numberOfLines={1}>
          {t('conversation.searchEverywhere')}
        </Text>
        <Text color="mutedForeground" numberOfLines={1}>
          “{term}”
        </Text>
      </View>
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  search: { paddingHorizontal: space(3), paddingBottom: space(2) },
  // At the end of the field, where the button that clears it comes once something is typed.
  advanced: { position: 'absolute', top: 2, right: space(4) },
  everywhere: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
    minHeight: 72,
    marginHorizontal: space(2),
    paddingLeft: 13,
    paddingRight: space(4),
    borderRadius: radius.lg
  },
  pressed: { backgroundColor: colors.chatHover },
  circle: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: colors.accent
  },
  fill: { flex: 1 }
}))
