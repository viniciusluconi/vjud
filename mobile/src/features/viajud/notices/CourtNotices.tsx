import { useScrollToTop } from 'expo-router'
import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { View, type FlatList as NativeFlatList } from 'react-native'

import type { ViajudCase } from '@/api/types/viajud'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { isSelectable, listCases } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Skeleton, SkeletonList } from '@/ui/Card'
import { usePullToRefresh } from '@/ui/rows'
import { FlatList } from '@/ui/scroll'
import { EmptyState, ErrorNote, ErrorState } from '@/ui/states'
import { useViajudAgent } from '../agent'
import { stateName } from '../components/badges'
import { noticesQuery, useCourts } from '../courts'
import { useListRefresh } from '../useListRefresh'
import { BulkBar } from './BulkBar'
import { keepSelected, showEverything, useDesk } from './desk'
import { CountLine, Filters, Search } from './Filters'
import { ListStatus } from './ListStatus'
import { NoticeCard } from './NoticeCard'

const NONE: ViajudCase[] = []

/** CourtNotices is every case with notices on the list of a court. */
export function CourtNotices({ system }: { system: string }) {
  const styles = useStyles()
  const { userId } = useViajudAgent()
  const { systemById, courtOf, query: courts } = useCourts()
  const query = useScreenQuery(noticesQuery(system))
  const desk = useDesk()
  // Typing stays smooth while a long list is filtered behind it.
  const search = useDeferredValue(desk.search)
  const { situations, filter, order, direction } = desk
  const items = query.data?.itens ?? NONE
  const cases = listCases(items, {
    situations,
    filter,
    search,
    order,
    direction,
    stateName,
    userId
  })
  const selected = items.filter((item) => desk.selected.has(item.id))
  const [barRoom, setBarRoom] = useState(0)
  const read = () => Promise.all([query.refetch(), courts.refetch()])
  const refreshControl = usePullToRefresh(read)
  const retry = () => void read()
  // Without a list, its error takes the list's place instead.
  const error = query.data ? (query.error ?? courts.error) : null

  useEffect(() => {
    const free = query.data?.itens.filter((item) => isSelectable(item, userId))
    if (free) keepSelected(new Set(free.map(({ id }) => id)))
  }, [query.data, userId])

  const list = useRef<NativeFlatList<(typeof cases)[number]>>(null)
  useScrollToTop(list)
  useEffect(() => {
    list.current?.scrollToOffset({ offset: 0, animated: false })
  }, [desk.opened])

  return (
    <>
      <FlatList
        ref={list}
        data={cases}
        keyExtractor={({ item }) => String(item.id)}
        renderItem={({ item: { item, rows } }) => (
          <NoticeCard
            item={item}
            rows={rows}
            selected={desk.selected.has(item.id)}
            court={courtOf(item.sistema)}
            appeal={systemById(item.sistema)?.grau === 2}
          />
        )}
        initialNumToRender={4}
        ListHeaderComponent={
          <View style={styles.top}>
            <ListStatus system={system} />
            {items.length || query.isPending ? <Search system={system} items={items} /> : null}
            {items.length ? (
              <>
                <Filters key={desk.opened} items={items} userId={userId} />
                <CountLine cases={cases} />
              </>
            ) : query.isPending ? (
              <Skeleton style={styles.filters} />
            ) : null}
            {error ? <ErrorNote error={error} onRetry={retry} /> : null}
          </View>
        }
        ListEmptyComponent={
          items.length ? (
            <EmptyState
              icon="inbox-outline-rounded"
              title={t('viajud.cases.noneFound')}
              action={
                <Button
                  variant="outline"
                  label={t('globals.messages.clearFilters')}
                  onPress={showEverything}
                />
              }
            />
          ) : query.data ? (
            <EmptyList system={system} />
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={retry} />
          ) : (
            <View style={styles.loading}>
              <SkeletonList rows={3} height={260} label={t('viajud.notices.loading')} />
            </View>
          )
        }
        refreshControl={refreshControl}
        contentContainerStyle={[
          styles.list,
          { paddingBottom: space(6) + (selected.length ? barRoom : 0) }
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      />
      {selected.length ? (
        <BulkBar items={selected} shown={cases.map(({ item }) => item)} onRoom={setBarRoom} />
      ) : null}
    </>
  )
}

/** EmptyList is a court without notices. Who can, asks for it to be read again. */
function EmptyList({ system }: { system: string }) {
  const { canWrite } = useViajudAgent()
  const { isBusy } = useCourts()
  const { asking, refreshSystem } = useListRefresh()
  return (
    <EmptyState
      icon="inbox-outline-rounded"
      title={t('viajud.notices.empty')}
      description={canWrite ? t('viajud.notices.emptyDescription') : undefined}
      action={
        canWrite ? (
          <Button
            variant="outline"
            icon="refresh-rounded"
            label={t('viajud.list.refresh')}
            loading={asking}
            disabled={isBusy(system)}
            onPress={() => void refreshSystem(system)}
          />
        ) : undefined
      }
    />
  )
}

const useStyles = createStyles(() => ({
  list: { paddingHorizontal: space(4) },
  top: { gap: space(3) },
  filters: { width: 240, height: 34, borderRadius: 999 },
  loading: { marginTop: space(3) }
}))
