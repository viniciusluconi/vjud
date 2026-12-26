import { useQueries } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Pressable, ScrollView, View } from 'react-native'

import { isApiError } from '@/api/errors'
import { t } from '@/i18n'
import { fullName } from '@/lib/text'
import { MARGIN, createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Skeleton } from '@/ui/Card'
import { confirm } from '@/ui/menus'
import { Text } from '@/ui/Text'
import { PHOTO } from '../lista/RowLayout'
import { conversationQuery, knownConversation } from '../queries'
import { clearRecents, forgetOpened, useRecents } from './recents'

/** RecentConversations are the ones opened last, before anything is typed. */
export function RecentConversations({ onPress }: { onPress: (uuid: string) => void }) {
  const styles = useStyles()
  const uuids = useRecents((state) => state.uuids)
  // Only the ids are kept: who each one is with comes from the lists or, when it is not there, from the server.
  const known = uuids.map(knownConversation)
  const answers = useQueries({
    queries: uuids.map((uuid, index) => ({ ...conversationQuery(uuid), enabled: !known[index] }))
  })
  const gone = uuids.filter((_, index) => {
    const { error } = answers[index]!
    return isApiError(error) && (error.kind === 'notFound' || error.kind === 'forbidden')
  })
  useEffect(() => gone.forEach(forgetOpened))

  const shown = uuids.flatMap((uuid, index) => {
    const { data = known[index], isPending } = answers[index]!
    return data || isPending
      ? [{ uuid, name: data && fullName(data.contact), contact: data?.contact }]
      : []
  })
  if (!shown.length) return null
  return (
    <View style={styles.block}>
      <View style={styles.head}>
        <Text size="lg" weight="semibold" accessibilityRole="header" style={styles.title}>
          {t('conversation.forward.recent')}
        </Text>
        <Button
          size="sm"
          variant="secondary"
          label={t('app.search.clearRecents')}
          onPress={async () => {
            const sure = await confirm({
              title: t('app.search.clearRecentsTitle'),
              description: t('app.search.clearRecentsHint'),
              action: t('globals.terms.clear')
            })
            if (sure) clearRecents()
          }}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollsToTop={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.line}
      >
        {shown.map(({ uuid, name, contact }) =>
          contact ? (
            <Pressable
              key={uuid}
              onPress={() => onPress(uuid)}
              accessibilityRole="button"
              accessibilityLabel={name}
              style={({ pressed }) => [styles.person, pressed && styles.pressed]}
            >
              <Avatar name={name} uri={contact.avatar_url} size={PHOTO} />
              <Text size="xs" align="center" numberOfLines={2}>
                {name}
              </Text>
            </Pressable>
          ) : (
            <View key={uuid} style={styles.person}>
              <Skeleton style={styles.photo} />
            </View>
          )
        )}
      </ScrollView>
    </View>
  )
}

const WIDTH = 76

const useStyles = createStyles(() => ({
  block: { paddingTop: space(4) },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    paddingHorizontal: MARGIN,
    paddingBottom: space(3)
  },
  title: { flex: 1 },
  // The first photo begins at the margin of the page.
  line: { paddingHorizontal: MARGIN - (WIDTH - PHOTO) / 2 },
  person: { alignItems: 'center', gap: space(1.5), width: WIDTH, paddingHorizontal: space(0.5) },
  pressed: { opacity: 0.6 },
  photo: { width: PHOTO, height: PHOTO, borderRadius: PHOTO / 2 }
}))
