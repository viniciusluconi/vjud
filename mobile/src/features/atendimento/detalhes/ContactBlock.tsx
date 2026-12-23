import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { api } from '@/api/client'
import type { Availability } from '@/api/types/account'
import type { Channel, ContextLink, Conversation } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { WhatsAppIcon } from '@/icons/WhatsAppIcon'
import { countryOf, flagOf, formatPhone } from '@/lib/phone'
import { digitsOf, fullName } from '@/lib/text'
import { openLink } from '@/navigation/links'
import { routes } from '@/navigation/routes'
import { useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Avatar, StatusDot } from '@/ui/Avatar'
import { Badge } from '@/ui/Badge'
import { Separator } from '@/ui/Card'
import { CopyButton, Row } from '@/ui/rows'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { channelLabel } from '../labels'
import { JUNO } from './juno/chat'
import { JunoIcon } from './juno/JunoIcon'
import { contextLinksQuery } from './queries'
import { visitorDevice } from './visitor'

const PHOTO = 96

interface IdentityProps {
  contact: { first_name: string; last_name: string; avatar_url: string | null; enabled?: boolean }
  /** The number or, without one, the e-mail. */
  subtitle?: string
  presence?: Availability
}

/** Identity is who the contact is, in the middle of the screen, as WhatsApp's contact info. */
export function Identity({ contact, subtitle, presence }: IdentityProps) {
  const styles = useStyles()
  const name = fullName(contact)
  return (
    <View style={styles.identity}>
      <View>
        <Avatar name={name} uri={contact.avatar_url} size={PHOTO} />
        {presence ? <StatusDot status={presence} style={styles.presence} /> : null}
      </View>
      <Text size="xl" weight="medium" align="center" accessibilityRole="header" style={styles.name}>
        {name}
      </Text>
      {subtitle ? (
        <Text size="15" color="mutedForeground" align="center" selectable>
          {subtitle}
        </Text>
      ) : null}
      {contact.enabled === false ? (
        <View style={styles.blocked}>
          <Badge
            variant="destructive"
            icon="remove-moderator-outline-rounded"
            label={t('globals.terms.blocked')}
          />
        </View>
      ) : null}
    </View>
  )
}

/** ContactBlock is who the contact is, what can be done with them, and what else is known of them. */
export function ContactBlock({ conversation }: { conversation: Conversation }) {
  const styles = useStyles()
  const canOpen = useCan('contacts:read')
  const { data: links = [] } = useQuery(contextLinksQuery)
  const { contact, uuid } = conversation
  const meta = conversation.meta ?? {}
  const isChat = conversation.inbox_channel === 'livechat'
  const phone = formatPhone(contact.phone_number, contact.phone_number_country_code)
  // The number under the name is not repeated.
  const identities = (contact.channel_identities ?? []).filter(
    ({ channel, identifier }) => channel !== 'whatsapp' || digitsOf(identifier) !== digitsOf(phone)
  )
  const country = countryOf(contact.country)
  const device = visitorDevice(meta.user_agent)
  const hasRows =
    (contact.email && phone) ||
    isChat ||
    contact.external_user_id ||
    identities.length ||
    links.length

  return (
    <>
      <View style={styles.top}>
        <Identity
          contact={contact}
          subtitle={phone || contact.email || ''}
          presence={isChat ? (contact.availability_status as Availability) : undefined}
        />
        <View style={styles.actions}>
          <RoundAction
            label={JUNO}
            icon={<JunoIcon />}
            onPress={() => router.navigate(routes.juno(uuid))}
          />
          {canOpen ? (
            <RoundAction
              label={t('globals.terms.contact', 1)}
              icon={<Icon name="person-outline-rounded" />}
              onPress={() => router.navigate(routes.contact(conversation.contact_id))}
            />
          ) : null}
        </View>
      </View>
      {hasRows ? (
        <>
          <Separator inset={space(4)} />
          <View style={styles.rows}>
            {(contact.email && phone) || isChat ? (
              <Known
                icon="mail-outline-rounded"
                label={t('globals.terms.email')}
                text={contact.email || t('conversation.sidebar.notAvailable')}
                muted={!contact.email}
                trailing={
                  <>
                    {isChat ? <Verified visitor={contact.type === 'visitor'} /> : null}
                    {contact.email ? <CopyButton text={contact.email} /> : null}
                  </>
                }
              />
            ) : null}
            {contact.external_user_id ? (
              <Known
                icon="id-card-outline-rounded"
                label={t('globals.terms.contactExternalId')}
                text={contact.external_user_id}
              />
            ) : null}
            {identities.map(({ channel, identifier }) =>
              channel === 'whatsapp' ? (
                <Known
                  key={channel + identifier}
                  leading={<WhatsAppIcon size={20} color="mutedForeground" />}
                  label={channelLabel(channel)}
                  text={formatPhone(identifier)}
                />
              ) : (
                <Known
                  key={channel + identifier}
                  icon="id-card-outline-rounded"
                  label={channelLabel(channel as Channel)}
                  text={identifier}
                />
              )
            )}
            {isChat && country ? (
              <Known
                icon="language-outline-rounded"
                label={t('globals.terms.country')}
                text={`${flagOf(country.iso)} ${country.name}`}
              />
            ) : null}
            {isChat && typeof meta.ip === 'string' && meta.ip ? (
              <Known
                icon="desktop-windows-outline-rounded"
                label={t('globals.terms.ipAddress')}
                text={meta.ip}
              />
            ) : null}
            {isChat && device ? (
              <Known
                icon="mobile-outline-rounded"
                label={t('globals.terms.device')}
                text={device}
              />
            ) : null}
            {links.map((link) => (
              <OfficeLink key={link.id} link={link} conversation={uuid} />
            ))}
          </View>
        </>
      ) : null}
    </>
  )
}

