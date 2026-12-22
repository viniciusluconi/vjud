import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams, useNavigation } from 'expo-router'
import { useLayoutEffect } from 'react'

import { Bell } from '@/features/avisos/Bell'
import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { Screen } from '@/ui/Screen'
import { Loading } from '@/ui/Spinner'
import { Centered, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { useViajudAgent } from '../agent'
import { NoCourt } from '../components/NoCourt'
import { useCourts } from '../courts'
import { useListRefresh } from '../useListRefresh'
import { CourtNotices } from './CourtNotices'
import { lastCourtQuery, openDesk, useDesk } from './desk'

/** NoticesScreen is the list of notices of a court, with the other courts at its top. */
export function NoticesScreen() {
  const styles = useStyles()
  const system = useOpenCourt()
  const { canWrite } = useViajudAgent()
  const { loaded, query, activeDesks, systemById, labelOf, isBusy } = useCourts()
  const { asking, refreshSystem } = useListRefresh()
  const title = t('viajud.nav.notices')
  return (
    <Screen
      header={
        <Header
          title={
            <Text
              size="xl"
              weight="bold"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              accessibilityRole="header"
            >
              {systemById(system) ? `${title} · ${labelOf(system)}` : title}
            </Text>
          }
          actions={
            <>
              {system && canWrite ? (
                <IconButton
                  icon="refresh-rounded"
                  label={t('viajud.list.refresh')}
                  variant="default"
                  size="icon-sm"
                  style={styles.refresh}
                  loading={asking}
                  disabled={isBusy(system)}
                  onPress={() => void refreshSystem(system)}
                />
              ) : null}
              <Bell />
            </>
          }
        />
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

const useStyles = createStyles(() => ({
  refresh: { width: 44, marginLeft: space(2), marginRight: space(1) }
}))
