import { router, useScrollToTop } from 'expo-router'
import { useRef, useState } from 'react'
import { FlatList, View } from 'react-native'

import type { CasesFilter } from '@/api/types/viajud'
import { Bell } from '@/features/avisos/Bell'
import { t } from '@/i18n'
import { useDebounced } from '@/lib/useDebounced'
import { routes } from '@/navigation/routes'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { SkeletonList } from '@/ui/Card'
import { Tabs } from '@/ui/controls'
import { Header } from '@/ui/Header'
import { SearchField } from '@/ui/Input'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { EmptyState, ErrorNote, ErrorState, ListEnd } from '@/ui/states'
import { useViajudAgent } from '../agent'
import { useCourts } from '../courts'
import { CaseCard } from './CaseCard'
import { CASE_FILTERS, useCases } from './queries'

/** CasesScreen finds a case, by its number, its parties or what is written in its files. */
export function CasesScreen() {
  const styles = useStyles()
  const { canWrite } = useViajudAgent()
  const courts = useCourts()
  const [filter, setFilter] = useState<CasesFilter>('todos')
  const [search, setSearch] = useState('')
  const term = useDebounced(search.trim())
  const query = useCases(term, filter)
  const { data, error, isFetchNextPageError: moreFailed } = query
  const pullToRefresh = usePullToRefresh(query.refetch)
  const loadMore = () => void query.fetchNextPage()
  const list = useRef<FlatList>(null)
  useScrollToTop(list)

  return (
    <Screen
      header={
        <Header
          title={t('viajud.nav.cases')}
          actions={
            <>
              {canWrite ? (
                <Button
                  size="sm"
                  icon="add-rounded"
                  label={t('viajud.cases.register.action')}
                  onPress={() => router.navigate(routes.registerCase())}
                />
              ) : null}
              <Bell />
            </>
          }
        />
      }
    >
      <FlatList
        ref={list}
        testID="processos"
        data={data?.rows}
        keyExtractor={({ id }) => String(id)}
        renderItem={({ item }) => <CaseCard item={item} courts={courts} />}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={pullToRefresh}
        onEndReachedThreshold={1}
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetchingNextPage && !moreFailed) loadMore()
        }}
        ListHeaderComponent={
          <View style={styles.filters}>
            <Tabs
              items={CASE_FILTERS.map((value) => ({
                value,
                label: t(`viajud.cases.tab.${value}`),
                count: data?.counts?.[value]
              }))}
              value={filter}
              onChange={setFilter}
            />
            <SearchField
              value={search}
              onChangeText={setSearch}
              placeholder={t('viajud.cases.search')}
              loading={query.isPlaceholderData}
            />
            {data && error && !moreFailed ? (
              <ErrorNote error={error} onRetry={() => void query.refetch()} />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          query.isPending ? (
            <SkeletonList rows={7} height={56} label={t('viajud.cases.loading')} />
          ) : !data ? (
            <ErrorState error={error} onRetry={() => void query.refetch()} />
          ) : (
            <EmptyState
              icon="folder-open-outline-rounded"
              title={t(term || filter !== 'todos' ? 'viajud.cases.noneFound' : 'viajud.cases.none')}
              description={t('viajud.cases.noneDescription')}
            />
          )
        }
        ListFooterComponent={<ListEnd query={query} />}
      />
    </Screen>
  )
}

const useStyles = createStyles(() => ({
  list: { padding: space(4), paddingBottom: space(6) },
  filters: { gap: space(3), paddingBottom: space(4) },
  more: { alignItems: 'center', paddingVertical: space(3) }
}))
