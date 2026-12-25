import type { Href } from 'expo-router'
import { useState } from 'react'
import { create } from 'zustand'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { WhatsAppContact, WhatsAppLookup } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { onSignOut } from '@/session'
import { toast } from '@/ui/toast'
import { openConversationQuery, type Person } from './create'
import type { WhatsAppDraft } from './draft'
import { inboxFor, linkedInboxesQuery } from './linked'

// Whoever is chosen to be written to by the linked phone gets the conversation they already have or an empty chat, as
// in WhatsApp. That one only becomes a conversation with its first message.

/** Who an empty chat is with, and the inbox it leaves from. */
export interface ChatTarget extends Person {
  inbox: number
  contact: WhatsAppContact | null
}

interface NewChat {
  target: ChatTarget | null
  text: string
  /** What was sent and had no answer. */
  doubt: WhatsAppDraft['doubt']
}

const NOTHING: NewChat = { target: null, text: '', doubt: null }

/** The empty chat. It lives while the app is open: what matters is written in a moment. */
export const useNewChat = create<NewChat>(() => NOTHING)

export const forgetNewChat = () => useNewChat.setState(NOTHING)
onSignOut(forgetNewChat)

const isSame = (one: ChatTarget, other: ChatTarget) =>
  one.inbox === other.inbox && one.contact?.id === other.contact?.id && one.number === other.number

function openEmpty(target: ChatTarget): Href {
  const { target: before } = useNewChat.getState()
  // Going back by accident loses nothing of what was being written to the same person.
  useNewChat.setState(before && isSame(before, target) ? { target } : { ...NOTHING, target })
  return routes.newChat()
}

/** chatWith gives where one writes to a contact. Nothing when they cannot be written to, which it says by itself. */
export async function chatWith(contact: WhatsAppContact, inbox: number): Promise<Href | undefined> {
  try {
    const { exists, uuid } = await queryClient.fetchQuery({
      ...openConversationQuery(contact.id, inbox),
      staleTime: 0
    })
    if (uuid) return routes.conversation(uuid)
    if (!exists) {
      return openEmpty({
        inbox,
        contact,
        number: contact.phone_number ?? '',
        country: contact.phone_number_country_code ?? '',
        firstName: contact.first_name,
        lastName: contact.last_name
      })
    }
    toast.error(t('conversation.newChat.noAccess'))
  } catch (error) {
    toast.error(error)
  }
  return undefined
}

/** writeTo gives where one writes to a contact: a chat by the linked phone or, without one, the form. */
export async function writeTo(contact: WhatsAppContact): Promise<Href | undefined> {
  const linked = contact.phone_number
    ? await queryClient.fetchQuery(linkedInboxesQuery).catch(() => [])
    : []
  const inbox = inboxFor(linked)
  return inbox ? chatWith(contact, inbox.id) : routes.newConversation(contact.id)
}

/** The server asks WhatsApp, which may take its time. */
const LOOKUP_TIMEOUT = 30_000

export interface TypedNumber {
  /** ISO code. */
  country: string
  /** With "+" and the country's code. */
  number: string
}

/** chatWithNumber does the same with a number, which WhatsApp must know. It may already be a contact's. */
export async function chatWithNumber(
  { country, number }: TypedNumber,
  inbox: number,
  { firstName, lastName } = { firstName: '', lastName: '' }
): Promise<Href | undefined> {
  try {
    const { phone_number: registered, contact } = await api.post<WhatsAppLookup>(
      `/api/v1/whatsapp/linked-device/${inbox}/lookup`,
      { phone_number: number, phone_number_country_code: country },
      { timeout: LOOKUP_TIMEOUT }
    )
    if (contact) return await chatWith(contact, inbox)
    return openEmpty({
      inbox,
      contact: null,
      number: `+${registered}`,
      country,
      firstName,
      lastName
    })
  } catch (error) {
    toast.error(error)
    return undefined
  }
}

/** useOpening opens one chat at a time, and tells whose it is while it is on its way. */
export function useOpening(onGo: (route: Href) => void) {
  const [opening, setOpening] = useState<number | string>()
  return {
    opening,
    /** `key` is what is known of who was touched. */
    open: async (key: number | string, find: () => Promise<Href | undefined>) => {
      if (opening !== undefined) return
      setOpening(key)
      const route = await find()
      setOpening(undefined)
      if (route) onGo(route)
    }
  }
}
