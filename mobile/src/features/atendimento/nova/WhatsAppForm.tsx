import { useQuery } from '@tanstack/react-query'
import { Pressable } from 'react-native'

import type { Inbox, UUID } from '@/api/types/atendimento'
import { chooseCountry } from '@/features/contatos/PhoneField'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { countryOf, flagOf, formatPhone } from '@/lib/phone'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Card, NoteBox } from '@/ui/Card'
import { Text } from '@/ui/Text'
import { isTemplateReady, templatesQuery } from '../compositor/whatsapp'
import { AssignmentRows, useAssignee } from './AssignmentRows'
import { findWhatsApp, openConversationQuery, whatsAppBody } from './create'
import {
  discardDraft,
  editWhatsApp,
  typeNumber,
  useNewConversation,
  type WhatsAppDraft
} from './draft'
import { DoubtNote, FormFooter } from './FormPage'
import { NameRow, Recipient } from './Recipient'
import { FormRow, inboxOf, InboxRow, RowInput } from './rows'
import { TemplateSection } from './TemplateSection'
import { useSending } from './useSending'

interface Props {
  /** The WhatsApp inboxes in use. */
  inboxes: Inbox[]
  /** Goes back to the search of who gets it. Who may not read contacts writes the number here. */
  onSearch: (() => void) | undefined
  /** The person has just come from the search: the next field takes the keyboard. */
  goesOn: boolean
  onSending: (sending: boolean) => void
  onOpen: (conversation: UUID) => void
}

/** WhatsAppForm begins a conversation by WhatsApp, which only takes an approved template as a first message. */
export function WhatsAppForm({ inboxes, onSearch, goesOn, onSending, onOpen }: Props) {
  const styles = useStyles()
  const draft = useNewConversation((state) => state.whatsapp)
  const { contact, values } = draft
  const agent = useAssignee(draft.agent)
  const inbox = inboxOf(inboxes, draft.inbox)

  const templates = useQuery({
    ...templatesQuery(inbox?.id ?? 0),
    enabled: inbox !== undefined
  })
  const template = templates.data?.find(({ id }) => id === draft.template)
  const { data: open } = useQuery({
    ...openConversationQuery(contact?.id ?? 0, inbox?.id ?? 0),
    enabled: contact !== null && inbox !== undefined
  })

  const isSent = (doubt: WhatsAppDraft['doubt']) =>
    useNewConversation.getState().whatsapp.doubt === doubt
  const close = (uuid: UUID, sent: WhatsAppDraft['doubt']) => {
    if (isSent(sent)) discardDraft('whatsapp')
    onOpen(uuid)
  }
  const { sending, check, send } = useSending({
    doubt: draft.doubt,
    find: findWhatsApp,
    // The server keeps a contact with a single conversation in each inbox.
    repeats: false,
    onSending,
    onDoubt: (doubt) => editWhatsApp({ doubt }),
    isStill: isSent,
    onCreated: close
  })

  const isNamed = [draft.firstName, draft.number, draft.country].every((text) => text.trim())
  const ready = template && isTemplateReady(template, values) && (contact || isNamed)

  return (
    <>
      {check ? <DoubtNote busy={sending} onCheck={check} /> : null}
      <Card flush style={styles.block}>
        <FormRow label={t('globals.terms.to')}>
          {contact ? null : (
            <CountryButton
              country={draft.country}
              onChange={(country) => typeNumber({ country })}
            />
          )}
          {onSearch ? (
            <Recipient
              label={t('globals.terms.phoneNumber')}
              contact={contact}
              address={contact ? formatPhone(draft.number, draft.country) : draft.number}
              disabled={sending}
              onPress={onSearch}
            />
          ) : (
            <RowInput
              label={t('globals.terms.phoneNumber')}
              placeholder={t('globals.terms.phoneNumber')}
              value={draft.number}
              onChangeText={(number) => typeNumber({ number })}
              keyboardType="phone-pad"
            />
          )}
        </FormRow>
        {contact ? null : (
          <NameRow
            firstName={draft.firstName}
            lastName={draft.lastName}
            autoFocus={goesOn}
            onChange={editWhatsApp}
          />
        )}
        <InboxRow
          last
          inboxes={inboxes}
          inbox={inbox}
          onChange={(id) => editWhatsApp({ inbox: id, template: null, values: {} })}
        />
      </Card>
      {open?.exists ? (
        <NoteBox style={styles.block}>
          <Text>
            {t(
              open.uuid
                ? 'conversation.whatsapp.error.conversationExists'
                : 'conversation.whatsapp.error.conversationExistsNoAccess'
            )}
          </Text>
          {open.uuid ? (
            <Button
              size="sm"
              variant="outline"
              label={t('globals.messages.openConversation')}
              onPress={() => close(open.uuid, draft.doubt)}
            />
          ) : null}
        </NoteBox>
      ) : (
        <>
          {inbox ? (
            <TemplateSection
              query={templates}
              template={template}
              values={values}
              onChoose={(chosen) => editWhatsApp({ template: chosen?.id ?? null, values: {} })}
              onValue={(key, value) => editWhatsApp({ values: { ...values, [key]: value } })}
            />
          ) : null}
          <AssignmentRows team={draft.team} agent={agent} onChange={editWhatsApp} />
          <FormFooter>
            <Button
              block
              size="lg"
              label={t('globals.messages.sendTemplate')}
              disabled={!ready}
              loading={sending}
              onPress={() => {
                if (!inbox || !template) return
                const body = whatsAppBody({ ...draft, agent }, inbox, template)
                const doubt = {
                  inbox: inbox.id,
                  contact: contact?.id ?? null,
                  number: draft.number
                }
                void send(async () => ({ body, doubt }))
              }}
            />
          </FormFooter>
        </>
      )}
    </>
  )
}

function CountryButton({
  country,
  onChange
}: {
  country: string
  onChange: (country: string) => void
}) {
  const styles = useStyles()
  const chosen = countryOf(country)
  return (
    <Pressable
      onPress={async () => {
        const iso = await chooseCountry(country)
        if (iso && iso !== country) onChange(iso)
      }}
      accessibilityRole="button"
      accessibilityLabel={t('globals.terms.country')}
      accessibilityValue={{ text: chosen ? `${chosen.name} ${chosen.code}` : undefined }}
      style={({ pressed }) => [styles.country, pressed && styles.pressed]}
    >
      <Text size="base" color={chosen ? 'foreground' : 'mutedForeground'} tabular>
        {chosen ? `${flagOf(chosen.iso)} ${chosen.code}` : t('globals.terms.select')}
      </Text>
      <Icon name="unfold-more-rounded" size={16} color="mutedForeground" />
    </Pressable>
  )
}

const useStyles = createStyles(() => ({
  block: { marginHorizontal: space(4) },
  country: { flexDirection: 'row', alignItems: 'center', gap: space(1), minHeight: 44 },
  pressed: { opacity: 0.6 }
}))