function RoundAction({
  label,
  icon,
  onPress
}: {
  label: string
  icon: ReactNode
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.action}
    >
      {({ pressed }) => (
        <>
          <View style={[styles.circle, pressed && styles.pressed]}>{icon}</View>
          <Text size="xs" align="center">
            {label}
          </Text>
        </>
      )}
    </Pressable>
  )
}

function Known({
  icon,
  leading,
  label,
  text,
  muted,
  trailing
}: {
  icon?: IconName
  leading?: ReactNode
  /** What it is, for who does not see the drawing. */
  label: string
  text: string
  muted?: boolean
  trailing?: ReactNode
}) {
  const styles = useStyles()
  return (
    <View style={styles.known}>
      {leading}
      {icon ? <Icon name={icon} size={20} color="mutedForeground" /> : null}
      <Text
        size="15"
        color={muted ? 'mutedForeground' : 'foreground'}
        selectable={!muted}
        accessibilityLabel={`${label}: ${text}`}
        style={styles.grow}
      >
        {text}
      </Text>
      {trailing}
    </View>
  )
}

/** Verified tells whether who writes on the site's chat proved who they are. */
function Verified({ visitor }: { visitor: boolean }) {
  return (
    <View
      accessible
      accessibilityLabel={t(visitor ? 'contact.identityNotVerified' : 'contact.identityVerified')}
    >
      <Icon
        name={visitor ? 'shield-question-outline-rounded' : 'verified-user-outline-rounded'}
        size={16}
        color={visitor ? 'warning600' : 'success'}
      />
    </View>
  )
}

/** OfficeLink opens another system of the office at this contact. Its address is made on the spot. */
function OfficeLink({ link, conversation }: { link: ContextLink; conversation: string }) {
  const [busy, setBusy] = useState(false)
  const open = async () => {
    setBusy(true)
    try {
      await openLink(
        await api.get<string>(`/api/v1/context-links/${link.id}/url`, {
          query: { conversation_uuid: conversation }
        })
      )
    } catch (error) {
      toast.error(error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Row
      icon="open-in-new-outline-rounded"
      title={link.name}
      trailing={busy ? <Spinner size={16} /> : undefined}
      disabled={busy}
      onPress={() => void open()}
    />
  )
}

const useStyles = createStyles((colors) => ({
  top: { paddingBottom: space(5) },
  identity: { alignItems: 'center', paddingHorizontal: space(6), paddingTop: space(7) },
  // The web's larger dot, a little inside the photo.
  presence: { position: 'absolute', right: 9, bottom: 9, transform: [{ scale: 1.4 }] },
  name: { marginTop: space(4), marginBottom: space(0.5) },
  blocked: { marginTop: space(2) },
  actions: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space(3),
    paddingTop: space(5)
  },
  action: { alignItems: 'center', width: 64, gap: space(1.5) },
  circle: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card
  },
  pressed: { backgroundColor: colors.chatHover },
  rows: { paddingVertical: space(2) },
  known: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(4),
    minHeight: 48,
    marginHorizontal: space(2),
    paddingHorizontal: space(4),
    paddingVertical: space(2)
  },
  grow: { flex: 1, minWidth: 0 }
}))
