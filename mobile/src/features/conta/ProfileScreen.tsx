import * as ImagePicker from 'expo-image-picker'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api } from '@/api/client'
import { isUncertain } from '@/api/errors'
import type { UploadFile } from '@/api/multipart'
import { agentsQuery } from '@/api/people'
import { queryClient } from '@/api/queries'
import type { CurrentAgent } from '@/api/types/account'
import { t } from '@/i18n'
import { fullName } from '@/lib/text'
import { refreshAgent, useAgent, useSession } from '@/session'
import { createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Separator } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { confirm } from '@/ui/menus'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'

const UPLOAD_MS = 60_000

/**
 * pickPhoto opens the iPhone's photos, where the square is cut. What comes back is a small JPEG or PNG, even
 * when the photo is in a format the server refuses.
 */
async function pickPhoto(): Promise<UploadFile | null> {
  const { assets } = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.9
  })
  const photo = assets?.[0]
  if (!photo) return null
  const type = photo.mimeType ?? 'image/jpeg'
  return { uri: photo.uri, name: `avatar.${type.split('/')[1]}`, type }
}

/** showPhoto changes the person's photo wherever the app shows it. */
function showPhoto(url: string | null) {
  useSession.setState(({ agent }) => ({ agent: agent && { ...agent, avatar_url: url } }))
  void queryClient.invalidateQueries({ queryKey: agentsQuery.queryKey })
}

/** ProfileScreen is the person's photo, the one thing they change by themselves, and how the office knows them. */
export function ProfileScreen() {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const agent = useAgent()
  const [picked, setPicked] = useState<UploadFile | null>(null)
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null)
  const refreshControl = usePullToRefresh(refreshAgent)
  if (!agent) return null
  const name = fullName(agent)

  const send = async (what: 'save' | 'remove', change: () => Promise<void>, done: string) => {
    setBusy(what)
    try {
      await change()
      setPicked(null)
      toast.success(done)
    } catch (error) {
      toast.error(error)
      // Without an answer the photo may have changed.
      if (isUncertain(error)) await refreshAgent().catch(() => undefined)
    }
    setBusy(null)
  }

  const save = (photo: UploadFile) =>
    send(
      'save',
      async () => {
        const saved = await api.put<CurrentAgent>('/api/v1/agents/me', undefined, {
          form: [['files', photo]],
          timeout: UPLOAD_MS
        })
        showPhoto(saved.avatar_url)
      },
      t('globals.messages.savedSuccessfully')
    )

  const remove = async () => {
    const sure = await confirm({
      title: t('app.profile.removeTitle'),
      action: t('globals.messages.removeAvatar'),
      variant: 'destructive'
    })
    if (!sure) return
    await send(
      'remove',
      async () => {
        await api.delete('/api/v1/agents/me/avatar')
        showPhoto(null)
      },
      t('account.avatarRemoved')
    )
  }

  return (
    <Screen header={<Header title={t('account.editProfile')} leave="back" />}>
      <ScrollView
        refreshControl={refreshControl}
        contentContainerStyle={[
          styles.page,
          { paddingBottom: Math.max(insets.bottom, space(6)) + space(2) }
        ]}
      >
        <View style={styles.title}>
          <Text size="base" accessibilityRole="header">
            {t('account.publicAvatar')}
          </Text>
          <Text size="xs" color="mutedForeground">
            {t('account.changeAvatar')}
          </Text>
        </View>
        <View style={styles.photo}>
          <Avatar name={name} uri={picked?.uri ?? agent.avatar_url} size={112} />
          <View style={styles.choices}>
            <Button
              size="sm"
              variant="outline"
              label={t('app.profile.choosePhoto')}
              disabled={busy !== null}
              onPress={async () => {
                try {
                  const photo = await pickPhoto()
                  if (photo) setPicked(photo)
                } catch {
                  toast.error(t('app.profile.photoFailed'))
                }
              }}
            />
            {picked ? (
              <Button
                size="sm"
                variant="ghost"
                label={t('globals.messages.cancel')}
                disabled={busy !== null}
                onPress={() => setPicked(null)}
              />
            ) : agent.avatar_url ? (
              <Button
                size="sm"
                variant="ghost"
                label={t('globals.messages.removeAvatar')}
                loading={busy === 'remove'}
                disabled={busy !== null}
                onPress={() => void remove()}
              />
            ) : null}
          </View>
        </View>
        <Button
          label={t('globals.messages.saveChanges')}
          loading={busy === 'save'}
          disabled={!picked || busy !== null}
          onPress={() => picked && void save(picked)}
          style={styles.save}
        />
        <Separator />
        <Fact label={t('globals.terms.name')} value={name} />
        {agent.email ? <Fact label={t('globals.terms.email')} value={agent.email} /> : null}
        {agent.teams.length ? (
          <Fact
            label={t('globals.terms.team', agent.teams.length)}
            value={agent.teams.map((team) => team.name).join(', ')}
          />
        ) : null}
        <Text size="xs" color="mutedForeground">
          {t('app.profile.managed')}
        </Text>
      </ScrollView>
    </Screen>
  )
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <View>
    <Text size="xs" color="mutedForeground">
      {label}
    </Text>
    <Text size="base" selectable>
      {value}
    </Text>
  </View>
)

const useStyles = createStyles(() => ({
  page: { padding: space(6), gap: space(5) },
  title: { gap: space(1) },
  photo: { flexDirection: 'row', alignItems: 'center', gap: space(5) },
  choices: { flexShrink: 1, alignItems: 'flex-start', gap: space(2) },
  save: { alignSelf: 'flex-start' }
}))
