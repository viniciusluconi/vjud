import { router, useScrollToTop } from 'expo-router'
import { useRef, useState } from 'react'
import { View, type FlatList as NativeFlatList } from 'react-native'

import type { CasesFilter } from '@/api/types/viajud'
import { Bell } from '@/features/avisos/Bell'
import { t } from '@/i18n'
import { useDebounced } from '@/lib/useDebounced'
import { routes } from '@/navigation/routes'
import { createStyles, space } from '@/theme'
import { SkeletonList } from '@/ui/Card'
import { Header, HeaderAction } from '@/ui/Header'
import { SearchField } from '@/ui/Input'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { FlatList } from '@/ui/scroll'
import { EmptyState, ErrorNote, ErrorState, ListEnd } from '@/ui/states'
import { useViajudAgent } from '../agent'
import { ChipRow } from '../components/ChipRow'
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
  const list = useRef<NativeFlatList>(null)
  useScrollToTop(list)

  return (
    <Screen
      tab
      header={
        <Header
          title={t('viajud.nav.cases')}
          actions={<Bell />}
          main={
            canWrite ? (
              <HeaderAction
                icon="add-rounded"
                label={t('viajud.cases.register.action')}
                onPress={() => router.navigate(routes.registerCase())}
              />
            ) : null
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
            <SearchField
              value={search}
              onChangeText={setSearch}
              placeholder={t('globals.terms.search')}
              accessibilityLabel={t('viajud.cases.search')}
              loading={query.isPlaceholderData}
            />
            <ChipRow
              items={CASE_FILTERS.map((value) => ({
                value,
                label: t(`viajud.cases.tab.${value}`),
                count: data?.counts?.[value]
              }))}
              value={filter}
              onChange={setFilter}
            />
            {data && error && !moreFailed ? (
              <ErrorNote error={error} onRetry={() => void query.refetch()} />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          query.isPending ? (
            <SkeletonList rows={5} height={150} label={t('viajud.cases.loading')} />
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
  list: { paddingHorizontal: space(4), paddingTop: space(1), paddingBottom: space(6) },
  filters: { gap: space(3), paddingBottom: space(4) }
}))
