import * as Application from 'expo-application'
import { router, useFocusEffect, useScrollToTop, type Href } from 'expo-router'
import { useCallback, useRef, useState, type ComponentProps } from 'react'
import { Pressable, View } from 'react-native'

import { tellFailure } from '@/api/failure'
import type { Availability } from '@/api/types/account'
import { JunoIcon } from '@/features/atendimento/detalhes/juno/JunoIcon'
import { onFirstScreen } from '@/features/avisos/push'
import { useUnreadCount } from '@/features/avisos/unread'
import { useUnreadAnswers } from '@/features/juno/chat'
import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { Icon } from '@/icons/Icon'
import { fullName } from '@/lib/text'
import { routes } from '@/navigation/routes'
import { refreshAgent, setLockEnabled, signOut, useAgent, useCan, useSession } from '@/session'
import { askIdentity, lockKind } from '@/session/lock'
import { setAvailability } from '@/session/presence'
import { serverName } from '@/session/server'
import { createStyles, greyFill, space, useAppearance, type AppearanceChoice } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { countText } from '@/ui/Badge'
import { Tabs, type TabItem } from '@/ui/controls'
import { Header } from '@/ui/Header'
import { confirm } from '@/ui/menus'
import { Group, Row, SwitchRow, usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { ScrollView, type ScrollHandle } from '@/ui/scroll'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'

/** MoreScreen has what the web keeps in its side menu and in the person's own menu. */
export function MoreScreen() {
  const styles = useStyles()
  const viajud = useCan('viajud:read')
  const contacts = useCan('contacts:read_all')
  const messages = useCan('messages:read')
  const answers = useUnreadAnswers()
  const notifications = useUnreadCount()
  // Only the app's own session is on the list of phones; the web's cookies are not.
  const hasDevices = useSession(({ credential }) => credential?.kind === 'app')
  const refreshControl = usePullToRefresh(refreshAgent)
  const page = useRef<ScrollHandle>(null)
  useScrollToTop(page)
  // The only tab without the bell, which does this in the others.
  useFocusEffect(onFirstScreen)
  const lock = useLockKind()
  return (
    <Screen tab header={<Header title={t('globals.terms.more')} />}>
      <ScrollView ref={page} refreshControl={refreshControl} contentContainerStyle={styles.page}>
        <Group>
          <Person />
        </Group>
        <Presence />
        <Group icons>
          <CountedRow
            icon={<JunoIcon size={26} />}
            title={t('juno.name')}
            count={answers}
            to={routes.junoChat()}
          />
          {messages ? (
            <Link
              icon="perm-media-outline-rounded"
              title={t('mediaHub.title')}
              to={routes.mediaHub()}
            />
          ) : null}
        </Group>
        {viajud || contacts ? (
          <Group icons>
            {viajud ? (
              <Link
                icon="calculate-outline-rounded"
                title={t('viajud.nav.calculation')}
                to={routes.calculation()}
              />
            ) : null}
            {viajud ? (
              <Link
                icon="school-outline-rounded"
                title={t('viajud.nav.rules')}
                to={routes.rules()}
              />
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
        <Group icons>
          <CountedRow
            icon="notifications-outline-rounded"
            title={t('globals.terms.notification', 2)}
            count={notifications}
            to={routes.notifications()}
          />
          <Link
            icon="settings-outline-rounded"
            title={t('notification.settings')}
            to={routes.notificationSettings()}
          />
        </Group>
        <Theme />
        <Group icons>
          {lock ? <Lock kind={lock} /> : null}
          {hasDevices ? (
            <Link
              icon="devices-outline-rounded"
              title={t('app.devices.title')}
              to={routes.devices()}
            />
          ) : null}
          <Link
            icon="description-outline-rounded"
            title={t('app.licences.title')}
            to={routes.licences()}
          />
          <SignOut />
        </Group>
        <Installation />
      </ScrollView>
    </Screen>
  )
}

const Link = ({ icon, title, to }: { icon: IconName; title: string; to: Href }) => (
  <Row icon={icon} title={title} chevron onPress={() => router.navigate(to)} />
)

function Person() {
  const styles = useStyles()
  const agent = useAgent()
  if (!agent) return null
  const name = fullName(agent)
  return (
    <Pressable
      onPress={() => router.navigate(routes.profile())}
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
      <Icon name="chevron-right-rounded" size={14} color="mutedForeground" />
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
      tellFailure(error, refreshAgent)
    }
    setTarget(null)
  }
  const reassigning = shown === 'away_and_reassigning'
  const away = shown === 'away_manual' || reassigning
  return (
    <Group>
      <SwitchRow
        title={t('navigation.away')}
        checked={away}
        disabled={target !== null}
        onChange={(on) => void change(on ? 'away_manual' : 'online')}
      />
      <SwitchRow
        title={t('navigation.reassignReplies')}
        value={t('app.account.reassignHint')}
        checked={reassigning}
        disabled={target !== null}
        onChange={(on) => void change(on ? 'away_and_reassigning' : 'away_manual')}
      />
    </Group>
  )
}

const THEMES: TabItem<AppearanceChoice>[] = [
  { value: 'auto', label: t('globals.terms.system') },
  { value: 'light', label: t('globals.terms.light') },
  { value: 'dark', label: t('globals.terms.dark') }
]

function Theme() {
  const styles = useStyles()
  const { appearance, setAppearance } = useAppearance()
  return (
    <Group title={t('globals.terms.theme')}>
      <Tabs fill items={THEMES} value={appearance} onChange={setAppearance} style={styles.themes} />
    </Group>
  )
}

/** CountedRow leads to what has things still to be read, and says how many. */
function CountedRow({
  icon,
  title,
  count,
  to
}: Pick<ComponentProps<typeof Row>, 'icon'> & { title: string; count: number; to: Href }) {
  const styles = useStyles()
  return (
    <Row
      icon={icon}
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
      onPress={() => router.navigate(to)}
    />
  )
}

/** useLockKind is what this phone knows its owner by. Nothing while none is set up. */
function useLockKind() {
  const [kind, setKind] = useState<string | null>(null)
  useFocusEffect(
    useCallback(() => {
      // It may have been set up in the iPhone's own settings meanwhile.
      void lockKind().then(setKind, () => setKind(null))
    }, [])
  )
  return kind
}

/** Lock asks for Face ID to open the app. It is only offered where there is one set up. */
function Lock({ kind }: { kind: string }) {
  const enabled = useSession((state) => state.lockEnabled)
  const [busy, setBusy] = useState(false)
  return (
    <SwitchRow
      icon="lock-outline-rounded"
      title={t('app.account.lock', { kind })}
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
  page: {
    gap: space(6),
    paddingHorizontal: space(4),
    paddingTop: space(2),
    paddingBottom: space(6)
  },
  person: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(4) },
  pressed: { backgroundColor: greyFill(colors) },
  names: { flex: 1, minWidth: 0 },
  themes: { margin: space(3) },
  unread: {
    minWidth: 20,
    minHeight: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(1.5),
    borderRadius: 999,
    backgroundColor: colors.destructive
  },
  installation: { paddingHorizontal: space(6), gap: space(1) }
}))
