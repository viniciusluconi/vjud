import { usePreventRemove } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { api } from '@/api/client'
import { tellFailure } from '@/api/failure'
import type { UploadFile } from '@/api/multipart'
import { agentsQuery } from '@/api/people'
import { queryClient } from '@/api/queries'
import type { CurrentAgent } from '@/api/types/account'
import { DataRow } from '@/features/contatos/DataRow'
import { t } from '@/i18n'
import { fullName } from '@/lib/text'
import { refreshAgent, useAgent, useSession } from '@/session'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Header, HeaderAction } from '@/ui/Header'
import { confirm, showMenu } from '@/ui/menus'
import { choosePhoto } from '@/ui/photo'
import { Group, usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { ScrollView } from '@/ui/scroll'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { PhotoButton } from '@/features/contatos/PhotoButton'

const UPLOAD_MS = 60_000

/** showPhoto changes the person's photo wherever the app shows it. */
function showPhoto(url: string | null) {
  useSession.setState(({ agent }) => ({ agent: agent && { ...agent, avatar_url: url } }))
  void queryClient.invalidateQueries({ queryKey: agentsQuery.queryKey })
}

/** ProfileScreen is the person's photo, the one thing they change by themselves, and how the office knows them. */
export function ProfileScreen() {
  const styles = useStyles()
  const agent = useAgent()
  // Chosen and not sent yet: it is seen in its place first.
  const [picked, setPicked] = useState<UploadFile | null>(null)
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null)
  const refreshControl = usePullToRefresh(refreshAgent)
  // Who sees the new photo in its place may take it for saved.
  usePreventRemove(picked !== null, async ({ repeat }) => {
    const sure = await confirm({
      title: t('app.profile.discardTitle'),
      action: t('conversation.media.discard'),
      variant: 'destructive'
    })
    if (!sure) return
    setPicked(null)
    repeat()
  })
  if (!agent) return null
  const name = fullName(agent)

  const send = async (what: 'save' | 'remove', change: () => Promise<void>, done: string) => {
    setBusy(what)
    try {
      await change()
      setPicked(null)
      toast.success(done)
    } catch (error) {
      tellFailure(error, refreshAgent)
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
      action: t('app.photo.remove'),
      variant: 'destructive'
    })
    if (!sure) return
    await send(
      'remove',
      async () => {
        await api.delete('/api/v1/agents/me/avatar')
        showPhoto(null)
      },
      t('app.photo.removed')
    )
  }

  const choose = (from: 'camera' | 'library') => async () => {
    try {
      const photo = await choosePhoto(from)
      if (photo) setPicked(photo)
    } catch {
      toast.error(t('app.profile.photoFailed'))
    }
  }

  const openMenu = () =>
    void showMenu({
      items: [
        {
          label: t('app.contact.takePhoto'),
          icon: 'photo-camera-outline-rounded',
          onPress: choose('camera')
        },
        {
          label: t('app.contact.choosePhoto'),
          icon: 'photo-library-outline-rounded',
          onPress: choose('library')
        },
        !picked &&
          Boolean(agent.avatar_url) && {
            label: t('app.photo.remove'),
            icon: 'delete-outline-rounded',
            destructive: true,
            onPress: () => void remove()
          }
      ]
    })

  return (
    <Screen
      header={
        <Header
          title={t('account.editProfile')}
          leave="back"
          leading={
            picked ? (
              <IconButton
                header
                icon="close-rounded"
                label={t('globals.messages.cancel')}
                disabled={busy !== null}
                onPress={() => setPicked(null)}
              />
            ) : null
          }
          main={
            <HeaderAction
              icon="check-rounded"
              label={t('globals.messages.saveChanges')}
              loading={busy === 'save'}
              disabled={!picked || busy !== null}
              onPress={() => picked && void save(picked)}
            />
          }
        />
      }
    >
      <ScrollView refreshControl={refreshControl} contentContainerStyle={styles.page}>
        <View style={styles.head}>
          <PhotoButton
            name={name}
            uri={picked?.uri ?? agent.avatar_url}
            label={t('app.contact.changePhoto')}
            busy={busy === 'remove'}
            disabled={busy !== null}
            onPress={openMenu}
          />
          <Text size="2xl" weight="bold" align="center" accessibilityRole="header">
            {name}
          </Text>
        </View>
        <Group footer={t('app.profile.managed')}>
          {agent.email ? <DataRow label={t('globals.terms.email')}>{agent.email}</DataRow> : null}
          {agent.teams.length ? (
            <DataRow label={t('globals.terms.team', agent.teams.length)}>
              {agent.teams.map((team) => team.name).join(', ')}
            </DataRow>
          ) : null}
        </Group>
      </ScrollView>
    </Screen>
  )
}

const useStyles = createStyles(() => ({
  page: {
    gap: space(6),
    paddingHorizontal: space(4),
    paddingTop: space(8),
    paddingBottom: space(6)
  },
  head: { alignItems: 'center', gap: space(3) }
}))
