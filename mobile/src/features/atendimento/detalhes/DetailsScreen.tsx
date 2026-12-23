import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { queryClient } from '@/api/queries'
import type { Availability } from '@/api/types/account'
import type { Conversation } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { BlockRow } from '@/features/contatos/BlockRow'
import { ContactNotes } from '@/features/contatos/ContactNotes'
import { ContactPage } from '@/features/contatos/ContactPage'
import { t } from '@/i18n'
import { formatPhone } from '@/lib/phone'
import { routes } from '@/navigation/routes'
import { useCan } from '@/session/store'
import { IconButton } from '@/ui/Button'
import { RoundAction } from '@/ui/RoundAction'
import { Group, Row, SectionLabel } from '@/ui/rows'
import { Loading, Spinner } from '@/ui/Spinner'
import { ErrorNote } from '@/ui/states'
import { shareTranscript } from '../actions'
import { conversationKeys, conversationQuery, knownConversation } from '../queries'
import { Assignment } from './Assignment'
import { AttributeRow } from './Attributes'
import { ContactData } from './ContactData'
import { Information } from './Information'
import { JUNO } from './juno/chat'
import { MediaSummary } from './MediaSummary'
import { OtherConversations } from './OtherConversations'
import { PageVisits } from './PageVisits'
import { attributesQuery } from './queries'

/** DetailsScreen is the contact of a conversation and everything about the conversation but its messages. */
export function DetailsScreen() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>()
  const canRead = useCan('contacts:read')
  // The whole record is written back, so who edits has to be able to read it.
  const canEdit = useCan('contacts:write') && canRead
  const canReadMessages = useCan('messages:read')
  const query = useScreenQuery(conversationQuery(uuid))
  const { data: conversation, isError } = query
  const contactId = conversation?.contact_id
  const contact = conversation?.contact
  return (
    <ContactPage
      title={t('conversation.sidebar.contactInfo')}
      actions={[
        canEdit && contactId ? (
          <IconButton
            key="edit"
            header
            icon="edit-outline-rounded"
            label={t('contact.editContact')}
            onPress={() => router.navigate(routes.editContact(contactId))}
          />
        ) : null
      ]}
      contact={contact ?? knownConversation(uuid)?.contact}
      address={
        formatPhone(contact?.phone_number, contact?.phone_number_country_code) || contact?.email
      }
      presence={
        conversation?.inbox_channel === 'livechat'
          ? (contact?.availability_status as Availability)
          : undefined
      }
      buttons={
        <>
          <RoundAction
            icon="auto-awesome-outline-rounded"
            label={JUNO}
            onPress={() => router.navigate(routes.juno(uuid))}
          />
          {canRead ? (
            <RoundAction
              icon="person-outline-rounded"
              label={t('globals.terms.contact', 1)}
              disabled={!contactId}
              onPress={() => contactId && router.navigate(routes.contact(contactId))}
            />
          ) : null}
          {canReadMessages ? (
            <RoundAction
              icon="photo-library-outline-rounded"
              label={t('conversation.sidebar.mediaTab')}
              onPress={() => router.navigate(routes.sharedMedia(uuid))}
            />
          ) : null}
        </>
      }
      query={query}
      // Each part of the screen reads its own.
      refresh={() => queryClient.refetchQueries({ type: 'active' })}
    >
      {conversation ? <Details conversation={conversation} /> : isError ? null : <Loading />}
    </ContactPage>
  )
}

function Details({ conversation }: { conversation: Conversation }) {
  const { uuid, contact, contact_id: contactId } = conversation
  const canReadMessages = useCan('messages:read')
  const canReadNotes = useCan('contact_notes:read')
  const canBlock = useCan('contacts:block')
  const { data: attributes, isError, error, refetch } = useQuery(attributesQuery)
  const ofContact = attributes?.filter(({ applies_to: owner }) => owner === 'contact') ?? []
  const ofConversation =
    attributes?.filter(({ applies_to: owner }) => owner === 'conversation') ?? []

  return (
    <>
      {canReadMessages ? <MediaSummary uuid={uuid} /> : null}
      <Assignment conversation={conversation} />
      <ContactData conversation={conversation} />
      <Information conversation={conversation} attributes={ofConversation} />
      {isError && !attributes ? (
        <View>
          <SectionLabel>{t('globals.terms.customAttribute', 2)}</SectionLabel>
          <ErrorNote error={error} onRetry={() => void refetch()} />
        </View>
      ) : ofContact.length ? (
        <Group title={t('conversation.sidebar.contactAttributes')}>
          {ofContact.map((attribute) => (
            <AttributeRow
              key={attribute.id}
              uuid={uuid}
              attribute={attribute}
              value={contact.custom_attributes?.[attribute.key]}
            />
          ))}
        </Group>
      ) : null}
      {conversation.inbox_channel === 'livechat' ? (
        <PageVisits conversation={conversation} />
      ) : null}
      {canReadNotes ? <ContactNotes compact contactId={contactId} /> : null}
      <OtherConversations
        conversations={conversation.previous_conversations ?? []}
        current={uuid}
      />
      {canReadMessages ? (
        <Group icons>
          <Transcript uuid={uuid} reference={conversation.reference_number} />
        </Group>
      ) : null}
      {canBlock ? (
        <Group icons>
          <BlockRow
            contact={contact}
            onDoubt={() =>
              queryClient.invalidateQueries({ queryKey: conversationKeys.detail(uuid) })
            }
          />
        </Group>
      ) : null}
    </>
  )
}

function Transcript({ uuid, reference }: { uuid: string; reference: string }) {
  const [busy, setBusy] = useState(false)
  const share = async () => {
    setBusy(true)
    await shareTranscript(uuid, reference)
    setBusy(false)
  }
  return (
    <Row
      icon="download-outline-rounded"
      title={t('conversation.downloadTranscript')}
      disabled={busy}
      trailing={busy ? <Spinner /> : undefined}
      onPress={() => void share()}
    />
  )
}
