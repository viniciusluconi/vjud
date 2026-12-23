import { router, useLocalSearchParams, useNavigation } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { queryClient } from '@/api/queries'
import type { ContactFull } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { WhatsAppIcon } from '@/icons/WhatsAppIcon'
import { longDay } from '@/lib/dates'
import { countryOf, flagOf, formatPhone } from '@/lib/phone'
import { fullName } from '@/lib/text'
import { openLink } from '@/navigation/links'
import { routes } from '@/navigation/routes'
import { useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Badge } from '@/ui/Badge'
import { IconButton } from '@/ui/Button'
import { Card, Separator, Skeleton } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { CopyButton, usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { Loading } from '@/ui/Spinner'
import { Centered, ErrorNote, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { channelLabel } from '../atendimento/labels'
import { openContactMenu, useHasContactMenu } from './actions'
import { ContactNotes } from './ContactNotes'
import { ContactPhoto } from './ContactPhoto'
import { contactKeys, contactQuery, knownContact, type ContactListItem } from './queries'

/** ContactScreen is a contact's page: who they are, how to reach them and what the team wrote about them. */
export function ContactScreen() {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation()
  const id = Number(useLocalSearchParams<{ id: string }>().id)
  const canEdit = useCan('contacts:write')
  const canReadNotes = useCan('contact_notes:read')
  const hasMenu = useHasContactMenu()
  const [busy, setBusy] = useState(false)
  const { data: contact, error, isError, refetch } = useScreenQuery(contactQuery(id))
  const refreshControl = usePullToRefresh(() =>
    queryClient.refetchQueries({ queryKey: contactKeys.one(id), type: 'active' })
  )
  // The list already told their name and photo: the page opens with them.
  const known = contact ?? knownContact(id)

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    await action()
    setBusy(false)
  }
  const leave = () => {
    const { routes: stack = [] } = navigation.getState() ?? {}
    // A conversation under this page was deleted with the contact.
    if (stack.some(({ name }) => name === 'conversa/[uuid]')) router.dismissAll()
    else router.back()
    queryClient.removeQueries({ queryKey: contactKeys.one(id) })
  }

  return (
    <Screen
      header={
        <Header
          title={t('globals.terms.contact', 1)}
          leave="back"
          actions={
            contact ? (
              <>
                {canEdit ? (
                  <IconButton
                    header
                    icon="edit-outline-rounded"
                    label={t('contact.editContact')}
                    onPress={() => router.navigate(routes.editContact(id))}
                  />
                ) : null}
                {hasMenu ? (
                  <IconButton
                    header
                    icon="more-vert-outline-rounded"
                    label={t('globals.terms.openMenu')}
                    loading={busy}
                    onPress={() => openContactMenu(contact, { run, leave })}
                  />
                ) : null}
              </>
            ) : null
          }
        />
      }
    >
      {known ? (
        <ScrollView
          refreshControl={refreshControl}
          contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + space(12) }]}
        >
          {isError ? <ErrorNote error={error} onRetry={() => void refetch()} /> : null}
          <Identity contact={known} />
          <Data contact={contact} />
          {canReadNotes ? <ContactNotes contactId={id} /> : null}
        </ScrollView>
      ) : isError ? (
        <Centered>
          <ErrorState error={error} onRetry={() => void refetch()} />
        </Centered>
      ) : (
        <Loading />
      )}
    </Screen>
  )
}

