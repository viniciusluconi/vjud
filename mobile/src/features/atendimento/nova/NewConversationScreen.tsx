import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import type { KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller'

import type { Inbox, UUID } from '@/api/types/atendimento'
import { contactQuery } from '@/features/contatos/queries'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { can, useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Tabs } from '@/ui/controls'
import { Header } from '@/ui/Header'
import { showMenu } from '@/ui/menus'
import { KeyboardAwareScrollView } from '@/ui/scroll'
import { Loading } from '@/ui/Spinner'
import { Centered, EmptyState, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { discardFiles } from '../compositor/files'
import { inboxesQuery } from '../queries'
import { begin } from './begin'
import {
  addressOf,
  chooseEmailContact,
  chooseWhatsAppContact,
  discardDraft,
  isStarted,
  newEmail,
  typeAddress,
  typeNumber,
  useNewConversation,
  type Contact,
  type NewChannel
} from './draft'
import { EmailForm } from './EmailForm'
import { FormPage } from './FormPage'
import { RecipientSearch } from './RecipientSearch'
import { WhatsAppForm } from './WhatsAppForm'

/** NewConversationScreen writes to someone first, by e-mail or by WhatsApp. */
export function NewConversationScreen() {
  const router = useRouter()
  const { contato } = useLocalSearchParams<{ contato?: string }>()
  const inboxes = useQuery(inboxesQuery)
  const contact = useQuery({ ...contactQuery(Number(contato)), enabled: Boolean(contato) })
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
            discardFiles(newEmail)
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
        onPress: () => router.navigate(route)
      })
    }
  }

  const failed = [inboxes, contact].find((query) => query.isError && !query.data)
  return (
    <FormPage
      header={
        <Header
          title={restored && written ? <DraftTitle /> : t('conversation.newConversation')}
          leave="close"
        />
      }
    >
      {failed ? (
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
    </FormPage>
  )
}

/** The title over what says that this was kept from before. */
function DraftTitle() {
  const styles = useStyles()
  return (
    <View style={styles.title}>
      <Text
        size="base"
        weight="semibold"
        align="center"
        numberOfLines={1}
        accessibilityRole="header"
      >
        {t('conversation.newConversation')}
      </Text>
      <Text size="12" color="success" align="center">
        {t('globals.terms.draft')}
      </Text>
    </View>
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
  const page = useRef<KeyboardAwareScrollViewRef>(null)
  const [ready, setReady] = useState(false)
  const [sending, setSending] = useState(false)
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
    <KeyboardAwareScrollView
      ref={page}
      contentContainerStyle={styles.page}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      {start.channels.length > 1 ? (
        <Tabs
          fill
          items={start.channels.map((value) => ({ value, label: LABELS[value] }))}
          value={channel}
          // The form goes away with the other kind, and what is being sent with it.
          onChange={(value) => !sending && useNewConversation.setState({ channel: value })}
          style={styles.tabs}
        />
      ) : null}
      <Conversation
        key={channel}
        channel={channel}
        inboxes={byChannel[channel]}
        onShowTop={() => page.current?.scrollTo({ y: 0 })}
        onSending={setSending}
        onOpen={onOpen}
      />
    </KeyboardAwareScrollView>
  )
}

/** Conversation finds who the message goes to, and then writes it. */
function Conversation({
  channel,
  inboxes,
  onShowTop,
  onSending,
  onOpen
}: {
  channel: NewChannel
  inboxes: Inbox[]
  onShowTop: () => void
  onSending: (sending: boolean) => void
  onOpen: (conversation: UUID) => void
}) {
  const mayFind = useCan('contacts:read')
  const contact = useNewConversation((state) => state[channel].contact)
  const address = useNewConversation(addressOf[channel])
  const [searching, setSearching] = useState(false)
  const [goesOn, setGoesOn] = useState(false)
  const found = () => {
    setSearching(false)
    setGoesOn(true)
  }

  if (mayFind && (searching || !address)) {
    return (
      <RecipientSearch
        channel={channel}
        initial={contact ? '' : address}
        onContact={(chosen) => {
          if (channel === 'email') chooseEmailContact(chosen)
          else chooseWhatsAppContact(chosen)
          found()
        }}
        onNew={(written) => {
          if (channel === 'email') typeAddress(written)
          else typeNumber({ number: written })
          found()
        }}
        onCancel={address ? () => setSearching(false) : undefined}
      />
    )
  }
  const form = {
    inboxes,
    goesOn,
    onSearch: mayFind ? () => setSearching(true) : undefined,
    onSending,
    onOpen
  }
  return channel === 'email' ? (
    <EmailForm {...form} onShowTop={onShowTop} />
  ) : (
    <WhatsAppForm {...form} />
  )
}

const useStyles = createStyles(() => ({
  // As far from the end of the bar as from the button at its start.
  title: { flex: 1, justifyContent: 'center', paddingRight: 44 },
  page: { flexGrow: 1, gap: space(6), paddingTop: space(2), paddingBottom: space(4) },
  tabs: { marginHorizontal: space(4) }
}))
