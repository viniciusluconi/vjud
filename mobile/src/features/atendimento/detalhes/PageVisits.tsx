import { Pressable, View } from 'react-native'

import type { Conversation } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { relativeTime } from '@/lib/dates'
import { openLink } from '@/navigation/links'
import { createStyles, radius, space } from '@/theme'
import { Spinner } from '@/ui/Spinner'
import { ErrorNote } from '@/ui/states'
import { Text } from '@/ui/Text'
import { pageVisitsQuery, type PageVisit } from './queries'

/** PageVisits are the last pages of the site that a visitor of the chat opened. */
export function PageVisits({ conversation: { uuid, contact } }: { conversation: Conversation }) {
  const styles = useStyles()
  const { data, error, isError, refetch } = useScreenQuery(pageVisitsQuery(uuid))
  // While the visitor is on the site the live connection brings the whole list with the contact.
  const visits = (contact as { page_visits?: PageVisit[] }).page_visits ?? data
  if (!visits) {
    return isError ? (
      <ErrorNote error={error} onRetry={() => void refetch()} />
    ) : (
      <View style={styles.loading}>
        <Spinner size={20} />
      </View>
    )
  }
  if (!visits.length) {
    return (
      <Text color="mutedForeground" align="center" style={styles.none}>
        {t('globals.messages.noResultsFound')}
      </Text>
    )
  }
  return (
    <View style={styles.list}>
      {visits.map(({ url, title, time }, index) => (
        <Pressable
          key={index}
          onPress={() => void openLink(url)}
          accessibilityRole="link"
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <View style={styles.text}>
            <Text weight="medium" numberOfLines={1}>
              {title || url}
            </Text>
            {title && title !== url ? (
              <Text color="mutedForeground" numberOfLines={1}>
                {url}
              </Text>
            ) : null}
          </View>
          {time ? (
            <Text color="mutedForeground" tabular>
              {relativeTime(time)}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  loading: { alignItems: 'center', paddingVertical: space(4) },
  none: { paddingVertical: space(4) },
  list: { gap: space(1) },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space(2),
    minHeight: 44,
    padding: space(2),
    borderRadius: radius.md,
    borderCurve: 'continuous'
  },
  pressed: { backgroundColor: colors.chatHover },
  text: { flex: 1, minWidth: 0 }
}))
