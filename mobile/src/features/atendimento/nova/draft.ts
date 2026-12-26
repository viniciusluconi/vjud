import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import type { ContactSearchResult, UUID } from '@/api/types/atendimento'
import { HOME_COUNTRY } from '@/lib/phone'
import { onSignOut } from '@/session'
import { useSession } from '@/session/store'
import { EMPTY, type Content, type Place } from '../compositor/content'
import type { Copies } from '../compositor/recipients'
import { UNFILLED, type TemplateFill } from '../compositor/whatsapp'

// What was written in "Nova conversa" and not sent yet, one draft for each channel. As in the web, it stays on
// this device until it is sent or thrown away, and it goes with the session.

export type NewChannel = 'email' | 'whatsapp'

export type Contact = Pick<
  ContactSearchResult,
  | 'id'
  | 'first_name'
  | 'last_name'
  | 'email'
  | 'phone_number'
  | 'phone_number_country_code'
  | 'external_user_id'
>

interface Common {
  inbox: number | null
  /** Who was chosen from the contacts. Changing the address or the number forgets them. */
  contact: Contact | null
  firstName: string
  lastName: string
  team: number | null
  agent: number | null
}

export interface EmailDraft extends Common, Copies, Content {
  /** The address it leaves from, for an inbox with more than one. */
  from: string
  to: string
  subject: string
  /**
   * What was sent without an answer: the server may have created the conversation. `known` are the ones that already
   * looked like it.
   */
  doubt: { at: number; inbox: string; to: string; subject: string; known: UUID[] } | null
}

export interface WhatsAppDraft extends Common, TemplateFill {
  /** ISO code. */
  country: string
  number: string
  template: number | null
  doubt: { inbox: number; contact: number | null; number: string } | null
}

export interface NewConversation {
  channel: NewChannel
  email: EmailDraft
  whatsapp: WhatsAppDraft
}

const common = (): Common => ({
  inbox: null,
  contact: null,
  firstName: '',
  lastName: '',
  team: null,
  agent: useSession.getState().agent?.id ?? null
})

export const blankEmail = (): EmailDraft => ({
  ...common(),
  ...EMPTY,
  from: '',
  to: '',
  cc: null,
  bcc: null,
  subject: '',
  doubt: null
})

export const blankWhatsApp = (): WhatsAppDraft => ({
  ...common(),
  country: HOME_COUNTRY,
  number: '',
  template: null,
  ...UNFILLED,
  doubt: null
})

const blank = (): NewConversation => ({
  channel: 'email',
  email: blankEmail(),
  whatsapp: blankWhatsApp()
})

export const useNewConversation = create<NewConversation>()(
  persist(blank, {
    name: 'vjud.nova-conversa',
    storage: createJSONStorage(() => AsyncStorage),
    // A file still going up belongs to this opening of the app, and so does where each one is on the phone.
    partialize: ({ channel, email, whatsapp }) => ({
      channel,
      whatsapp,
      email: {
        ...email,
        files: email.files.filter(({ media }) => media).map(({ uri: _, ...file }) => file)
      }
    })
  })
)

// What was sent without an answer says nothing about somebody else, nor about what leaves from another inbox.

export const editEmail = (change: Partial<EmailDraft>) =>
  useNewConversation.setState(({ email }) => {
    const next = { ...email, ...change }
    const isSame = next.to === email.to && next.inbox === email.inbox
    return { email: isSame ? next : { ...next, doubt: change.doubt ?? null } }
  })

/** Where the message of a new e-mail is written. */
export const newEmail: Place = {
  rich: true,
  macros: 'starting_conversation',
  read: () => useNewConversation.getState().email,
  change: (update) => editEmail(update(newEmail.read()))
}

export const editWhatsApp = (change: Partial<WhatsAppDraft>) =>
  useNewConversation.setState(({ whatsapp }) => {
    const next = { ...whatsapp, ...change }
    const isSame =
      next.contact?.id === whatsapp.contact?.id &&
      next.number === whatsapp.number &&
      next.country === whatsapp.country &&
      next.inbox === whatsapp.inbox
    return { whatsapp: isSame ? next : { ...next, doubt: change.doubt ?? null } }
  })

/** addressOf is what the message of a channel goes to: an e-mail or a number. Empty while nobody was chosen. */
export const addressOf: Record<NewChannel, (state: NewConversation) => string> = {
  email: ({ email }) => email.to.trim(),
  whatsapp: ({ whatsapp }) => whatsapp.number.trim()
}

const written = (...texts: (string | null)[]) => texts.some((text) => text?.trim())

/** isStarted tells whether there is something to lose in a channel. A contact or an inbox alone is not. */
export const isStarted: Record<NewChannel, (state: NewConversation) => boolean> = {
  email: ({ email: { contact, ...email } }) =>
    written(email.subject, email.text, email.cc, email.bcc) ||
    email.files.length > 0 ||
    (!contact && written(email.to, email.firstName)),
  whatsapp: ({ whatsapp: { contact, ...whatsapp } }) =>
    whatsapp.template !== null ||
    (!contact && written(whatsapp.number, whatsapp.firstName, whatsapp.lastName))
}

/** discardDraft throws away one channel's draft, or both. */
export const discardDraft = (channel?: NewChannel) =>
  useNewConversation.setState({
    ...(channel !== 'whatsapp' ? { email: blankEmail() } : {}),
    ...(channel !== 'email' ? { whatsapp: blankWhatsApp() } : {})
  })

/** loadDraft waits for what was kept on the device. Without a draft it begins from nothing. */
export async function loadDraft() {
  const { persist: saved } = useNewConversation
  if (!saved.hasHydrated()) {
    await new Promise<void>((resolve) => {
      const stop = saved.onFinishHydration(() => {
        stop()
        resolve()
      })
    })
  }
  const state = useNewConversation.getState()
  if (!isStarted.email(state)) discardDraft('email')
  if (!isStarted.whatsapp(state)) discardDraft('whatsapp')
}

/** chooseEmailContact writes to a contact: their address, and their name, which only they or the office change. */
export const chooseEmailContact = (contact: Contact) =>
  editEmail({
    contact,
    to: contact.email ?? '',
    firstName: contact.first_name,
    lastName: contact.last_name
  })

export const chooseWhatsAppContact = (contact: Contact) =>
  editWhatsApp({
    contact,
    number: contact.phone_number ?? '',
    country: contact.phone_number_country_code ?? '',
    firstName: contact.first_name,
    lastName: contact.last_name
  })

const FORGOTTEN = { contact: null, firstName: '', lastName: '' }

/** typeAddress changes the recipient by hand, which forgets the contact chosen before. */
export function typeAddress(to: string) {
  const { contact } = useNewConversation.getState().email
  editEmail({ to, ...(contact && to !== contact.email ? FORGOTTEN : {}) })
}

export function typeNumber(change: { number: string } | { country: string }) {
  const { contact } = useNewConversation.getState().whatsapp
  editWhatsApp({ ...change, ...(contact ? FORGOTTEN : {}) })
}

onSignOut(() => {
  useNewConversation.setState(blank())
})
