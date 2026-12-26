import { router } from 'expo-router'
import { useEffect, useRef, type ComponentRef } from 'react'
import { ScrollView, useWindowDimensions, View } from 'react-native'

import type { Inbox } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { useAgent, useCan } from '@/session/store'
import { MARGIN, createStyles, space } from '@/theme'
import { countText } from '@/ui/Badge'
import { Chip } from '@/ui/controls'
import { WithMenu } from '@/ui/menus'
import { closeSwipe } from '@/ui/SwipeRow'
import { viewMenu } from '../visualizacoes/viewMenu'
import type { useViews } from '../visualizacoes/views'
import { FILTER_ROOM } from './FilterButton'
import { INBOX_ICONS } from './InboxFilter'
import { countsQuery } from './listData'
import { hasArchived, marksQuery } from './marks'
import {
  chooseInbox,
  chooseList,
  inboxLists,
  isSameList,
  teamLists,
  viewLists,
  type ListOption,
  type ListRef
} from './lists'

const keyOf = ({ kind, id }: ListRef) => `${kind}${id ?? ''}`

interface Props {
  /** The one on the screen. */
  list: ListRef
  /** The only one whose conversations are shown. */
  inbox: Inbox | undefined
  views: ReturnType<typeof useViews>
  /** The button of the inboxes is over the end of the line. */
  hasFilter: boolean
}

/** ListChips are the lists the person may open: what everyone has, their teams and the saved views. */
export function ListChips({ list, inbox, views: { canManage, own, shared }, hasFilter }: Props) {
  const styles = useStyles()
  const agent = useAgent()
  const { scroller, view, placed } = useInSight(keyOf(list), hasFilter ? FILTER_ROOM : MARGIN)
  const { data: marks } = useScreenQuery({ ...marksQuery, enabled: useCan('conversations:read') })
  const { data: counts } = useScreenQuery({ ...countsQuery, enabled: useCan('conversations:read') })

  /** An older server has no marks, and the archived ones only take a place when there is one. */
  const isOffered = ({ list: other }: ListOption) =>
    isSameList(other, list) ||
    (other.kind === 'favorites'
      ? marks !== undefined
      : other.kind !== 'archived' || hasArchived(marks))

  const chip = ({ list: other, name, short }: ListOption, onLongPress?: () => void) => {
    const active = isSameList(other, list)
    return (
      <Chip
        label={short}
        accessibilityLabel={name}
        count={other.kind === 'unread' && counts?.unread ? countText(counts.unread) : undefined}
        active={active}
        onPress={() => {
          closeSwipe()
          // A second touch leaves it, for the list of everything.
          chooseList(active ? null : other)
        }}
        onLongPress={onLongPress}
      />
    )
  }
  return (
    <ScrollView
      ref={scroller}
      horizontal
      showsHorizontalScrollIndicator={false}
      // Only the list answers to a touch on the status bar.
      scrollsToTop={false}
      style={styles.scroll}
      contentContainerStyle={[styles.chips, hasFilter && styles.beforeFilter]}
      {...view}
    >
      {inbox ? (
        <Chip
          active
          removes
          icon={INBOX_ICONS[inbox.channel]}
          label={inbox.name}
          accessibilityLabel={`${t('globals.terms.remove')} ${inbox.name}`}
          onPress={() => chooseInbox(null)}
        />
      ) : null}
      {[...inboxLists(agent).filter(isOffered), ...teamLists(agent)].map((option) => (
        <View key={keyOf(option.list)} onLayout={placed(keyOf(option.list))}>
          {chip(option)}
        </View>
      ))}
      {canManage
        ? viewLists(own.data).map((option) => (
            <View key={keyOf(option.list)} onLayout={placed(keyOf(option.list))}>
              <WithMenu items={viewMenu(option.list.id!)} surface="background" radius={16}>
                {(onLongPress) => chip(option, onLongPress)}
              </WithMenu>
            </View>
          ))
        : null}
      {viewLists(shared.data).map((option) => (
        <View key={keyOf(option.list)} onLayout={placed(keyOf(option.list))}>
          {chip(option)}
        </View>
      ))}
      {canManage ? (
        <Chip
          icon="add-rounded"
          accessibilityLabel={t('command.newView')}
          onPress={() => router.navigate(routes.view())}
        />
      ) : null}
    </ScrollView>
  )
}

/** useInSight brings the chosen chip into view when it is past an edge, as when a view was just created. */
function useInSight(chosen: string, end: number) {
  const { width } = useWindowDimensions()
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null)
  const offset = useRef(0)
  const places = useRef<Record<string, { x: number; width: number }>>({})
  const show = (key: string, animated: boolean) => {
    const place = places.current[key]
    if (!place) return
    const first = place.x - MARGIN
    const last = place.x + place.width + end - width
    const nearest = Math.max(0, Math.min(first, Math.max(offset.current, last)))
    if (nearest !== offset.current) scroller.current?.scrollTo({ x: nearest, animated })
  }
  useEffect(() => {
    show(chosen, true)
    // Only when another one is chosen: afterwards the person scrolls as they like.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen])
  return {
    scroller,
    view: {
      onScroll: ({ nativeEvent }: { nativeEvent: { contentOffset: { x: number } } }) => {
        offset.current = nativeEvent.contentOffset.x
      }
    },
    placed:
      (key: string) =>
      ({ nativeEvent }: { nativeEvent: { layout: { x: number; width: number } } }) => {
        const isNew = !places.current[key]
        places.current[key] = nativeEvent.layout
        if (isNew && key === chosen) show(key, false)
      }
  }
}

const useStyles = createStyles(() => ({
  scroll: { flexGrow: 0 },
  chips: { gap: space(2), paddingHorizontal: MARGIN },
  beforeFilter: { paddingRight: FILTER_ROOM }
}))
