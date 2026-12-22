import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'

import type { Inbox, UUID } from '@/api/types/atendimento'
import { contactQuery } from '@/features/contatos/queries'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { can, useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Badge } from '@/ui/Badge'
import { Tabs } from '@/ui/controls'
import { Header } from '@/ui/Header'
import { showMenu } from '@/ui/menus'
import { Screen } from '@/ui/Screen'
import { Loading } from '@/ui/Spinner'
import { Centered, EmptyState, ErrorState } from '@/ui/states'
import { toast } from '@/ui/toast'
import { inboxesQuery } from '../queries'
import { stopUploads } from './attachments'
import { begin } from './begin'
import { discardDraft, isStarted, useNewConversation, type Contact, type NewChannel } from './draft'
import { EmailForm } from './EmailForm'
import { WhatsAppForm } from './WhatsAppForm'

/** NewConversationScreen writes to someone first, by e-mail or by WhatsApp. */
export function NewConversationScreen() {
  const styles = useStyles()
  const router = useRouter()
  const allowed = useCan('conversations:write')
  const { contato } = useLocalSearchParams<{ contato?: string }>()
  const inboxes = useQuery({ ...inboxesQuery, enabled: allowed })
  const contact = useQuery({
    ...contactQuery(Number(contato)),
    enabled: allowed && Boolean(contato)
  })
  const [restored, setRestored] = useState(false)

  const written = useNewConversation((state) => isStarted.email(state) || isStarted.whatsapp(state))
  const [leaving, setLeaving] = useState(false)
  const release = usePreventRemove(written && !leaving, ({ repeat }) => {
    const leave = () => {
      setLeaving(true)
      repeat()
    }
    void showMenu({
      title: t('app.newConversation.keepTitle'),
      items: [
        {
          label: t('app.newConversation.keep'),
          icon: 'draft-outline-rounded',
          onPress: leave
        },
        {
          label: t('app.newConversation.discard'),
          icon: 'delete-outline-rounded',
          destructive: true,
          onPress: () => {
            stopUploads()
            discardDraft()
            leave()
          }
        }
      ]
    })
  })
  const here = useRef(true)
  useEffect(
    () => () => {
      here.current = false
    },
    []
  )
  const open = (conversation: UUID) => {
    const route = routes.conversation(conversation)
    if (here.current) {
      setLeaving(true)
      release()
      router.replace(route)
    } else {
      // The person closed the form while it was being sent, and is somewhere else now.
      toast.success(t('app.newConversation.created'), {
        label: t('globals.messages.openConversation'),
        onPress: () => router.push(route)
      })
    }
  }

  const failed = [inboxes, contact].find((query) => query.isError && !query.data)
  return (
    <Screen
      background="background"
      header={
        <Header
          sheet
          background="background"
          title={t('conversation.newConversation')}
          leave="close"
          actions={
            restored && written ? (
              <View style={styles.badge}>
                <Badge variant="secondary" label={t('globals.terms.draft')} />
              </View>
            ) : undefined
          }
        />
      }
    >
      {!allowed ? (
        <Centered>
          <EmptyState icon="lock-outline-rounded" title={t('status.deniedPermission')} />
        </Centered>
      ) : failed ? (
        <Centered>
          <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />
        </Centered>
      ) : inboxes.data && (contact.data || !contato) ? (
        <Forms
          inboxes={inboxes.data}
          contact={contact.data ?? null}
          onRestored={setRestored}
          onOpen={open}
        />
      ) : (
        <Loading />
      )}
    </Screen>
  )
}

const LABELS: Record<NewChannel, string> = {
  email: t('globals.terms.email'),
  whatsapp: t('globals.terms.whatsapp')
}

/** inboxesFor gives where the person may begin a conversation: the site's chat only begins on the other side. */
function inboxesFor(inboxes: Inbox[]): Record<NewChannel, Inbox[]> {
  const of = (channel: NewChannel) =>
    inboxes.filter((inbox) => inbox.enabled && inbox.channel === channel)
  return {
    email: of('email'),
    // Without either permission there is nobody to write to.
    whatsapp: can('contacts:read') || can('contacts:write') ? of('whatsapp') : []
  }
}

function Forms({
  inboxes,
  contact,
  onRestored,
  onOpen
}: {
  inboxes: Inbox[]
  contact: Contact | null
  onRestored: (restored: boolean) => void
  onOpen: (conversation: UUID) => void
}) {
  const styles = useStyles()
  const byChannel = inboxesFor(inboxes)
  const channel = useNewConversation((state) => state.channel)
  const [ready, setReady] = useState(false)
  const [start] = useState(() => ({
    contact,
    channels: (['email', 'whatsapp'] as const).filter((item) => byChannel[item].length > 0)
  }))

  useEffect(() => {
    let gone = false
    void begin(start.contact, start.channels).then((restored) => {
      if (gone) return
      onRestored(restored)
      setReady(true)
    })
    return () => {
      gone = true
    }
  }, [start, onRestored])

  if (!start.channels.length)
    return (
      <Centered>
        <EmptyState icon="inbox-outline-rounded" title={t('app.newConversation.noInbox')} />
      </Centered>
    )
  if (!ready) return <Loading />
  return (
    <>
      {start.channels.length > 1 ? (
        <Tabs
          items={start.channels.map((value) => ({ value, label: LABELS[value] }))}
          value={channel}
          onChange={(value) => useNewConversation.setState({ channel: value })}
          style={styles.tabs}
        />
      ) : null}
      {channel === 'email' ? (
        <EmailForm inboxes={byChannel.email} onOpen={onOpen} />
      ) : (
        <WhatsAppForm inboxes={byChannel.whatsapp} onOpen={onOpen} />
      )}
    </>
  )
}

const useStyles = createStyles(() => ({
  badge: { paddingRight: space(2) },
  tabs: { marginHorizontal: 0, marginTop: space(3), marginBottom: space(2) }
}))