function Identity({ contact }: { contact: ContactFull | ContactListItem }) {
  const styles = useStyles()
  const name = fullName(contact)
  const identities = 'channel_identities' in contact ? (contact.channel_identities ?? []) : []
  return (
    <View style={styles.identity}>
      <ContactPhoto id={contact.id} name={name} uri={contact.avatar_url} />
      <View style={styles.name}>
        <Text size="2xl" weight="semibold" accessibilityRole="header" style={styles.shrink}>
          {name}
        </Text>
        <View style={styles.badges}>
          <Badge
            variant="secondary"
            label={t(contact.type === 'visitor' ? 'contact.type.visitor' : 'contact.type.contact')}
          />
          {contact.enabled ? null : (
            <Badge
              variant="destructive"
              icon="remove-moderator-outline-rounded"
              label={t('globals.terms.blocked')}
            />
          )}
        </View>
      </View>
      {contact.external_user_id ? (
        <Fact
          icon="id-card-outline-rounded"
          label={t('globals.terms.contactExternalId')}
          text={contact.external_user_id}
        />
      ) : null}
      {identities.map(({ channel, identifier }) =>
        channel === 'whatsapp' ? (
          <Fact
            key={channel + identifier}
            leading={<WhatsAppIcon size={14} color="mutedForeground" />}
            label={channelLabel('whatsapp')}
            text={formatPhone(identifier)}
          />
        ) : (
          <Fact
            key={channel + identifier}
            icon="id-card-outline-rounded"
            label={t('globals.terms.contactExternalId')}
            text={identifier}
          />
        )
      )}
      <Fact
        icon="calendar-today-outline-rounded"
        text={`${t('globals.terms.createdOn')} ${longDay(contact.created_at)}`}
      />
    </View>
  )
}

function Fact({
  icon,
  leading,
  label,
  text
}: {
  icon?: IconName
  leading?: ReactNode
  /** What the picture before the text says, when the text does not. */
  label?: string
  text: string
}) {
  const styles = useStyles()
  return (
    <View style={styles.fact}>
      {leading}
      {icon ? <Icon name={icon} size={14} color="mutedForeground" /> : null}
      <Text
        size="xs"
        color="mutedForeground"
        accessibilityLabel={label && `${label}: ${text}`}
        style={styles.shrink}
      >
        {text}
      </Text>
    </View>
  )
}

function Data({ contact }: { contact?: ContactFull }) {
  const phone = formatPhone(contact?.phone_number, contact?.phone_number_country_code)
  const country = countryOf(contact?.country)
  return (
    <Card flush>
      <Datum
        label={t('globals.terms.email')}
        loading={!contact}
        value={contact?.email}
        onPress={() => void openLink(`mailto:${contact?.email}`)}
        copy
      />
      <Separator />
      <Datum
        label={t('globals.terms.phoneNumber')}
        loading={!contact}
        value={phone}
        onPress={() => void openLink(`tel:${phone.replace(/[^\d+]/g, '')}`)}
        copy
      />
      <Separator />
      <Datum
        label={t('globals.terms.country')}
        loading={!contact}
        value={country && `${flagOf(country.iso)} ${country.name}`}
      />
    </Card>
  )
}

interface DatumProps {
  label: string
  loading: boolean
  value: string | null | undefined
  /** Writes to the address or calls the number. */
  onPress?: () => void
  copy?: boolean
}

function Datum({ label, loading, value, onPress, copy }: DatumProps) {
  const styles = useStyles()
  return (
    <View style={styles.datum}>
      <Pressable
        onPress={onPress}
        disabled={!value || !onPress}
        accessibilityRole={value && onPress ? 'link' : undefined}
        style={({ pressed }) => [styles.grow, pressed && styles.pressed]}
      >
        <Text color="mutedForeground">{label}</Text>
        {loading ? (
          <Skeleton style={styles.skeleton} />
        ) : (
          <Text size="base" color={!value ? 'mutedForeground' : onPress ? 'link' : 'foreground'}>
            {value || t('conversation.sidebar.notAvailable')}
          </Text>
        )}
      </Pressable>
      {copy && value ? (
        <CopyButton text={value} label={`${t('globals.terms.copy')}: ${label}`} />
      ) : null}
    </View>
  )
}

const useStyles = createStyles(() => ({
  page: { gap: space(8), paddingHorizontal: space(4), paddingTop: space(6) },
  identity: { gap: space(2) },
  name: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(2) },
  badges: { flexDirection: 'row', gap: space(2) },
  shrink: { flexShrink: 1 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: space(1.5) },
  datum: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 64,
    paddingHorizontal: space(4),
    paddingVertical: space(2.5)
  },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  skeleton: { height: 12, width: 180, marginVertical: space(1.5) }
}))
