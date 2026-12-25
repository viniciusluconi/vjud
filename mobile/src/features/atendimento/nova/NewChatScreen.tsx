import { useQuery } from '@tanstack/react-query'
import { Redirect, useRouter } from 'expo-router'
import { useRef, useState } from 'react'

import { queryClient } from '@/api/queries'
import type { UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { useToday } from '@/lib/clock'
import { dayName } from '@/lib/dates'
import { haptics } from '@/lib/haptics'
import { formatPhone } from '@/lib/phone'
import { fullName } from '@/lib/text'
import { routes } from '@/navigation/routes'
import { useAgent, useCan } from '@/session/store'
import { Avatar } from '@/ui/Avatar'
import { Header } from '@/ui/Header'
import { Screen } from '@/ui/Screen'
import { AssistantThread, type ThreadHandle } from '../assistente/AssistantThread'
import type { FieldHandle } from '../compositor/MessageField'
import { templateItem } from '../compositor/Tray'
import { linkedBlock, linkedQuery } from '../compositor/whatsapp'
import { BarNotice } from '../compositor/WindowNotice'
import { WritingBar } from '../compositor/WritingBar'
import { DayChip, Notice } from '../conversa/Bubble'
import { CAPSULE_PHOTO, NameCapsule } from '../conversa/NameCapsule'
import { Wallpaper } from '../conversa/Wallpaper'
import { useAssignee } from './AssignmentRows'
import { chatBody, findWhatsApp } from './create'
import { editWhatsApp, useNewConversation } from './draft'
import { DoubtNote } from './FormPage'
import { linkedInboxesQuery } from './linked'
import { forgetNewChat, useNewChat, type ChatTarget } from './newChat'
import { useOpenCreated } from './useOpenCreated'
import { useSending } from './useSending'

/** NewChatScreen is the empty chat with who was chosen in "Nova conversa", in the search or in a contact's page. */
export function NewChatScreen() {
  // Whoever it was opened for: another may be chosen while this one still leaves.
  const [target] = useState(() => useNewChat.getState().target)
  // Opened by its address, there is nobody to write to.
  return target ? <Chat target={target} /> : <Redirect href={routes.newConversation()} />
}

/** There is nothing before the first message. */
const NOTHING_OLDER = { has: false, loading: false, error: null, load: () => undefined }

function Chat({ target }: { target: ChatTarget }) {
  const router = useRouter()
  const today = useToday()
  const me = useAgent()
  const agent = useAssignee(me?.id ?? null)
  const mayOpenContact = useCan('contacts:read')
  const { text, doubt } = useNewChat()
  const thread = useRef<ThreadHandle>(null)
  const field = useRef<FieldHandle>(null)
  const { inbox, contact } = target
  const phone = formatPhone(target.number, target.country)
  const name = fullName({ first_name: target.firstName, last_name: target.lastName }) || phone

  const { data: linked } = useQuery(linkedInboxesQuery)
  const { data: status } = useQuery(linkedQuery(inbox))
  const blocked = linkedBlock(status)

  const open = useOpenCreated((route) => router.replace(route))
  const isSent = (sent: typeof doubt) => useNewChat.getState().doubt === sent
  const { sending, check, send } = useSending({
    doubt,
    find: findWhatsApp,
    // The server keeps a contact with a single conversation in each inbox.
    repeats: false,
    onSending: () => undefined,
    onDoubt: (next) => useNewChat.setState({ doubt: next }),
    isStill: isSent,
    onCreated: (uuid: UUID, sent) => {
      if (isSent(sent)) forgetNewChat()
      open(uuid)
    }
  })

  const write = async () => {
    haptics.light()
    await send(async () => ({
      body: chatBody(target, text.trim(), agent),
      doubt: { inbox, contact: contact?.id ?? null, number: target.number }
    }))
    // When it did not go, the phone may just have been stopped.
    void queryClient.invalidateQueries({ queryKey: linkedQuery(inbox).queryKey })
    void queryClient.invalidateQueries({ queryKey: linkedInboxesQuery.queryKey })
  }

  /** The form with the templates takes the place of this chat, already with who it is for. */
  const toTemplate = () => {
    if (!contact) {
      const { number, country, firstName, lastName } = target
      editWhatsApp({ contact: null, number, country, firstName, lastName })
      useNewConversation.setState({ channel: 'whatsapp' })
    }
    router.replace(routes.newConversation(contact?.id, 'modelo'))
  }

  return (
    <Screen
      header={
        <Header
          overThread
          leave="back"
          title={
            <NameCapsule
              photo={<Avatar name={name} uri={contact?.avatar_url} size={CAPSULE_PHOTO} />}
              name={name}
              detail={phone !== name ? phone : undefined}
              onPress={
                contact && mayOpenContact
                  ? () => router.navigate(routes.contact(contact.id))
                  : undefined
              }
            />
          }
        />
      }
    >
      <Wallpaper />
      <AssistantThread<never>
        ref={thread}
        rows={[]}
        renderBubble={() => <></>}
        older={NOTHING_OLDER}
        beginning={
          <>
            <DayChip label={dayName(today, today)} />
            <Notice
              text={t('conversation.newChat.notice', {
                inbox: linked?.find(({ id }) => id === inbox)?.name ?? ''
              })}
            />
          </>
        }
        footer={
          <WritingBar
            field={field}
            value={text}
            // Not turned off while it sends: that would take the keyboard away.
            onChangeText={(written) => {
              if (!sending) useNewChat.setState({ text: written })
            }}
            onSelect={ignore}
            placeholder={t('globals.terms.typeMessage')}
            over={() =>
              check ? (
                <DoubtNote busy={sending} onCheck={() => void check()} />
              ) : blocked.length ? (
                <BarNotice
                  wrong="gpp-maybe-outline-rounded"
                  title={t('conversation.whatsapp.linkedBlocked.title')}
                  lines={blocked}
                  onTemplate={toTemplate}
                />
              ) : null
            }
            tray={[templateItem(toTemplate)]}
            blank={!text.trim()}
            sending={sending}
            onSend={() => void write()}
          />
        }
      />
    </Screen>
  )
}

const ignore = () => undefined
