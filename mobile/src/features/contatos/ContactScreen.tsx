import { router, useLocalSearchParams, useNavigation } from 'expo-router'
import { useState } from 'react'

import { queryClient } from '@/api/queries'
import type { ContactFull } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { longDay } from '@/lib/dates'
import { countryOf, flagOf, formatPhone } from '@/lib/phone'
import { fullName } from '@/lib/text'
import { openLink } from '@/navigation/links'
import { routes } from '@/navigation/routes'
import { useCan } from '@/session/store'
import { IconButton } from '@/ui/Button'
import { CardAction } from '@/ui/CardAction'
import { CopyButton, Group } from '@/ui/rows'
import { Loading } from '@/ui/Spinner'
import { channelLabel } from '../atendimento/labels'
import { useOpening, writeTo } from '../atendimento/nova/newChat'
import { openContactMenu, useHasContactMenu } from './actions'
import { ContactNotes } from './ContactNotes'
import { ContactPage } from './ContactPage'
import { ContactPhoto } from './ContactPhoto'
import { DataRow } from './DataRow'
import { contactKeys, contactQuery, knownContact } from './queries'

const phoneOf = (contact: ContactFull | undefined) =>
  formatPhone(contact?.phone_number, contact?.phone_number_country_code)
const write = (email: string) => void openLink(`mailto:${email}`)
const call = (phone: string) => void openLink(`tel:${phone.replace(/[^\d+]/g, '')}`)

/** ContactScreen is a contact's page: who they are, how to reach them and what the team wrote about them. */
export function ContactScreen() {
  const navigation = useNavigation()
  const id = Number(useLocalSearchParams<{ id: string }>().id)
  const canEdit = useCan('contacts:write')
  const canReadNotes = useCan('contact_notes:read')
  const canStart = useCan('conversations:write')
  const hasMenu = useHasContactMenu()
  const [busy, setBusy] = useState(false)
  const { opening, open } = useOpening((route) => router.navigate(route))
  const query = useScreenQuery(contactQuery(id))
  const { data: contact, isError } = query
  // The list already told their name and photo: the page opens with them.
  const known = contact ?? knownContact(id)
  const phone = phoneOf(contact)
  const email = known?.email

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
    <ContactPage
      title={t('globals.terms.contact', 1)}
      onEdit={contact && canEdit ? () => router.navigate(routes.editContact(id)) : undefined}
      actions={[
        contact && hasMenu ? (
          <IconButton
            key="menu"
            header
            icon="more-horiz-rounded"
            label={t('globals.terms.openMenu')}
            loading={busy}
            onPress={() => openContactMenu(contact, { run, leave })}
          />
        ) : null
      ]}
      contact={known}
      address={phone || email}
      photo={known && <ContactPhoto id={known.id} name={fullName(known)} uri={known.avatar_url} />}
      buttons={
        <>
          {canStart ? (
            <CardAction
              icon="chat-bubble-outline-rounded"
              label={t('conversation.newChat.message')}
              loading={opening !== undefined}
              disabled={!contact}
              onPress={() => contact && void open(id, () => writeTo(contact))}
            />
          ) : null}
          <CardAction
            icon="call-outline-rounded"
            label={t('app.contact.call')}
            disabled={!phone}
            onPress={() => call(phone)}
          />
          <CardAction
            icon="mail-outline-rounded"
            label={t('globals.terms.email')}
            disabled={!email}
            onPress={() => email && write(email)}
          />
        </>
      }
      query={query}
      refresh={() => queryClient.refetchQueries({ queryKey: contactKeys.one(id), type: 'active' })}
    >
      {contact ? <Data contact={contact} /> : isError ? null : <Loading />}
      {canReadNotes ? <ContactNotes contactId={id} /> : null}
    </ContactPage>
  )
}

function Data({ contact }: { contact: ContactFull }) {
  const { email } = contact
  const phone = phoneOf(contact)
  const country = countryOf(contact.country)
  const missing = t('conversation.sidebar.notAvailable')
  return (
    <>
      <Group>
        <Address label={t('globals.terms.phoneNumber')} value={phone} onPress={() => call(phone)} />
        <Address
          label={t('globals.terms.email')}
          value={email}
          onPress={() => email && write(email)}
        />
      </Group>
      <Group>
        <DataRow label={t('globals.terms.type')}>
          {t(contact.type === 'visitor' ? 'contact.type.visitor' : 'contact.type.contact')}
        </DataRow>
        <DataRow label={t('globals.terms.country')}>
          {country ? `${flagOf(country.iso)} ${country.name}` : missing}
        </DataRow>
        {contact.external_user_id ? (
          <DataRow label={t('globals.terms.contactExternalId')}>{contact.external_user_id}</DataRow>
        ) : null}
        {contact.channel_identities?.map(({ channel, identifier }) => (
          <DataRow
            key={channel + identifier}
            label={
              channel === 'whatsapp' ? channelLabel(channel) : t('globals.terms.contactExternalId')
            }
          >
            {channel === 'whatsapp' ? formatPhone(identifier) : identifier}
          </DataRow>
        ))}
        <DataRow label={t('globals.terms.createdOn')}>{longDay(contact.created_at)}</DataRow>
      </Group>
    </>
  )
}

/** Address is a number to call or an e-mail to write to, which can be copied too. */
function Address({
  label,
  value,
  onPress
}: {
  label: string
  value: string | null
  onPress: () => void
}) {
  if (!value) {
    return (
      <DataRow stacked label={label}>
        {t('conversation.sidebar.notAvailable')}
      </DataRow>
    )
  }
  return (
    <DataRow
      stacked
      isLink
      label={label}
      color="link"
      onPress={onPress}
      button={<CopyButton text={value} label={`${t('globals.terms.copy')}: ${label}`} />}
    >
      {value}
    </DataRow>
  )
}
