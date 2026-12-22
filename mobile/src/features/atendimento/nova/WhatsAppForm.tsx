import { useQuery } from '@tanstack/react-query'
import { Pressable } from 'react-native'

import type { Inbox, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { countries, countryOf, flagOf } from '@/lib/phone'
import { useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { NoteBox } from '@/ui/Card'
import { pickOne, type Option } from '@/ui/menus'
import { Text } from '@/ui/Text'
import { templatesQuery } from '../compositor/whatsapp'
import { AssignmentRows, useAssignee } from './AssignmentRows'
import { ContactSuggestions, useSuggestions } from './ContactSuggestions'
import { findWhatsApp, isTemplateReady, openConversationQuery, whatsAppBody } from './create'
import {
  chooseWhatsAppContact,
  discardDraft,
  editWhatsApp,
  typeNumber,
  useNewConversation
} from './draft'
import { NameRow } from './EmailRecipients'
import { FormPage } from './FormPage'
import { FormRow, inboxOf, InboxRow, RowInput } from './rows'
import { TemplateSection } from './TemplateSection'
import { useSending } from './useSending'

interface Props {
  /** The WhatsApp inboxes in use. */
  inboxes: Inbox[]
  onOpen: (conversation: UUID) => void
}

/** WhatsAppForm begins a conversation by WhatsApp, which only takes an approved template as a first message. */
export function WhatsAppForm({ inboxes, onOpen }: Props) {
  const styles = useStyles()
  const draft = useNewConversation((state) => state.whatsapp)
  const { contact, values } = draft
  const mayFind = useCan('contacts:read')
  const mayRegister = useCan('contacts:write')
  const agent = useAssignee(draft.agent)
  const inbox = inboxOf(inboxes, draft.inbox)
  const contacts = useSuggestions(contact ? '' : draft.number, ({ phone_number: phone }) =>
    Boolean(phone)
  )

  const templates = useQuery({
    ...templatesQuery(inbox?.id ?? 0),
    enabled: inbox !== undefined
  })
  const template = templates.data?.find(({ id }) => id === draft.template)
  const { data: open } = useQuery({
    ...openConversationQuery(contact?.id ?? 0, inbox?.id ?? 0),
    enabled: contact !== null && inbox !== undefined
  })

  const close = (uuid: UUID) => {
    discardDraft('whatsapp')
    onOpen(uuid)
  }
  const { sending, check, send } = useSending({
    doubt: draft.doubt,
    find: findWhatsApp,
    // The server keeps a contact with a single conversation in each inbox.
    repeats: false,
    onDoubt: (doubt) => editWhatsApp({ doubt }),
    onCreated: close
  })

  const isNew =
    mayRegister && [draft.firstName, draft.number, draft.country].every((text) => text.trim())
  const ready = template && isTemplateReady(template, values) && (contact || isNew)

  return (
    <FormPage
      sending={sending}
      onCheck={draft.doubt ? check : undefined}
      final={
        open?.exists
          ? undefined
          : {
              label: t('globals.messages.sendTemplate'),
              disabled: !ready,
              onPress: () => {
                if (inbox && template)
                  void send(whatsAppBody({ ...draft, agent }, inbox, template), {
                    inbox: inbox.id,
                    contact: contact?.id ?? null,
                    number: draft.number
                  })
              }
            }
      }
    >
      <InboxRow
        inboxes={inboxes}
        inbox={inbox}
        onChange={(id) => editWhatsApp({ inbox: id, template: null, values: {} })}
      />
      <FormRow label={t('globals.terms.to')}>
        <CountryButton country={draft.country} onChange={(country) => typeNumber({ country })} />
        <RowInput
          label={t('globals.terms.phoneNumber')}
          placeholder={t(
            mayFind ? 'globals.messages.searchOrEnterNumber' : 'globals.terms.phoneNumber'
          )}
          value={draft.number}
          onChangeText={(number) => typeNumber({ number })}
          // Digits first, and letters to look for a contact by name.
          keyboardType="numbers-and-punctuation"
          autoCorrect={false}
        />
      </FormRow>
      {contacts.length ? (
        <ContactSuggestions contacts={contacts} onChoose={chooseWhatsAppContact} />
      ) : null}
      {contact || mayRegister ? (
        <NameRow
          firstName={draft.firstName}
          lastName={draft.lastName}
          locked={contact !== null}
          onChange={editWhatsApp}
        />
      ) : (
        <Text size="xs" color="mutedForeground" style={styles.hint}>
          {t('app.newConversation.onlyContacts')}
        </Text>
      )}
      <AssignmentRows team={draft.team} agent={agent} onChange={editWhatsApp} />
      {open?.exists ? (
        <NoteBox style={styles.note}>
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
              onPress={() => close(open.uuid)}
            />
          ) : null}
        </NoteBox>
      ) : inbox ? (
        <TemplateSection
          query={templates}
          template={template}
          values={values}
          onChoose={(chosen) => editWhatsApp({ template: chosen?.id ?? null, values: {} })}
          onValue={(key, value) => editWhatsApp({ values: { ...values, [key]: value } })}
        />
      ) : null}
    </FormPage>
  )
}

const countryOptions: Option<string>[] = countries.map(({ iso, name, code }) => ({
  value: iso,
  label: `${name} (${code})`,
  leading: <Text size="lg">{flagOf(iso)}</Text>
}))

function CountryButton({
  country,
  onChange
}: {
  country: string
  onChange: (country: string) => void
}) {
  const styles = useStyles()
  const chosen = countryOf(country)
  const title = t('globals.terms.country')
  return (
    <Pressable
      onPress={async () => {
        const iso = await pickOne({ title, options: countryOptions, selected: country })
        if (iso && iso !== country) onChange(iso)
      }}
      accessibilityRole="combobox"
      accessibilityLabel={title}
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

const useStyles = createStyles((colors) => ({
  country: { flexDirection: 'row', alignItems: 'center', gap: space(1), minHeight: 44 },
  pressed: { opacity: 0.6 },
  hint: {
    paddingHorizontal: space(4),
    paddingVertical: space(3),
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  note: { margin: space(4) }
}))
