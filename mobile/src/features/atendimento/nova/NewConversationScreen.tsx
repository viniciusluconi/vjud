import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams, usePreventRemove, useRouter, type Href } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import type { KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller'

import type { Inbox, UUID } from '@/api/types/atendimento'
import { contactQuery } from '@/features/contatos/queries'
import { t } from '@/i18n'
import { can, useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Tabs } from '@/ui/controls'
import { Header } from '@/ui/Header'
import { showMenu } from '@/ui/menus'
import { KeyboardAwareScrollView } from '@/ui/scroll'
import { Loading } from '@/ui/Spinner'
import { Centered, EmptyState, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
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
import { linkedInboxesQuery, type LinkedInbox } from './linked'
import { PeopleList } from './PeopleList'
import { RecipientSearch } from './RecipientSearch'
import { useOpenCreated } from './useOpenCreated'
import { WhatsAppForm } from './WhatsAppForm'

/** NewConversationScreen writes to someone first, by e-mail or by WhatsApp. */
export function NewConversationScreen() {
  const router = useRouter()
  const { contato, por } = useLocalSearchParams<{ contato?: string; por?: string }>()
  const mayFind = useCan('contacts:read')
  const inboxes = useQuery(inboxesQuery)
  const contact = useQuery({ ...contactQuery(Number(contato)), enabled: Boolean(contato) })
  // Without an answer the form is there, which goes without a linked phone.
  const linked = useQuery({ ...linkedInboxesQuery, enabled: mayFind })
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
  const leaveTo = (route: Href) => {
    setLeaving(true)
    release()
    router.replace(route)
  }
  const open = useOpenCreated(leaveTo)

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
      ) : inboxes.data && (contact.data || !contato) && !(mayFind && linked.isPending) ? (
        <Forms
          inboxes={inboxes.data}
          linked={linked.data ?? []}
          contact={contact.data ?? null}
          template={por === 'modelo'}
          onRestored={setRestored}
          onGo={leaveTo}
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
      <Text size="12" color="primaryText" align="center">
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
  linked,
  contact,
  template,
  onRestored,
  onGo,
  onOpen
}: {
  inboxes: Inbox[]
  /** The ones whose phone writes first without a template. */
  linked: LinkedInbox[]
  contact: Contact | null
  /** It was asked for: the form comes before who is in the phone's WhatsApp. */
  template: boolean
  onRestored: (restored: boolean) => void
  /** Goes to a chat in the place of this screen. */
  onGo: (route: Href) => void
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
    template,
    // With a linked phone WhatsApp comes first, as in the web.
    channels: (linked.length
      ? (['whatsapp', 'email'] as const)
      : (['email', 'whatsapp'] as const)
    ).filter((item) => byChannel[item].length > 0)
  }))
  /** By a template: what was already begun this way goes on, and so does what is for a contact. */
  const [asForm, setAsForm] = useState(!linked.length || template || contact !== null)

  useEffect(() => {
    let gone = false
    void begin(start.contact, start.channels).then((restored) => {
      if (gone) return
      // What was asked for a moment ago, in the empty chat, is not something kept from before.
      onRestored(restored && !start.template)
      if (isStarted.whatsapp(useNewConversation.getState())) setAsForm(true)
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
  const kinds =
    start.channels.length > 1 ? (
      <Tabs
        fill
        items={start.channels.map((value) => ({ value, label: LABELS[value] }))}
        value={channel}
        // The form goes away with the other kind, and what is being sent with it.
        onChange={(value) => !sending && useNewConversation.setState({ channel: value })}
        style={styles.tabs}
      />
    ) : null
  if (channel === 'whatsapp' && !asForm) {
    return <PeopleList linked={linked} top={kinds} onGo={onGo} onTemplate={() => setAsForm(true)} />
  }
  return (
    <KeyboardAwareScrollView
      ref={page}
      contentContainerStyle={styles.page}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      {kinds}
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
