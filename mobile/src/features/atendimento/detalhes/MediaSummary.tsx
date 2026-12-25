import { router } from 'expo-router'
import { useWindowDimensions, View } from 'react-native'

import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { createStyles, space } from '@/theme'
import { Group, Row } from '@/ui/rows'
import { Spinner } from '@/ui/Spinner'
import { openShared } from './openShared'
import { useSharedMedia } from './queries'
import { splitShared } from './sharedMedia'
import { SharedTile } from './SharedTile'

const TILE = 76
const GAP = space(2)
/** From the side of the screen to the first tile. */
const INSET = space(8)

/** MediaSummary opens everything that was shared in the conversation, and shows the newest files under it. */
export function MediaSummary({ uuid }: { uuid: string }) {
  const styles = useStyles()
  const room = useWindowDimensions().width - 2 * INSET
  const { data, isPending } = useSharedMedia(uuid)
  const shared = data && splitShared(data)
  const columns = Math.min(6, Math.max(3, Math.floor((room + GAP) / (TILE + GAP))))
  const size = (room - GAP * (columns - 1)) / columns
  const newest = shared?.listed.slice(0, columns) ?? []
  return (
    <Group>
      <View>
        <Row
          icon="photo-library-outline-rounded"
          title={t('conversation.sidebar.sharedMedia')}
          detail={shared && String(shared.total)}
          trailing={isPending ? <Spinner color="mutedForeground" /> : undefined}
          chevron
          onPress={() => router.navigate(routes.sharedMedia(uuid))}
        />
        {shared && newest.length ? (
          <View style={styles.tiles}>
            {newest.map((file) => (
              <SharedTile
                key={file.attachment.uuid}
                file={file.attachment}
                size={size}
                round
                onPress={() => openShared(file, shared.media)}
              />
            ))}
          </View>
        ) : null}
      </View>
    </Group>
  )
}

const useStyles = createStyles(() => ({
  tiles: {
    flexDirection: 'row',
    gap: GAP,
    paddingHorizontal: space(5),
    paddingTop: space(1),
    paddingBottom: space(4)
  }
}))
