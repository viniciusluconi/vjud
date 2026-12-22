import { useState } from 'react'

import type { Inbox, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { createStyles, space } from '@/theme'
import { pickOne } from '@/ui/menus'
import { Text } from '@/ui/Text'
import { applyMacro } from '../compositor/macros'
import { AssignmentRows, useAssignee } from './AssignmentRows'
import { isUploading } from './attachments'
import { addressesOf, emailBody, emailProblems, findEmail, traceOf } from './create'
import { discardDraft, editEmail, useNewConversation } from './draft'
import { EmailExtras, EmailTools } from './EmailExtras'
import { EmailRecipients } from './EmailRecipients'
import { FormPage } from './FormPage'
import { FormRow, inboxOf, InboxRow, RowInput, RowSelect } from './rows'
import { useFormatting } from './useFormatting'
import { useSending } from './useSending'

interface Props {
  /** The e-mail inboxes in use. */
  inboxes: Inbox[]
  onOpen: (conversation: UUID) => void
}

/** EmailForm begins a conversation by e-mail. */
export function EmailForm({ inboxes, onOpen }: Props) {
  const styles = useStyles()
  const draft = useNewConversation((state) => state.email)
  const [tried, setTried] = useState(false)
  const inbox = inboxOf(inboxes, draft.inbox)
  const addresses = addressesOf(inbox)
  const agent = useAssignee(draft.agent)
  const problems = emailProblems(draft, inbox)
  const formatting = useFormatting(draft)
  // The fields are only checked after the first attempt, as in the web.
  const shown = tried ? problems : {}

  const { sending, check, send } = useSending({
    doubt: draft.doubt,
    find: findEmail,
    repeats: true,
    onDoubt: (doubt) => editEmail({ doubt }),
    onCreated: async (uuid) => {
      if (draft.macro) await applyMacro(uuid, draft.macro)
      discardDraft('email')
      onOpen(uuid)
    }
  })

  const submit = () => {
    setTried(true)
    if (!inbox || Object.keys(problems).length) {
      haptics.warning()
      return
    }
    void send(emailBody({ ...draft, agent }, inbox), traceOf(draft, inbox))
  }

  return (
    <FormPage
      sending={sending}
      onCheck={draft.doubt ? check : undefined}
      tools={formatting.tools ?? <EmailTools />}
      final={{
        label: t('globals.messages.send'),
        disabled: isUploading(draft.files) || formatting.rewriting,
        onPress: submit
      }}
    >
      <InboxRow
        inboxes={inboxes}
        inbox={inbox}
        error={shown.inbox}
        onChange={(id) => editEmail({ inbox: id })}
      />
      {addresses.length > 1 ? (
        <FormRow label="">
          <RowSelect
            label={t('globals.terms.fromEmailAddress')}
            placeholder=""
            value={addresses.includes(draft.from) ? draft.from : addresses[0]}
            onPress={async () => {
              const from = await pickOne({
                title: t('globals.terms.fromEmailAddress'),
                options: addresses.map((address) => ({ value: address, label: address })),
                selected: draft.from
              })
              if (from) editEmail({ from })
            }}
          />
        </FormRow>
      ) : null}
      <EmailRecipients draft={draft} problems={shown} />
      <FormRow label={t('globals.terms.subject')} error={shown.subject}>
        <RowInput
          label={t('globals.terms.subject')}
          value={draft.subject}
          onChangeText={(subject) => editEmail({ subject })}
        />
      </FormRow>
      <AssignmentRows team={draft.team} agent={agent} onChange={editEmail} />
      <RowInput
        area
        label={t('globals.terms.typeMessage')}
        placeholder={t('globals.terms.typeMessage')}
        value={draft.text}
        onChangeText={(text) => editEmail({ text })}
        disabled={formatting.rewriting}
        {...formatting.field}
      />
      {shown.text ? (
        <Text size="13" weight="medium" color="destructive" style={styles.error}>
          {shown.text}
        </Text>
      ) : null}
      <EmailExtras files={draft.files} macro={draft.macro} />
    </FormPage>
  )
}

const useStyles = createStyles(() => ({
  error: { paddingHorizontal: space(4), paddingBottom: space(2) }
}))
