import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api } from '@/api/client'
import type { Channel, ContextLink, Conversation } from '@/api/types/atendimento'
import { DataRow } from '@/features/contatos/DataRow'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { countryOf, flagOf, formatPhone } from '@/lib/phone'
import { digitsOf } from '@/lib/text'
import { openLink } from '@/navigation/links'
import { CopyButton, Group, Row } from '@/ui/rows'
import { Spinner } from '@/ui/Spinner'
import { toast } from '@/ui/toast'
import { channelLabel } from '../labels'
import { contextLinksQuery } from './queries'
import { visitorDevice } from './visitor'

/** ContactData is what else is known of the contact, and the way to them in the office's other systems. */
export function ContactData({ conversation }: { conversation: Conversation }) {
  const { data: links = [] } = useQuery(contextLinksQuery)
  const { contact, uuid } = conversation
  const meta = conversation.meta ?? {}
  const isChat = conversation.inbox_channel === 'livechat'
  const phone = formatPhone(contact.phone_number, contact.phone_number_country_code)
  // The number under the name is not repeated.
  const identities = (contact.channel_identities ?? []).filter(
    ({ channel, identifier }) => channel !== 'whatsapp' || digitsOf(identifier) !== digitsOf(phone)
  )
  const country = isChat ? countryOf(contact.country) : undefined
  const device = isChat ? visitorDevice(meta.user_agent) : ''
  const address = isChat && typeof meta.ip === 'string' ? meta.ip : ''
  const hasEmail = Boolean(contact.email && phone) || isChat

  const rows = [
    hasEmail && (
      <DataRow
        key="email"
        label={t('globals.terms.email')}
        button={contact.email ? <CopyButton text={contact.email} /> : undefined}
      >
        {contact.email || t('conversation.sidebar.notAvailable')}
      </DataRow>
    ),
    isChat && <Verified key="verified" visitor={contact.type === 'visitor'} />,
    contact.external_user_id && (
      <DataRow key="id" label={t('globals.terms.contactExternalId')}>
        {contact.external_user_id}
      </DataRow>
    ),
    ...identities.map(({ channel, identifier }) => (
      <DataRow key={channel + identifier} label={channelLabel(channel as Channel)}>
        {channel === 'whatsapp' ? formatPhone(identifier) : identifier}
      </DataRow>
    )),
    country && (
      <DataRow key="country" label={t('globals.terms.country')}>
        {`${flagOf(country.iso)} ${country.name}`}
      </DataRow>
    ),
    address && (
      <DataRow key="ip" label={t('globals.terms.ipAddress')}>
        {address}
      </DataRow>
    ),
    device && (
      <DataRow key="device" label={t('globals.terms.device')}>
        {device}
      </DataRow>
    ),
    ...links.map((link) => <OfficeLink key={link.id} link={link} conversation={uuid} />)
  ].filter(Boolean)
  return rows.length ? <Group>{rows}</Group> : null
}

/** Verified tells whether who writes on the site's chat proved who they are. */
const Verified = ({ visitor }: { visitor: boolean }) => (
  <Row
    title={t(visitor ? 'contact.identityNotVerified' : 'contact.identityVerified')}
    trailing={
      <Icon
        name={visitor ? 'shield-question-outline-rounded' : 'verified-user-outline-rounded'}
        size={20}
        color={visitor ? 'warningText' : 'success'}
      />
    }
  />
)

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
      title={link.name}
      trailing={
        busy ? (
          <Spinner />
        ) : (
          <Icon name="open-in-new-outline-rounded" size={18} color="mutedForeground" />
        )
      }
      disabled={busy}
      onPress={() => void open()}
    />
  )
}
