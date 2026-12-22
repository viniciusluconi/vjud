import * as Application from 'expo-application'
import { router, useFocusEffect, type Href } from 'expo-router'
import { useCallback, useState, type ReactNode } from 'react'
import { Pressable, ScrollView, View } from 'react-native'

import { isUncertain } from '@/api/errors'
import type { Availability } from '@/api/types/account'
import { onFirstScreen } from '@/features/avisos/push'
import { useUnreadCount } from '@/features/avisos/unread'
import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { Icon } from '@/icons/Icon'
import { fullName } from '@/lib/text'
import { routes } from '@/navigation/routes'
import { refreshAgent, setLockEnabled, signOut, useAgent, useCan, useSession } from '@/session'
import { askIdentity, lockKind } from '@/session/lock'
import { setAvailability } from '@/session/presence'
import { serverName } from '@/session/server'
import { createStyles, space, useAppearance, type AppearanceChoice } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { countText } from '@/ui/Badge'
import { Separator } from '@/ui/Card'
import { Switch, Tabs, type TabItem } from '@/ui/controls'
import { Header } from '@/ui/Header'
import { confirm } from '@/ui/menus'
import { Row, SectionLabel, usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'

/** MoreScreen has what the web keeps in its side menu and in the person's own menu. */
export function MoreScreen() {
  const styles = useStyles()
  const viajud = useCan('viajud:read')
  const contacts = useCan('contacts:read_all')
  // Only the app's own session is on the list of phones; the web's cookies are not.
  const hasDevices = useSession(({ credential }) => credential?.kind === 'app')
  const refreshControl = usePullToRefresh(refreshAgent)
  // The only tab without the bell, which does this in the others.
  useFocusEffect(onFirstScreen)
  return (
    <Screen header={<Header title={t('app.nav.more')} />}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={refreshControl}
        contentContainerStyle={styles.page}
      >
        <Person />
        <Presence />
        {viajud || contacts ? (
          <Group>
            {viajud ? (
              <>
                <Link
                  icon="calculate-outline-rounded"
                  title={t('viajud.nav.calculation')}
                  to={routes.calculation()}
                />
                <Link
                  icon="school-outline-rounded"
                  title={t('viajud.nav.rules')}
                  to={routes.rules()}
                />
              </>
            ) : null}
            {contacts ? (
              <Link
                icon="group-outline-rounded"
                title={t('globals.terms.contact', 2)}
                to={routes.contacts()}
              />
            ) : null}
          </Group>
        ) : null}
        <Group>
          <Notifications />
          <Link
            icon="settings-outline-rounded"
            title={t('notification.settings')}
            to={routes.notificationSettings()}
          />
        </Group>
        <Theme />
        <Group>
          <Lock />
          {hasDevices ? (
            <Link
              icon="devices-outline-rounded"
              title={t('app.devices.title')}
              to={routes.devices()}
            />
          ) : null}
          <SignOut />
        </Group>
        <Installation />
      </ScrollView>
    </Screen>
  )
}

const Group = ({ children }: { children: ReactNode }) => {
  const styles = useStyles()
  return (
    <View style={styles.group}>
      <Separator inset={space(4)} style={styles.separator} />
      {children}
    </View>
  )
}

const Link = ({ icon, title, to }: { icon: IconName; title: string; to: Href }) => (
  <Row icon={icon} title={title} chevron onPress={() => router.push(to)} />
)

function Person() {
  const styles = useStyles()
  const agent = useAgent()
  if (!agent) return null
  const name = fullName(agent)
  return (
    <Pressable
      onPress={() => router.push(routes.profile())}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${agent.email ?? ''}`}
      accessibilityHint={t('account.editProfile')}
      style={({ pressed }) => [styles.person, pressed && styles.pressed]}
    >
      <Avatar name={name} uri={agent.avatar_url} size={56} presence={agent.availability_status} />
      <View style={styles.names}>
        <Text size="lg" weight="semibold" numberOfLines={1}>
          {name}
        </Text>
        {agent.email ? (
          <Text color="mutedForeground" numberOfLines={1}>
            {agent.email}
          </Text>
        ) : null}
      </View>
      <Icon name="chevron-right-rounded" size={16} color="mutedForeground" />
    </Pressable>
  )
}

/** Presence turns the absence on and off, and with it the office takes back what customers answer. */
function Presence() {
  const status = useAgent()?.availability_status
  // What was asked for, while the server answers.
  const [target, setTarget] = useState<Availability | null>(null)
  const shown = target ?? status
  const change = async (to: Availability) => {
    setTarget(to)
    try {
      await setAvailability(to)
    } catch (error) {
      toast.error(error)
      if (isUncertain(error)) await refreshAgent().catch(() => undefined)
    }
    setTarget(null)
  }
  const reassigning = shown === 'away_and_reassigning'
  const away = shown === 'away_manual' || reassigning
  return (
    <>
      <Row
        title={t('navigation.away')}
        trailing={
          <Switch
            label={t('navigation.away')}
            checked={away}
            disabled={target !== null}
            onChange={(on) => void change(on ? 'away_manual' : 'online')}
          />
        }
      />
      <Row
        title={t('navigation.reassignReplies')}
        value={t('app.account.reassignHint')}
        trailing={
          <Switch
            label={t('navigation.reassignReplies')}
            checked={reassigning}
            disabled={target !== null}
            onChange={(on) => void change(on ? 'away_and_reassigning' : 'away_manual')}
          />
        }
      />
    </>
  )
}

const THEMES: TabItem<AppearanceChoice>[] = [
  { value: 'auto', label: t('globals.terms.system'), icon: 'mobile-outline-rounded' },
  { value: 'light', label: t('globals.terms.light'), icon: 'light-mode-outline-rounded' },
  { value: 'dark', label: t('globals.terms.dark'), icon: 'dark-mode-outline-rounded' }
]

function Theme() {
  const styles = useStyles()
  const { appearance, setAppearance } = useAppearance()
  return (
    <Group>
      <SectionLabel>{t('globals.terms.theme')}</SectionLabel>
      <Tabs fill items={THEMES} value={appearance} onChange={setAppearance} style={styles.themes} />
    </Group>
  )
}

function Notifications() {
  const styles = useStyles()
  const count = useUnreadCount()
  const title = t('globals.terms.notification', 2)
  return (
    <Row
      icon="notifications-outline-rounded"
      title={title}
      accessibilityLabel={count ? `${title}: ${count}` : title}
      trailing={
        count ? (
          <View style={styles.unread}>
            <Text size="xs" weight="semibold" tabular color="destructiveForeground">
              {countText(count)}
            </Text>
          </View>
        ) : null
      }
      chevron
      onPress={() => router.push(routes.notifications())}
    />
  )
}

/** Lock asks for Face ID to open the app. It is only offered where there is one set up. */
function Lock() {
  const enabled = useSession((state) => state.lockEnabled)
  const [kind, setKind] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useFocusEffect(
    useCallback(() => {
      // It may have been set up in the iPhone's own settings meanwhile.
      void lockKind().then(setKind, () => setKind(null))
    }, [])
  )

  if (!kind) return null
  return (
    <Row
      icon="lock-outline-rounded"
      title={t('app.account.lock', { kind })}
      trailing={
        <Switch
          label={t('app.account.lock', { kind })}
          checked={enabled}
          disabled={busy}
          onChange={async (on) => {
            setBusy(true)
            try {
              if (await askIdentity()) await setLockEnabled(on)
            } catch {
              // The entry was being written again, and must be there the next time: without the lock it can be.
              const written = await setLockEnabled(false).then(
                () => true,
                () => false
              )
              if (on || !written) toast.error(t('app.account.lockFailed', { kind }))
            }
            setBusy(false)
          }}
        />
      }
    />
  )
}

function SignOut() {
  const [leaving, setLeaving] = useState(false)
  return (
    <Row
      destructive
      icon="logout-rounded"
      title={t('navigation.logout')}
      disabled={leaving}
      trailing={leaving ? <Spinner color="destructive" /> : undefined}
      onPress={async () => {
        const sure = await confirm({
          title: t('app.lock.leaveTitle'),
          description: t('app.account.signOutDescription'),
          action: t('navigation.logout'),
          variant: 'destructive'
        })
        if (!sure) return
        setLeaving(true)
        await signOut()
      }}
    />
  )
}

/** Installation says which office this is and which version of the app, for who asks for help. */
function Installation() {
  const styles = useStyles()
  const server = useSession((state) => state.credential?.server ?? '')
  const version = Application.nativeApplicationVersion
  return (
    <View style={styles.installation}>
      <Text size="xs" color="mutedForeground" align="center" selectable>
        {serverName(server)}
      </Text>
      {version ? (
        <Text size="xs" color="mutedForeground" align="center" selectable>
          {t('viajud.case.version', {
            version: `${version} (${Application.nativeBuildVersion ?? '–'})`
          })}
        </Text>
      ) : null}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  page: { paddingTop: space(2), paddingBottom: space(6) },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(4),
    marginHorizontal: space(2),
    paddingHorizontal: space(4),
    paddingVertical: space(3),
    borderRadius: 16,
    borderCurve: 'continuous'
  },
  pressed: { backgroundColor: colors.chatHover },
  names: { flex: 1, minWidth: 0 },
  group: { paddingTop: space(2) },
  separator: { marginBottom: space(2) },
  themes: { marginHorizontal: space(4), marginBottom: space(1) },
  unread: {
    minWidth: 20,
    minHeight: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(1.5),
    borderRadius: 999,
    backgroundColor: colors.destructive
  },
  installation: { paddingTop: space(6), paddingHorizontal: space(6), gap: space(1) }
}))
