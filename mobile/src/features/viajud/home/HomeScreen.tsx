import { useScrollToTop } from 'expo-router'
import { useRef, type ComponentRef } from 'react'
import { ScrollView } from 'react-native'

import type { ViajudHome } from '@/api/types/viajud'
import { useScreenQuery } from '@/api/useScreenQuery'
import { Bell } from '@/features/avisos/Bell'
import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { Loading } from '@/ui/Spinner'
import { ErrorNote, QueryView } from '@/ui/states'
import { useViajudAgent } from '../agent'
import { NoCourt } from '../components/NoCourt'
import { StatusLine } from '../components/StatusLine'
import { homeQuery, useCourts } from '../courts'
import { everyListIsBusy, homeStatus } from '../status'
import { useListRefresh } from '../useListRefresh'
import { Chart } from './Chart'
import { CourtsCard } from './CourtsCard'
import { Deadlines } from './Deadlines'
import { Errors } from './Errors'
import { Numbers } from './Numbers'
import { Pending } from './Pending'
import { Team } from './Team'

/** HomeScreen is the day of the office: what was settled, what is pending and how each court is. */
export function HomeScreen() {
  const styles = useStyles()
  const { canWrite } = useViajudAgent()
  const courts = useCourts()
  const query = useScreenQuery(homeQuery)
  const { asking, refreshAll } = useListRefresh()
  const read = () => Promise.all([query.refetch(), courts.query.refetch()])
  const refreshControl = usePullToRefresh(read)
  const error = query.error ?? courts.query.error
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null)
  useScrollToTop(scroller)
  return (
    <Screen
      header={
        <Header
          title={t('viajud.nav.home')}
          actions={
            <>
              {canWrite && courts.activeDesks.length ? (
                <Button
                  size="sm"
                  icon="refresh-rounded"
                  label={t('viajud.list.refreshAll')}
                  loading={asking}
                  disabled={everyListIsBusy(courts)}
                  onPress={() => void refreshAll()}
                />
              ) : null}
              <Bell />
            </>
          }
        />
      }
    >
      {/* Until the courts are known there are only their codes to call them by. When they fail, the day still shows: each
          card asks for them again as it is drawn, and waiting here once more would never end. */}
      {courts.query.isPending && !courts.query.errorUpdateCount ? (
        <Loading />
      ) : (
        <QueryView query={query}>
          {(home) => (
            <ScrollView
              ref={scroller}
              refreshControl={refreshControl}
              contentInsetAdjustmentBehavior="automatic"
              contentContainerStyle={styles.page}
            >
              {error ? <ErrorNote error={error} onRetry={() => void read()} /> : null}
              <Summary home={home} />
            </ScrollView>
          )}
        </QueryView>
      )}
    </Screen>
  )
}

function Summary({ home }: { home: ViajudHome }) {
  const courts = useCourts()
  const { loaded, activeDesks } = courts
  const { equipe: people, serie, por_sistema: done } = home.cumpridas
  const status = homeStatus(courts)
  return (
    <>
      {status ? <StatusLine {...status} /> : null}
      {loaded && !activeDesks.length ? (
        <Card>
          <NoCourt />
        </Card>
      ) : null}
      <Numbers home={home} />
      <Chart series={serie} />
      <Pending pending={home.pendentes} />
      <Deadlines home={home} />
      <Errors home={home} />
      {activeDesks.length ? <CourtsCard done={done} /> : null}
      {people && people.length > 1 ? <Team people={people} /> : null}
    </>
  )
}

const useStyles = createStyles(() => ({
  page: { gap: space(4), padding: space(4), paddingBottom: space(6) }
}))
