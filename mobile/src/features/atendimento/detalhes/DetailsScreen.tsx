import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { queryClient } from '@/api/queries'
import type { Conversation } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { shareFile } from '@/features/arquivos/files'
import { ContactNotes } from '@/features/contatos/ContactNotes'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Separator } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { Row, SectionLabel, usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { Loading, Spinner } from '@/ui/Spinner'
import { Centered, ErrorNote, ErrorState } from '@/ui/states'
import { toast } from '@/ui/toast'
import { conversationQuery, knownConversation } from '../queries'
import { Assignment } from './Assignment'
import { Attributes } from './Attributes'
import { ContactBlock, Identity } from './ContactBlock'
import { Information } from './Information'
import { MediaSummary } from './MediaSummary'
import { OtherConversations } from './OtherConversations'
import { PageVisits } from './PageVisits'
import { attributesQuery } from './queries'

/** DetailsScreen is the contact of a conversation and everything about the conversation but its messages. */
export function DetailsScreen() {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const { uuid } = useLocalSearchParams<{ uuid: string }>()
  // The whole record is written back, so who edits has to be able to read it.
  const canRead = useCan('contacts:read')
  const canEdit = useCan('contacts:write') && canRead
  const { data: conversation, error, isError, refetch } = useScreenQuery(conversationQuery(uuid))
  const contactId = conversation?.contact_id
  // Each part of the screen reads its own.
  const refreshControl = usePullToRefresh(() => queryClient.refetchQueries({ type: 'active' }))
  const known = conversation ?? knownConversation(uuid)

  return (
    <Screen
      header={
        <Header
          title={t('conversation.sidebar.contactInfo')}
          leave="back"
          actions={
            canEdit && contactId ? (
              <IconButton
                header
                icon="edit-outline-rounded"
                label={t('contact.editContact')}
                onPress={() => router.push(routes.editContact(contactId))}
              />
            ) : null
          }
        />
      }
    >
      {known ? (
        <ScrollView
          refreshControl={refreshControl}
          contentContainerStyle={{ paddingBottom: insets.bottom + space(6) }}
        >
          {isError ? (
            <View style={styles.error}>
              <ErrorNote error={error} onRetry={() => void refetch()} />
            </View>
          ) : null}
          {conversation ? (
            <Details conversation={conversation} />
          ) : (
            <>
              <Identity contact={known.contact} />
              {isError ? null : <Loading />}
            </>
          )}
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

function Details({ conversation }: { conversation: Conversation }) {
  const { uuid, contact } = conversation
  const canReadMessages = useCan('messages:read')
  const canReadNotes = useCan('contact_notes:read')
  const { data: attributes = [] } = useQuery(attributesQuery)
  const ofContact = attributes.filter(({ applies_to: owner }) => owner === 'contact')
  const ofConversation = attributes.filter(({ applies_to: owner }) => owner === 'conversation')

  return (
    <>
      <ContactBlock conversation={conversation} />
      {canReadMessages ? (
        <Part>
          <MediaSummary uuid={uuid} />
        </Part>
      ) : null}
      <Part>
        <Assignment conversation={conversation} />
      </Part>
      <Part title={t('conversation.sidebar.information')}>
        <Information conversation={conversation} attributes={ofConversation} />
      </Part>
      {ofContact.length ? (
        <Part title={t('conversation.sidebar.contactAttributes')}>
          <Attributes uuid={uuid} attributes={ofContact} values={contact.custom_attributes} />
        </Part>
      ) : null}
      {conversation.inbox_channel === 'livechat' ? (
        <Part title={t('conversation.sidebar.lastVisitedPages')}>
          <PageVisits conversation={conversation} />
        </Part>
      ) : null}
      {canReadNotes ? (
        <Part>
          <ContactNotes compact contactId={conversation.contact_id} />
        </Part>
      ) : null}
      <Part title={t('globals.terms.conversation', 2)}>
        <OtherConversations
          conversations={conversation.previous_conversations ?? []}
          current={uuid}
        />
      </Part>
      {canReadMessages ? (
        <Part>
          <Transcript uuid={uuid} reference={conversation.reference_number} />
        </Part>
      ) : null}
    </>
  )
}

/** Part is a section under a line. With a title its content is aligned with it. */
function Part({ title, children }: { title?: string; children: ReactNode }) {
  const styles = useStyles()
  return (
    <>
      <Separator inset={space(4)} />
      {title ? (
        <>
          <SectionLabel>{title}</SectionLabel>
          <View style={styles.part}>{children}</View>
        </>
      ) : (
        children
      )}
    </>
  )
}

/** Transcript gives the public messages as a text, in the share sheet. */
function Transcript({ uuid, reference }: { uuid: string; reference: string }) {
  const styles = useStyles()
  const [busy, setBusy] = useState(false)
  const share = async () => {
    setBusy(true)
    try {
      await shareFile({
        name: t('app.thread.transcriptFile', { reference }),
        path: `/api/v1/conversations/${uuid}/transcript`
      })
    } catch (error) {
      toast.error(error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={styles.transcript}>
      <Row
        icon="download-outline-rounded"
        title={t('conversation.downloadTranscript')}
        disabled={busy}
        trailing={busy ? <Spinner size={16} /> : undefined}
        onPress={() => void share()}
      />
    </View>
  )
}

const useStyles = createStyles(() => ({
  error: { padding: space(4) },
  part: {
    gap: space(3),
    paddingHorizontal: space(6),
    paddingTop: space(1),
    paddingBottom: space(4)
  },
  transcript: { paddingVertical: space(2) }
}))
