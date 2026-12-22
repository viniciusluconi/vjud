import { useState } from 'react'
import { FlatList, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { AppSession } from '@/api/types/account'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { fullMoment } from '@/lib/dates'
import { createStyles, space } from '@/theme'
import { Badge } from '@/ui/Badge'
import { Button } from '@/ui/Button'
import { Separator, SkeletonList } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { confirm } from '@/ui/menus'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { EmptyState, ErrorNote, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'

const devicesKey = ['aparelhos']

/** DevicesScreen lists the phones where the person is signed in, and ends the entry of any other. */
export function DevicesScreen() {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const query = useScreenQuery({
    queryKey: devicesKey,
    queryFn: async ({ signal }) => {
      const sessions = await api.get<AppSession[]>('/api/v1/app/sessions', { signal })
      // This phone first; the others, from the last used.
      return sessions.sort((a, b) => Number(b.current) - Number(a.current))
    }
  })
  const refreshControl = usePullToRefresh(query.refetch)
  const retry = () => void query.refetch()
  return (
    <Screen header={<Header title={t('app.devices.title')} leave="back" />}>
      <FlatList
        data={query.data}
        keyExtractor={({ id }) => String(id)}
        refreshControl={refreshControl}
        contentContainerStyle={[
          styles.page,
          { paddingBottom: Math.max(insets.bottom, space(6)) + space(2) }
        ]}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={
          <View style={styles.top}>
            <Text color="mutedForeground">{t('app.devices.description')}</Text>
            {query.isError && query.data ? <ErrorNote error={query.error} onRetry={retry} /> : null}
          </View>
        }
        ListEmptyComponent={
          query.isPending ? (
            <SkeletonList rows={2} height={72} />
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={retry} />
          ) : (
            <EmptyState icon="devices-outline-rounded" title={t('app.devices.none')} />
          )
        }
        renderItem={({ item }) => <Device device={item} />}
      />
    </Screen>
  )
}

function Device({ device }: { device: AppSession }) {
  const styles = useStyles()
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

  return (
    <View style={styles.device}>
      <Icon name="mobile-outline-rounded" size={20} color="mutedForeground" style={styles.icon} />
      <View style={styles.text}>
        <Text size="base" weight="medium">
          {name}
        </Text>
        <Text color="mutedForeground">
          {[
            device.device_model !== name && device.device_model,
            device.app_version && t('viajud.case.version', { version: device.app_version })
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {device.current ? (
          <View style={styles.current}>
            <Badge variant="success" label={t('app.devices.current')} />
          </View>
        ) : (
          <Text color="mutedForeground" tabular>
            {t('globals.messages.lastUsed')}: {fullMoment(device.last_used_at)}
          </Text>
        )}
      </View>
      {device.current ? null : (
        <Button
          size="sm"
          variant="outline"
          label={t('app.devices.end')}
          accessibilityLabel={`${t('app.devices.end')} · ${name}`}
          loading={ending}
          onPress={() => void end()}
        />
      )}
    </View>
  )
}

const useStyles = createStyles(() => ({
  page: { flexGrow: 1, paddingHorizontal: space(4) },
  top: { gap: space(4), paddingVertical: space(4) },
  device: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space(3),
    paddingVertical: space(4)
  },
  icon: { marginTop: 2 },
  text: { flex: 1, gap: space(0.5) },
  current: { marginTop: space(1) }
}))
