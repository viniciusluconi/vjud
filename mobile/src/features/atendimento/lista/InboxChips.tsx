import { useEffect, useRef, type ComponentRef } from 'react'
import { ScrollView, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native'

import { useScreenQuery } from '@/api/useScreenQuery'
import type { Channel } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { WhatsAppIcon } from '@/icons/WhatsAppIcon'
import { useNetwork } from '@/realtime/network'
import { createStyles, space } from '@/theme'
import { fixedColors } from '@/theme/effects'
import { Chip } from '@/ui/controls'
import { ErrorNote } from '@/ui/states'
import { inboxesQuery } from '../queries'
import { chooseInbox } from './lists'

const EDGE = space(3)

/** InboxChips filters the list by inbox. With a single one there is nothing to choose. */
export function InboxChips({ selected }: { selected: number | null }) {
  const styles = useStyles()
  const { data: inboxes, isError, error, refetch } = useScreenQuery(inboxesQuery)
  const online = useNetwork((state) => state.online)
  // The inbox of the last time may have been deleted since.
  const gone = selected !== null && inboxes?.every((inbox) => inbox.id !== selected)
  useEffect(() => {
    if (gone) chooseInbox(null)
  }, [gone])

  const { width } = useWindowDimensions()
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null)
  const offset = useRef(0)
  /** The inbox of the last time may be beyond the edge, and nothing else says that the list is filtered. */
  const reveal = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    const start = layout.x - EDGE
    const end = layout.x + layout.width + EDGE - width
    const nearest = Math.min(start, Math.max(offset.current, end))
    if (nearest !== offset.current) scroller.current?.scrollTo({ x: nearest })
  }

  const chips = inboxes
    ?.filter((inbox) => inbox.enabled || inbox.id === selected)
    .sort((a, b) => a.id - b.id)
  // In silence, a list still filtered since the last time would look like everything there is.
  if (isError && !chips && online)
    return (
      <View style={styles.error}>
        <ErrorNote error={error} onRetry={() => void refetch()} />
      </View>
    )
  if (!chips || chips.length < 2) return null
  return (
    <ScrollView
      ref={scroller}
      horizontal
      onScroll={({ nativeEvent }) => {
        offset.current = nativeEvent.contentOffset.x
      }}
      showsHorizontalScrollIndicator={false}
      // Only the list answers to a touch on the status bar.
      scrollsToTop={false}
      keyboardShouldPersistTaps="handled"
      accessibilityLabel={t('globals.terms.inbox', 2)}
      style={styles.scroll}
      contentContainerStyle={styles.chips}
    >
      <Chip
        label={t('globals.messages.all')}
        active={selected === null}
        onPress={() => chooseInbox(null)}
      />
      {chips.map(({ id, name, channel }) => (
        <View key={id} onLayout={id === selected ? reveal : undefined}>
          <Chip
            label={name}
            active={id === selected}
            leading={<ChannelIcon channel={channel} active={id === selected} />}
            onPress={() => chooseInbox(id === selected ? null : id)}
          />
        </View>
      ))}
    </ScrollView>
  )
}

function ChannelIcon({ channel, active }: { channel: Channel; active: boolean }) {
  if (channel === 'whatsapp') return <WhatsAppIcon size={16} tint={fixedColors.whatsapp} />
  return (
    <Icon
      name={channel === 'livechat' ? 'language-rounded' : 'mail-outline-rounded'}
      size={16}
      color={active ? 'primaryForeground' : 'mutedForeground'}
    />
  )
}

const useStyles = createStyles(() => ({
  error: { paddingHorizontal: EDGE, paddingBottom: space(2) },
  scroll: { flexGrow: 0 },
  chips: { gap: space(2), paddingHorizontal: EDGE, paddingBottom: space(2) }
}))
