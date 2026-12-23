import { Pressable, View } from 'react-native'

import type { Conversation } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { useMinute } from '@/lib/clock'
import { relativeTime } from '@/lib/dates'
import { openLink } from '@/navigation/links'
import { createStyles, greyFill, space } from '@/theme'
import { Group, SectionLabel } from '@/ui/rows'
import { Spinner } from '@/ui/Spinner'
import { ErrorNote } from '@/ui/states'
import { Text } from '@/ui/Text'
import { pageVisitsQuery, type PageVisit } from './queries'

/** PageVisits are the last pages of the site that a visitor of the chat opened. */
export function PageVisits({ conversation: { uuid, contact } }: { conversation: Conversation }) {
  const styles = useStyles()
  const now = useMinute()
  const { data, error, isError, refetch } = useScreenQuery(pageVisitsQuery(uuid))
  // While the visitor is on the site the live connection brings the whole list with the contact.
  const visits = (contact as { page_visits?: PageVisit[] }).page_visits ?? data
  const title = t('conversation.sidebar.lastVisitedPages')
  if (!visits && isError) {
    return (
      <View>
        <SectionLabel>{title}</SectionLabel>
        <ErrorNote error={error} onRetry={() => void refetch()} />
      </View>
    )
  }
  return (
    <Group title={title}>
      {!visits ? (
        <View style={styles.alone}>
          <Spinner size={20} color="mutedForeground" />
        </View>
      ) : visits.length ? (
        visits.map(({ url, title, time }, index) => (
          <Pressable
            key={index}
            onPress={() => void openLink(url)}
            accessibilityRole="link"
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.text}>
              <Text size="base" numberOfLines={1}>
                {title || url}
              </Text>
              {title && title !== url ? (
                <Text size="xs" color="mutedForeground" numberOfLines={1}>
                  {url}
                </Text>
              ) : null}
            </View>
            {time ? (
              <Text color="mutedForeground" tabular>
                {relativeTime(time, now)}
              </Text>
            ) : null}
          </Pressable>
        ))
      ) : (
        <Text size="base" color="mutedForeground" style={styles.none}>
          {t('globals.messages.noResultsFound')}
        </Text>
      )}
    </Group>
  )
}

const useStyles = createStyles((colors) => ({
  alone: { alignItems: 'center', paddingVertical: space(4) },
  none: { paddingHorizontal: space(4), paddingVertical: space(4) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 52,
    paddingHorizontal: space(4),
    paddingVertical: space(2)
  },
  pressed: { backgroundColor: greyFill(colors) },
  text: { flex: 1, minWidth: 0 }
}))
