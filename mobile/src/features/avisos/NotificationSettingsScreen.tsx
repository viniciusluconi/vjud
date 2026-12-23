import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'

import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { can } from '@/session'
import { createStyles, space } from '@/theme'
import { Switch } from '@/ui/controls'
import { Header } from '@/ui/Header'
import { present, type OverlayProps } from '@/ui/overlay'
import { Group, Row, usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { ScrollView } from '@/ui/scroll'
import { Sheet } from '@/ui/Sheet'
import { ErrorNote, QueryView } from '@/ui/states'
import { PhoneNotices } from './PhoneNotices'
import { GROUPS, isOn, preferencesQuery, setPreference, type Channel } from './preferences'
import { usePushStatus } from './push'

/** NotificationSettingsScreen says where each kind of notification arrives. */
export function NotificationSettingsScreen() {
  const styles = useStyles()
  const query = useScreenQuery(preferencesQuery)
  const refreshControl = usePullToRefresh(query.refetch)
  const channels = useChannels()
  const groups = GROUPS.filter(({ permission }) => can(permission))
  return (
    <Screen header={<Header title={t('notification.settings')} leave="back" />}>
      <QueryView query={query}>
        {(preferences) => (
          <ScrollView refreshControl={refreshControl} contentContainerStyle={styles.page}>
            {query.isRefetchError ? (
              <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
            ) : null}
            <PhoneNotices />
            {groups.map(({ title, kinds }, index) => (
              <Group
                key={title}
                title={title}
                footer={
                  index === groups.length - 1 && !preferences.email_enabled
                    ? t('notification.emailChannelDisabled')
                    : undefined
                }
              >
                {Object.entries(kinds).map(([kind, name]) => (
                  <Row
                    key={kind}
                    title={t(name)}
                    value={
                      channels
                        .filter(({ id }) => isOn(preferences, kind, id))
                        .filter(({ id }) => id !== 'email' || preferences.email_enabled)
                        .map(({ label }) => label)
                        .join(' · ') || t('app.notifications.nowhere')
                    }
                    chevron
                    onPress={() =>
                      void present((overlay) => (
                        <ChannelsSheet {...overlay} kind={kind} name={t(name)} />
                      ))
                    }
                  />
                ))}
              </Group>
            ))}
          </ScrollView>
        )}
      </QueryView>
    </Screen>
  )
}

/** The web's "browser" channel is also this iPhone's, when the server reaches phones. */
function useChannels(): { id: Channel; label: string; hint?: string }[] {
  const status = usePushStatus()
  return [
    { id: 'in_app', label: t('globals.terms.inApp'), hint: t('app.notifications.inAppHint') },
    status === 'unavailable'
      ? { id: 'push', label: t('globals.terms.browser') }
      : {
          id: 'push',
          label: t('app.notifications.phone'),
          hint: t(
            status === 'on' ? 'app.notifications.phoneHint' : 'app.notifications.phoneOffHint'
          )
        },
    { id: 'email', label: t('globals.terms.email') }
  ]
}

function ChannelsSheet({
  kind,
  name,
  visible,
  close,
  onClosed
}: OverlayProps<void> & { kind: string; name: string }) {
  const styles = useStyles()
  const { data: preferences } = useQuery(preferencesQuery)
  const channels = useChannels()
  const [saving, setSaving] = useState<Channel[]>([])
  if (!preferences) return null

  const change = async (channel: Channel, enabled: boolean) => {
    setSaving((others) => [...others, channel])
    await setPreference(kind, channel, enabled)
    setSaving((others) => others.filter((other) => other !== channel))
  }

  return (
    <Sheet visible={visible} onRequestClose={() => close()} onClosed={onClosed} title={name}>
      <View style={styles.channels}>
        {channels.map(({ id, label, hint }) => {
          const missing = id === 'email' && !preferences.email_enabled
          return (
            <Row
              key={id}
              title={label}
              value={missing ? t('app.notifications.emailOffHint') : hint}
              trailing={
                <Switch
                  label={t('notification.channelToggleLabel', { channel: label, type: name })}
                  checked={!missing && isOn(preferences, kind, id)}
                  disabled={missing || saving.includes(id)}
                  onChange={(enabled) => void change(id, enabled)}
                />
              }
            />
          )
        })}
      </View>
    </Sheet>
  )
}

const useStyles = createStyles(() => ({
  page: {
    gap: space(6),
    paddingHorizontal: space(4),
    paddingTop: space(2),
    paddingBottom: space(6)
  },
  channels: { paddingHorizontal: space(2) }
}))
