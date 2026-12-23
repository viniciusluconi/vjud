import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams, useNavigation } from 'expo-router'
import { useLayoutEffect } from 'react'

import { Bell } from '@/features/avisos/Bell'
import { t } from '@/i18n'
import { IconButton } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { Screen } from '@/ui/Screen'
import { Loading } from '@/ui/Spinner'
import { Centered, ErrorState } from '@/ui/states'
import { useViajudAgent } from '../agent'
import { NoCourt } from '../components/NoCourt'
import { useCourts } from '../courts'
import { useListRefresh } from '../useListRefresh'
import { CourtNotices } from './CourtNotices'
import { Courts } from './Courts'
import { lastCourtQuery, openDesk, useDesk } from './desk'

/** NoticesScreen is the list of notices of a court, with the other courts at its top. */
export function NoticesScreen() {
  const system = useOpenCourt()
  const { canWrite } = useViajudAgent()
  const { loaded, query, activeDesks, isBusy } = useCourts()
  const { asking, refreshSystem } = useListRefresh()
  const reading = asking || isBusy(system)
  return (
    <Screen
      tab
      header={
        <Header
          title={t('viajud.nav.notices')}
          actions={
            <>
              {system && canWrite ? (
                <IconButton
                  header
                  icon="refresh-rounded"
                  label={t('viajud.list.refresh')}
                  busy={reading}
                  disabled={reading}
                  onPress={() => void refreshSystem(system)}
                />
              ) : null}
              <Bell />
            </>
          }
        >
          {system && activeDesks.length > 1 ? <Courts system={system} /> : null}
        </Header>
      }
    >
      {system ? (
        <CourtNotices system={system} />
      ) : loaded && !activeDesks.length ? (
        <Centered>
          <NoCourt />
        </Centered>
      ) : query.isError && !loaded ? (
        <Centered>
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </Centered>
      ) : (
        <Loading />
      )}
    </Screen>
  )
}

/**
 * useOpenCourt is whose list is open: the court of the link that led here, the last one used or the first with
 * an access. Empty while it is not known.
 */
function useOpenCourt() {
  const { tribunal, filtro } = useLocalSearchParams<{ tribunal?: string; filtro?: string }>()
  const navigation = useNavigation()
  const { activeDesks } = useCourts()
  const { data: last } = useQuery(lastCourtQuery)
  const open = useDesk((desk) => desk.system)
  const usual = activeDesks.find(({ id }) => id === last) ?? activeDesks[0]
  const system = tribunal || (last === undefined ? '' : (usual?.id ?? ''))

  useLayoutEffect(() => {
    if (!system) return
    openDesk(system, filtro)
    // A filter that comes with a link is used once: from then on the list is the person's.
    if (filtro) navigation.setParams({ filtro: undefined } as never)
  }, [system, filtro, navigation])

  return open === system ? system : ''
}
