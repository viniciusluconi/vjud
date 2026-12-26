import { useState } from 'react'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { AppSession } from '@/api/types/account'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { fullMoment } from '@/lib/dates'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { confirm } from '@/ui/menus'
import { Group, Row, usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { ScrollView } from '@/ui/scroll'
import { EmptyState, ErrorNote, QueryView } from '@/ui/states'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'

const devicesKey = ['aparelhos']

/** DevicesScreen lists the phones where the person is signed in, and ends the entry of any other. */
export function DevicesScreen() {
  const styles = useStyles()
  const query = useScreenQuery({
    queryKey: devicesKey,
    // From the last used.
    queryFn: ({ signal }) => api.get<AppSession[]>('/api/v1/app/sessions', { signal })
  })
  const refreshControl = usePullToRefresh(query.refetch)
  return (
    <Screen header={<Header title={t('app.devices.title')} leave="back" />}>
      <QueryView query={query}>
        {(devices) => {
          const own = devices.filter(({ current }) => current)
          const others = devices.filter(({ current }) => !current)
          return (
            <ScrollView refreshControl={refreshControl} contentContainerStyle={styles.page}>
              {query.isError ? (
                <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
              ) : null}
              {devices.length ? (
                <Text color="mutedForeground" style={styles.about}>
                  {t('app.devices.description')}
                </Text>
              ) : (
                <EmptyState icon="devices-outline-rounded" title={t('app.devices.none')} />
              )}
              {own.length ? (
                <Group icons title={t('app.devices.current')}>
                  {own.map((device) => (
                    <Device key={device.id} device={device} />
                  ))}
                </Group>
              ) : null}
              {others.length ? (
                <Group icons title={t('app.devices.others')}>
                  {others.map((device) => (
                    <Device key={device.id} device={device} />
                  ))}
                </Group>
              ) : null}
            </ScrollView>
          )
        }}
      </QueryView>
    </Screen>
  )
}

function Device({ device }: { device: AppSession }) {
  const [ending, setEnding] = useState(false)
  const name = device.device_name || device.device_model || 'iPhone'

  const end = async () => {
    const sure = await confirm({
      title: t('app.devices.endTitle', { name }),
      description: t('app.devices.endDescription'),
      action: t('app.devices.end'),
      variant: 'destructive'
    })
    if (!sure) return
    setEnding(true)
    try {
      await api.delete(`/api/v1/app/sessions/${device.id}`)
      toast.success(t('app.devices.ended'))
    } catch (error) {
      toast.error(error)
    }
    await queryClient.invalidateQueries({ queryKey: devicesKey })
    setEnding(false)
  }

  const what = [
    device.device_model !== name && device.device_model,
    device.app_version && t('viajud.case.version', { version: device.app_version })
  ].filter(Boolean)
  const lastUse = `${t('globals.messages.lastUsed')}: ${fullMoment(device.last_used_at)}`
  return (
    <Row
      icon="mobile-outline-rounded"
      title={name}
      value={[what.join(' · '), !device.current && lastUse].filter(Boolean).join('\n')}
      trailing={
        device.current ? undefined : (
          <Button
            size="sm"
            variant="outline"
            label={t('app.devices.end')}
            accessibilityLabel={`${t('app.devices.end')} · ${name}`}
            loading={ending}
            onPress={() => void end()}
          />
        )
      }
    />
  )
}

const useStyles = createStyles(() => ({
  page: {
    gap: space(6),
    paddingHorizontal: space(4),
    paddingTop: space(2),
    paddingBottom: space(6)
  },
  about: { paddingHorizontal: space(5) }
}))
