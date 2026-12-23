import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { routes } from '@/navigation/routes'
import { useNetwork } from '@/realtime/network'
import { createStyles, greyFill, space } from '@/theme'
import { ErrorNote } from '@/ui/states'
import { Text } from '@/ui/Text'
import type { useViews } from '../visualizacoes/views'
import { InboxFilter, useInboxes } from './InboxFilter'
import { ListChips } from './ListChips'
import type { OpenList } from './lists'

/** ListTop is over the rows and goes away with them: the way to the search, the lists and the inboxes. */
export function ListTop({
  open,
  views,
  disabled
}: {
  open: OpenList
  views: ReturnType<typeof useViews>
  /** Dimmed and out of reach, while conversations are selected. */
  disabled: boolean
}) {
  const styles = useStyles()
  const online = useNetwork((state) => state.online)
  const inboxes = useInboxes(open.inbox)
  // The server does not filter a view by inbox: the view has its own filters.
  const choices = open.list.kind === 'view' ? [] : inboxes.choices
  const chosen = choices.find(({ id }) => id === open.inbox)
  // In silence, a view that is missing would look deleted, and a filtered list like everything there is.
  const failed = [views.own, views.shared, inboxes.query].filter(
    ({ isError, data }) => isError && !data
  )
  return (
    <View
      style={[styles.top, disabled && styles.disabled]}
      pointerEvents={disabled ? 'none' : 'auto'}
      accessibilityElementsHidden={disabled}
    >
      <Pressable
        onPress={() => router.navigate(routes.search())}
        accessibilityRole="button"
        accessibilityLabel={t('globals.terms.search')}
        style={({ pressed }) => [styles.search, pressed && styles.pressed]}
      >
        <Icon name="search-rounded" size={20} color="mutedForeground" />
        <Text size="base" weight="medium" color="mutedForeground" numberOfLines={1}>
          {t('globals.terms.search')}
        </Text>
      </Pressable>
      <View>
        <ListChips list={open.list} inbox={chosen} views={views} hasFilter={choices.length > 1} />
        {choices.length > 1 ? <InboxFilter inboxes={choices} chosen={chosen} /> : null}
      </View>
      {failed.length && online ? (
        <View style={styles.note}>
          <ErrorNote
            error={failed[0]!.error}
            onRetry={() => failed.forEach((query) => void query.refetch())}
          />
        </View>
      ) : null}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  top: { paddingTop: 6, paddingBottom: space(3) },
  disabled: { opacity: 0.4 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    marginHorizontal: space(4),
    marginBottom: 22,
    paddingHorizontal: space(3),
    borderRadius: 999,
    backgroundColor: greyFill(colors)
  },
  pressed: { opacity: 0.6 },
  note: { paddingHorizontal: space(4), paddingTop: space(4) }
}))
