import { View } from 'react-native'

import { MissingPush } from '@/features/avisos/PhoneNotices'
import { useNetwork } from '@/realtime/network'
import { MARGIN, createStyles, space } from '@/theme'
import { ErrorNote } from '@/ui/states'
import type { useViews } from '../visualizacoes/views'
import { InboxFilter, useInboxes } from './InboxFilter'
import { ListChips } from './ListChips'
import type { OpenList } from './lists'

/** ListTop is over the rows and goes away with them: the lists, the inboxes and what has to be told. */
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
      <MissingPush />
    </View>
  )
}

const useStyles = createStyles(() => ({
  top: { paddingTop: space(2.5), paddingBottom: space(4) },
  disabled: { opacity: 0.4 },
  note: { paddingHorizontal: MARGIN, paddingTop: space(4) }
}))
