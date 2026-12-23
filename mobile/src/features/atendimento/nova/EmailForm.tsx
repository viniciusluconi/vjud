import { useEffect, useRef, useState } from 'react'
import type { KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller'

import type { Inbox, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { sendableAddresses } from '@/shared/atendimento'
import { createStyles, space } from '@/theme'
import type { InputHandle } from '@/ui/Input'
import { Text } from '@/ui/Text'
import { filesArrive } from '../compositor/files'
import { FormatBar } from '../compositor/FormatBar'
import { applyMacro } from '../compositor/macros'
import { chooseSource } from '../compositor/menu'
import { MessageField, type FieldHandle } from '../compositor/MessageField'
import { ActionChips, FileChips, ToolButton } from '../compositor/Pieces'
import { useWriting } from '../compositor/useWriting'
import { AssignmentRows, useAssignee } from './AssignmentRows'
import { emailBody, emailProblems, findEmail, traceOf, type EmailProblems } from './create'
import { discardDraft, editEmail, newEmail, useNewConversation } from './draft'
import { EmailRecipients } from './EmailRecipients'
import { FormPage } from './FormPage'
import { FormRow, inboxOf, InboxRow, RowInput, SenderRow } from './rows'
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
  const addresses = inbox ? sendableAddresses(inbox.from, inbox.aliases) : []
  const agent = useAssignee(draft.agent)
  const problems = emailProblems(draft, inbox)
  // The fields are only checked after the first attempt, as in the web.
  const shown = tried ? problems : {}

  const page = useRef<KeyboardAwareScrollViewRef>(null)
  const to = useRef<InputHandle>(null)
  const cc = useRef<InputHandle>(null)
  const bcc = useRef<InputHandle>(null)
  const firstName = useRef<InputHandle>(null)
  const subject = useRef<InputHandle>(null)
  const text = useRef<FieldHandle>(null)
  const writing = useWriting(newEmail, draft, text)
  const { selection, generating } = writing

  /** Shows a field with a problem, which may be out of sight. */
  const goTo = (field: keyof EmailProblems) => {
    if (field === 'inbox') page.current?.scrollTo({ y: 0 })
    else ({ to, cc, bcc, firstName, subject, text })[field].current?.focus()
  }

  const present = useRef(true)
  useEffect(() => {
    present.current = true
    return () => {
      present.current = false
    }
  }, [])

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
    const [first] = Object.keys(problems) as (keyof EmailProblems)[]
    if (!inbox || first) {
      haptics.warning()
      goTo(first ?? 'inbox')
      return
    }
    void send(async () => {
      if (!(await filesArrive(newEmail))) return undefined
      const doubt = await traceOf(draft, inbox)
      // Closed meanwhile, it was given up.
      if (!present.current) return undefined
      const email = { ...draft, agent, files: newEmail.read().files }
      return { body: emailBody(email, inbox), doubt }
    })
  }

  return (
    <FormPage
      ref={page}
      sending={sending}
      onCheck={check}
      tools={
        generating || selection.start !== selection.end ? (
          <FormatBar writing={writing} />
        ) : (
          <>
            <ToolButton
              icon="attach-file-outline-rounded"
              label={t('globals.messages.attachFile')}
              disabled={writing.choosing}
              onPress={() => void chooseSource((source) => void writing.choose(source))}
            />
            <ToolButton
              icon="bolt-outline-rounded"
              label={t('actions.applyMacro')}
              onPress={() => void writing.askMacro()}
            />
          </>
        )
      }
      final={{ label: t('globals.messages.send'), disabled: generating, onPress: submit }}
    >
      <InboxRow
        inboxes={inboxes}
        inbox={inbox}
        error={shown.inbox}
        onChange={(id) => editEmail({ inbox: id })}
      />
      <SenderRow
        label=""
        addresses={addresses}
        from={addresses.includes(draft.from) ? draft.from : addresses[0]}
        onChange={editEmail}
      />
      <EmailRecipients draft={draft} problems={shown} fields={{ to, cc, bcc, firstName }} />
      <FormRow label={t('globals.terms.subject')} error={shown.subject}>
        <RowInput
          ref={subject}
          label={t('globals.terms.subject')}
          value={draft.subject}
          onChangeText={(written) => editEmail({ subject: written })}
        />
      </FormRow>
      <AssignmentRows team={draft.team} agent={agent} onChange={editEmail} />
      <MessageField
        ref={text}
        value={draft.text}
        onChangeText={writing.change}
        onSelect={writing.onSelect}
        // The buttons of the selection give their place back.
        onBlur={() => writing.onSelect({ start: 0, end: 0 })}
        placeholder={t('globals.terms.typeMessage')}
        // What the AI writes takes the place of everything, and what is leaving does not change.
        editable={!generating && !sending}
        scrollEnabled={false}
        style={styles.message}
      />
      {shown.text ? (
        <Text size="13" weight="medium" color="destructive" style={styles.error}>
          {shown.text}
        </Text>
      ) : null}
      <ActionChips writing={writing} style={styles.chips} />
      <FileChips writing={writing} style={styles.chips} />
    </FormPage>
  )
}

const useStyles = createStyles(() => ({
  message: {
    minHeight: space(40),
    paddingHorizontal: space(4),
    paddingVertical: space(3),
    fontSize: 16,
    lineHeight: 24
  },
  error: { paddingHorizontal: space(4), paddingBottom: space(2) },
  chips: { paddingHorizontal: space(4), paddingBottom: space(2) }
}))
