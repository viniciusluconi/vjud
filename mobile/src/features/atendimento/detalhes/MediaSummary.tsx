import { router } from 'expo-router'
import { useWindowDimensions, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { routes } from '@/navigation/routes'
import { createStyles, space } from '@/theme'
import { Row } from '@/ui/rows'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { openShared } from './openShared'
import { useSharedMedia } from './queries'
import { splitShared } from './sharedMedia'
import { SharedTile } from './SharedTile'

// As many tiles as fit at about WhatsApp's size.
const TILE = 80
const GAP = space(2)
const INSET = space(6)

/** MediaSummary opens everything that was shared in the conversation, and shows the newest files under it. */
export function MediaSummary({ uuid }: { uuid: string }) {
  const styles = useStyles()
  const room = useWindowDimensions().width - 2 * INSET
  const { data, isPending } = useSharedMedia(uuid)
  const shared = data && splitShared(data)
  const columns = Math.min(6, Math.max(3, Math.floor((room + GAP) / (TILE + GAP))))
  const size = (room - GAP * (columns - 1)) / columns
  const newest = shared?.listed.slice(0, columns) ?? []
  const title = t('conversation.sidebar.sharedMedia')
  return (
    <View style={styles.section}>
      <Row
        icon="photo-library-outline-rounded"
        title={title}
        accessibilityLabel={shared ? `${title}, ${shared.total}` : title}
        trailing={
          <>
            {shared ? (
              <Text color="mutedForeground" tabular>
                {shared.total}
              </Text>
            ) : isPending ? (
              <Spinner size={16} color="mutedForeground" />
            ) : null}
            <Icon name="chevron-right-rounded" size={20} color="mutedForeground" />
          </>
        }
        onPress={() => router.navigate(routes.sharedMedia(uuid))}
      />
      {shared && newest.length ? (
        <View style={styles.tiles}>
          {newest.map((file) => (
            <SharedTile
              key={file.attachment.uuid}
              file={file}
              size={size}
              onPress={() => openShared(file, shared.media)}
            />
          ))}
        </View>
      ) : null}
    </View>
  )
}

const useStyles = createStyles(() => ({
  section: { paddingVertical: space(2) },
  tiles: {
    flexDirection: 'row',
    gap: GAP,
    paddingHorizontal: INSET,
    paddingTop: space(1),
    paddingBottom: space(2)
  }
}))
