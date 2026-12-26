import { useEffect, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'

import type { Inbox, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { sendableAddresses } from '@/shared/atendimento'
import { createStyles, space } from '@/theme'
import { type } from '@/theme/typography'
import { Button, IconButton } from '@/ui/Button'
import { BLOCK_RADIUS } from '@/ui/Card'
import { Glass } from '@/ui/Glass'
import type { InputHandle } from '@/ui/Input'
import { Text } from '@/ui/Text'
import { filesArrive } from '../compositor/files'
import { FormatBar } from '../compositor/FormatBar'
import { applyMacro } from '../compositor/macros'
import { chooseSource } from '../compositor/menu'
import { MessageField, type FieldHandle } from '../compositor/MessageField'
import { ActionChips, FileChips } from '../compositor/Pieces'
import { useWriting } from '../compositor/useWriting'
import { AssignmentRows, useAssignee } from './AssignmentRows'
import { emailBody, emailProblems, findEmail, traceOf, type EmailProblems } from './create'
import {
  discardDraft,
  editEmail,
  newEmail,
  typeAddress,
  useNewConversation,
  type EmailDraft
} from './draft'
import { DoubtNote, FormFooter } from './FormPage'
import { NameRow, Recipient } from './Recipient'
import { CopyLine, CopyRows, FormRow, inboxOf, InboxRow, RowInput, SenderRow } from './rows'
import { useSending } from './useSending'

interface Props {
  /** The e-mail inboxes in use. */
  inboxes: Inbox[]
  /** Goes back to the search of who gets it. Who may not read contacts writes the address here. */
  onSearch: (() => void) | undefined
  /** The person has just come from the search: the next field takes the keyboard. */
  goesOn: boolean
  onShowTop: () => void
  onSending: (sending: boolean) => void
  onOpen: (conversation: UUID) => void
}

const isSent = (doubt: EmailDraft['doubt']) => useNewConversation.getState().email.doubt === doubt

/** EmailForm begins a conversation by e-mail, written as in the iPhone's Mail. */
export function EmailForm({ inboxes, onSearch, goesOn, onShowTop, onSending, onOpen }: Props) {
  const styles = useStyles()
  const draft = useNewConversation((state) => state.email)
  const [tried, setTried] = useState(false)
  const inbox = inboxOf(inboxes, draft.inbox)
  const addresses = inbox ? sendableAddresses(inbox.from, inbox.aliases) : []
  const agent = useAssignee(draft.agent)
  const problems = emailProblems(draft, inbox)
  // The fields are only checked after the first attempt, as in the web.
  const shown = tried ? problems : {}

  const to = useRef<InputHandle>(null)
  const cc = useRef<InputHandle>(null)
  const bcc = useRef<InputHandle>(null)
  const firstName = useRef<InputHandle>(null)
  const subject = useRef<InputHandle>(null)
  const text = useRef<FieldHandle>(null)
  const writing = useWriting(newEmail, draft, text)
  const { selection, generating } = writing
  // The buttons that format come by themselves when a part of the text is chosen.
  const [formatting, setFormatting] = useState(false)
  const isChosen = generating || selection.start !== selection.end

  /** Shows a field with a problem, which may be out of sight. */
  const goTo = (field: keyof EmailProblems) => {
    if (field === 'inbox') onShowTop()
    else if (field === 'to' && onSearch) onSearch()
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
    onSending,
    onDoubt: (doubt) => editEmail({ doubt }),
    isStill: isSent,
    onCreated: async (uuid, sent) => {
      if (draft.macro) await applyMacro(uuid, draft.macro)
      if (isSent(sent)) discardDraft('email')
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
    <>
      {check ? <DoubtNote busy={sending} onCheck={check} /> : null}
      <View style={styles.block}>
        <FormRow label={t('globals.terms.to')} error={shown.to}>
          {onSearch ? (
            <Recipient
              label={t('globals.terms.to')}
              contact={draft.contact}
              address={draft.to}
              // The form goes away with the search, and what is being sent with it.
              disabled={sending}
              onPress={onSearch}
            />
          ) : (
            <RowInput
              ref={to}
              label={t('globals.terms.to')}
              placeholder={t('globals.terms.email')}
              value={draft.to}
              onChangeText={typeAddress}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => firstName.current?.focus()}
            />
          )}
        </FormRow>
        <CopyLine copies={draft} onChange={editEmail} />
        <CopyRows copies={draft} errors={shown} fields={{ cc, bcc }} onChange={editEmail} />
        {draft.contact ? null : (
          <NameRow
            ref={firstName}
            firstName={draft.firstName}
            lastName={draft.lastName}
            error={shown.firstName}
            autoFocus={goesOn}
            onChange={editEmail}
          />
        )}
        <InboxRow
          inboxes={inboxes}
          inbox={inbox}
          error={shown.inbox}
          onChange={(id) => id !== inbox?.id && editEmail({ inbox: id })}
        />
        <SenderRow
          label=""
          addresses={addresses}
          from={addresses.includes(draft.from) ? draft.from : addresses[0]}
          onChange={editEmail}
        />
        <FormRow label={t('globals.terms.subject')} error={shown.subject}>
          <RowInput
            ref={subject}
            label={t('globals.terms.subject')}
            value={draft.subject}
            autoFocus={goesOn && draft.contact !== null}
            onChangeText={(written) => editEmail({ subject: written })}
          />
        </FormRow>
        {/* A touch under the text, where there is only paper, goes on with it. */}
        <Pressable accessible={false} onPress={() => text.current?.focus()} style={styles.paper}>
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
            <Text size="xs" weight="medium" color="destructive">
              {shown.text}
            </Text>
          ) : null}
          <ActionChips writing={writing} />
          <FileChips writing={writing} />
        </Pressable>
      </View>
      <AssignmentRows team={draft.team} agent={agent} onChange={editEmail} />
      <FormFooter>
        <View style={styles.bar}>
          <Glass interactive style={styles.tools}>
            {formatting || isChosen ? (
              <FormatBar writing={writing} />
            ) : (
              <>
                <IconButton
                  header
                  icon="attach-file-outline-rounded"
                  label={t('globals.messages.attachFile')}
                  disabled={writing.choosing}
                  onPress={() => void chooseSource((source) => void writing.choose(source))}
                />
                <IconButton
                  header
                  icon="bolt-outline-rounded"
                  label={t('actions.applyMacro')}
                  onPress={() => void writing.askMacro()}
                />
              </>
            )}
            {isChosen && !formatting ? null : (
              <IconButton
                header
                icon={formatting ? 'close-rounded' : 'text-format-rounded'}
                label={formatting ? t('app.composer.closeFormat') : t('app.composer.format')}
                onPress={() => setFormatting(!formatting)}
              />
            )}
          </Glass>
          <Button
            label={t('globals.messages.send')}
            disabled={generating}
            loading={sending}
            onPress={submit}
          />
        </View>
      </FormFooter>
    </>
  )
}

const useStyles = createStyles((colors) => ({
  block: {
    flexGrow: 1,
    marginHorizontal: space(4),
    borderRadius: BLOCK_RADIUS,
    borderCurve: 'continuous',
    backgroundColor: colors.card
  },
  paper: { flexGrow: 1, minHeight: space(48), gap: space(3), padding: space(4) },
  message: type('base'),
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space(2)
  },
  tools: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: space(1),
    minHeight: 44
  }
}))
